import TokenDrag from "./token-drag.mjs";

/**
 * The Auto map tool (the table's default): what a press on the map does depends on what is under it.
 * - A token the table user owns (the seated characters, so any player's): click selects it, drag moves it (one
 *   TokenDrag per pointer, so players move tokens at the same time), double-click opens its full sheet.
 * - Any other visible token (enemies, neutral and friendly NPCs): click toggles it as a target (the others stay
 *   targeted); the second click of a double-click doesn't toggle it back.
 * - The empty map: press deselects the selected tokens; drag pans the map. Several pointers may pan at once (their
 *   movements add up); while any token is being dragged, the map doesn't pan, so the drag's destination stays put.
 * Right-click (Token HUD, core) and the mouse wheel (zoom) are left to core. Each pointer has its own gesture.
 */

/** Movement (client px) before a press becomes a drag. */
const DRAG_PX = 6;
/** Two clicks within this time (ms) and distance (px) on the same thing are a double-click. */
const DOUBLE_MS = 400;
const DOUBLE_PX = 12;

/**
 * Gestures in progress, per pointer id.
 * @type {Map<string, {kind: "token"|"target"|"map"|"none", token: Token|null, start: {x: number, y: number},
 *   last: {x: number, y: number}, dragging: boolean, drag: TokenDrag|null}>}
 */
const gestures = new Map();

/** The last click of each pointer, for double-clicks. */
const lastClicks = new Map();

/** Pan waiting for the next animation frame (client px, all pointers together). */
let pan = null;

/**
 * Canvas point under a client point.
 * @param {{x: number, y: number}} p
 * @returns {{x: number, y: number}}
 */
const toCanvas = p => canvas.canvasCoordinatesFromClient({ x: p.x, y: p.y });

/**
 * The topmost visible token at a canvas point, or null.
 * @param {{x: number, y: number}} point
 * @returns {Token|null}
 */
export function tokenAt(point) {
  const hits = canvas.tokens.placeables.filter(t => t.visible && !t.isPreview && t.bounds?.contains(point.x, point.y));
  hits.sort((a, b) => (a.document.elevation - b.document.elevation) || (a.document.sort - b.document.sort)
    || (a.zIndex - b.zIndex));
  return hits.at(-1) ?? null;
}

/**
 * Can the table user move this token (and open its sheet)?
 * @param {Token} token
 * @returns {boolean}
 */
const canMove = token => token.document.isOwner;

/** @type {import("./pointers.mjs").MapConsumer} */
export const autoTool = {
  /**
   * Set by canvas-tools.mjs: is the Auto tool the active map tool?
   * @returns {boolean}
   */
  isActive: () => false,

  active() {
    return this.isActive();
  },

  down(p) {
    const token = tokenAt(toCanvas(p));
    const kind = !token ? "map" : (canMove(token) ? "token" : "target");
    if ( kind === "map" ) canvas.tokens.releaseAll();
    const at = { x: p.x, y: p.y };
    gestures.set(p.id, { kind, token, start: at, last: at, dragging: false, drag: null });
    return true;
  },

  move(p) {
    const g = gestures.get(p.id);
    if ( !g ) return;
    if ( !g.dragging ) {
      if ( Math.hypot(p.x - g.start.x, p.y - g.start.y) < DRAG_PX ) return;
      g.dragging = true;
      lastClicks.delete(p.id);
      if ( g.kind === "token" ) {
        g.drag = TokenDrag.start(g.token, toCanvas(g.start));
        if ( g.drag ) g.token.control({ releaseOthers: false });
        else g.kind = "none";
      }
      // Dragging from an enemy does nothing (an unsteady click shouldn't pan the map).
      else if ( g.kind === "target" ) g.kind = "none";
    }
    if ( g.kind === "token" ) g.drag.update(toCanvas(p));
    // No panning while any token is dragged (checked on every move: the token drag may start after the map drag), so
    // that drag's destination doesn't shift under its pointer. The map drag resumes from where its pointer is then.
    else if ( (g.kind === "map") && !TokenDrag.any ) queuePan(p.x - g.last.x, p.y - g.last.y);
    g.last = { x: p.x, y: p.y };
  },

  up(p) {
    let g = gestures.get(p.id);
    if ( !g ) return;
    // Released away from the press with no move seen in between (a busy page or a pointer source may deliver only
    // the release): it was a drag to here, not a click.
    if ( !g.dragging && (Math.hypot(p.x - g.start.x, p.y - g.start.y) >= DRAG_PX) ) {
      this.move(p);
      g = gestures.get(p.id);
    }
    gestures.delete(p.id);
    if ( g.dragging ) {
      if ( g.kind === "token" ) g.drag.drop();
      return;
    }
    click(p, g);
  },

  cancel(p) {
    const g = gestures.get(p.id);
    gestures.delete(p.id);
    g?.drag?.cancel();
  }
};

/**
 * A press released without dragging.
 * @param {import("./pointers.mjs").MapPointer} p
 * @param {object} g  The gesture.
 */
function click(p, g) {
  const last = lastClicks.get(p.id);
  const id = g.token?.id ?? null;
  const double = !!last && (last.id === id) && ((p.time - last.time) < DOUBLE_MS)
    && (Math.hypot(p.x - last.x, p.y - last.y) < DOUBLE_PX);
  if ( double ) lastClicks.delete(p.id);
  else lastClicks.set(p.id, { id, time: p.time, x: p.x, y: p.y });

  if ( g.kind === "token" ) {
    if ( double ) openSheet(g.token);
    else g.token.control({ releaseOthers: true });
  }
  else if ( (g.kind === "target") && !double ) g.token.setTarget(!g.token.isTargeted, { releaseOthers: false });
}

/**
 * The token's full actor sheet, as core's double-click (Token#_onClickLeft2). The table overlay turns it toward the
 * character's seat.
 * @param {Token} token
 */
function openSheet(token) {
  const sheet = token.actor?.sheet;
  if ( !sheet ) return;
  if ( sheet.rendered ) {
    sheet.maximize();
    sheet.bringToFront();
  } else sheet.render(true, { token: token.document });
}

/**
 * Pan the map by a pointer's movement, once per animation frame for all pointers together.
 * @param {number} dx  Client px.
 * @param {number} dy  Client px.
 */
function queuePan(dx, dy) {
  if ( pan ) {
    pan.dx += dx;
    pan.dy += dy;
    return;
  }
  pan = { dx, dy, drags: TokenDrag.started };
  requestAnimationFrame(() => {
    const { dx: x, dy: y, drags } = pan;
    pan = null;
    // A token drag started since this pan was queued (perhaps even ended already, on a busy page several pointers'
    // events can arrive within one frame): its destination was taken on the unpanned map, so don't pan.
    if ( !canvas?.ready || (!x && !y) || TokenDrag.any || (TokenDrag.started !== drags) ) return;
    const scale = canvas.stage.scale.x;
    canvas.pan({ x: canvas.stage.pivot.x - (x / scale), y: canvas.stage.pivot.y - (y / scale) });
  });
}
