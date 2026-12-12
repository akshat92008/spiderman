# Release candidate verification

## Automated gates
- `bun x tsc --noEmit`
- `bun test lib/game/physics.test.ts lib/game/combat.test.ts`
- `REQUIRE_FULL_MANHATTAN=1 bun run build`
- `bun scripts/verify-manhattan-data.ts`
- `node scripts/verify-assets-browser.mjs` against the running standalone build

The browser artifact contains actual in-game screenshots and diagnostics, including city rendering metrics, weather samples, wardrobe mounts, activity selection, and seeded final-encounter resume. SwiftShader CI measurements are smoke-test diagnostics only, not representative hardware FPS.

## Physical-device acceptance checklist
1. Launch production build on the MacBook Air M3 in performance mode. Record browser version, screen resolution, render scale, and whether plugged in.
2. Test ten minutes of continuous traversal through several tile boundaries; collect frame-time and GPU memory observations. Repeat in high graphics mode. Record crashes, stalls, missing tiles, or camera clipping.
3. Start a clean campaign. Complete every operation, original story crime, and all five bosses without developer shortcuts; record actual chapter clear times, deaths, and progression blockers.
4. Reload during operations and after Hulk is defeated. Verify Continue Campaign returns to the correct checkpoint, suit and upgrades.
5. Complete side activities, reload and verify medals and records; replay a challenge and check rewards.
6. Verify every supplied suit and every boss model, animation and soundtrack visually and audibly.

Do not report a ten-hour campaign, sustained target FPS, or AAA-quality visual acceptance without physical-device and human playthrough evidence.
Recorded voice manifest remains empty until original licensed recordings are supplied. Run `REQUIRE_RECORDED_DIALOGUE=1 node scripts/verify-dialogue-assets.mjs` before a fully voiced release.
