async (page, h) => {
  // Auto tool, empty map: a drag pans by the drag; Ruler toggles back to Auto.
  await h.reset("auto");
  const before = (await h.state()).pivot;
  await h.drag({ x: 900, y: 600 }, { x: 1100, y: 700 });
  const panned = await h.until(b => {
    const p = window.avttTest.state().pivot;
    return (Math.abs((b.x - p.x) - 200) <= 3) && (Math.abs((b.y - p.y) - 100) <= 3);
  }, before);
  h.check("Drag on the map pans it", panned, { before, after: (await h.state()).pivot });

  await h.reset("auto");
  const ruler = () => page.evaluate(() => document.querySelector('.avtt-seat [data-action="tool"][data-tool="ruler"]').click());
  await ruler();
  h.check("Ruler button switches to the ruler", await h.until(() => window.avttTest.state().tool !== "select"), await h.state());
  await ruler();
  h.check("Ruler toggles back to Auto",
    await h.until(() => (window.avttTest.state().mode === "auto") && (window.avttTest.state().tool === "select")), await h.state());
  await h.reset("auto");
  return h.result();
}
