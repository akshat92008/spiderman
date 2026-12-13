# Motion review

[Initial pose check](initial-poses.png) · [Corrected poses](checked-poses.png) · [Manhattan gameplay](manhattan.png)

The two pose sheets use the game rig and mixer with controlled inputs in a separate scene. The first check was an intermediate development build. The Manhattan screenshot is from the production build at 854 × 480 with the software renderer at half render scale.

## Reading the sheets

The first seven rows show Advanced Scarlet, Iron Spider, Friendly Neighborhood, Brand New Day, Official Spider, Advanced Suit and Stealth Noir. Each row samples idle followed by the midpoint of each of the four light attacks. Compare the torso angle in columns two and three with the original Iron Spider in row two.

The last two rows show Mark VII and Hulkbuster during suit-up, launch, hover, forward flight and a repulsor action. The armor models share a humanoid donor. Their idle and transformation come from the supplied Iron Man animation file. Takeoff, hover, flight and cast use generated joint tracks when original motions are missing. Suit-up plays skeletal motion only. It does not assemble individual armor pieces.

## Retesting

1. From the app directory run `node scripts/prepare-assets.mjs`. If the source FBX files change, run `node scripts/pack-traversal.mjs` and commit the updated motion data with the source files.
2. Run `node --import tsx --test lib/game/*.test.ts lib/engine/*.test.ts` with tsx installed, then build and start the game.
3. Open `/?autostart=1&mode=freeswing&suit=friendly_neighborhood`. Switch through all suits with U. Check light strikes, interrupted combos, both swing hands, transitions to landings and running dodges. Watch for excessive torso roll or snapping between consecutive strikes.
4. Equip each armor while stationary. Move during suit-up to check interruption. Launch, hover, accelerate, fire and land. Check the inner edges of the gauntlets and the exhaust attachment during banking.

These are sampled poses. Manual inspection of continuous transitions and device frame timing is still needed. Mesh weight transfer is approximate, especially on the oversized armor. The original rigs remain separate and use a shared motion reference at runtime.

## Civilian and traversal checks

[Initial civilian poses](crowd-before.png) · [Revised civilian poses](crowd.png) · [Traversal poses](traverse.png)

The civilian rows show the police officer, two residents, fire captain, businessman, talking man and female officer. Columns show idle, two walk samples, two run samples and a social gesture. Front and side cameras show limb alignment. The front camera was reversed for the second sheet to match the corrected travel direction. The fire captain uses native locomotion. Other pedestrians use joint tracks baked at template load. The tests read the shipped GLB hierarchies and sample the generated cycles at 24 points.

The traversal rows follow the same suit order as the combat check. Columns show forward run, airborne jump, left and right swings, a web shot, a web pull, a running dodge, a landing and a side view of wall climbing. These controlled samples exercise the mixer and contact solver. They do not measure the entire swing, foot sliding through a full run or controller latency.

The street and rooftop captures use the production build with the software renderer. Reproduce the rooftop view with `/?autostart=1&mode=freeswing&view=roof&suit=friendly_neighborhood`. Compare frame timings on a hardware GPU after asset streaming settles.

[Street camera](street.png) · [Roof camera](roof.png)

The production captures use a headless browser at 854 × 480. External fonts were unavailable in this environment. The scenes were captured during streaming, so crowd and vehicle counts are not representative of a settled scene. These images are for visual inspection only.
