"""Extract the exact user-supplied Brand New Day archive, preserving native FBX and textures.
No Blender, network or third-party Python dependencies. Safe to run repeatedly."""
import hashlib
import json
import pathlib
import shutil
import sys
import zipfile

app = pathlib.Path(__file__).resolve().parents[1]
root = app.parent
source = root / "models/characters/hulk-brand-new-day/source/Hulk (Brand New Day).zip"
dest = app / "public/models/hulk/brand-new-day"
expected = {
    "Hulk (Brand New Day).fbx": 8679148,
    "hero_hulk01_S09_01.png": 282729,
    "hero_hulk01_S09_01_sp.png": 61892,
    "hero_hulk01_S09_02.png": 268919,
    "hero_hulk01_S09_02_sp.png": 64276,
    "hero_hulk01_S09_03.png": 352760,
    "hero_hulk01_S09_03_sp.png": 58321,
    "hero_hulk01_S09_04.png": 265964,
    "hero_hulk01_S09_04_sp.png": 67824,
    "kingpin_wp03.png": 122702,
}
if not source.is_file():
    print("[heavy heroes] Brand New Day source archive not present; preserve existing runtime Hulk")
    sys.exit(0)
dest.mkdir(parents=True, exist_ok=True)
assets = []
with zipfile.ZipFile(source) as archive:
    for name, size in expected.items():
        info = archive.getinfo(name)
        if info.file_size != size:
            raise ValueError("Unexpected source member size: " + name)
        data = archive.read(info)
        if name.endswith(".fbx") and not data.startswith(b"Kaydara FBX Binary"):
            raise ValueError("Unexpected FBX format")
        if name.endswith(".png") and not data.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("Unexpected PNG format: " + name)
        target = dest / ("hulk.fbx" if name.endswith(".fbx") else name)
        temporary = target.with_suffix(target.suffix + ".tmp")
        temporary.write_bytes(data)
        temporary.replace(target)
        assets.append({"file": target.name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()})
manifest = {"schema": 1, "installed": True, "source": str(source.relative_to(root)), "files": assets}
(dest / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
print("[heavy heroes] Brand New Day Hulk: 10 exact source files verified and staged")
