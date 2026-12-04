async page => {
  /*
   * Baseline: double-click on an owned token, then click and double-click on the enemy, with core's Select tool.
   * Needs setup-world + join-table first. Expected today: the owned token's sheet opens, turned toward its seat.
   */
  if ( !await page.evaluate(() => !!window.avttTest) ) throw new Error("run join-table first");
  // Input queued through the DevTools protocol (see baseline-mouse-drag).
  const cdp = await page.context().newCDPSession(page);
  const mouse = (type, p, buttons, clickCount = 1) => cdp.send("Input.dispatchMouseEvent",
    { type, x: p.x, y: p.y, button: ((type === "mouseMoved") && !buttons) ? "none" : "left", buttons, clickCount });
  const click = p => Promise.all([mouse("mouseMoved", p, 0), mouse("mousePressed", p, 1, 1), mouse("mouseReleased", p, 0, 1)]);
  const dblclick = p => Promise.all([mouse("mouseMoved", p, 0), mouse("mousePressed", p, 1, 1), mouse("mouseReleased", p, 0, 1),
    mouse("mousePressed", p, 1, 2), mouse("mouseReleased", p, 0, 2)]);
  const T = () => page.evaluate(() => window.avttTest.state());
  const out = {};

  await page.evaluate(() => window.avttTest.reset());
  await dblclick(await page.evaluate(() => window.avttTest.screenOf("Test Hero")));
  const opened = await page.waitForFunction(() => window.avttTest.state().sheets.some(s => s.actor === "Test Hero"), null, { timeout: 15000 }).then(() => true, () => false);
  out.dblclickOwned = await T();

  await page.evaluate(() => window.avttTest.reset());
  const goblin = await page.evaluate(() => window.avttTest.screenOf("Test Goblin"));
  await click(goblin);
  await page.waitForTimeout(1500);
  out.clickEnemy = await T();
  await dblclick(goblin);
  await page.waitForTimeout(2500);
  out.dblclickEnemy = await T();
  await page.evaluate(() => window.avttTest.reset());

  return {
    ok: opened && (out.dblclickOwned.sheets.find(s => s.actor === "Test Hero")?.seat === "bottom-left"),
    check: "Double-click on an owned token opens its sheet, turned toward its seat",
    result: out
  };
}
