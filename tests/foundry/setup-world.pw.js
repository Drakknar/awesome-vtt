async page => {
  /*
   * Fixture for the table input tests, on the Foundry TEST instance only (foundry-vtt-test, LAN :64374; never live).
   * Launches the world if none is running, joins as the GM and makes sure that "Test Scene" is active with:
   *   Test Hero, Test Ally  characters owned by the Table user (Owner), tokens linked
   *   Test Goblin           NPC the Table user can't see the sheet of (None)
   * Table mode is on for the Table user, with Test Hero seated bottom-left and Test Ally top-right.
   * Tokens are put back on fixed squares every run, so tests start from the same state. Idempotent.
   * A first run that has to launch the world can outlast the MCP call's timeout: run it again.
   * Returns the ids and positions the other tests use.
   */
  const BASE = "http://192.168.1.4:64374";
  const WORLD = "claude-test-dnd5e";
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const post = (path, data) => page.request.post(`${BASE}${path}`, { data, headers: { Origin: BASE } });

  // ---- World running? ----
  let status = await (await page.request.get(`${BASE}/api/status`)).json();
  if ( !status.active ) {
    const res = await post("/setup", { action: "launchWorld", world: WORLD });
    if ( !res.ok() ) throw new Error(`launchWorld: ${res.status()} ${(await res.text()).slice(0, 200)}`);
    for ( let i = 0; i < 90 && !status.active; i++ ) {
      await sleep(1000);
      status = await (await page.request.get(`${BASE}/api/status`)).json();
    }
    if ( !status.active ) throw new Error("world did not start");
  }
  if ( status.world && (status.world !== WORLD) ) throw new Error(`another world is running: ${status.world}`);

  // ---- Join as the GM (skipped when this page already is the GM's: joining takes long, see the note above) ----
  await page.setViewportSize({ width: 1600, height: 1000 });
  const joinedAs = await page.evaluate(() => (window.game?.ready ? game.user.name : null)).catch(() => null);
  if ( joinedAs !== "Gamemaster" ) {
    await page.goto(`${BASE}/join`, { timeout: 90000 });
    await page.getByRole("combobox", { name: "Select User" }).selectOption({ label: "Gamemaster" });
    await page.getByRole("button", { name: "Join Game Session" }).click();
  }
  await page.waitForFunction(() => window.game?.ready && window.canvas?.ready, null, { timeout: 90000 });

  return page.evaluate(async () => {
    const table = game.users.getName("Table");
    if ( !table ) throw new Error("no Table user");
    const scene = game.scenes.getName("Test Scene");
    if ( !scene ) throw new Error("no Test Scene");
    if ( !scene.active ) await scene.activate();
    // No token vision: the table sees the whole map, enemy included (the fixture characters have no sight of their own).
    if ( scene.tokenVision ) await scene.update({ tokenVision: false });
    // Players can't drag tokens while the game is paused.
    if ( game.paused ) await game.togglePause(false, { broadcast: true });
    const g = scene.grid.size;

    const ensureActor = async (name, type, level) => {
      let actor = game.actors.getName(name);
      actor ??= await Actor.implementation.create({ name, type });
      await actor.update({ ownership: { default: 0, [table.id]: level }, "prototypeToken.actorLink": type === "character" });
      return actor;
    };
    const OWNER = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
    const NONE = CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE;
    const fixtures = [
      { actor: await ensureActor("Test Hero", "character", OWNER), square: [6, 5] },
      { actor: await ensureActor("Test Ally", "character", OWNER), square: [6, 8] },
      { actor: await ensureActor("Test Goblin", "npc", NONE), square: [12, 5] }
    ];

    const out = {};
    for ( const { actor, square } of fixtures ) {
      const pos = { x: square[0] * g, y: square[1] * g };
      const tokens = scene.tokens.filter(t => t.actorId === actor.id);
      // One token per actor, back on its square.
      if ( tokens.length > 1 ) await scene.deleteEmbeddedDocuments("Token", tokens.slice(1).map(t => t.id));
      let token = tokens[0];
      if ( token ) await token.update({ ...pos, hidden: false }, { animate: false });
      else {
        const data = (await actor.getTokenDocument({ ...pos, hidden: false })).toObject();
        [token] = await scene.createEmbeddedDocuments("Token", [data]);
      }
      out[actor.name] = { actorId: actor.id, tokenId: token.id, x: pos.x, y: pos.y };
    }
    // Table mode on, Test Hero seated at the bottom left, Test Ally at the top right.
    if ( game.settings.get("awesome-vtt", "tableUser") !== table.id ) await game.settings.set("awesome-vtt", "tableUser", table.id);
    const seats = {
      "bottom-left": { actorId: out["Test Hero"].actorId, playerName: "Player A", color: "#e6194b" },
      "top-right": { actorId: out["Test Ally"].actorId, playerName: "Player B", color: "#4363d8" }
    };
    if ( !foundry.utils.objectsEqual(game.settings.get("awesome-vtt", "seats"), seats) ) await game.settings.set("awesome-vtt", "seats", seats);
    // Modules that only slow the tests down: Plutonium's ready work and dnd5e's compendium indexing at load (its item
    // registry reads every item compendium, the 2014 shared packs being the largest) each kept the GPU-less browser
    // busy ~30 s, and token moves wait behind those requests (the MCP call ends at ~60 s). Off in this test world;
    // takes effect on the next page load.
    const OFF = ["plutonium", "hero-mancer", "spell-book", "mkah-compendium-importer", "5e-2014-shared-compendium"];
    const config = game.settings.get("core", "moduleConfiguration");
    const disabled = OFF.filter(id => config[id]);
    if ( disabled.length ) await game.settings.set("core", "moduleConfiguration", { ...config, ...Object.fromEntries(disabled.map(id => [id, false])) });
    return {
      disabledModules: disabled,
      world: game.world.id, core: game.version, system: `${game.system.id} ${game.system.version}`,
      modules: game.modules.filter(m => m.active).map(m => `${m.id} ${m.version}`),
      sceneId: scene.id, grid: g, walls: scene.walls.size,
      tableUserId: table.id,
      tableSettings: Object.fromEntries([...game.settings.settings.entries()]
        .filter(([k]) => k.startsWith("awesome-vtt.") && (game.settings.settings.get(k).scope === "world"))
        .map(([k]) => [k, game.settings.get(...k.split(/\.(.*)/s).slice(0, 2))])),
      tokens: out
    };
  });
}
