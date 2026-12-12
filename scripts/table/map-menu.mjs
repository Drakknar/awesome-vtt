import { currentTool, setTool, toggleTool, zoom, resetZoom } from "./canvas-tools.mjs";
import { tokenAt } from "./auto-tool.mjs";

/**
 * The map menu: a right-click (without dragging) on an empty part of the map opens the map tools there, turned toward
 * the nearest seat: Auto, Select, Hand, Target and Ruler, the zoom buttons and My token (that seat's character).
 * Right-drag still pans the map, and a right-click on a token still opens Foundry's token HUD.
 */

/** A right-button press that moves further than this (px) is a pan, not a click. */
const CLICK_SLOP = 6;

/** The menu's buttons, top to bottom; `keepOpen` ones can be pressed again (zoom). */
const ITEMS = [
  { action: "tool", tool: "auto", icon: "fa-arrow-pointer", label: "AVTT.Pill.AutoShort", hint: "AVTT.Pill.Auto" },
  { action: "tool", tool: "select", icon: "fa-expand", label: "AVTT.Pill.Select" },
  { action: "tool", tool: "hand", icon: "fa-hand", label: "AVTT.Pill.Hand" },
  { action: "tool", tool: "target", icon: "fa-bullseye", label: "AVTT.Pill.Target" },
  { action: "tool", tool: "ruler", icon: "fa-ruler", label: "AVTT.Pill.Ruler" },
  { separator: true },
  { action: "zoom", direction: 1, icon: "fa-magnifying-glass-plus", label: "AVTT.Pill.ZoomIn", keepOpen: true },
  { action: "resetZoom", icon: "fa-magnifying-glass", label: "AVTT.Pill.ResetZoom", keepOpen: true },
  { action: "zoom", direction: -1, icon: "fa-magnifying-glass-minus", label: "AVTT.Pill.ZoomOut", keepOpen: true },
  { separator: true },
  { action: "focusToken", icon: "fa-crosshairs", label: "AVTT.Pill.Focus" }
];

export default class MapMenu {
  /**
   * @param {import("./overlay.mjs").default} overlay
   */
  constructor(overlay) {
    this.overlay = overlay;
    /** The seat the open menu is turned toward. */
    this.seat = null;
    /** Right-button presses on the map, by pointer id: where they started. */
    this.presses = new Map();
    this.element = this.#build();
    window.addEventListener("pointerdown", this.#onPointerDown.bind(this), { capture: true });
    window.addEventListener("pointerup", this.#onPointerUp.bind(this), { capture: true });
    window.addEventListener("pointercancel", e => this.presses.delete(e.pointerId), { capture: true });
    window.addEventListener("keydown", e => { if ( (e.key === "Escape") && this.isOpen ) this.close(); });
  }

  get isOpen() {
    return !this.element.hidden;
  }

  #build() {
    const el = document.createElement("menu");
    el.className = "avtt-map-menu";
    el.setAttribute("aria-label", game.i18n.localize("AVTT.Pill.MapTools"));
    el.hidden = true;
    for ( const item of ITEMS ) {
      if ( item.separator ) {
        el.append(Object.assign(document.createElement("li"), { className: "avtt-map-menu-sep", role: "separator" }));
        continue;
      }
      const li = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      Object.assign(button.dataset, { action: item.action, ...(item.tool && { tool: item.tool }),
        ...(item.direction && { direction: String(item.direction) }), ...(item.keepOpen && { keepOpen: "" }) });
      if ( item.hint ) button.setAttribute("aria-description", game.i18n.localize(item.hint));
      const icon = document.createElement("i");
      icon.className = `fa-solid ${item.icon}`;
      icon.inert = true;
      button.append(icon, document.createTextNode(` ${game.i18n.localize(item.label)}`));
      li.append(button);
      el.append(li);
    }
    el.addEventListener("click", this.#onClick.bind(this));
    return el;
  }

  /* -------------------------------------------- */
  /*  Opening on a right-click                    */
  /* -------------------------------------------- */

  /**
   * A press anywhere: closes the open menu unless it is on it; a right-button press on the map is remembered.
   * @param {PointerEvent} event
   */
  #onPointerDown(event) {
    // Any press outside the open menu closes it (and goes on to do what it does).
    if ( this.isOpen && !this.element.contains(event.target) ) this.close();
    if ( (event.button !== 2) || !event.isTrusted || (event.target?.id !== "board") || !canvas?.ready ) return;
    this.presses.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }

  /**
   * A right-button release close to its press, over no token, opens the menu there.
   * @param {PointerEvent} event
   */
  #onPointerUp(event) {
    const press = this.presses.get(event.pointerId);
    if ( !press || (event.button !== 2) ) return;
    this.presses.delete(event.pointerId);
    if ( Math.hypot(event.clientX - press.x, event.clientY - press.y) > CLICK_SLOP ) return;
    if ( !canvas?.ready || tokenAt(canvas.canvasCoordinatesFromClient(press)) ) return;
    this.open(press.x, press.y);
  }

  /**
   * The seat whose edge anchor is nearest to a screen point.
   * @param {number} x
   * @param {number} y
   * @returns {import("./seat.mjs").default|null}
   */
  nearestSeat(x, y) {
    const { innerWidth: W, innerHeight: H } = window;
    const anchor = ({ side, along }) => ({
      bottom: [along * W, H], top: [along * W, 0], left: [0, along * H], right: [W, along * H]
    })[side];
    let best = null;
    let bestDistance = Infinity;
    for ( const s of this.overlay.seats.values() ) {
      const [ax, ay] = anchor(s.seat);
      const distance = Math.hypot(x - ax, y - ay);
      if ( distance < bestDistance ) [best, bestDistance] = [s, distance];
    }
    return best;
  }

  /**
   * Open the menu at a screen point, turned toward the nearest seat and kept on the screen.
   * @param {number} x
   * @param {number} y
   */
  open(x, y) {
    this.seat = this.nearestSeat(x, y);
    const el = this.element;
    if ( !el.isConnected ) this.overlay.element.append(el);
    const color = this.seat?.config.color;
    el.style.setProperty("--seat-color", color ?? "var(--avtt-border)");
    el.style.setProperty("--seat-ink", this.seat?.element.style.getPropertyValue("--seat-ink") || "#111");
    el.style.setProperty("--menu-rotation", `${this.seat?.seat.rotation ?? 0}deg`);
    Object.assign(el.style, { left: `${x}px`, top: `${y}px` });
    this.refresh();
    el.hidden = false;
    // Shift it back inside the screen (its turned box may reach past an edge).
    const r = el.getBoundingClientRect();
    const margin = 4;
    const dx = Math.max(margin - r.left, 0) - Math.max(r.right - (window.innerWidth - margin), 0);
    const dy = Math.max(margin - r.top, 0) - Math.max(r.bottom - (window.innerHeight - margin), 0);
    Object.assign(el.style, { left: `${x + dx}px`, top: `${y + dy}px` });
  }

  close() {
    this.element.hidden = true;
    this.seat = null;
  }

  /** Mark the active map tool (also called whenever the tool changes). */
  refresh() {
    const tool = currentTool();
    for ( const b of this.element.querySelectorAll('[data-action="tool"]') ) {
      const active = b.dataset.tool === tool;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    }
  }

  /* -------------------------------------------- */
  /*  Actions                                     */
  /* -------------------------------------------- */

  /**
   * Run a menu button's action; the menu closes first, except after a zoom button (which can be pressed again).
   * @param {MouseEvent} event
   */
  #onClick(event) {
    const button = event.target.closest("button[data-action]");
    if ( !button ) return;
    const seat = this.seat;
    if ( !("keepOpen" in button.dataset) ) this.close();
    const { action, tool, direction } = button.dataset;
    switch ( action ) {
      // Ruler and Target toggle back to Auto.
      case "tool":
        if ( ["ruler", "target"].includes(tool) ) toggleTool(tool);
        else setTool(tool);
        break;
      case "zoom": zoom(Math.sign(Number(direction))); break;
      case "resetZoom": resetZoom(); break;
      case "focusToken": seat?.focusToken(); break;
    }
  }
}
