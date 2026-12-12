# Final content scope — release gate

Frozen target: 6 chapters, 30 campaign operations, 7 major bosses, 18 narrative side missions, 20 replayable challenges, 3 playable heroes, 5–8 suits and 8–10 hours of measured gameplay.

This change adds six campaign operations using existing recon/combat/intercept/rescue mechanics and eight replayable activities. Counts are catalog counts, not playtest evidence. Existing operation IDs and side records remain stable; legacy Doom checkpoints migrate to the new terminal operation index. The new dialogue needs recorded audio and browser QA.

Remaining gates: implement and verify Shocker and Lizard as distinct encounters (including assets, animation, AI, UI and progression); validate the 18 separate narrative side objectives and their story-arc unlocks in gameplay; replace investigation placeholders with authored interiors and integrate the actual Shocker/Lizard boss conclusions; deliver real stealth, moving vehicle pursuits, interior investigations and environmental puzzles rather than renaming existing operations; complete post-campaign encounter flow; measure real playthrough duration; validate saves, controls, visuals, performance and ending in the deployed build. No AAA or 100% claim until gates pass.

Narrative implementation: 18 separately counted one-time objectives across six linked arcs, using the existing city activity simulation. The Shocker/Lizard arcs lead to investigations rather than completed boss encounters. No recorded narrative audio or bespoke interiors are claimed.

Side boss gameplay prototype: Shocker and Lizard now conclude their three-mission story arcs in free swing. Each has separate attack patterns, phase transitions, counter windows, rewards, and abandonment/retry handling. Shocker has a gauntlet shield and grounded resonance attacks; Lizard has limited phase-two regeneration. Both use explicitly provisional procedural character geometry because dedicated verified boss rigs were not found. Real models, animation sets, recorded dialogue, playable sewer interior, actual antidote animation, and visual/gameplay acceptance remain open.

Distinct objective mechanics: chapter 1's supply-line operation is a three-sentry infiltration with moving guards, directional detection, line-of-sight cover, rear-only silent takedowns, and a reset on alarm. Chapter 3's armor lockdown is a three-terminal environmental circuit puzzle with labeled world props, an authored clue, wrong-order reset, and a correct-order requirement. The frozen 30-operation count is preserved. These mechanics require browser QA and final visual polish.

Moving pursuit: chapter 2's new operation is now a road-network chase using the supplied sport sedan GLB, safe lane geometry, independently moving target, timed web restraints, a stopped-vehicle capture gate, retries and ambient traffic spacing. The 30-operation total is unchanged. Browser validation and tuning of traffic interactions remain required.
