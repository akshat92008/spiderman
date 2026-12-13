# December 13 uploaded assets

Source commit `4a0bd934c49edad7f73b0a23c910754f19e8b593`. Runtime files are selected exact Git blobs; large or archive-only sources remain in the source tree. Staged means available for loading, not verified animated gameplay.

- Street population: candidate citizens and officers must contain skinned geometry, have <=65,000 triangles and compatible walking and idle animation. Rejected models are logged in `data-nyc-dec13-npc-report`.
- New police cruiser and ambulance enter the vehicle pool if geometry is within budget.
- Iron Spider can replace the existing suit only when a full-body donor maps successfully; original suit remains fallback.
- Iron Man, Punisher and Abomination are staged candidates, not new playable heroes or story bosses. Their clips, combat integration and visual testing are still required.
- Renderpeople sources and other restricted/unknown-rights downloads are NOT cleared for public redistribution. Review asset licenses before distributing this fan project. No Renderpeople source is staged by this pass. The large LFS Brand New Day file, ZIP-only source packs, and oversized FBX/UDIM packs require separate conversion or hydration. Existing uploads remain unchanged.

## Follow-up
Brand New Day and Official Spider-Man are selectable, with full-body rig checks and original hero fallback. Brand New Day build hydration validates the exact LFS object's SHA-256. The additional Low Crawl FBX is streamed and preferred only after successful full-body retargeting. Native embedded clips are selected by explicit movement names and preserved against generic clip replacements. Visual acceptance remains unverified.

## Native animation and armor pass
- Iron Spider GLB: 32 source animation entries, 31 positive-duration entries; native attack, walk, idle, dash, hit and web-bone skill tracks. Camera tracks excluded from playback. Skill03-01 and Skill03-02 activate the source web bones and are bound to web shot/pull gestures; skill05 is a finisher candidate. Native clips are preserved on the original rig. Non-native traversal remains retargeted.
- Iron Man source inspection: the two GLBs have no skeleton/animations (140226 and 142622 triangles); the native FBX contains CameraAction and casco_arriba; Fortnite FBX contains idle and transformation clips. No authored flight animation was found in those files. Mark VII and static Hulkbuster use a geometry-distance-gated, all-mesh skin transfer to the shared humanoid rig and retain original materials. Experimental Mark VII uses existing Hulkbuster controls and statistics, not a separate hero progression system.
- Punisher and Abomination are optional repeatable street encounters using marksman/brute gameplay. Punisher uses the indexed UE skeleton aliases; Abomination has an explicit numbered-bone mapping inferred from the skeleton hierarchy. A failed animation gate retains the existing enemy fallback. They are not full campaign boss/hero expansions.
- Open /asset-lab/heavy-heroes to inspect the models and native clips independently of combat. Live acceptance is still required.
