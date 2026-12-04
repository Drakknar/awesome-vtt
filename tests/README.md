# Tests

Browser tests for the table module, run by Claude through the Playwright MCP server (the `playwright` container,
desktop Chromium). Not shipped: `git ship` leaves `tests/` out of the deployed module.

Each `*.pw.js` file is one function `async page => { … }` for the MCP tool `browser_run_code_unsafe`. It returns
JSON: `ok` / `check` for a hard check, or `observation` for a baseline that is only recorded.

## Running them

1. Copy this folder into the container (the MCP reads files only under `/data/output`):
   `pwsh tests/sync-playwright.ps1` → `/data/output/tests/awesome-vtt/`.
2. Call `browser_run_code_unsafe` with `filename: /data/output/tests/awesome-vtt/<folder>/<file>.pw.js`.

## mousemux/ — step 0 of multi-mouse support

- `probe.html`: a standalone page that shows what a browser receives from MouseMux. It logs native pointer events,
  connects to the MouseMux Web SDK (`ws://localhost:41001`, or `?ws=`), draws each SDK user's cursor, and lets
  several people drag boxes and double-click at once. It checks concurrent drags, double-clicks, whether SDK presses also
  arrive as native events, and SDK-to-page coordinate error. **Copy results** / **Download results** give a JSON report.
  Its "Foundry origin test" snippet checks whether the table's Foundry page may connect to the SDK.
  **Real test:** open it on the table PC in the kiosk browser with MouseMux running; repeat per mode / output type.
- `probe.pw.js`: synthetic test of the probe. A fake MouseMux server (`page.routeWebSocket`, message shapes from the
  Web SDK docs) drives virtual users; DevTools input gives native mouse and multi-touch. 21 checks.

## foundry/ — Foundry TEST instance only

`http://192.168.1.4:64374` (container `foundry-vtt-test`, world `claude-test-dnd5e`). Never point these at live.
Run in order; the browser keeps the page between calls:

1. `setup-world.pw.js` (GM): launches the world if needed, unpauses, Test Hero + Test Ally owned by Table and seated
   (bottom-left, top-right), Test Goblin not owned; tokens back on fixed squares.
2. `join-table.pw.js`: joins as Table, installs `window.avttTest` helpers (`reset`, `screenOf`, `offset`, `state`).
3. Scenarios: `baseline-mouse-drag`, `baseline-two-finger-drag`, `baseline-clicks`, `baseline-map-drag`.

Notes:
- The container renders without a GPU (SwiftShader): ~3 frames/s, ~0.7 s per acknowledged input event. Input is
  therefore sent through the DevTools protocol and queued without waiting, and tests wait for states, not times.
- Joining or launching the world can outlast one MCP call (it times out but the page keeps going): run the same file
  again; the join is skipped once the page is in as the right user. After a timeout the MCP may reset the page to
  `about:blank`: run `setup-world` / `join-table` again.
- The test browser's Foundry client settings were set by hand to performance mode Low and 10 fps (2026-12-04); it
  barely helped, and the tests don't depend on them.

## Findings so far (2026-12-04)

- Probe: 21/21 synthetic checks pass. Real MouseMux not tested yet (wire format, modes, suppression, coordinates).
- Foundry baseline on the Table client: one mouse drag moves a token; double-click on an owned token opens its sheet,
  turned toward its seat; click / double-click on a not-owned token does nothing (no select, no target, no sheet);
  Select-drag on the empty map doesn't pan; Hand-drag pans exactly by the drag.
- **Two simultaneous touch drags do not work in core:** two touches are a pan/zoom gesture (the view panned, one
  token stayed, the other ended up 2 right / 3 down). Several pointers on the map need the module's own handling.
