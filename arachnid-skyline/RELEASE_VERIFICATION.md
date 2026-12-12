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

## Hardware recording and full voice coverage
Append `?benchmark=1` (or `&benchmark=1`) to the game URL. In Free Swing, press F8 to begin recording after the city loads. Traverse for 10 minutes, press F8 to stop, then export JSON. Repeat with `quality=high`. Report measured average FPS, per-window p95, worst frame, long-frame counts and streaming holds. Do not equate headless software-renderer diagnostics with a Mac GPU benchmark.

Run `bun scripts/dialogue-catalog.ts --export` for the exact recording script, filenames and coverage. The fully voiced release gate is `bun scripts/dialogue-catalog.ts --require-all`.

## Campaign and audio acceptance
- In Chapter 4 Dockyard Siege and Chapter 6 Latverian Advance, clear each wave, move back to the terminal and remain within 10 m until synchronization finishes. Verify leaving the terminal does not complete the wave or award progression.
- Pause → Audio: verify master, music, effects, ambience and dialogue each change only their intended channel, with preferences restored after reload. Local device speech is optional and is not recorded voice acting.

## Side-story acceptance
Free Swing → city mission selector: Ghost in the Circuit, Aftershock and Cold Blood each have three linked missions. Later parts are locked until the preceding part is completed. All nine use the same collision-checked activity machinery as the twelve challenges. Verify briefing, player response, resolution dialogue, portrait display, cancellation, repeat rewards and saved unlocks after reload. Shocker and Lizard are radio antagonists in these arcs, not new playable boss encounters. Yuri and MJ still use illustrated placeholders until matching portrait assets are supplied.

## Combat presentation and side-story mechanics
Verify Spider-Man's melee crescents, web/electric gadget trails, Hulkbuster's repulsors, Vulture's wing attacks and feather streaks, Rhino's dusty armor impact, Venom's dark violet tendril effects, Hulk's radius-matched gamma shockwaves and Doom's emerald arcane volleys. Boss impact VFX use actual simulation radius; warning telegraphs remain separate. Particle pools are bounded and reduced-motion disables dust; no new dynamic combat lights or bloom. Browser captures the Hulk attack event, but visual acceptance requires screenshot inspection and hardware playtesting.
Story caches require holding X to scan. Story rescues require an actual walkable escort path and proximity. Story finales require terminal synchronization between waves. Ordinary medal challenges retain their original mechanics. Existing Shocker/Lizard appearances remain radio encounters, not new 3D bosses.

## Authored VFX test scene
Run `bun scripts/verify-vfx-artwork.mjs` after installing Playwright Chromium. It loads the exact production texture atlas and shader in an isolated scene and captures two frames for nine attacks, asserting visible changed pixels and animation. The test does not establish artistic quality or hardware FPS. The full gameplay browser check separately requires the loaded atlas to emit a real boss attack. Original transparent Kenney sprites and license are under `public/vfx/kenney/`; the sequences are assembled from individual supplied sprites, not bespoke artist-rendered frame-by-frame effects.

## Level 4 combat acceptance (candidate)
- Timing: normal strikes have distinct simulation contact windows, finishers reserve focus and damage exactly once on contact; movement/camera framing is constrained during takedown; reduced-motion removes camera shake.
- Enemy coordination: role-limited simultaneous attackers, orbiting when a slot is unavailable, lateral repositioning when a ranged attack is occluded, directional shields. This is not full navigation-mesh cover AI.
- Environment: ground slams and knockback respect building collisions; thrown props use nearest swept impact and respawn at their original anchor; actual vertical wall pins; bounded wall/ground scorch decals and asset-based debris/muzzle feedback.
- Visuals: shared open web wrap geometry, lower hit-flash brightness, timed sprite artwork for attack effects, short-lived impact marks.
- Gate: run all regression tests, isolated artwork WebGL and full real-model gameplay WebGL; visually review character animations, finishers, all five fights, combat readability and hardware FPS. Bespoke actor-specific cinematic motion capture and artist-rendered flipbooks are not implied by this implementation. No 100% visual acceptance without a human playthrough.
