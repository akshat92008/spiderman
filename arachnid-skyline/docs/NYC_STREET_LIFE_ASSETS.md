# NYC street-life asset sourcing and integration

The geographic map already supplies streets and building footprints. Preserve that layout and use these assets to enrich it; do not replace it with a stylized city kit. The new runtime has local signal geometry, benches, bins, hydrants, awnings, moving traffic and animated pedestrian pools using existing models.

## Vetted external source shortlist (not downloaded in this change)

| Source | License stated by source | Intended use |
|---|---|---|
| [Poly Haven Fire Hydrant](https://polyhaven.com/a/fire_hydrant) | CC0 | Near-camera street furniture upgrade |
| [Poly Haven Metal Trash Can](https://polyhaven.com/a/metal_trash_can) | CC0 | Sidewalk clutter |
| [Poly Haven Modular Street Seating](https://polyhaven.com/a/modular_street_seating) | CC0 | Park seating and plazas |
| [Poly Haven Urban Street 01](https://polyhaven.com/a/urban_street_01) | CC0 | Reference/lighting environment; not a city backdrop |
| [Kenney City Kit (Roads)](https://kenney.nl/assets/city-kit-roads) | CC0 | Road signs and traffic light props; far-distance fallback only |
| [Kenney Car Kit](https://kenney.nl/assets/car-kit) | CC0 | Far-distance vehicle stand-ins; do not replace current detailed cars |
| [Quaternius Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html) and [Library 2](https://quaternius.com/packs/universalanimationlibrary2.html) | CC0 | Native walk/run/idle and climb reference, retargeted offline to each rig |
| [High Street Evening Traffic](https://freesound.org/people/webaudio360/sounds/812105/) | CC0 | Traffic bed |
| [Raining In the City Ambience](https://freesound.org/people/RyanKingArt/sounds/607228/) | CC0 | Rain weather ambience |
| [Brooklyn night rooftop ambience](https://freesound.org/people/SpliceSound/sounds/369891/?page=1) | CC0 shown on source | Rooftop and night ambience |

## Import acceptance criteria

- Download only selected original files, keep source and license information alongside them. No hotlinking from live game.
- Import near-camera props as optimized glTF/GLB; target 1k textures, atlas/reuse material and geometry, preserve the existing instanced fallback. Verify model scale, orientation, bounds, and textures before replacing any instances.
- Retarget each animation using bind-pose correction, not just bone-name substitution; ensure native skeleton compatibility, in-place locomotion, and left/right foot contact. Wall crawling specifically needs surface-aligned hand/foot placement and separate cling, traverse, corner, ledge and dismount states; no generic climb asset is guaranteed to meet that requirement.
- Convert audio to seamless Ogg or MP3, normalize modest levels, fade by height/weather and ensure pause and mute behavior works. Verify downloads' licensing at source before use.
- Avoid importing giant 4K/8K packs. Original assets remain in use until optimized alternatives are measured and tested.

External asset downloads and browser visual verification are pending because the current execution environment has no GitHub/CDN network access. These third-party asset licenses do not grant rights to Marvel characters or branded models.
