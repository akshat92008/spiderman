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

## Closeout — 2026-12-13
- Scope closed for this development pass; no claim of AAA or commercial readiness.
- Baseline `504b259`: TypeScript, physics/combat/architecture/infill/intersection/interior/road-index tests and production build passed in [run 49018683761](https://github.com/akshat92008/spiderman/actions/runs/49018683761). Full browser results were pending at closeout.
- Last confirmed full WebGL verification at closeout: `edbf5bd`, [run 49016527625](https://github.com/akshat92008/spiderman/actions/runs/49016527625), with four weather/street images. Those images are NOT evidence of later commits.
- Since then: six architectural façade treatments, masonry party walls, corrected crossings, additional vehicle templates, outdoor reflections, footprint skyline geometry, rain, spatial indexes and four interior free-roam prototypes.
- Interior prototypes are separate entry points, not campaign missions; the sewer uses a generated room rather than an assembled source sewer kit. No verified interior walk-through or hardware benchmark is asserted.
- Use `/?autostart=1&mode=freeswing` for the city, `&view=roof` for the rooftop tour, `&quality=low` for lower hardware cost, and `&interior=warehouse|laboratory|sewer|hideout` (one value at a time) for interior prototypes.
- CI uploads city and interior evidence separately before the full gameplay suite; failures remain failures and partial artifacts are not a pass.
- Acceptance still blocked on art direction/model quality, actual rendered review of the latest code, campaign-integrated interiors, NPC animation/traffic fidelity and target-device sustained FPS. Existing map extent unchanged.
