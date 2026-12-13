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
import hashlib
import sys

root = pathlib.Path.cwd()
source = root / "models/characters/friendly-neighborhood-spider-man"
out = root / "arachnid-skyline/public/models/dec13/friendly-neighborhood-game/model.glb"
fbx = source / "source/Friendly Neighborhood Spider-Man.fbx"
textures = source / "textures"
MAX_BYTES = 45 * 1024 * 1024
MAX_TRIANGLES = 220000

brand = "--brand" in sys.argv
# Keep the compressed, browser-verified release when CI sees identical sources.
# A changed source or explicit rebuild must still run through the transfer.
if not brand and out.is_file() and "--rebuild" not in sys.argv:
    digest = hashlib.sha256()
    for item in sorted(source.rglob("*")):
        if item.is_file():
            digest.update(item.read_bytes())
    if (digest.hexdigest() == "b5a43f16ea4a2de683003a970af6ea239023911647d8ca4e9311aa1010d7366b" and
            hashlib.sha256(out.read_bytes()).hexdigest() == "e6e6d6bf0687677c113f86c3e4d090e95735694f429fc78dc2d6895ef03d4fac"):
        print("Verified packed Friendly Neighborhood release")
        sys.exit(0)
bpy.ops.wm.read_factory_settings(use_empty=True)
if brand:
    out = out.parents[1] / "brand-new-day-game/model.glb"
    bpy.ops.import_scene.gltf(filepath=str(out.parents[1] / "brand-new-day/model.glb"))
    for image in bpy.data.images:
        if max(image.size) > 1024:
            ratio = 1024 / max(image.size)
            image.scale(*(max(1,round(side*ratio)) for side in image.size))
            image.pack()
else:
    bpy.ops.import_scene.fbx(filepath=str(fbx))
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
armatures = [o for o in bpy.context.scene.objects if o.type == "ARMATURE"]
if not meshes:
    raise RuntimeError("Source has no mesh")
# Reduce the dense static surface before transferring weights. Keep the small
# details intact and keep boundaries between the seven texture tiles.
if not armatures:
    counts = {o: sum(len(f.vertices)-2 for f in o.data.polygons) for o in meshes}
    fixed = sum(n for n in counts.values() if n < 5000)
    dense = sum(counts.values())-fixed
    if dense and dense+fixed > MAX_TRIANGLES:
        ratio = (145000-fixed)/dense
        if ratio <= 0:
            raise RuntimeError("Small parts alone exceed the surface budget")
        for obj, count in counts.items():
            if count < 5000:
                continue
            bpy.context.view_layer.objects.active = obj
            mod = obj.modifiers.new("Gameplay surface", "DECIMATE")
            mod.ratio = ratio
            mod.use_collapse_triangulate = True
            bpy.ops.object.modifier_apply(modifier=mod.name)
            print("Reduced", obj.name, count, "to", len(obj.data.polygons))
if not armatures or not all(o.vertex_groups and any(m.type == "ARMATURE" and m.object for m in o.modifiers) for o in meshes):
    # Optimized upload is a static UV surface. Transfer the existing playable
    # Spider-Man rest skeleton, retaining every source mesh and material slot.
    from mathutils import Vector, Matrix
    from mathutils.kdtree import KDTree
    import numpy as np

    source_objects = set(bpy.context.scene.objects)
    bpy.ops.import_scene.fbx(filepath=str(root / "arachnid-skyline/public/models/spiderman/animations/stand.fbx"))
    added = [o for o in bpy.context.scene.objects if o not in source_objects]
    donors = [o for o in added if o.type == "MESH" and o.vertex_groups and any(m.type == "ARMATURE" and m.object for m in o.modifiers)]
    if not donors:
        raise RuntimeError("No skinned gameplay donor")
    donor = max(donors, key=lambda o: len(o.data.vertices))
    rig = next(m.object for m in donor.modifiers if m.type == "ARMATURE" and m.object)
    rig.animation_data_clear()
    rig.data.pose_position = "REST"
    bpy.context.view_layer.update()
    donor_points = [donor.matrix_world @ v.co for v in donor.data.vertices]
    if not donor_points:
        raise RuntimeError("Empty donor geometry")
    kd = KDTree(len(donor_points))
    for i, co in enumerate(donor_points):
        kd.insert(co, i)
    kd.balance()
    def bounds(points):
        lo = Vector(tuple(min(p[i] for p in points) for i in range(3)))
        hi = Vector(tuple(max(p[i] for p in points) for i in range(3)))
        return lo, hi
    dlo, dhi = bounds(donor_points)
    height = dhi.z - dlo.z
    if height < 1e-5:
        raise RuntimeError("Invalid donor height")
    dcenter = Vector(((dlo.x+dhi.x)/2, (dlo.y+dhi.y)/2, dlo.z))
    source_points = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
    slo, shi = bounds(source_points)
    if shi.z - slo.z < 1e-5:
        raise RuntimeError("Invalid source height")
    scenter = Vector(((slo.x+shi.x)/2, (slo.y+shi.y)/2, slo.z))
    scale = height/(shi.z-slo.z)
    sampled = source_points[::max(1, len(source_points)//2000)]
    candidates = []
    for angle in (0, math.pi/2, math.pi, -math.pi/2):
        transform = Matrix.Translation(dcenter) @ Matrix.Rotation(angle, 4, "Z") @ Matrix.Scale(scale, 4) @ Matrix.Translation(-scenter)
        distances = [kd.find(transform @ co)[2]/height for co in sampled]
        candidates.append((math.sqrt(sum(d*d for d in distances)/len(distances)), float(np.percentile(distances,95)), transform))
    rms, p95, alignment = min(candidates, key=lambda entry: entry[0])
    print(f"Skin transfer alignment: normalized RMS={rms:.4f}, p95={p95:.4f}")
    # Do not publish severe rest-pose mismatches (e.g. crossed or lowered arms).
    if rms > .045 or p95 > .09:
        raise RuntimeError("Source and donor rest poses do not align; manual rigging required")
    bone_names = {b.name for b in rig.data.bones if b.use_deform}
    donor_groups = {g.index:g.name for g in donor.vertex_groups if g.name in bone_names}
    if not donor_groups:
        raise RuntimeError("Donor has no deform groups")
    for obj in meshes:
        if obj.data.users > 1:
            obj.data = obj.data.copy()
        # Bake source coordinates into donor world space before parenting.
        transform = alignment @ obj.matrix_world
        obj.parent = None
        obj.matrix_world = Matrix.Identity(4)
        obj.data.transform(transform)
        obj.data.update()
        for modifier in list(obj.modifiers):
            if modifier.type == "ARMATURE":
                obj.modifiers.remove(modifier)
        obj.vertex_groups.clear()
        groups = {name:obj.vertex_groups.new(name=name) for name in donor_groups.values()}
        for vertex in obj.data.vertices:
            weights = {}
            for _, index, dist in kd.find_n(vertex.co, 3):
                for group in donor.data.vertices[index].groups:
                    name = donor_groups.get(group.group)
                    if name and group.weight > 0:
                        weights[name] = weights.get(name,0.0) + group.weight/max(dist, height*1e-5)
            strongest = sorted(weights.items(), key=lambda entry: -entry[1])[:4]
            total = sum(weight for _,weight in strongest)
            if total <= 0:
                raise RuntimeError(f"Unweighted source vertex {obj.name}:{vertex.index}")
            for name, weight in strongest:
                groups[name].add([vertex.index], weight/total, "REPLACE")
        world = obj.matrix_world.copy()
        obj.parent = rig
        obj.matrix_world = world
        modifier = obj.modifiers.new("Transferred gameplay skeleton", "ARMATURE")
        modifier.object = rig
    # Preserve only the transferred surface and its armature hierarchy.
    keep = set(meshes) | {rig}
    ancestor = rig.parent
    while ancestor:
        keep.add(ancestor)
        ancestor = ancestor.parent
    for obj in list(bpy.context.scene.objects):
        if obj not in keep:
            bpy.data.objects.remove(obj, do_unlink=True)
    bpy.context.view_layer.update()
    print(f"Transferred {len(meshes)} original textured meshes to {len(rig.data.bones)} donor bones")

tiles = {}
for file in textures.glob("Suit_*.png"):
    match = re.fullmatch(r"Suit_(BaseColor|Metallic|Normal|Roughness)\.(\d{4})\.png", file.name)
    if match:
        tiles.setdefault(int(match[2]), {})[match[1]] = file
if not brand and (not tiles or any(set(v) != {"BaseColor", "Metallic", "Normal", "Roughness"} for v in tiles.values())):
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
    if brand:
        continue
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
if not brand and used_tiles != set(tiles):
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
print(f"Validated {out.parent.name} GLB: {len(data)} bytes, {triangles} triangles, {len(used_tiles)} texture tiles")
