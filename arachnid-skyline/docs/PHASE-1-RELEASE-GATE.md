# Phase 1 city release gate (scope frozen)

This is a **polished browser-game map milestone**, not a claim of parity with a large-studio AAA production. Do not extend the scope to new districts, props, NPC systems or missions before these checks are completed.

## Required automated checks
- TypeScript, physics/combat tests, production build and full 3,237-index-tile dataset verification pass.
- Actual Chromium WebGL screenshots of Manhattan, traversal, night, rain, campaign, landmark, Hulk encounter, and suit mounting pass.
- No collision or camera regression in the existing browser assertions.
- First-interactive timing and streaming/frame-pacing evidence saved in diagnostics.json.

## Required hardware acceptance (on the target M3 MacBook Air, 8 GB)
Use the actual preview build in hardware-accelerated Chrome, plugged in, close heavy tabs, default quality, same viewport for all runs. Test three fresh navigations and at least 60 seconds of mixed street running, swinging and rooftop traversal; include a tile boundary and weather change. Record cold/warm load separately. Capture screenshots from each weather and a short gameplay recording.

Targets (not verified by software-rendered CI):
- Cold first interactive <= 10 seconds on a suitable connection; warm <= 5 seconds.
- Median gameplay FPS >= 50; p95 frame interval <= 33 ms.
- No repeated >100 ms stalls in steady traversal, no collision freeze on loaded streets.
- No blank nearby buildings, overlapping landmarks, missing textures, or giant glowing objective markers.
- Manual visual approval of sunset/night/rain screenshots by the owner.

Use browser devtools console:
```js
JSON.parse(document.documentElement.dataset.skylinePerformance || '{}')
JSON.parse(document.documentElement.dataset.nycStreaming || '{}')
document.documentElement.dataset.nycFirstInteractiveMs
```

These are rolling samples, not an end-to-end benchmark. The automated browser uses SwiftShader and does not certify hardware FPS or artistic quality. Fix blockers; once the gate passes, merge the reviewed branch and move to the next phase rather than adding decorative systems indefinitely.
