# Uploaded traversal animation integration

This branch is based on 16596b73772ac5b4b913100431d6d682cdfaec31. It does not merge or modify the visual/campaign/stability branches. It keeps the existing Spider-Man and alternate-suit meshes and materials.

## Source inventory (inspected from the six user uploads)

| Local donor | Source clip(s) | Approximate key-time span |
|---|---|---|
| web-swing.fbx | Mixamo-style swinging | 2.433s |
| swing-alternate.fbx | Mixamo-style swinging | 2.433s |
| run-to-roll.fbx | Run-to-roll | 2.433s |
| swing-to-land.fbx | Swing-to-land | 1.867s |
| low-crawl.fbx | Low crawl | 2.333s |
| ual2-standard.glb | Quaternius UAL2 Standard, 43 clips | varies |

All five FBX files contain rotation curves for the 15 required humanoid core joints. UAL2 is CC0 according to its included license; third-party fan asset redistribution rights are not established, so the binary donors are local-only by default.

## Installation

Extract the separately supplied spider-traversal-assets.zip into the repository root of this branch. It supplies the original five FBX donors, the original UAL2 GLB, the UAL2 license, and a checksum manifest with installed=true under arachnid-skyline/public/models/spiderman/user-traversal/. The checked-in manifest remains installed=false until the user installs assets. Do not commit the enabled manifest or redistribute unlicensed donors.

The loader streams each donor without replacing the original hero mesh. It snapshots rest rotations, canonicalizes bone names, converts source rest-relative rotations to target rest coordinates, rejects incomplete core mappings, and discards donor meshes. Translation tracks are deliberately excluded so gameplay physics remains authoritative. Each alternate suit uses the original source clip and its cached target rest pose rather than a second name-only retarget.

## Candidate gameplay wiring

- Swing A and B -> swing_left and swing_right, subject to handedness/loop review.
- Run-to-roll -> dodge; existing strafe fallback.
- Swing-to-land -> hard landing shortly after a swing; NinjaJump_Land or original landing fallback.
- Low crawl -> backup only if the established wall crawl is unavailable; keep existing wall contact IK.
- UAL2 ClimbUp_1m -> ledge vault; NinjaJump_Start -> jump; NinjaJump_Idle_Loop -> fall; NinjaJump_Land -> hard land; Slide_Loop -> slide; Hit_Knockback -> hit reaction; Melee_Hook -> third melee action.
- Slide_Start, Slide_Exit and Melee_Hook_Rec are registered for later state-machine transitions. The other UAL2 clips remain in the supplied pack but are not automatically assigned to unrelated gameplay states.

All existing clip fallbacks remain available. The current imported rotations are provisional, not visually approved; the two swing clips must be checked for actual hand selection, landing timing, low crawl contact, and each suit. This is not an assertion that the raw animations are seamless loops or that root vertical motion is preserved.

## Verification

The browser diagnostic attributes importedTraversalReady and importedTraversalRejected show each imported clip outcome; heroAnimation and heroAnimationClips show selection. Inspect these locally after the assets load. Typecheck and synthetic retarget tests are run by uploaded-traversal-ci.yml. No user binary has been pushed through the GitHub connection. Real-asset playback and visual acceptance need a local installation and actual rendering. The original donors are large; profile parsing and startup before enabling them in a production release.

The isolated branch also matches the one-line StudioIntro onComplete prop fix already present in main, because its pinned starting revision otherwise failed TypeScript.
