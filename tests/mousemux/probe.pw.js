async page => {
  /*
   * Synthetic test of tests/mousemux/probe.html: no MouseMux and no real mice.
   * Run with the Playwright MCP's browser_run_code_unsafe (filename = this file, as the Playwright container sees it;
   * see tests/README.md). A fake MouseMux SDK server (page.routeWebSocket; message shapes from MouseMux's Web SDK docs)
   * drives virtual users; Chromium's DevTools protocol gives native mouse and multi-touch input.
   * Returns { passed, failed, checks }.
   */
  // Where tests/sync-playwright.ps1 puts this folder inside the Playwright container.
  const PROBE = "file:///data/output/tests/awesome-vtt/mousemux/probe.html";
  const WS = "ws://localhost:41001";
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const checks = [];
  const check = (name, ok, detail) => checks.push({ ok: !!ok, name, detail });

  // ---- Fake MouseMux server ----
  const received = [];
  const sockets = [];
  await page.routeWebSocket(/localhost:41001/, ws => {
    sockets.push(ws);
    ws.onMessage(m => {
      try {
        received.push(JSON.parse(m));
      } catch {
        received.push({ raw: String(m) });
      }
    });
    ws.send(JSON.stringify({ type: "server.info.notify.M2A", version: "3.0.1", protocol_version: "2.2.45", mode: 4,
      buildDate: "Mar 15 2026", buildTime: "11:31:56", systemId: "fake" }));
    setTimeout(() => ws.send(JSON.stringify({ type: "server.ping.notify.M2A" })), 200);
  });
  const broadcast = msg => sockets.forEach(ws => ws.send(JSON.stringify(msg)));

  const evaluate = (fn, arg) => page.evaluate(fn, arg);
  const results = () => evaluate(() => window.probeResults());
  const reset = () => evaluate(() => document.getElementById("reset").click());
  const center = sel => evaluate(s => {
    const r = document.querySelector(s).getBoundingClientRect();
    return { x: r.left + (r.width / 2), y: r.top + (r.height / 2) };
  }, sel);
  const boxPos = key => page.evaluate(k => {
    const b = document.querySelector(`[data-box="${k}"]`);
    return { left: b.offsetLeft, top: b.offsetTop };
  }, key);

  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto(`${PROBE}?ws=${encodeURIComponent(WS)}&label=selftest`);
  await sleep(800);

  // ---- 1. Handshake ----
  let r = await results();
  check("SDK: connects and gets server.info", r.checks.sdkConnect.state === "ok", r.checks.sdkConnect.value);
  check("SDK: sends client.login.request.A2M", received.some(m => m.type === "client.login.request.A2M"));
  check("SDK: answers ping with client.pong.request.A2M", received.some(m => m.type === "client.pong.request.A2M"));
  check("SDK: mode from server.info", r.sdk.mode === 4, r.sdk.mode);

  // Page (CSS px) -> physical screen px: the inverse of the probe's screenToPage.
  const w = await evaluate(() => ({ sx: screenX, sy: screenY, ow: outerWidth, iw: innerWidth, oh: outerHeight, ih: innerHeight, dpr: devicePixelRatio }));
  const fx = Math.max(0, (w.ow - w.iw) / 2);
  const ft = Math.max(0, w.oh - w.ih - fx);
  const S = (x, y) => ({ x: Math.round((x + w.sx + fx) * w.dpr), y: Math.round((y + w.sy + ft) * w.dpr) });

  // ---- 2. Two virtual users drag two boxes at once; a third double-clicks (nested "data" payload) ----
  const a0 = await boxPos("A");
  const b0 = await boxPos("B");
  const ca = await center('[data-box="A"]');
  const cb = await center('[data-box="B"]');
  const users = [
    { userId: 1, hwid: 0x3400, from: ca, to: { x: ca.x + 300, y: ca.y + 400 } },
    { userId: 2, hwid: 0x3401, from: cb, to: { x: cb.x + 500, y: cb.y + 100 } }
  ];
  const at = (u, k) => ({ x: u.from.x + ((u.to.x - u.from.x) * k), y: u.from.y + ((u.to.y - u.from.y) * k) });
  const motion = (u, p) => broadcast({ type: "pointer.motion.notify.M2A", hwid: u.hwid, userId: u.userId, ...S(p.x, p.y), deviceType: "mouse", inputSource: "server" });
  const button = (u, p, bits) => broadcast({ type: "pointer.button.notify.M2A", hwid: u.hwid, userId: u.userId, ...S(p.x, p.y), button: bits });
  for ( const u of users ) {
    motion(u, u.from);
    button(u, u.from, 0x01);
  }
  for ( let i = 1; i <= 20; i++ ) {
    for ( const u of users ) motion(u, at(u, i / 20));
    await sleep(16);
  }
  for ( const u of users ) button(u, u.to, 0x02);
  await sleep(300);
  const dbl = await center("#dbl");
  const nested = (type, extra) => broadcast({ type, data: { hwid: 0x3402, userId: 3, ...S(dbl.x, dbl.y), ...extra } });
  nested("pointer.motion.notify.M2A", {});
  nested("pointer.button.notify.M2A", { button: 0x01 });
  nested("pointer.button.notify.M2A", { button: 0x02 });
  await sleep(120);
  nested("pointer.button.notify.M2A", { button: 0x01 });
  nested("pointer.button.notify.M2A", { button: 0x02 });
  await sleep(400);
  r = await results();
  const a1 = await boxPos("A");
  const b1 = await boxPos("B");
  check("SDK: 3 users seen (one with a nested payload)", r.sdk.users.length === 3, r.sdk.users.map(u => u.id));
  check("SDK: 2 users pressing at once", r.sdk.maxPressedUsers === 2, r.sdk.maxPressedUsers);
  check("SDK: 2 boxes dragged at once", (r.sdk.maxConcurrentDrags === 2) && (r.sdk.dragsDone === 2), `${r.sdk.maxConcurrentDrags}/${r.sdk.dragsDone}`);
  check("SDK: box A followed user 1 (±2 px)", (Math.abs(a1.left - a0.left - 300) <= 2) && (Math.abs(a1.top - a0.top - 400) <= 2), { a0, a1 });
  check("SDK: box B followed user 2 (±2 px)", (Math.abs(b1.left - b0.left - 500) <= 2) && (Math.abs(b1.top - b0.top - 100) <= 2), { b0, b1 });
  check("SDK: double-click derived", r.sdk.dblclicks === 1, r.sdk.dblclicks);
  check("SDK: SDK-only input makes no native events", !r.native.counts.pointerdown, r.native.counts);
  check("SDK: raw samples kept (wire format discovery)", !!r.sdk.samples["pointer.button.notify.M2A"]?.length);

  // ---- 3. Native multi-touch: two fingers drag boxes C and D at once ----
  const cdp = await page.context().newCDPSession(page);
  await reset();
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 10 });
  const c0 = await boxPos("C");
  const d0 = await boxPos("D");
  const cc = await center('[data-box="C"]');
  const cd = await center('[data-box="D"]');
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...cc, id: 1 }, { ...cd, id: 2 }] });
  for ( let i = 1; i <= 10; i++ ) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove",
      touchPoints: [{ x: cc.x + (40 * i), y: cc.y + (30 * i), id: 1 }, { x: cd.x + (60 * i), y: cd.y, id: 2 }] });
    await sleep(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(200);
  r = await results();
  const c1 = await boxPos("C");
  const d1 = await boxPos("D");
  check("Native touch: 2 distinct pointerIds", Object.keys(r.native.pointerIds).length >= 2, r.native.pointerIds);
  check("Native touch: 2 pointers down at once", r.native.maxPressed === 2, r.native.maxPressed);
  check("Native touch: 2 boxes dragged at once", r.native.maxConcurrentDrags === 2, r.native.maxConcurrentDrags);
  check("Native touch: boxes followed their fingers (±2 px)",
    (Math.abs(c1.left - c0.left - 400) <= 2) && (Math.abs(c1.top - c0.top - 300) <= 2) && (Math.abs(d1.left - d0.left - 600) <= 2), { c0, c1, d0, d1 });
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });

  // ---- 4. Native mouse double-click ----
  await reset();
  await page.mouse.dblclick(dbl.x, dbl.y);
  await sleep(200);
  r = await results();
  check("Native mouse: dblclick counted", r.native.dblclicks === 1, r.native.dblclicks);

  // ---- 5. An SDK press that also arrives natively, 10 px apart ----
  await reset();
  const spot = { x: 900, y: 600 };
  const u4 = { userId: 4, hwid: 0x3403 };
  broadcast({ type: "pointer.motion.notify.M2A", hwid: u4.hwid, userId: u4.userId, ...S(spot.x + 10, spot.y) });
  broadcast({ type: "pointer.button.notify.M2A", hwid: u4.hwid, userId: u4.userId, ...S(spot.x + 10, spot.y), button: 0x01 });
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await page.mouse.up();
  broadcast({ type: "pointer.button.notify.M2A", hwid: u4.hwid, userId: u4.userId, ...S(spot.x + 10, spot.y), button: 0x02 });
  await sleep(400);
  r = await results();
  check("Duplicate: SDK press matched to the native press", r.checks.nativeDuplicate.value === "1/1", r.checks.nativeDuplicate);
  check("Coordinates: 10 px offset measured (±1)", Math.abs(Number(r.checks.coords.value) - 10) <= 1, r.checks.coords.value);

  // ---- 6. Export ----
  const json = await evaluate(() => JSON.stringify(window.probeResults()));
  check("Results: JSON export", (json.length > 500) && (JSON.parse(json).label === "selftest"), `${json.length} bytes`);

  // ---- 7. No MouseMux: the check turns red ----
  await page.goto(`${PROBE}?ws=${encodeURIComponent("ws://localhost:41999")}`);
  await sleep(1500);
  r = await results();
  check("No server: SDK check is red", r.checks.sdkConnect.state === "bad", r.sdk.errors);

  const failed = checks.filter(c => !c.ok);
  return { passed: checks.length - failed.length, failed: failed.length, checks };
}
