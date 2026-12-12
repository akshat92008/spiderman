# City asset integration

- Default: exact supplied Untitled.glb, checked byte-for-byte against the source during preparation.
- Optional optimized version: append ?city=optimized to the game URL (combine with existing query parameters using &).
- Northern expansion: actual geometry selected from supplied modular FBX; placement uses a bounded northern strip, adds collision boxes and rooftop zip points, preserves original mission coordinates.
- Distant skyline: largest OBJ extracted from the supplied Manhattan ZIP and mapped with supplied tex.jpg; visual-only north of the playable boundary.
- Empire State Building: existing LFS hydration and placement retained.
- Missing FBX external textures are remapped to available local city textures when recognizable, otherwise a neutral placeholder; the original external texture files are not present in the repo.
- Expansion preparation runs for dev and production builds. Browser CI requires both expansion assets to mount and saves a screenshot and diagnostics.
- The placement is a first pass: check for visual overlap, source FBX axes, texture fidelity, skyline scale, traversal and hardware performance in browser before merging. The existing optimized collision data is preserved and should be compared with the original GLB.
