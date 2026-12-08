/**
 * A doc's figures, the images it embeds from files beside it
 * (`![what it shows](figures/flow.svg)`), and what lies inside a region of
 * one. A comment on a region of a figure (peanut-app.mjs, mdview.region)
 * pins to the figure's `src` as the doc writes it, so it survives the
 * figure being redrawn under the same name, and to a rectangle given as
 * fractions of the figure (0 to 1), so it stays put however the page
 * scales it.
 *
 * Figures are numbered in doc order, the way the page tags them
 * (`data-figure`, render.mjs); images with a scheme (https:, data:) are
 * not figures, since they aren't the doc's own files.
 */
import { blockTokens, isFigureSrc } from "./render.mjs";

export { isFigureSrc };

/**
 * The figures in `src`: [{index, src, ordinal, alt, lines, heading}].
 * `ordinal` counts earlier figures with the same src, `lines` are 1-based
 * and inclusive in the file, and `heading` is the text of the heading the
 * figure sits under, or null.
 */
export function parseFigures(src) {
  const { tokens, lineOffset } = blockTokens(src);
  const figures = [];
  const seen = new Map();
  let heading = null;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type === "heading_open") heading = tokens[i + 1]?.content ?? null;
    if (token.type !== "inline") continue;
    for (const child of token.children ?? []) {
      if (child.type !== "image") continue;
      const imageSrc = child.attrGet("src");
      if (!isFigureSrc(imageSrc)) continue;
      const ordinal = seen.get(imageSrc) ?? 0;
      seen.set(imageSrc, ordinal + 1);
      figures.push({
        index: figures.length,
        src: imageSrc,
        ordinal,
        alt: child.content,
        lines: token.map ? [token.map[0] + 1 + lineOffset, token.map[1] + lineOffset] : null,
        heading,
      });
    }
  }
  return figures;
}

/** Whether `rect` is a region of a figure: {x, y, w, h}, fractions of it, inside it and not empty. */
export function isRegion(rect) {
  if (!rect || typeof rect !== "object") return false;
  const { x, y, w, h } = rect;
  const fractions = [x, y, w, h].every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1);
  return fractions && w > 0 && h > 0 && x + w <= 1 + 1e-9 && y + h <= 1 + 1e-9;
}

const attr = (attrs, name) => new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(attrs)?.[1] ?? null;
const decode = (text) =>
  text
    .replace(/<[^>]*>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

/**
 * The text an SVG draws inside `rect` (fractions of the drawing, as a
 * region's are): each `<text>` element whose anchor point falls inside it,
 * in source order. The SVG's viewBox maps fractions to its coordinates,
 * or its width and height when it has no viewBox. [] when neither is
 * there, or for anything that isn't an SVG.
 */
export function textInRegion(svg, rect) {
  const open = /<svg\b([^>]*)>/i.exec(svg)?.[1];
  if (!open) return [];
  const box = attr(open, "viewBox")?.trim().split(/[\s,]+/).map(Number);
  const [minX, minY, width, height] =
    box?.length === 4 && box.every(Number.isFinite) ? box : [0, 0, Number.parseFloat(attr(open, "width")), Number.parseFloat(attr(open, "height"))];
  if (!(width > 0 && height > 0)) return [];
  const left = minX + rect.x * width;
  const top = minY + rect.y * height;
  const right = left + rect.w * width;
  const bottom = top + rect.h * height;
  const texts = [];
  for (const [, attrs, inner] of svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi)) {
    const x = Number.parseFloat(attr(attrs, "x"));
    const y = Number.parseFloat(attr(attrs, "y"));
    const text = decode(inner);
    if (text && x >= left && x <= right && y >= top && y <= bottom) texts.push(text);
  }
  return texts;
}
