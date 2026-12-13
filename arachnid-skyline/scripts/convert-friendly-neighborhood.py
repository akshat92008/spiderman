"""Convert the supplied Friendly Neighborhood FBX and optimized UDIM images to a portable GLB.
Run with Blender in background mode, from the repository root. Fail closed on ambiguous
UV tile mappings or missing skinning rather than publishing a broken suit.
"""
import bpy
import math
import pathlib
import re
import struct
import json
import sys

root = pathlib.Path.cwd()
source = root / "models/characters/friendly-neighborhood-spider-man"
out = root / "arachnid-skyline/public/models/dec13/friendly-neighborhood-game/model.glb"
fbx = source / "source/Friendly Neighborhood Spider-Man.fbx"
textures = source / "textures"
MAX_BYTES = 45 * 1024 * 1024
MAX_TRIANGLES = 220000

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=str(fbx))
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
armatures = [o for o in bpy.context.scene.objects if o.type == "ARMATURE"]
if not meshes or not armatures or not any(o.vertex_groups and any(m.type == "ARMATURE" and m.object for m in o.modifiers) for o in meshes):
    raise RuntimeError("Source has no usable skinned mesh")
tiles = {}
for file in textures.glob("Suit_*.png"):
    match = re.fullmatch(r"Suit_(BaseColor|Metallic|Normal|Roughness)\.(\d{4})\.png", file.name)
    if match:
        tiles.setdefault(int(match[2]), {})[match[1]] = file
if not tiles or any(set(v) != {"BaseColor", "Metallic", "Normal", "Roughness"} for v in tiles.values()):
    raise RuntimeError("Incomplete optimized UDIM pack")
materials = {}
def material(tile):
    if tile in materials:
        return materials[tile]
    m = bpy.data.materials.new(f"Friendly Neighborhood PBR {tile}")
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    shader = nodes.get("Principled BSDF")
    for channel, filename in tiles[tile].items():
        image = bpy.data.images.load(str(filename), check_existing=True)
        image.colorspace_settings.name = "sRGB" if channel == "BaseColor" else "Non-Color"
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = image
        if channel == "Normal":
            normal = nodes.new("ShaderNodeNormalMap")
            links.new(tex.outputs["Color"], normal.inputs["Color"])
            links.new(normal.outputs["Normal"], shader.inputs["Normal"])
        else:
            links.new(tex.outputs["Color"], shader.inputs[{"BaseColor":"Base Color","Metallic":"Metallic","Roughness":"Roughness"}[channel]])
    materials[tile] = m
    return m

def material_tile(mat):
    if not mat:
        return None
    names = [mat.name]
    if mat.use_nodes:
        names.extend(n.image.name+" "+n.image.filepath for n in mat.node_tree.nodes if n.type=="TEX_IMAGE" and n.image)
    hints = {int(v) for name in names for v in re.findall(r"(?<!\d)(1\d{3})(?!\d)",name) if int(v) in tiles}
    return next(iter(hints)) if len(hints)==1 else None

triangles = 0
used_tiles = set()
for obj in meshes:
    if obj.data.users > 1:
        obj.data = obj.data.copy()
    mesh = obj.data
    mesh.calc_loop_triangles()
    triangles += len(mesh.loop_triangles)
    uv = mesh.uv_layers.active
    if not uv:
        raise RuntimeError(f"No UVs on {obj.name}")
    original = list(mesh.materials)
    slot_for = {}
    for poly in mesh.polygons:
        coords = [uv.data[i].uv.copy() for i in poly.loop_indices]
        u = math.floor(sum(p.x for p in coords)/len(coords))
        v = math.floor(sum(p.y for p in coords)/len(coords))
        tile = 1001+u+10*v
        if not all(u-1e-5 <= p.x <= u+1+1e-5 and v-1e-5 <= p.y <= v+1+1e-5 for p in coords):
            raise RuntimeError(f"UV polygon crosses a UDIM boundary: {obj.name}")
        hint = material_tile(original[poly.material_index] if poly.material_index < len(original) else None)
        if (u,v)==(0,0) and hint is not None:
            tile=hint
        if tile not in tiles:
            raise RuntimeError(f"No optimized material for tile {tile}: {obj.name}")
        if tile not in slot_for:
            slot_for[tile]=len(mesh.materials)
            mesh.materials.append(material(tile))
        poly.material_index=slot_for[tile]
        used_tiles.add(tile)
        for i, p in zip(poly.loop_indices, coords):
            uv.data[i].uv = (max(0,min(1,p.x-u)),max(0,min(1,p.y-v)))
    # Strip unused imported material slots so packed legacy images are not exported.
    for i in range(len(original)-1,-1,-1):
        mesh.materials.pop(index=i)

if triangles > MAX_TRIANGLES:
    raise RuntimeError(f"Geometry exceeds gameplay triangle budget: {triangles}")
if used_tiles != set(tiles):
    raise RuntimeError(f"Ambiguous UDIM mapping: used {sorted(used_tiles)}, expected {sorted(tiles)}")
out.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", export_animations=True)
data=out.read_bytes()
if len(data)>MAX_BYTES or data[:4]!=b"glTF":
    out.unlink(missing_ok=True)
    raise RuntimeError(f"Invalid or oversized export: {len(data)} bytes")
length, kind=struct.unpack_from("<II",data,12)
gltf=json.loads(data[20:20+length])
if kind!=0x4e4f534a or not gltf.get("skins") or not gltf.get("images") or not any("skin" in n for n in gltf.get("nodes",[])):
    out.unlink(missing_ok=True)
    raise RuntimeError("Export is missing skinning or textures")
print(f"Validated Friendly Neighborhood GLB: {len(data)} bytes, {triangles} triangles, {len(used_tiles)} texture tiles")
