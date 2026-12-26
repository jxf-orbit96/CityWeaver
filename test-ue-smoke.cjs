// node test-ue-smoke.cjs <throwaway-test-directory>
// Run the generated first.py and then second.py via UE's PythonScript commandlet,
// targeting a throwaway project with GeometryScripting and PythonScriptPlugin enabled.
const path=require("node:path"),fs=require("node:fs");
require("./ue.js");
const dir=process.argv[2];
if(!dir) throw Error("Pass the path of a temporary UE test directory.");
const obj=(id,type,points,options)=>({id,type,name:"城楼 75% '测试'",points,...options});
const map={
  id:"cwSmoke", name:"桂林 %s marker",origin:[110.3,25.2],
  features:[
    obj("b","building",[[0,10],[10,10],[10,15],[5,15],[5,20],[0,20],[0,10]],{height:11}),
    obj("r","road",[[0,0],[11,0],[15,1]],{width:6}),
    obj("w","water",[[0,0],[2,1],[3,0]],{closed:true}),
    obj("m","marker",[[9,5]]),obj("z","zone",[[20,0],[30,10],[20,10]]),
    obj("p","park",[[50,50],[40,40],[60,40]]),
    obj("ww","water",[[20,20],[30,20]],{width:3,closed:false})
  ]
};
const level="/Game/CWTest_"+Date.now();
const setup=`import unreal as u
level = u.get_editor_subsystem(u.LevelEditorSubsystem)
api = u.get_editor_subsystem(u.EditorActorSubsystem)
def find(id):
    return next(a for a in api.get_all_level_actors() if a.get_actor_label().endswith("["+id+"]"))
def mesh(id):
    return find(id).get_dynamic_mesh_component().get_dynamic_mesh()
`;
fs.writeFileSync(path.join(dir,"first.py"), setup+`assert level.new_level("${level}")
`+CWUE.script(map)+`
assert CW_RESULT["created"]==7, CW_RESULT
assert abs(mesh("b").get_mesh_volume_area()[1]-75*11*1000000)<1
assert abs(mesh("b").get_mesh_bounding_box().max.z-1100)<.1
assert find("b").get_dynamic_mesh_component().is_collision_enabled()
assert cw_import(CW_DATA)["same"]==7
find("p").set_actor_location(u.Vector(3,5,10),False,True)
find("w").set_editor_property("tags",list(find("w").tags)+["CW_LOCK"])
assert level.save_current_level()
u.log("CW_FIRST_OK")
`);
map.features[0].height=17;
map.features[1].points[0][0]=2;
map.features[2].points[0][0]=1;
map.features[5].points[0][1]=45;
map.features.pop();
fs.writeFileSync(path.join(dir,"second.py"),setup+`assert level.load_level("${level}")
`+CWUE.script(map)+`
assert CW_RESULT==dict(created=0,updated=2,same=2,protected=2,stale=1,failed=0),CW_RESULT
assert abs(mesh("b").get_mesh_bounding_box().max.z-1700)<.1
assert abs(find("p").get_actor_location().x-3)<.1
assert abs(find("r").get_actor_location().x-2800/3)<.1
assert find("ww")
assert level.save_current_level()
u.log("CW_SECOND_OK")
`);
console.log("Generated",level);
