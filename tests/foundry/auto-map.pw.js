async (page, h) => {
  // Auto tool, empty map: a drag pans by the drag. Map menu: right-click opens it; Ruler toggles back to Auto.
  await h.reset("auto");
  const before = (await h.state()).pivot;
  await h.drag({ x: 900, y: 600 }, { x: 1100, y: 700 });
  const panned = await h.until(b => {
    const p = window.avttTest.state().pivot;
    return (Math.abs((b.x - p.x) - 200) <= 3) && (Math.abs((b.y - p.y) - 100) <= 3);
  }, before);
  h.check("Drag on the map pans it", panned, { before, after: (await h.state()).pivot });

  await h.reset("auto");
  // The map tools are in the map menu: a right-click on an empty part of the map opens it there.
  const menu = () => page.evaluate(() => {
    const el = document.querySelector("#avtt-overlay .avtt-map-menu");
    return el && !el.hidden ? { active: el.querySelector("button.active")?.dataset.tool ?? null } : null;
  });
  const pick = tool => page.evaluate(t => document.querySelector(`.avtt-map-menu [data-tool="${t}"]`).click(), tool);
  await page.mouse.click(900, 600, { button: "right" });
  const opened = await menu();
  h.check("Right-click on the empty map opens the map menu, Auto marked", opened?.active === "auto", opened);
  await pick("ruler");
  h.check("Ruler in the menu switches to the ruler and closes the menu",
    (await h.until(() => window.avttTest.state().tool !== "select")) && !(await menu()), await h.state());
  await page.mouse.click(900, 600, { button: "right" });
  await pick("ruler");
  h.check("Ruler again toggles back to Auto",
    await h.until(() => (window.avttTest.state().mode === "auto") && (window.avttTest.state().tool === "select")), await h.state());
  await page.mouse.click(900, 600, { button: "right" });
  await page.keyboard.press("Escape");
  h.check("Escape closes the menu", !(await menu()));
  await page.mouse.move(900, 600);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(980, 640, { steps: 5 });
  await page.mouse.up({ button: "right" });
  h.check("Right-drag pans without opening the menu", !(await menu()));
  await h.reset("auto");
  return h.result();
}
