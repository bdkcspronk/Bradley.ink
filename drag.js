'use strict';

// Dragging that leaves room for scrolling. With a finger, a quick swipe up or down scrolls the page. A sideways or
// diagonal move drags, and so does any move after holding still for a moment. With a mouse, every move drags.
// start(x, y) and move(x, y, dx, dy) get the position on the page, tap(x, y) a press without moving.
// eager: touching it always drags, for small things that nobody scrolls on. A function eager(x, y) says so per place.
function draggable(target, { start, move, tap, eager = false }) {
  const SLOP = 7; // pixels before a press counts as a move
  const HOLD = 220; // thousandths of a second
  let grip = null;

  // Is this move a drag? undefined means that it's too early to tell.
  function decide(x, y) {
    if (!grip) return false;
    if (grip.dragging) return true;
    const dx = Math.abs(x - grip.x), dy = Math.abs(y - grip.y);
    if (Math.hypot(dx, dy) < SLOP) return undefined;
    if (grip.finger && !grip.eager && performance.now() - grip.since < HOLD && dx < 0.6 * dy) {
      grip = null; // the page scrolls
      return false;
    }
    grip.dragging = true;
    // Carry on from here, so nothing jumps.
    grip.x = x;
    grip.y = y;
    if (start) start(x, y);
    return true;
  }

  target.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary) { grip = null; return; } // two fingers: zooming
    if (e.button) return;
    grip = { id: e.pointerId, x: e.clientX, y: e.clientY, since: performance.now(), finger: e.pointerType === 'touch', eager: typeof eager === 'function' ? eager(e.clientX, e.clientY) : eager, dragging: false };
    target.setPointerCapture(e.pointerId);
  });
  target.addEventListener('pointermove', (e) => {
    if (!grip || e.pointerId !== grip.id || !decide(e.clientX, e.clientY)) return;
    const dx = e.clientX - grip.x, dy = e.clientY - grip.y;
    grip.x = e.clientX;
    grip.y = e.clientY;
    if (dx || dy) move(e.clientX, e.clientY, dx, dy);
  });
  target.addEventListener('pointerup', (e) => {
    if (grip && e.pointerId === grip.id && !grip.dragging && tap) tap(e.clientX, e.clientY);
    grip = null;
  });
  target.addEventListener('pointercancel', () => { grip = null; });
  // The browser only lets go of a finger when its first move is claimed here.
  target.addEventListener('touchmove', (e) => {
    if (e.touches.length > 1) { grip = null; return; }
    const finger = e.touches[0];
    if (decide(finger.clientX, finger.clientY) && e.cancelable) e.preventDefault();
  }, { passive: false });
  // No menu while holding
  target.addEventListener('contextmenu', (e) => { if (grip && grip.finger) e.preventDefault(); });
}
