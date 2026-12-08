/**
 * mdview as a peanut app: one document type, a Markdown file keyed by its
 * realpath, whose threads sit on its blocks. It shares galley's one store
 * with the diff view's app (lib/peanut.mjs).
 *
 * markdown.block parses with mdview's own markdown-it (lib/render.mjs), so
 * a thread's block is the same block the page tags with data-block, front
 * matter and plugins included. A field's answer (fields.mjs) is a thread
 * pinned by the field's id instead, so editing its prompt never outdates it.
 */
import fs from "node:fs";
import path from "node:path";
import { AnchorError, markdownBlock } from "peanut";
import { isRegion, parseFigures } from "./figures.mjs";
import { blockTokens, parseFields } from "./render.mjs";

export const DOC = "mdview.doc";
// Its own name, not peanut's markdown.block: galley's store holds the diff view's descriptions too, whose renderer finds other blocks.
export const BLOCK = "mdview.block";
export const FIELD = "mdview.field";
export const REGION = "mdview.region";

/** A file's text, or null when it cannot be read. */
export function readOrNull(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

// A revision's fields by its sha256, so placing every field thread on a doc parses it once. (The figures' cache below keeps as many.)
const fieldCache = new Map();
const PARSED_REVISIONS_MAX = 64;

function revisionFields(revision) {
  let fields = fieldCache.get(revision.sha256);
  if (!fields) {
    fields = parseFields(revision.content);
    if (fieldCache.size >= PARSED_REVISIONS_MAX) fieldCache.delete(fieldCache.keys().next().value);
    fieldCache.set(revision.sha256, fields);
  }
  return fields;
}

/** The usable field with `id` in a revision, or null when it is gone or its id is shared. */
function findField(revision, id) {
  return revisionFields(revision).find((f) => f.id === id && !f.error) ?? null;
}

/** mdview.field: a field's answer, pinned by {id}. Placed like a block, so the page and CLI read it the same way. */
const fieldAnchor = {
  name: FIELD,
  create(revision, { id }) {
    const field = findField(revision, id);
    if (!field) {
      const shared = revisionFields(revision).find((f) => f.id === id);
      throw new AnchorError(shared ? shared.error : `This doc has no field "${id}".`);
    }
    return { anchor: { id }, quote: field.prompt };
  },
  place(anchor, revision) {
    const field = findField(revision, anchor.id);
    return field && { blockIndex: field.blockIndex, lines: field.lines, heading: field.heading };
  },
  label: (anchor) => `field "${anchor.id}"`,
  excerpt: (anchor, placement, revision) => findField(revision, anchor.id)?.prompt ?? "",
};

// A revision's figures by its sha256, so placing every region thread on a doc parses it once.
const figureCache = new Map();

function revisionFigures(revision) {
  let figures = figureCache.get(revision.sha256);
  if (!figures) {
    figures = parseFigures(revision.content);
    if (figureCache.size >= PARSED_REVISIONS_MAX) figureCache.delete(figureCache.keys().next().value);
    figureCache.set(revision.sha256, figures);
  }
  return figures;
}

/**
 * mdview.region: a rectangle on one of the doc's figures (figures.mjs),
 * pinned by the figure's src as the doc writes it and which repeat of it,
 * and the rectangle as fractions of the figure. spec names the figure by
 * its number in the doc ({figure: 2}) or its src ({figure: "figures/flow.svg"}),
 * and gives {rect: {x, y, w, h}}. The thread outdates when the doc no
 * longer embeds that figure; a figure redrawn under the same name keeps it.
 */
const regionAnchor = {
  name: REGION,
  create(revision, { figure, rect }) {
    const figures = revisionFigures(revision);
    const found = typeof figure === "number" ? figures[figure] : figures.find((f) => f.src === figure);
    if (!found) {
      const named = figures.map((f) => `${f.index}: ${f.src}`).join(", ");
      throw new AnchorError(`This doc has no figure ${JSON.stringify(figure)}.${named ? ` It has ${named}.` : " It embeds none."}`);
    }
    if (!isRegion(rect)) throw new AnchorError("A region is {x, y, w, h}, fractions of the figure from 0 to 1, inside it and not empty.");
    const { x, y, w, h } = rect;
    return { anchor: { src: found.src, ordinal: found.ordinal, rect: { x, y, w, h } }, quote: found.alt };
  },
  place(anchor, revision) {
    const found = revisionFigures(revision).find((f) => f.src === anchor.src && f.ordinal === anchor.ordinal);
    return found && { figureIndex: found.index, lines: found.lines, heading: found.heading };
  },
  label: (anchor) => `region of ${anchor.src}`,
  excerpt: (anchor, placement, revision) => revisionFigures(revision).find((f) => f.src === anchor.src && f.ordinal === anchor.ordinal)?.alt ?? "",
};

export const mdviewApp = {
  name: "mdview",
  anchorTypes: [markdownBlock({ tokenize: blockTokens, name: BLOCK }), fieldAnchor, regionAnchor],
  documentTypes: [
    {
      name: DOC,
      noun: "doc",
      anchorTypes: [BLOCK, FIELD, REGION],
      readContent(key) {
        const content = readOrNull(key);
        return content === null ? null : { content };
      },
      displayName: (key) => path.basename(key),
    },
  ],
};
