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
