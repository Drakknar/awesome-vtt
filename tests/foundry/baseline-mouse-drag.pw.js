async page => {
  /*
   * Baseline: one mouse drags Test Hero two squares right with core's Select tool.
   * Needs setup-world + join-table first. Expected today: the token moves (core token drag).
   */
  if ( !await page.evaluate(() => !!window.avttTest) ) throw new Error("run join-table first");
  // Input through the DevTools protocol, queued without waiting: the GPU-less page acknowledges each event slowly
  // (~0.7 s), so Playwright's page.mouse would outlast the MCP call's timeout.
  const cdp = await page.context().newCDPSession(page);
  const mouse = (type, p, buttons, clickCount = 1) => cdp.send("Input.dispatchMouseEvent",
    { type, x: p.x, y: p.y, button: ((type === "mouseMoved") && !buttons) ? "none" : "left", buttons, clickCount });
  const drag = (from, to, steps = 10) => {
    const q = [mouse("mouseMoved", from, 0), mouse("mousePressed", from, 1)];
    for ( let i = 1; i <= steps; i++ ) q.push(mouse("mouseMoved", { x: from.x + (((to.x - from.x) * i) / steps), y: from.y + (((to.y - from.y) * i) / steps) }, 1));
    q.push(mouse("mouseReleased", to, 0));
    return Promise.all(q);
  };

  await page.evaluate(() => window.avttTest.reset());
  const g = await page.evaluate(() => window.avttTest.grid);
  const p = await page.evaluate(() => window.avttTest.screenOf("Test Hero"));
  await drag(p, { x: p.x + (2 * g), y: p.y });
  const moved = await page.waitForFunction(() => window.avttTest.offset("Test Hero").dx === 2, null, { timeout: 15000 }).then(() => true, () => false);
  const result = await page.evaluate(() => ({ hero: window.avttTest.offset("Test Hero"), ...window.avttTest.state() }));
  await page.evaluate(() => window.avttTest.reset());
  return { ok: moved, check: "Mouse drag moves an owned token two squares", result };
}
