/**
 * The module's own token drag, one per pointer, so that several players can move tokens at the same time.
 *
 * Core's drag workflow allows one dragged token per client (TokenLayer#_draggedToken, PIXI's single pointer), so it
 * can't serve several mice. This drag keeps core's rules by using core's own pieces:
 * - a preview clone of the token, drawn in the token layer's preview container, as core's drag does;
 * - the path through Token#findMovementPath with the token's own drag terrain / constrain / measure options (walls,
 *   region terrain and movement cost, as core's drag preview);
 * - the drop through TokenDocument#move with method "dragging", as core's drop does.
 * Not taken over from core: waypoints (Ctrl-click), elevation by wheel, and movement planning contexts.
 */

/** Tokens being dragged (token id → drag): a token follows one pointer at a time. */
const active = new Map();

const LINE = { width: 4, outline: 8, color: 0xffffff, blocked: 0xff4d4d, outlineColor: 0x000000 };

export default class TokenDrag {
  /**
   * Is any token being dragged right now?
   * @type {boolean}
   */
  static get any() {
    return active.size > 0;
  }

  /**
   * Is this token being dragged?
   * @param {Token} token
   * @returns {boolean}
   */
  static isDragged(token) {
    return active.has(token.id);
  }

  /**
   * How many token drags have started so far (to tell whether one started since some moment).
   * @type {number}
   */
  static started = 0;

  /**
   * Start dragging a token, unless another pointer drags it or players can't move now (game paused).
   * @param {Token} token
   * @param {{x: number, y: number}} start  Canvas point where the drag started.
   * @returns {TokenDrag|null}
   */
  static start(token, start) {
    if ( active.has(token.id) || token.isPreview ) return null;
    if ( game.paused && !game.user.isGM ) {
      ui.notifications.warn("GAME.PausedWarning", { localize: true });
      return null;
    }
    return new TokenDrag(token, start);
  }

  /**
   * @param {Token} token
   * @param {{x: number, y: number}} start
   */
  constructor(token, start) {
    this.token = token;
    this.start = { x: start.x, y: start.y };
    const fields = token.document.constructor.MOVEMENT_FIELDS;
    const source = token.document._source;
    /** The token's position when the drag began. */
    this.origin = Object.fromEntries(fields.map(k => [k, source[k]]));
    /** Where the pointer asks the token to go (snapped). */
    this.destination = { ...this.origin };
    /** Core's path to the destination (stops at walls); its last point is where the token would end. */
    this.path = [this.origin];
    this.ended = false;
    active.set(token.id, this);
    TokenDrag.started++;

    // Preview clone, as in PlaceableObject#_initializeDragLeft (but removed on its own, see #end, so other pointers'
    // previews in the same container stay).
    const clone = this.clone = token.clone();
    clone._previewType = "dragging";
    clone._onDragStart();
    clone.visible = false;
    token.layer.preview.addChild(clone);
    clone.draw().then(c => {
      if ( !this.ended ) c.visible = true;
    });

    // Route line and distance, in canvas coordinates.
    this.ruler = token.layer.preview.addChild(new PIXI.Container());
    this.line = this.ruler.addChild(new PIXI.Graphics());
    const style = CONFIG.canvasTextStyle.clone();
    style.fontSize = Math.max(24, Math.round(canvas.dimensions.size / 3));
    this.label = this.ruler.addChild(new foundry.canvas.containers.PreciseText("", style));
    this.label.anchor.set(0.5, 1.2);
  }

  /**
   * Core's drag options for this token (constraints: walls, unless a GM with unconstrained movement).
   * @type {object}
   */
  get #options() {
    const t = this.token;
    return {
      terrainOptions: t._getDragTerrainOptions?.() ?? {},
      constrainOptions: t._getDragConstrainOptions?.() ?? {},
      measureOptions: t._getDragMeasureOptions?.() ?? {}
    };
  }

  /**
   * Follow the pointer.
   * @param {{x: number, y: number}} point  Canvas point of the pointer.
   */
  update(point) {
    if ( this.ended ) return;
    const doc = this.token.document;
    const destination = {
      ...this.origin,
      x: Math.round(this.origin.x + (point.x - this.start.x)),
      y: Math.round(this.origin.y + (point.y - this.start.y))
    };
    if ( !canvas.grid.isGridless ) {
      const snapped = doc.getSnappedPosition(destination);
      destination.x = Math.round(snapped.x);
      destination.y = Math.round(snapped.y);
    }
    if ( (destination.x === this.destination.x) && (destination.y === this.destination.y) ) return;
    this.destination = destination;
    // At most one path search per animation frame (pointers report moves faster than that).
    this.#frame ??= requestAnimationFrame(() => {
      this.#frame = null;
      if ( !this.ended ) this.#plan();
    });
  }

  /** The animation frame of a pending path search. */
  #frame = null;

  /** Find core's path to the destination, then move the preview and draw the route. */
  #plan() {
    const t = this.token;
    const action = t.document.movementAction;
    const waypoints = [
      { ...this.origin, action },
      { ...this.destination, action, snapped: !canvas.grid.isGridless, explicit: true, checkpoint: true }
    ];
    let path;
    try {
      path = t.findMovementPath(waypoints, { ...this.#options, preview: true }).result;
    } catch ( err ) {
      console.warn("awesome-vtt | Token drag: no movement path", err);
      path = waypoints;
    }
    this.path = path.length ? path : [waypoints[0]];
    const end = this.path.at(-1);
    this.blocked = !t.document.constructor.arePositionsEqual(end, this.destination);

    // Preview at the end of the path.
    const preview = this.clone.document;
    if ( (preview.x !== end.x) || (preview.y !== end.y) ) {
      preview.x = end.x;
      preview.y = end.y;
      this.clone.renderFlags.set({ refreshPosition: true });
    }

    // Route: the path, then (when blocked) a red segment to where the pointer is.
    const points = this.path.map(p => t.document.getCenterPoint(p));
    const target = t.document.getCenterPoint(this.destination);
    const g = this.line.clear();
    for ( const [width, color] of [[LINE.outline, LINE.outlineColor], [LINE.width, LINE.color]] ) {
      g.lineStyle({ width, color, alpha: 0.9, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND });
      g.moveTo(points[0].x, points[0].y);
      for ( const p of points.slice(1) ) g.lineTo(p.x, p.y);
    }
    if ( this.blocked ) {
      g.lineStyle({ width: LINE.width, color: LINE.blocked, alpha: 0.9 });
      g.moveTo(points.at(-1).x, points.at(-1).y);
      g.lineTo(target.x, target.y);
    }
    let distance = 0;
    try {
      distance = t.document.measureMovementPath(this.path).distance;
    } catch {}
    const units = canvas.grid.units ? ` ${canvas.grid.units}` : "";
    this.label.text = (this.path.length > 1) ? `${Number(distance.toFixed(2))}${units}` : "";
    this.label.position.set(points.at(-1).x, points.at(-1).y - (canvas.dimensions.size / 2));
  }

  /**
   * Drop: move the token along the found path (core's movement: animation, history, region events).
   * @returns {Promise<boolean>}  Whether a movement was started and completed.
   */
  async drop() {
    if ( this.ended ) return false;
    // The pointer's last position, if its path search hadn't run yet.
    if ( this.#frame ) {
      cancelAnimationFrame(this.#frame);
      this.#frame = null;
      if ( !this.token.destroyed ) this.#plan();
    }
    const path = this.path;
    this.#end();
    const end = path.at(-1);
    const unmoved = (path.length <= 1) || this.token.document.constructor.arePositionsEqual(end, this.origin);
    if ( this.token.destroyed || unmoved ) return false;
    return this.token.document.move(path.slice(1), { ...this.#options, method: "dragging" });
  }

  /** Stop without moving. */
  cancel() {
    this.#end();
  }

  #end() {
    if ( this.ended ) return;
    this.ended = true;
    if ( this.#frame ) cancelAnimationFrame(this.#frame);
    this.#frame = null;
    active.delete(this.token.id);
    const clone = this.clone;
    clone._onDragEnd();
    clone.parent?.removeChild(clone);
    clone.destroy({ children: true });
    if ( this.token._preview === clone ) this.token._preview = null;
    this.ruler.parent?.removeChild(this.ruler);
    this.ruler.destroy({ children: true });
  }
}
