# Manhattan street rendering check

[Before](intersection-before.png) · [After](intersection-after.png)

The street population keeps simulating outside the camera. Only the character model, vehicle mesh and contact shadow change visibility. A car under direct interaction keeps its full model in view. Distant vehicles use one mesh per car, shared geometry per template, and the existing traffic light system. The distant silhouettes approximate the originals, so the transition can still be visible.

## Reproduction

Run the production build with the supplied models and Manhattan tiles. Use a 720 × 405 viewport at device scale 1 and open `/?autostart=1&mode=freeswing&suit=friendly_neighborhood&view=street`. Keep the initial camera still. Wait for the suit and street assets to load, 25 resident tiles, zero pending tiles and at least 30 rendered frames. Check that the same render scale and population are active for both captures.

The following console snippet reads the same counters on either version. The first window can include frames from before the assets finished loading. Compare the medians of the next three windows. On faster hardware wait for a new performance sample as well as four more frames.

```js
(async () => {
  const d = document.documentElement.dataset
  const rows = []
  const deadline = performance.now() + 120000
  let frame = -4, id = -1
  while (rows.length < 4 && performance.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 100))
    const perf = JSON.parse(d.skylinePerformance || '{}')
    const stream = JSON.parse(d.nycStreaming || '{}')
    if (d.nycStreetAssets !== 'ready' || stream.resident !== 25 || stream.pending ||
        +d.nycRenderedFrames < Math.max(30, frame + 4) || !perf.sampleId || perf.sampleId === id) continue
    frame = +d.nycRenderedFrames
    id = perf.sampleId
    rows.push({frame, cars:d.nycVehicles, people:d.nycPedestrians,
      ...JSON.parse(d.nycStreetDraw || '{}'), ...perf})
  }
  console.table(rows)
})()
```

## Observations

Chromium used software WebGL at 0.5 render scale. The comparison measures geometry and submissions for one camera view. It does not measure frame pacing on a MacBook GPU, fast traversal, or peak traffic at close range.

| Median of three post-load windows | Before (52d18ba) | After |
| --- | ---: | ---: |
| Draw calls | 1,758 | 447 |
| Triangles | 4,552,680 | 1,305,740 |
| Software FPS | 0.47 | 2.29 |

Each run had 20 active cars and 36 pedestrians, with 33 walking in the last sample. The final view drew six distant vehicles and 11 pedestrians. The other 39 actors were outside the camera frustum. No full-detail car was near this camera, so the savings will vary in dense close traffic. The software frame rate remains too low for real-time play.
