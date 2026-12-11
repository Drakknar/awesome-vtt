# Tests

Browser tests for the table module, run by Claude through the Playwright MCP server (the `playwright` container,
desktop Chromium). Not shipped: `git ship` leaves `tests/` out of the deployed module.

Each `*.pw.js` file is one function `async page => { … }` for the MCP tool `browser_run_code_unsafe`. It returns
JSON: `ok` / `check` for a hard check, or `observation` for a baseline that is only recorded.

## Running them

1. Copy this folder into the container (the MCP reads files only under `/data/output`):
   `pwsh tests/sync-playwright.ps1` → `/data/output/tests/awesome-vtt/`. It also writes `run/<test>.pw.js` for every
   Foundry test: join-table + `foundry/lib/helpers.js` + the test in one function (see below).
2. Call `browser_run_code_unsafe` with `filename: /data/output/tests/awesome-vtt/<folder>/<file>.pw.js` (Foundry
   tests: `run/<file>.pw.js`).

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
The module build under test is whatever is in the test instance's `Data/modules/awesome-vtt` (copy changed files there).

1. `foundry/setup-world.pw.js` (GM, once, or after changing the fixture): launches the world if needed, unpauses,
   turns token vision off on Test Scene, Test Hero + Test Ally owned by Table and seated (bottom-left, top-right), Test
   Goblin not owned; tokens back on fixed squares. It also switches off, in this test world only, the modules that
   kept the slow browser busy for ~30 s after loading (Plutonium, Hero Mancer, Spell Book, the compendium importer
   and the 2014 shared compendium).
2. Any `run/<test>.pw.js`: loads the page fresh as Table (`join-table`: waits for the pills and for dnd5e's item
   registry, installs `window.avttTest`), then runs the test with the helpers from `foundry/lib/helpers.js`.
   - Auto tool: `auto-drag` (default tool, drag, click select / deselect, release without moves), `auto-enemy`
     (target toggle, double-click), `auto-map` (pan, Ruler toggle), `auto-sheet` (double-click → full sheet);
     several pointers: `auto-multi-two` (two characters at once), `auto-multi-same` (two pointers, one character),
     `auto-multi-pan` (token drag + map drag).
   - Core baselines from step 0 (Select tool): `baseline-mouse-drag`, `baseline-two-finger-drag`, `baseline-clicks`,
     `baseline-map-drag`.

Notes:
- Through LiteLLM the MCP doesn't keep the page between calls (each call may start on `about:blank`), and a call ends
  after ~60 s. Hence the `run/` files: join (~30 s) + one short test per call. Keep each test well under 30 s.
- Each check is also written to the page console (`AVTT-TEST PASS|FAIL …`), which the MCP saves as
  `/data/output/console-*.log` (`appdata/playwright-mcp/output/`): readable even when a call times out.
- The container renders without a GPU (SwiftShader): ~3 frames/s, ~0.7 s per acknowledged input event. Input is
  therefore sent through the DevTools protocol and queued without waiting, and tests wait for states, not times.
  Waits poll by interval: Playwright's default (animation frames) is starved on this page.
- Queued input arrives in bursts: several pointers' moves and releases can land in one frame, and a release may come
  with no move before it. The module handles both (see `auto-drag`'s last check and `auto-multi-pan`).
- The test browser's Foundry client settings were set by hand to performance mode Low and 10 fps (2026-12-04); it
  barely helped, and the tests don't depend on them.

## Findings so far (2026-12-04)

- Probe: 21/21 synthetic checks pass. Real MouseMux not tested yet (wire format, modes, suppression, coordinates).
- Foundry baseline on the Table client: one mouse drag moves a token; double-click on an owned token opens its sheet,
  turned toward its seat; Select-drag on the empty map doesn't pan; Hand-drag pans exactly by the drag. (The baseline
  "click on the goblin does nothing" ran with token vision on, where the Table couldn't see the goblin at all.)
- **Two simultaneous touch drags do not work in core:** two touches are a pan/zoom gesture (the view panned, one
  token stayed, the other ended up 2 right / 3 down). Several pointers on the map need the module's own handling.
- Auto tool (step 1/2): all 7 test files pass, 24 checks, including two characters dragged at once.
- Right after loading, dnd5e reads every item compendium's index; token moves queue behind those requests (on this
  slow browser for ~30 s). The pill templates are now preloaded at init so the seats don't wait for it as well.
