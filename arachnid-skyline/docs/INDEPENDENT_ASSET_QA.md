# Independent asset and animation QA

This branch is intentionally additive. It does not change the renderer, game engine, character rigs, campaign, gameplay, UI, assets, existing workflows, or other development branches.

## Run against any candidate
Copy the two audit scripts into the candidate worktree (or cherry-pick the two script commits). No npm dependencies are required.
```sh
node --test arachnid-skyline/scripts/audit-asset-readiness.test.mjs
node arachnid-skyline/scripts/audit-asset-readiness.mjs
node arachnid-skyline/scripts/audit-asset-readiness.mjs --include-source
```
Use `--strict` after resolving baseline missing references and malformed assets. The normal run reports findings without failing a release gate that another agent owns. Hydrate LFS before trusting any binary findings; the workflow intentionally does not hydrate LFS.

Output: `arachnid-skyline/asset-verification/asset-readiness.json`. The dedicated GitHub Actions job publishes this report.

## Ownership handoff (snapshot, not a lock)
- Phase 8 release integration (PR #17): campaign, bosses, core gameplay, city population, audio, presentation, browser release verification.
- Visual overhaul: `phase/visual-city-overhaul-dec13`: building architecture, street density, animation and startup screens.
- Stability (PR #18): overlapping city, traversal, saves and combat fixes; do not blindly merge on top of the integrated candidate.
- This QA branch owns only new files named `audit-asset-readiness*`, this document and `independent-asset-readiness.yml`.

## Acceptance limits
- glTF metadata identifies clip names, target-node counts, approximate durations (when accessor maxima are present), declared triangles, bones and missing external dependencies.
- FBX metadata identifies stack and limb-node names and mesh declarations; it does not decode all vertex weights, timing curves or actual pose deformation.
- Runtime path audit recognizes literal references, not all generated paths; generated Empire State asset is a warning.
- Texture dimensions are currently checked for PNG only. Asset sizes are disk size, not measured GPU memory.
- Asset presence, metadata correctness and a successful audit are not proof of visual quality, valid retargeting, correct texture appearance or playable content.
- Use the existing Phase 8 browser harness and human/device tests for rendering, performance, collision and campaign signoff.

## Integration priorities for the owning agents
1. Verify the 17 Spider-Man FBX sources and 46 imported Quaternius glTF clips, including actual bone mapping and bind-pose alignment.
2. Use the existing pro-magic and rifle source packs only after per-clip skeleton and motion inspection; avoid bulk importing the entire library into startup.
3. Add the six remaining source car models through the traffic owner's loader, with LOD and frame-time checks.
4. Compare PR #18 traversal/stability behavior to Phase 8 before selectively porting any missing regression fixes. Avoid whole-file replacement.

## Enhanced QA results (baseline main, Dec 13)
[Run 49012497648](https://github.com/akshat92008/spiderman/actions/runs/49012497648): 8/8 tests, 216 runtime assets, 88 model files, 134 literal paths, zero detected errors, four warnings.
- 90 skeleton comparisons: 85 pass core bone-name checks, five need mapping review. This does not verify bind-pose axes, weights, or pose accuracy.
- 84 standalone textures total approximately 777 MiB when decoded as mipmapped RGBA8 simultaneously. This is a theoretical file-set estimate, not measured resident VRAM.
- Warnings: 2940×1912 AI Studio screenshot, sewer GLB >25 MiB, Hulkbuster FBX >25 MiB, generated Empire State GLB absent before hydration.
- Updated auditor also supports JPEG/WebP dimensions; copy all audit-asset*.mjs scripts together.

## Integration overlap — immutable snapshot
Phase 8: 77e6b1f81359efd15b605adf36e5c63fd940a6ea (28 commits ahead of main).
Visual overhaul: 0d45a3e890b1a0bacd5831d9586712ffa3a4bfe6 (7 ahead).
Stability: a016af72b7cb3f6f8b0006b2bd2ab36ad19abf13 (27 ahead).
All three were compared against main 9fc858b7d672fa56062a7cb075973c753724fa22.
17 paths have distinct changes on multiple branches, including six with different content on all three:
- GameEngine.ts
- characterRig.ts
- cityDetailKit.ts
- manhattanPreview.ts
- modelLoader.ts
- streetPopulation.ts

Phase 8 and visual overhaul also share divergent changes to TitleScreen, SpiderGameShell and architecturalMaterials. Phase 8 and stability share audio, cityData, combat, physics, physics tests and storage. Visual overhaul and stability both changed streetGraph and its tests. These are path-level divergences, not confirmed git merge conflicts.

Recommended handoff: treat Phase 8 as a candidate, not an approved final release; review visual/stability changes by function and retain each verified feature selectively. Do not replace entire files, force-push, or merge independently developed branches automatically. Run the candidate browser harness and regression tests after reconciliation.

The independent workflow now also checks each pinned candidate in a separate local CI checkout and publishes its own report. No candidate branch is modified. Candidate reports are static asset diagnostics, not runtime playtests.

## Polygon and duplicate audit
Run 49012765808 inventory: 10/10 parser tests, 70 models with stored triangle estimates, 21 over review thresholds, zero exact runtime SHA-256 duplicate groups. Original city 747395 triangles, Hulkbuster 579092, taxi/police 224968, brawler 192566, tactical rig and surface each 133194, quilted rig and surface each 98474, Venom 89528, Hulk 88081. Counts are not rendered instance counts. FBX estimates triangulate polygon index counts; concavity, actual triangulation and skinned transfer must be verified in production tools.
Source/runtime Git tree snapshot: 1459 selected media blobs, 152 duplicate blob groups, 145 spanning source and runtime, seven source-only, zero multiple-runtime groups. Do not delete source copies or rename assets just to remove repository duplication.
The five baseline skeleton reviews all involved the imported Quaternius library paired with original Spider-Man and four NPCs. Its actual DEF-hips, DEF-spine.001/002/003, DEF-upper_arm.L/R and finger conventions are now mapped in QA. This does not change the runtime retargeter or verify bind transforms. The fire captain has only 17 declared bones; inspect its mapping separately.
Candidate regression workflow now also runs independent TypeScript and simulation checks against pinned heads. Updated Phase 8 snapshot: 18450250808b2b2e5c6c47130d6c24676407d3e0. No changes to candidate branches.
