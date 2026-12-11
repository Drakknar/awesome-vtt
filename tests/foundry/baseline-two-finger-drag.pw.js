async page => {
  /*
   * Baseline: two fingers drag Test Hero and Test Ally two squares right AT THE SAME TIME (DevTools touch input).
   * Needs setup-world + join-table first. Observation only: this shows whether core handles several pointers on the
   * map at once, which decides how much of multi-mouse movement the module must do itself.
   */
  if ( !await page.evaluate(() => !!window.avttTest) ) throw new Error("run join-table first");
  await page.evaluate(() => {
    window.avttTest.logEvents();
    window.avttTest.events.length = 0;
    return window.avttTest.reset();
  });
  const g = await page.evaluate(() => window.avttTest.grid);
  const h = await page.evaluate(() => window.avttTest.screenOf("Test Hero"));
  const a = await page.evaluate(() => window.avttTest.screenOf("Test Ally"));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 10 });
  // Queued without waiting (see baseline-mouse-drag).
  const touch = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  const q = [touch("touchStart", [{ ...h, id: 1 }, { ...a, id: 2 }])];
  for ( let i = 1; i <= 10; i++ ) {
    const dx = (2 * g * i) / 10;
    q.push(touch("touchMove", [{ x: h.x + dx, y: h.y, id: 1 }, { x: a.x + dx, y: a.y, id: 2 }]));
  }
  q.push(touch("touchEnd", []));
  await Promise.all(q);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  // Wait until both moved, or give up and report what happened.
  const both = await page.waitForFunction(() => (window.avttTest.offset("Test Hero").dx === 2) && (window.avttTest.offset("Test Ally").dx === 2),
    null, { timeout: 12000 }).then(() => true, () => false);
  const result = await page.evaluate(() => ({
    hero: window.avttTest.offset("Test Hero"),
    ally: window.avttTest.offset("Test Ally"),
    events: window.avttTest.events.slice(0, 20),
    ...window.avttTest.state()
  }));
  await page.evaluate(() => window.avttTest.reset());
  return { observation: "Two simultaneous touch drags on two owned tokens", bothMoved: both, result };
}
