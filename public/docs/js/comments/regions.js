/**
 * Comments on regions of the doc's figures. Each figure sits in a frame
 * the server renders (`<span class="figure" data-figure>`, lib/docs/render.mjs).
 * A region thread draws its rectangle there, tinted as its card is, and
 * dragging across a figure draws a new one and opens the composer on it.
 * Rectangles are fractions of the figure (lib/docs/figures.mjs), so they
 * are placed in percentages and follow the figure at any size.
 */
import { $ } from "../dom.js";
import { state } from "../state.js";

// A drag smaller than this, as a fraction of the figure, is a click, not a region.
const MIN_REGION = 0.01;

const pct = (n) => `${(n * 100).toFixed(3)}%`;

function place(el, { x, y, w, h }) {
  Object.assign(el.style, { left: pct(x), top: pct(y), width: pct(w), height: pct(h) });
}

/**
 * Draws every open region thread's rectangle on its figure, and returns
 * them by thread id, so the rail can sit each card level with its own.
 * `markOf(thread)` is how a thread is tinted (marks.js).
 */
export function renderRegions(threads, markOf) {
  for (const el of document.querySelectorAll("#doc .figure-region:not(.drawing)")) el.remove();
  const drawn = new Map();
  for (const t of threads) {
    if (!t.figure || t.figure.index === null || t.status === "resolved") continue;
    const frame = $(`#doc .figure[data-figure="${t.figure.index}"]`);
    if (!frame) continue;
    const el = document.createElement("button");
    el.type = "button";
    el.className = "figure-region";
    el.dataset.thread = t.id;
    el.dataset.mark = markOf(t);
    el.title = `#${t.id}: ${t.messages[0]?.body.slice(0, 80) ?? ""}`;
    place(el, t.figure.rect);
    frame.append(el);
    drawn.set(t.id, el);
  }
  return drawn;
}

/** Marks the active thread's rectangle, as marks.js marks its text. */
export function markActiveRegion(active) {
  for (const el of document.querySelectorAll("#doc .figure-region:not(.drawing)")) el.toggleAttribute("data-active", Number(el.dataset.thread) === active);
}

/** Removes the rectangle being drawn, once its composer closes. */
export function clearDrawing() {
  for (const el of document.querySelectorAll("#doc .figure-region.drawing")) el.remove();
}

/** The fraction of the frame's width and height the pointer is at, kept inside it. */
function fractionAt(frame, event) {
  const box = frame.getBoundingClientRect();
  const clamp = (n) => Math.min(1, Math.max(0, n));
  return { fx: clamp((event.clientX - box.left) / box.width), fy: clamp((event.clientY - box.top) / box.height) };
}

/**
 * Lets the human draw a region by dragging across a figure. When the drag
 * ends, `onRegion({figure, rect, el})` gets the figure's number, the
 * rectangle as fractions, and the drawn element, which stays until
 * clearDrawing().
 */
export function wireRegionDrawing(onRegion) {
  let drag = null;
  // The click that ends a drag would open the figure in a tab (doc.js) and close the composer the drag opens; a plain click still does what it did.
  let dragged = false;
  $("#doc").addEventListener(
    "click",
    (event) => {
      if (!dragged) return;
      dragged = false;
      event.stopPropagation();
      event.preventDefault();
    },
    true,
  );
  $("#doc").addEventListener("pointerdown", (event) => {
    const frame = event.target.closest(".figure");
    if (!frame || event.button !== 0 || event.target.closest(".figure-region") || !state.comments.enabled) return;
    // Not a native image drag, and not a text selection across the doc.
    event.preventDefault();
    clearDrawing();
    const el = document.createElement("div");
    el.className = "figure-region drawing";
    frame.append(el);
    const { fx, fy } = fractionAt(frame, event);
    drag = { frame, el, x0: fx, y0: fy, rect: { x: fx, y: fy, w: 0, h: 0 } };
    place(el, drag.rect);
    frame.setPointerCapture(event.pointerId);
  });
  $("#doc").addEventListener("pointermove", (event) => {
    if (!drag) return;
    const { fx, fy } = fractionAt(drag.frame, event);
    drag.rect = { x: Math.min(drag.x0, fx), y: Math.min(drag.y0, fy), w: Math.abs(fx - drag.x0), h: Math.abs(fy - drag.y0) };
    place(drag.el, drag.rect);
  });
  $("#doc").addEventListener("pointerup", () => {
    if (!drag) return;
    const { frame, el, rect } = drag;
    drag = null;
    if (rect.w < MIN_REGION || rect.h < MIN_REGION) {
      el.remove();
      return;
    }
    dragged = true;
    onRegion({ figure: Number(frame.dataset.figure), rect, el });
  });
}
