# Consolidated branch decisions

The four legacy branches are included as merge parents. Their original commits and branches remain accessible.

- NYC street polish: retain existing road/canopy/shoreline and traffic routing, NPC animation, street furniture and lighting; current collision-critical streaming prioritizes travel direction, and current runtime signal/crossing implementation replaces the older alternative. Incorporate raw-frame timing summarizer and 100 ms stall count.
- Visual city overhaul: retain the current facade renderer (roof trim, escapes, coverage caps), terrain-aware urban infill with neighbor clearance, skyline and weather, and static title/intro. The source branch's older facade renderer and standalone traffic loop are superseded, not run alongside current implementations. The existing urban infill implementation matches the source branch.
- NYC expansion: retain existing geographically streamed map, rather than an overlapping north-strip legacy expansion. The old exact-source preparation scripts are available for manual asset recovery; they require local source binaries and do not execute automatically. Existing suit pipeline supersedes the earlier alternative skin-transfer loader. The historical city/suit docs describe the legacy approach, not current runtime requirements.
- Campaign asset foundation: retain the newer 30-operation campaign, seven bosses, interior transitions, checkpoint and actor systems; legacy fixed 81-building collision data is not the default geographic map. Existing supplied city/vehicle files are retained, and grand tourer and limousine are added to traffic templates. A standalone literal-asset and GLB validation script is retained for manual audit; legacy browser assumptions are superseded by current CI.

The concurrent boss FX compatibility fix and tests are preserved. Branch ancestry alone is not a hardware or visual acceptance test. Source assets can still require acquisition or conversion.
