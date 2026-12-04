async page => {
  /*
   * Baseline: a left-drag on the empty map with core's Select tool, then with the module's Hand tool.
   * Needs setup-world + join-table first. Expected today: Select draws a selection box (no pan); Hand pans by the drag.
   */
  if ( !await page.evaluate(() => !!window.avttTest) ) throw new Error("run join-table first");
  // Input queued through the DevTools protocol (see baseline-mouse-drag).
  const cdp = await page.context().newCDPSession(page);
  const mouse = (type, p, buttons, clickCount = 1) => cdp.send("Input.dispatchMouseEvent",
    { type, x: p.x, y: p.y, button: ((type === "mouseMoved") && !buttons) ? "none" : "left", buttons, clickCount });
  const drag = (from, to, steps = 10) => {
    const q = [mouse("mouseMoved", from, 0), mouse("mousePressed", from, 1)];
    for ( let i = 1; i <= steps; i++ ) q.push(mouse("mouseMoved", { x: from.x + (((to.x - from.x) * i) / steps), y: from.y + (((to.y - from.y) * i) / steps) }, 1));
    q.push(mouse("mouseReleased", to, 0));
    return Promise.all(q);
  };
  // An empty square between the fixture tokens.
  const from = { x: 900, y: 600 };
  const to = { x: 1100, y: 700 };
  const out = {};

  await page.evaluate(() => window.avttTest.reset());
  let before = (await page.evaluate(() => window.avttTest.state())).pivot;
  await drag(from, to);
  await page.waitForTimeout(1500);
  out.select = { before, ...await page.evaluate(() => window.avttTest.state()) };

  await page.evaluate(() => window.avttTest.reset());
  await page.evaluate(() => document.querySelector('.avtt-seat [data-action="tool"][data-tool="hand"]').click());
  await page.waitForFunction(() => document.body.classList.contains("avtt-hand-mode"), null, { timeout: 10000 });
  before = (await page.evaluate(() => window.avttTest.state())).pivot;
  await drag(from, to);
  // Hand mode pans to (start view) − (pointer travel): 200, 100 px at scale 1.
  const panned = await page.waitForFunction(b => {
    const p = window.avttTest.state().pivot;
    return (Math.abs((b.x - p.x) - 200) <= 2) && (Math.abs((b.y - p.y) - 100) <= 2);
  }, before, { timeout: 10000 }).then(() => true, () => false);
  out.hand = { before, ...await page.evaluate(() => window.avttTest.state()) };
  await page.evaluate(() => window.avttTest.reset());

  return { ok: panned, check: "Hand mode pans the map by the drag", result: out };
}
