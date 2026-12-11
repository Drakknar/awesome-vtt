async page => {
  /*
   * Join the Foundry TEST instance as the Table user and prepare the page for the input tests:
   * a fixed view (scale 1, centred on the fixture squares), the Select tool, no stray windows, and test helpers
   * installed in the page as window.avttTest (used by the other test files through page.evaluate).
   * Needs setup-world.pw.js first. Skips joining when the page already is the Table's.
   * The Playwright container renders without a GPU: everything is slow, so the tests wait for states, not times.
   */
  const BASE = "http://192.168.1.4:64374";
  const t0 = Date.now();
  const phases = {};
  const phase = name => { phases[name] = Date.now() - t0; };
  await page.setViewportSize({ width: 1600, height: 1000 });
  // Always a fresh page load, so a module build copied in since is the one tested; the session cookie keeps the user.
  const joinedAs = await page.evaluate(() => (window.game?.ready ? game.user.name : null)).catch(() => null);
  if ( joinedAs === "Table" ) await page.goto(`${BASE}/game`, { timeout: 60000, waitUntil: "commit" });
  else {
    await page.goto(`${BASE}/join`, { timeout: 60000 });
    phase("joinPage");
    await page.getByRole("combobox", { name: "Select User" }).selectOption({ label: "Table" });
    // Don't wait for the game page's load event (its many assets load slowly here): the wait below is the one that counts.
    await page.getByRole("button", { name: "Join Game Session" }).click({ noWaitAfter: true });
  }
  phase("joinClicked");
  // The seats' pills render a moment after the overlay appears: wait for their map tools too. Polled by interval:
  // the default (animation frames) is starved while the GPU-less page is busy.
  await page.waitForFunction(() => window.game?.ready && window.canvas?.ready && document.querySelector("#avtt-overlay .avtt-seat .avtt-pill-tools"),
    null, { timeout: 60000, polling: 200 });
  phase("pillsReady");
  // The dnd5e system reads every item compendium's index after loading (its item registry); document updates such as
  // token moves wait behind those requests, so tests start once it's done.
  await page.evaluate(() => globalThis.dnd5e?.registry?.ready);
  phase("systemReady");

  const out = await page.evaluate(async () => {
    const g = canvas.grid.size;
    const byName = name => canvas.tokens.placeables.find(t => t.actor?.name === name);
    const ids = Object.fromEntries(["Test Hero", "Test Ally", "Test Goblin"].map(n => [n, byName(n)?.id ?? null]));
    if ( Object.values(ids).includes(null) ) throw new Error(`fixture missing: ${JSON.stringify(ids)} (run setup-world first)`);
    const HOME = { "Test Hero": [6, 5], "Test Ally": [6, 8], "Test Goblin": [12, 5] };

    window.avttTest = {
      ids, grid: g,
      /** Screen position (CSS px) of a token's centre. */
      screenOf(name) {
        const t = canvas.tokens.get(ids[name]);
        const p = canvas.stage.worldTransform.apply(t.center);
        const r = canvas.app.view.getBoundingClientRect();
        return { x: r.left + p.x, y: r.top + p.y };
      },
      /** A token's position in squares from its home square. */
      offset(name) {
        const d = canvas.scene.tokens.get(ids[name]);
        return { dx: (d.x / g) - HOME[name][0], dy: (d.y / g) - HOME[name][1] };
      },
      /**
       * Owned tokens back home, nothing selected or targeted, the given pill tool, fixed view, no sheets.
       * @param {"select"|"auto"|"hand"} tool  Clicked on the first seat's pill (it also sets the module's own mode).
       */
      async reset(tool = "select") {
        const updates = ["Test Hero", "Test Ally"].map(n => ({ _id: ids[n], x: HOME[n][0] * g, y: HOME[n][1] * g }))
          .filter(u => { const d = canvas.scene.tokens.get(u._id); return (d.x !== u.x) || (d.y !== u.y); });
        if ( updates.length ) await canvas.scene.updateEmbeddedDocuments("Token", updates, { animate: false });
        canvas.tokens.releaseAll();
        canvas.tokens.setTargets([], { mode: "replace" });
        const mode = () => (document.body.classList.contains("avtt-hand-mode") ? "hand"
          : document.body.classList.contains("avtt-auto-mode") ? "auto" : "select");
        const button = document.querySelector(`.avtt-seat [data-action="tool"][data-tool="${tool}"]`);
        if ( button && ((ui.controls.tool?.name !== "select") || (mode() !== tool)) ) {
          button.click();
          for ( let i = 0; (i < 50) && ((mode() !== tool) || (ui.controls.tool?.name !== "select")); i++ ) {
            await new Promise(r => setTimeout(r, 100));
          }
        } else if ( !button && (ui.controls.tool?.name !== "select") ) await ui.controls.activate({ control: "tokens", tool: "select" });
        await canvas.pan({ x: 9 * g, y: 6.5 * g, scale: 1 });
        await Promise.all([...foundry.applications.instances.values()]
          .filter(a => a.rendered && (a.document instanceof Actor || a.window?.title?.includes?.("Hero Mancer") || /Welcome/i.test(a.title ?? ""))).map(a => a.close()));
        return true;
      },
      state() {
        return {
          controlled: canvas.tokens.controlled.map(t => t.actor?.name),
          targets: [...game.user.targets].map(t => t.actor?.name),
          pivot: { x: Math.round(canvas.stage.pivot.x), y: Math.round(canvas.stage.pivot.y) },
          tool: ui.controls.tool?.name,
          mode: document.body.classList.contains("avtt-auto-mode") ? "auto"
            : (document.body.classList.contains("avtt-hand-mode") ? "hand" : null),
          pillTool: document.querySelector('.avtt-seat [data-action="tool"].active')?.dataset.tool ?? null,
          previews: canvas.tokens.preview.children.length,
          sheets: [...foundry.applications.instances.values()].filter(a => a.document instanceof Actor && a.rendered)
            .map(a => ({ actor: a.document.name, seat: a.element?.dataset.avttSeat ?? null })),
          notifications: [...document.querySelectorAll("#notifications li")].map(l => l.textContent.trim()).slice(-3)
        };
      },
      /** Log of pointer events reaching the page (window, capture phase). */
      events: [],
      logEvents() {
        if ( this.logging ) return;
        this.logging = true;
        for ( const t of ["pointerdown", "pointerup", "pointercancel", "dblclick"] ) {
          window.addEventListener(t, e => this.events.push(`${t} id=${e.pointerId ?? "-"} ${e.pointerType ?? "mouse"} primary=${e.isPrimary ?? "-"} on=${e.target.id || e.target.tagName}`), { capture: true });
        }
      }
    };
    // The state as loaded (default tool etc.), before reset() switches to Select.
    window.avttTest.loaded = window.avttTest.state();
    await window.avttTest.reset();
    return { user: game.user.name, paused: game.paused, ids, grid: g, state: window.avttTest.state() };
  });
  phase("reset");
  return { ...out, phases };
}
