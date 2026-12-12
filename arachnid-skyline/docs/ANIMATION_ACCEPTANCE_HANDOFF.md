# Animation acceptance handoff

This branch consolidates the independent Spider-Man motion integration, native Brand New Day Hulk, and shared animation polish. It is not a claim of visual release acceptance. Do not replace other agents' branches wholesale.

## Verified evidence

- Brand New Day: actual archive, five skinned meshes, five diffuse materials, 19 native clips; 15,252 stored triangles.
- 14 existing animation donor assets staged; 13 distinct donors exercised across 11 target rigs. Initial finite-matrix test passed 37/37 pairings. A stricter nonzero-motion test exposed three civilian GLB reconstruction discrepancies; node-name sanitization was corrected and the final regression run must be reviewed.
- 111 tests and TypeScript passed on the earlier 9857bc9 revision.
- Browser run 49017862826 rendered 13 native Hulk clip previews and actual Spider-Man idle/walk/run/jump states. It recorded no console/page issues in the captured samples. The swing attempt did not latch and no planted-foot lock was observed; the test does not prove swing, sprint or foot-contact acceptance.
- Final supplemental Hulk extraction and retarget validation: run 49018206411.
- Original uploaded Spider-Man FBX/UAL2 donors require installing the previously provided local bundle; not present as public GitHub binaries.
- Both available Hulkbuster FBXs are static: no bones or native animation stacks. Optional native GLB path models/characters/hulkbuster-animated/source/Hulkbuster.glb is supported; the new animated model itself is missing.
- Named Hulk grab motion may be loaded in the motion catalog but grab/hold/release gameplay is not implemented by this branch. Gangster cover pose is not a complete cover system; no verified reload animation was located. Vulture wing flight, distinct transformations, complete swing/parkour sequences and visual quality still require inspection.

## Acceptance gate

No obvious sliding, stiff poses, T-poses or abrupt transitions during normal gameplay. This gate remains OPEN until real clips are installed, active swing and foot contacts are observed, all actors are visually reviewed, and a normal gameplay run validates each required state. Do not equate the successful automated check with this gate. Browser screenshots are captured on the isolated branch, not a production deployment.
