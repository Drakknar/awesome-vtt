async (page, h) => {
  // Auto tool, one mouse: it's the default tool; dragging an own token moves it; clicks select / deselect.
  const s0 = await page.evaluate(() => window.avttTest.loaded);
  h.check("Auto is the default tool", (s0.mode === "auto") && (s0.pillTool === "auto") && (s0.tool === "select"), s0);
  await h.reset("auto");

  const hero = await h.at("Test Hero");
  await h.drag(hero, { x: hero.x + (2 * h.grid), y: hero.y });
  h.check("Drag moves own token two squares", await h.until(() => window.avttTest.offset("Test Hero").dx === 2), await h.off("Test Hero"));
  let s = await h.state();
  h.check("Drag leaves no preview behind", s.previews === 0, s.previews);
  h.check("Dragged token is selected", s.controlled.includes("Test Hero"), s.controlled);

  await h.click({ x: 900, y: 650 });
  h.check("Click on the map deselects", await h.until(() => !window.avttTest.state().controlled.length), await h.state());

  await h.click(await h.at("Test Hero"));
  h.check("Click selects own token", await h.until(() => window.avttTest.state().controlled.includes("Test Hero")), await h.state());
  h.check("Click doesn't move it", (await h.off("Test Hero")).dx === 2, await h.off("Test Hero"));

  // Press, then release two squares down with no move event between (seen on a busy page): still a drag.
  await h.reset("auto");
  const from = await h.at("Test Hero");
  await h.jump(from, { x: from.x, y: from.y + (2 * h.grid) });
  h.check("Release away from the press without moves still drags", await h.until(() => window.avttTest.offset("Test Hero").dy === 2), await h.off("Test Hero"));
  await h.reset("auto");
  return h.result();
}
