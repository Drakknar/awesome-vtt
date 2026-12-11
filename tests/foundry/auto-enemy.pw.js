async (page, h) => {
  // Auto tool, enemy token: click targets, click again untargets, double-click toggles once and opens nothing;
  // targeting keeps the player's own selection.
  await h.reset("auto");
  await page.evaluate(() => canvas.tokens.get(window.avttTest.ids["Test Hero"]).control());
  const goblin = await h.at("Test Goblin");
  await h.click(goblin);
  h.check("Click targets the enemy", await h.until(() => window.avttTest.state().targets.includes("Test Goblin")), await h.state());
  await page.waitForTimeout(600);
  await h.click(goblin);
  h.check("Second click untargets it", await h.until(() => !window.avttTest.state().targets.includes("Test Goblin")), await h.state());
  await page.waitForTimeout(600);
  await h.dblclick(goblin);
  await page.waitForTimeout(2500);
  const s = await h.state();
  h.check("Double-click on the enemy targets it once, no sheet", s.targets.includes("Test Goblin") && !s.sheets.length, s);
  h.check("Targeting kept own selection", s.controlled.includes("Test Hero"), s.controlled);
  await h.reset("auto");
  return h.result();
}
