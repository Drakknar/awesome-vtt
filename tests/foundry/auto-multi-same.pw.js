async (page, h) => {
  // Auto tool, two pointers grab the same character: it follows one of them only (the first to start dragging; with
  // both moving in the same frame either may win), never a mix of the two.
  await h.reset("auto");
  const hero = await h.at("Test Hero");
  const second = { x: hero.x + 5, y: hero.y + 5 };
  await h.fingers([{ from: hero, to: { x: hero.x + (2 * h.grid), y: hero.y } }, { from: second, to: { x: second.x, y: second.y + (3 * h.grid) } }]);
  await h.until(() => { const o = window.avttTest.offset("Test Hero"); return o.dx || o.dy; });
  await page.waitForTimeout(1500);
  const o = await h.off("Test Hero");
  const s = await h.state();
  h.check("Same character, two pointers: it follows one of them only", ((o.dx === 2) && (o.dy === 0)) || ((o.dx === 0) && (o.dy === 3)), o);
  h.check("No previews left", s.previews === 0, s.previews);
  await h.reset("auto");
  return h.result();
}
