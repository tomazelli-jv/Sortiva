export async function frames91(page, engine, viewport, kind = "spin") {
  const samples = await page.evaluate(async () => {
    const next = () => new Promise((r) => requestAnimationFrame(r));
    let previous = await next();
    const results = [];
    for (let i = 0; i < 5; i++) {
      const start = previous,
        frames = [];
      do {
        const t = await next();
        frames.push(t - previous);
        previous = t;
      } while (previous - start < 700);
      frames.sort((a, b) => a - b);
      results.push({
        fps: +((frames.length * 1000) / (previous - start)).toFixed(1),
        frame: +((previous - start) / frames.length).toFixed(2),
        p95: +frames[Math.ceil(frames.length * 0.95) - 1].toFixed(2),
      });
    }
    return results;
  });
  console.log(
    "FRAMES",
    JSON.stringify({ engine: engine.name(), viewport, kind, samples }),
  );
  return [
    samples.map((x) => x.fps).sort((a, b) => a - b)[2],
    await page.locator(".stage8 *").count(),
  ];
}
