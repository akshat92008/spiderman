# Offline vehicle LOD review handoff

The QA-only workflow uses glTF Transform + Meshoptimizer to generate new Draco-compressed static vehicle candidates. It does not add npm dependencies to the game, replace assets, or edit the active renderer / population loader.

First completed run: https://github.com/akshat92008/spiderman/actions/runs/49013358834
Artifact: https://github.com/akshat92008/spiderman/actions/runs/49013358834/artifacts/16632439686

- Ten static source vehicles processed; 20 valid review GLBs, zero rejected variants.
- Combined source triangles 955570; near variants 436253 (-54.3%), far variants 231213 (-75.8%).
- Combined source disk bytes 28153188; near 7023320, far 6027656. This includes six previously unused, larger source files and is not a measured runtime savings claim.
- All first-pass variants missed their requested triangle caps; do not label them as target-met.
- The combined police/taxi asset was skipped by the static-only gate; retain the existing original and use a specialized rig-aware pipeline. Do not destroy the named hierarchy used by loadVehicleTemplates.
- Second run adds a more aggressive distant LOD and explicit skin/animation/morph diagnostics.

## Integration contract
Review the actual candidate silhouettes and texture appearance before importing. The generated files retain named node hierarchy, scene roots, material assignments, embedded texture bytes, and local transforms within tolerance; mesh-local bounds must stay within 3.5% of original maximum extent. This does not prove visual identity. Use the report to choose only accepted levels and compare frame-time on physical hardware. Do not automatically overwrite originals or claim an FPS gain before running the population loader with LOD switching. The candidate assets are published as workflow artifacts rather than committed to the shared asset directory.

Run locally in a separate tooling directory with exact dependencies installed as specified in `.github/workflows/independent-vehicle-lod.yml`:
```sh
node qa-vehicle-lod.mjs /path/to/repository /path/to/review-output
```

The six source-only designs are boxy off-roader, electric fastback, executive sedan, grand tourer, hot hatchback and luxury limousine. The four existing static civilian designs are retro car, sport sedan, muscle coupe and luxury SUV. The population agent retains ownership of runtime selection and LOD transitions.

## Second completed generation run
https://github.com/akshat92008/spiderman/actions/runs/49013450873
Artifact: https://github.com/akshat92008/spiderman/actions/runs/49013450873/artifacts/16633820541

21 accepted variants, nine rejected aggressive distant variants due to changed mesh signatures. Only muscle_coupe-distant passed, at 21270 triangles. All near/far variants remain available. No variant met its requested triangle cap. The police/taxi asset has two skins and one animation, confirming the need for a separate rig-aware workflow. Do not integrate rejected candidates or weaken the validation gate to claim lower triangle counts.
