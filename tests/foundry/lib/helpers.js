async page => {
  /*
   * Shared helpers for the Foundry input tests, passed to each test as its second argument by the run/ files that
   * sync-playwright.ps1 builds (join-table + these helpers + the test, in one MCP call).
   * Input goes through the DevTools protocol, queued with Promise.all: the GPU-less container acknowledges each input
   * event slowly (~0.7 s), so the tests send a whole gesture at once and then wait for the resulting state.
   */
  const cdp = await page.context().newCDPSession(page);
  const mouse = (type, p, buttons, clickCount = 1) => cdp.send("Input.dispatchMouseEvent",
    { type, x: p.x, y: p.y, button: ((type === "mouseMoved") && !buttons) ? "none" : "left", buttons, clickCount });
  const line = (from, to, steps) => Array.from({ length: steps + 1 }, (_, i) => ({ x: from.x + (((to.x - from.x) * i) / steps), y: from.y + (((to.y - from.y) * i) / steps) }));
  const touch = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  const checks = [];
  /*
   * Progress goes to the page console too: the MCP saves it as /data/output/console-*.log, readable even when the
   * call times out (lines start with AVTT-TEST).
   */
  const log = msg => page.evaluate(m => console.info(`AVTT-TEST ${m}`), msg).catch(() => null);
  return {
    log,
    cdp,
    /** One left click. */
    click: p => Promise.all([mouse("mouseMoved", p, 0), mouse("mousePressed", p, 1, 1), mouse("mouseReleased", p, 0, 1)]),
    /** A left double-click (two clicks, the second with clickCount 2). */
    dblclick: p => Promise.all([mouse("mouseMoved", p, 0), mouse("mousePressed", p, 1, 1), mouse("mouseReleased", p, 0, 1),
      mouse("mousePressed", p, 1, 2), mouse("mouseReleased", p, 0, 2)]),
    /** Press here, release there, with no move in between (what a busy page or another pointer source may deliver). */
    jump: (from, to) => Promise.all([mouse("mouseMoved", from, 0), mouse("mousePressed", from, 1), mouse("mouseReleased", to, 0)]),
    /** A left-button drag in steps. */
    drag: (from, to, steps = 10) => Promise.all([mouse("mouseMoved", from, 0), mouse("mousePressed", from, 1),
      ...line(from, to, steps).slice(1).map(p => mouse("mouseMoved", p, 1)), mouse("mouseReleased", to, 0)]),
    /**
     * Several fingers moving at once (each its own pointer, as each MouseMux mouse will be).
     * @param {{from: {x: number, y: number}, to: {x: number, y: number}}[]} paths
     */
    async fingers(paths, steps = 10) {
      await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 10 });
      const lines = paths.map(p => line(p.from, p.to, steps));
      const at = k => lines.map((l, i) => ({ ...l[k], id: i + 1 }));
      await Promise.all([touch("touchStart", at(0)), ...Array.from({ length: steps }, (_, k) => touch("touchMove", at(k + 1))),
        touch("touchEnd", [])]);
      await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    },
    state: () => page.evaluate(() => window.avttTest.state()),
    at: name => page.evaluate(n => window.avttTest.screenOf(n), name),
    off: name => page.evaluate(n => window.avttTest.offset(n), name),
    reset: tool => page.evaluate(t => window.avttTest.reset(t), tool),
    grid: await page.evaluate(() => window.avttTest.grid),
    /** Wait for a page-side condition (polled by interval, see join-table); false on timeout. */
    until: (fn, arg, timeout = 10000) => page.waitForFunction(fn, arg, { timeout, polling: 100 }).then(() => true, () => false),
    check(name, ok, detail) {
      const c = { ok: !!ok, name, ...(ok ? {} : { detail }) };
      checks.push(c);
      log(`${ok ? "PASS" : "FAIL"} ${JSON.stringify(c)}`);
    },
    result() {
      const failed = checks.filter(c => !c.ok);
      log(`DONE passed=${checks.length - failed.length} failed=${failed.length}`);
      return { passed: checks.length - failed.length, failed: failed.length, checks };
    }
  };
}
