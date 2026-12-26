// CityWeaver -> Unreal Editor. The exported file contains the importer and its data.
(function (root) {
  "use strict";
  function encode(value) {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    const chunks = [];
    for (let offset = 0; offset < bytes.length; offset += 16384)
      chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 16384)));
    return btoa(chunks.join(""));
  }

  function script(project) {
    if (!project || project.id == null || !Array.isArray(project.features))
      throw new Error("导出 UE5 需要带有固定编号的工程。");
    const ids = new Set();
    const features = project.features.map(({id,type,name,points,height,width,closed}) => {
      if (id == null || ids.has(String(id))) throw new Error("请检查对象编号，编号缺失或重复。");
      ids.add(String(id));
      if (!Array.isArray(points) || !points.length ||
          points.some(p => !Number.isFinite(p[0]) || !Number.isFinite(p[1])))
        throw new Error("对象坐标无效 " + id);
      return {id:String(id), type, name:String(name || id), points, height, width, closed};
    });
    const payload = encode({ id:String(project.id), name:project.name, origin:project.origin, source:project.source, features });
    return `# -*- coding: utf-8 -*-
# CityWeaver · 在 Unreal Editor 内运行。需要 Python Editor Script Plugin 和 Geometry Script。
# 当前关卡中每个对象对应一个独立 DynamicMeshActor，单位厘米。请先加载整个目标关卡。
# 不自动保存或删除。添加 CW_LOCK Actor 标签可以阻止后续覆盖。
${String(project.source||"").includes("OpenStreetMap") ? "# © OpenStreetMap contributors · ODbL 1.0 · https://www.openstreetmap.org/copyright" : ""}
import base64
import hashlib
import json
import math
import unreal as ue

CW_DATA = json.loads(base64.b64decode(
${payload.match(/.{1,120}/g).map(s=>"    '"+s+"'").join("\n")}
))

def cw_digest(data):
    encoded = json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()[:24]

def cw_xyz(v):
    return [round(float(c), 3) or 0 for c in (v.x, v.y, v.z)]

def cw_state(actor):
    # Reject hand-modified or replaced actors before changing a mesh.
    if not isinstance(actor, ue.DynamicMeshActor):
        return None
    rot = actor.get_actor_rotation()
    comp = actor.get_dynamic_mesh_component()
    mesh = comp.get_dynamic_mesh()
    vertices = mesh.get_all_vertex_positions(False)[1].convert_vector_list_to_array()
    return cw_digest([
        actor.get_actor_label(), cw_xyz(actor.get_actor_location()), cw_xyz(actor.get_actor_scale3d()),
        [round(c, 4) or 0 for c in (rot.pitch, rot.yaw, rot.roll)],
        str(comp.get_collision_profile_name()),
        [m.get_path_name() if m else "" for m in comp.get_materials()],
        mesh.get_triangle_count(), [cw_xyz(v) for v in vertices]
    ])

def cw_geometry(f):
    kind = f["type"]
    line = kind == "road" or (kind == "water" and not f.get("closed", False))
    pts = []
    for p in f["points"]:
        v = (100.0*p[0], 100.0*p[1])
        if not pts or math.dist(v, pts[-1]) > 0.01:
            pts.append(v)
    if not line and len(pts)>1 and math.dist(pts[0],pts[-1]) < 0.01:
        pts.pop()
    if kind not in ("building", "park", "zone", "road", "water", "marker"):
        raise ValueError("未知类型 " + str(kind))
    if len(pts) < (1 if kind == "marker" else (2 if line else 3)):
        raise ValueError("有效顶点不足")
    x = sum(p[0] for p in pts)/len(pts)
    y = sum(p[1] for p in pts)/len(pts)
    z = {"water":-8, "road":-5, "park":-4, "zone":-5}.get(kind, 0)
    mesh = ue.DynamicMesh()
    primitive = ue.GeometryScriptPrimitiveOptions()
    transform = ue.Transform()

    def prism(outline, height):
        cross = sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(outline, outline[1:]+outline[:1]))
        if abs(cross) < 0.1 or height <= 0:
            raise ValueError("面积或高度无效")
        if cross < 0:
            outline = outline[::-1]
        verts = [ue.Vector2D(u-x, v-y) for u,v in outline]
        before = mesh.get_triangle_count()
        mesh.append_simple_extrude_polygon(primitive, transform, verts, float(height))
        if mesh.get_triangle_count() - before < 4*len(outline)-4:
            raise ValueError("轮廓未封闭，请检查重叠点和自交")

    if kind == "marker":
        prism([(x-22,y-22),(x+22,y-22),(x+22,y+22),(x-22,y+22)], 250)
    elif line:
        # Segment prisms keep sharp turns and self-crossings local to each span.
        r = max(1, float(f.get("width") or 6)*50)
        h = 9 if kind == "road" else 11
        for (ax,ay),(bx,by) in zip(pts,pts[1:]):
            length = math.hypot(bx-ax,by-ay)
            nx,ny = r*(ay-by)/length, r*(bx-ax)/length
            prism([(ax+nx,ay+ny),(bx+nx,by+ny),(bx-nx,by-ny),(ax-nx,ay-ny)],h)
        for cx,cy in pts[1:-1]:
            prism([(cx+r*math.cos(i*math.pi/6),cy+r*math.sin(i*math.pi/6)) for i in range(12)],h)
    else:
        height = float(f.get("height") or 10)*100 if kind == "building" else {"water":11,"park":6,"zone":6}[kind]
        prism(pts,height)
    mesh.set_per_face_normals()
    return ue.Vector(x,y,z),mesh

def cw_import(data):
    if not hasattr(ue.DynamicMesh, "append_simple_extrude_polygon"):
        raise RuntimeError("请先启用 Geometry Script 插件并重启 UE 编辑器")
    actors = ue.get_editor_subsystem(ue.EditorActorSubsystem)
    scope = cw_digest(data["id"])
    prefix = "CW_ID_" + scope + "_"
    existing = {}
    for actor in actors.get_all_level_actors():
        for key in actor.tags:
            if str(key).startswith(prefix):
                existing.setdefault(str(key), []).append(actor)
    source = data["features"]
    wanted = {prefix+cw_digest(f["id"]) for f in source}
    if len(wanted) != len(source):
        raise ValueError("对象编号不唯一")
    stats = dict(created=0, updated=0, same=0, protected=0, stale=len(set(existing)-wanted), failed=0)
    white = ue.load_asset("/Engine/BasicShapes/BasicShapeMaterial")
    with ue.ScopedEditorTransaction("CityWeaver Import"), ue.ScopedSlowTask(len(source), "CityWeaver") as task:
        task.make_dialog(True)
        for f in source:
            if task.should_cancel():
                ue.log_warning("CityWeaver 已停止，可重新运行继续同步。")
                break
            task.enter_progress_frame(1, f["name"][:80])
            uid = prefix + cw_digest(f["id"])
            digest = "CW_SRC_" + cw_digest([2 if f["type"] in ("water","zone") else 1,f])
            found = existing.get(uid, [])
            actor = found[0] if found else None
            created = False
            try:
                tags = [str(t) for t in actor.tags] if actor else []
                if actor and digest in tags and len(found)==1:
                    stats["same"] += 1
                    continue
                if actor and (len(found)>1 or "CW_LOCK" in [s.upper() for s in tags] or
                              not isinstance(actor, ue.DynamicMeshActor) or
                              actor.get_attach_parent_actor() or
                              "CW_CHECK_"+cw_state(actor) not in tags):
                    stats["protected"] += 1
                    ue.log("CityWeaver 保留人工修改、锁定或重复编号的对象 " + f["id"])
                    continue
                loc,mesh = cw_geometry(f)
                if not actor:
                    actor = actors.spawn_actor_from_class(ue.DynamicMeshActor,loc)
                    if not actor:
                        raise RuntimeError("生成对象失败")
                    created = True
                    actor.set_folder_path("CityWeaver/" + scope[:8] + "/" + f["type"])
                actor.modify()
                comp = actor.get_dynamic_mesh_component()
                comp.modify()
                actor.set_actor_location(loc,False,True)
                comp.set_dynamic_mesh(mesh)
                if white and created:
                    comp.set_material(0,white)
                solid = f["type"] in ("building","road","park")
                comp.set_collision_profile_name("BlockAll" if solid else "NoCollision")
                comp.set_complex_as_simple_collision_enabled(solid)
                actor.set_actor_label(("CW " + f["name"] + " [" + f["id"] + "]")[:240])
                keep = [s for s in tags if not s.startswith(("CW_SRC_","CW_CHECK_")) and s != uid]
                actor.set_editor_property("tags", keep+[uid,digest,"CW_CHECK_"+cw_state(actor)])
                stats["created" if created else "updated"] += 1
            except Exception as ex:
                if created:
                    actors.destroy_actor(actor)
                stats["failed"] += 1
                ue.log_warning("CityWeaver " + f["id"] + " " + str(ex))
    ue.log("CityWeaver " + str(data["name"]) + " [" + scope[:8] + "] 新增 %(created)d 更新 %(updated)d 未变 %(same)d 保护 %(protected)d 保留旧对象 %(stale)d 失败 %(failed)d" % stats)
    return stats

CW_RESULT = cw_import(CW_DATA)
`;
  }

  function exportProject(project) {
    const url = URL.createObjectURL(new Blob([script(project)], { type:"text/x-python;charset=utf-8" }));
    const link = document.createElement("a");
    const name = String(project.name || "map").replace(/[^a-zA-Z0-9_\u4e00-\u9fff-]/g, "_").slice(0,70);
    link.download = "CityWeaver_" + name + ".py";
    link.href = url;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return link.download;
  }

  root.CWUE = Object.freeze({ script, exportProject });
})(typeof window !== "undefined" ? window : globalThis);
