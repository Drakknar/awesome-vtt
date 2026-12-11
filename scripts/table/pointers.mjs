/**
 * Map input from several pointers at once, whatever their source.
 *
 * Every pointer (the browser's mouse, each finger on a touchscreen, and later each mouse delivered by MouseMux) has its
 * own press → move → release sequence. A press on the map (the board canvas) is offered to the active map consumer
 * (e.g. the Auto tool); if it takes the press, that pointer's sequence goes to it and no longer reaches core's canvas.
 * Presses on the seats' panels and buttons (HTML above the map) are left alone.
 *
 * Pointers are plain objects: { id, x, y, button, time }, with `id` unique per pointer and source ("n7" = native
 * pointerId 7) and x, y in client (CSS) pixels.
 */

/**
 * @typedef {object} MapPointer
 * @property {string} id      Unique per pointer and source.
 * @property {number} x       Client X (CSS px).
 * @property {number} y       Client Y (CSS px).
 * @property {number} button  0 = left / primary.
 * @property {number} time    performance.now() of the event.
 */

/**
 * @typedef {object} MapConsumer
 * @property {() => boolean} active                  Whether it takes map presses right now.
 * @property {(p: MapPointer) => boolean} down       A press on the map; true to take this pointer's sequence.
 * @property {(p: MapPointer) => void} move          The pointer moved while pressed.
 * @property {(p: MapPointer) => void} up            The pointer was released.
 * @property {(p: MapPointer) => void} cancel        The sequence was interrupted (pointercancel, lost window).
 */

/** @type {MapConsumer|null} */
let consumer = null;

/** Native pointerIds whose sequence the consumer took. */
const taken = new Set();

/**
 * Set the consumer of map presses (one at a time).
 * @param {MapConsumer|null} c
 */
export function setMapConsumer(c) {
  consumer = c;
}

const isBoard = target => target?.id === "board";

/**
 * A native pointer event as a map pointer.
 * @param {PointerEvent} e
 * @returns {MapPointer}
 */
const native = e => ({ id: `n${e.pointerId}`, x: e.clientX, y: e.clientY, button: e.button, time: e.timeStamp });

/*
 * Only trusted events count: core's canvas.pan() dispatches a synthetic "pointermove" with the last position the map
 * itself saw (see canvas-tools.mjs), which isn't a real movement of any pointer.
 */
/**
 * A press: offered to the consumer when it is on the map with the primary button.
 * @param {PointerEvent} e
 */
function onPointerDown(e) {
  if ( !e.isTrusted || (e.button !== 0) || !isBoard(e.target) || !canvas?.ready || !consumer?.active() ) return;
  if ( !consumer.down(native(e)) ) return;
  taken.add(e.pointerId);
  // Registered on window in the capture phase: this runs before the map's own pointer handling.
  e.stopPropagation();
  e.preventDefault();
}

/**
 * A taken pointer moved.
 * @param {PointerEvent} e
 */
function onPointerMove(e) {
  if ( !e.isTrusted || !taken.has(e.pointerId) ) return;
  e.stopPropagation();
  consumer?.move(native(e));
}

/**
 * A taken pointer was released or its sequence cancelled.
 * @param {PointerEvent} e
 */
function onPointerUp(e) {
  if ( !e.isTrusted || !taken.has(e.pointerId) ) return;
  taken.delete(e.pointerId);
  e.stopPropagation();
  if ( e.type === "pointerup" ) consumer?.up(native(e));
  else consumer?.cancel(native(e));
}

/** Start listening to the browser's own pointers; call once on the table client. */
export function activateNativePointers() {
  window.addEventListener("pointerdown", onPointerDown, { capture: true });
  window.addEventListener("pointermove", onPointerMove, { capture: true });
  window.addEventListener("pointerup", onPointerUp, { capture: true });
  window.addEventListener("pointercancel", onPointerUp, { capture: true });
}
