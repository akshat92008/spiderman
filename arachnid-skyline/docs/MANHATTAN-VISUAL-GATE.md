# Manhattan visual completion gate
The playable geographic extent is fixed. This checklist is a release gate, not a claim of AAA quality.
| Area | Existing work | Required acceptance evidence |
|---|---|---|
| Buildings | Surveyed footprints, scan-based façades, roof trim, rooftop units, fire escapes and storefronts | Street and rooftop frames with varied credible building architecture; no visibly floating buildings, repeated placeholder blocks or missing foundations |
| Streets | Road ribbons, continuous sidewalk bands, crossings, furniture and signals | Walk and swing through intersections; markings, sidewalks and props agree with navigable road geometry |
| Lighting | Weather-specific sky and outdoor reflections, PBR materials, contact shading and optional hardware shadows | Correct sunset/night/rain captures without shader errors; believable daylight shadows and reflections on target hardware |
| Population | Skinned walkers, threat reactions, connected vehicle routes and intersection yielding | Verify distinct animated pedestrians, safe crossing behavior, sufficient vehicle variety; profile on target hardware |
| Interiors | Supplied sewer asset and warehouse props | Playable, correctly lit and collision-tested warehouse, lab, sewer and hideout spaces; not satisfied by exterior props or asset-lab previews alone |
| Environment | Geographic vegetation, water, mapped plaza/pier/sport/sand surfaces | Visually inspect representative blocks, waterfront and park; verify transitions and environment details |
| Materials | Scan-based surface maps and procedural window/trim atlases | Review texel scale, roughness, normals, reflection and close-range consistency |
## Capture
The city capture script records four street/weather/district frames and one surveyed rooftop free-roam frame. It records diagnostics and fails if the rooftop is not reached. Headless software captures are visual evidence, not Mac hardware performance measurements. Do not mark the gate complete without reviewing the images and completing the target-device traversal and interior playtests.
