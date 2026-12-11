async (page, h) => {
  // Auto tool: one pointer drags a character while another drags the map: the token moves, the map stays put.
  await h.reset("auto");
  const hero = await h.at("Test Hero");
  const before = (await h.state()).pivot;
  await h.fingers([{ from: hero, to: { x: hero.x + (2 * h.grid), y: hero.y } }, { from: { x: 1000, y: 650 }, to: { x: 1200, y: 750 } }]);
  h.check("Token drag + map drag: the token moves", await h.until(() => window.avttTest.offset("Test Hero").dx === 2), await h.off("Test Hero"));
  await page.waitForTimeout(800);
  const s = await h.state();
  h.check("Token drag + map drag: the map doesn't pan", (s.pivot.x === before.x) && (s.pivot.y === before.y), { before, after: s.pivot });
  await h.reset("auto");
  return h.result();
}
