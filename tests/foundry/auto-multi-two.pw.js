async (page, h) => {
  // Auto tool, two pointers (DevTools multi-touch standing in for two mice) drag two characters at once: both move.
  await h.reset("auto");
  const hero = await h.at("Test Hero");
  const ally = await h.at("Test Ally");
  await h.fingers([{ from: hero, to: { x: hero.x + (2 * h.grid), y: hero.y } }, { from: ally, to: { x: ally.x + (3 * h.grid), y: ally.y } }]);
  const both = await h.until(() => (window.avttTest.offset("Test Hero").dx === 2) && (window.avttTest.offset("Test Ally").dx === 3));
  const s = await h.state();
  h.check("Two pointers move two characters at once", both, { hero: await h.off("Test Hero"), ally: await h.off("Test Ally") });
  h.check("No previews left", s.previews === 0, s.previews);
  h.check("The map didn't pan", (s.pivot.x === 900) && (s.pivot.y === 650), s.pivot);
  await h.reset("auto");
  return h.result();
}
