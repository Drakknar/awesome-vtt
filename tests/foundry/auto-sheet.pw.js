async (page, h) => {
  // Auto tool: double-click on an own token opens its full sheet, turned toward its seat.
  await h.reset("auto");
  await h.dblclick(await h.at("Test Hero"));
  const opened = await h.until(() => window.avttTest.state().sheets.some(x => x.actor === "Test Hero"), null, 20000);
  const s = await h.state();
  h.check("Double-click on own token opens its sheet toward its seat",
    opened && (s.sheets.find(x => x.actor === "Test Hero")?.seat === "bottom-left"), s.sheets);
  h.check("The double-click didn't move it", (await h.off("Test Hero")).dx === 0, await h.off("Test Hero"));
  await h.reset("auto");
  return h.result();
}
