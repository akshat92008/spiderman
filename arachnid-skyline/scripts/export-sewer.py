"""Export the user-supplied sewer environment from Blender into a self-contained GLB."""
import bpy, sys, os, pathlib, json, hashlib, struct
from mathutils import Vector
args=sys.argv[sys.argv.index("--")+1:]
if len(args)!=2: raise RuntimeError("Expected source .blend and destination .glb")
src,dst=map(pathlib.Path,args)
# The source is opened by Blender with --disable-autoexec. Do not run embedded scripts.
if not src.is_file(): raise RuntimeError(f"Missing source: {src}")
if pathlib.Path(bpy.data.filepath).resolve()!=src.resolve(): raise RuntimeError("Wrong open Blender file")
meshes=[o for o in bpy.context.scene.objects if o.type=="MESH" and not o.hide_render]
if not meshes: raise RuntimeError("No renderable mesh objects")
# Report unbundled image dependencies without silently substituting other materials.
missing=[]
for image in bpy.data.images:
    if image.source=="FILE" and image.users>0 and not image.packed_file:
        path=bpy.path.abspath(image.filepath,library=image.library)
        if not os.path.isfile(path): missing.append(image.name)
if missing: raise RuntimeError("Missing source textures: "+", ".join(missing))
dst.parent.mkdir(parents=True,exist_ok=True)
for obj in bpy.context.view_layer.objects:
    obj.select_set(False)
for obj in meshes:
    if obj.name in bpy.context.view_layer.objects:
        obj.hide_set(False)
        obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(dst),export_format="GLB",use_selection=True,
    export_apply=True,export_animations=False,export_cameras=False,export_lights=False,
    export_materials="EXPORT",export_yup=True)
data=dst.read_bytes()
magic,version,total=struct.unpack_from("<4sII",data,0)
if magic!=b"glTF" or version!=2 or total!=len(data): raise RuntimeError("Invalid GLB header")
chunk_length,chunk_type=struct.unpack_from("<II",data,12)
if chunk_type!=0x4e4f534a: raise RuntimeError("Invalid GLB JSON chunk")
gltf=json.loads(data[20:20+chunk_length])
primitives=sum(len(m.get("primitives",[])) for m in gltf.get("meshes",[]))
if primitives<1: raise RuntimeError("Export has no mesh primitives")
for image in gltf.get("images",[]):
    if "uri" in image and not image["uri"].startswith("data:"): raise RuntimeError("External image in GLB")
for buffer in gltf.get("buffers",[]):
    if "uri" in buffer: raise RuntimeError("External buffer in GLB")
if len(data)>95*1024*1024: raise RuntimeError("GLB exceeds safe Git file size")
report={"source":"models/environments/sewer modular.blend","source_sha256":hashlib.sha256(src.read_bytes()).hexdigest(),
    "output":"sewer.glb","output_sha256":hashlib.sha256(data).hexdigest(),"bytes":len(data),
    "meshes":len(gltf.get("meshes",[])),"primitives":primitives,"materials":len(gltf.get("materials",[])),
    "images":len(gltf.get("images",[])),"blender":bpy.app.version_string}
dst.with_suffix(".json").write_text(json.dumps(report,indent=2)+"\n")
print("SEWER EXPORT VERIFIED",json.dumps(report))
