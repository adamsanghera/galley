import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isRegion, parseFigures, textInRegion } from "../../lib/docs/figures.mjs";
import { renderMarkdown } from "../../lib/docs/render.mjs";
import { openStore } from "../../lib/docs/store.mjs";

const DOC = "# Locks\n\nIntro.\n\n![Row lock modes](figures/04.svg)\n\n## Later\n\n![Again](figures/04.svg) and ![remote](https://x.example/a.png)\n";
const SVG = "<svg xmlns='http://www.w3.org/2000/svg' width='200' height='100' viewBox='0 0 200 100'><text x='20' y='30'>FOR UPDATE</text><text x='150' y='80'>blocks <tspan>UPDATE</tspan> &amp; DELETE</text></svg>";

test("a doc's figures are its own images, numbered in order, each repeat of a src counted", () => {
  assert.deepEqual(
    parseFigures(DOC).map((f) => [f.index, f.src, f.ordinal, f.alt, f.heading]),
    [
      [0, "figures/04.svg", 0, "Row lock modes", "Locks"],
      [1, "figures/04.svg", 1, "Again", "Later"],
    ],
  );
  assert.deepEqual(renderMarkdown(DOC, "a.md").html.match(/<span class="figure" data-figure="\d">/g), ['<span class="figure" data-figure="0">', '<span class="figure" data-figure="1">'], "the page tags them the same way, and leaves the URL alone");
});

test("a region is four fractions of the figure, inside it and not empty", () => {
  assert.ok(isRegion({ x: 0, y: 0, w: 1, h: 1 }));
  assert.ok(isRegion({ x: 0.25, y: 0.5, w: 0.5, h: 0.5 }));
  for (const bad of [null, { x: 0, y: 0, w: 0, h: 0.5 }, { x: 0.9, y: 0, w: 0.2, h: 0.1 }, { x: -0.1, y: 0, w: 0.1, h: 0.1 }, { x: "0", y: 0, w: 0.1, h: 0.1 }, { x: 0, y: 0, w: 0.5 }]) assert.equal(isRegion(bad), false, JSON.stringify(bad));
});

test("the text an SVG draws inside a region, by its viewBox, tags stripped and entities read", () => {
  assert.deepEqual(textInRegion(SVG, { x: 0, y: 0, w: 0.5, h: 0.5 }), ["FOR UPDATE"]);
  assert.deepEqual(textInRegion(SVG, { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }), ["blocks UPDATE & DELETE"]);
  assert.deepEqual(textInRegion(SVG, { x: 0, y: 0, w: 1, h: 1 }).length, 2);
  assert.deepEqual(textInRegion("<svg viewBox='100 0 200 100'><text x='150' y='50'>Offset</text></svg>", { x: 0, y: 0, w: 0.5, h: 1 }), ["Offset"], "a viewBox's origin counts");
  assert.deepEqual(textInRegion("<p>not an svg</p>", { x: 0, y: 0, w: 1, h: 1 }), []);
});

test("a region thread pins to its figure by src, follows it when the doc moves around it, and outdates when the doc drops it", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galley-figures-"));
  const store = await openStore(path.join(dir, "home"));
  const file = path.join(dir, "doc.md");
  fs.writeFileSync(file, DOC);
  const human = { name: "adam", kind: "human" };
  try {
    const id = store.createThread({ file, content: DOC, figure: "figures/04.svg", rect: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 }, body: "Why this mode?", author: human });
    let [t] = store.threadsAt(file).threads;
    assert.deepEqual([t.kind, t.figure, t.quote, t.heading], ["figure", { src: "figures/04.svg", index: 0, rect: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 } }, "Row lock modes", "Locks"]);
    assert.equal(t.blockIndex, null);

    const moved = `# New intro\n\nMore first.\n\n${DOC}`;
    fs.writeFileSync(file, moved);
    store.observe(file, moved);
    [t] = store.threadsAt(file).threads;
    assert.deepEqual([t.state === "outdated", t.figure.index], [false, 0], "text around it changed, the figure is still there");

    const second = store.createThread({ file, content: moved, figure: 1, rect: { x: 0, y: 0, w: 1, h: 1 }, body: "And this one?", author: human });
    assert.equal(store.thread(second).thread.figure.index, 1, "a repeat of the src is its own figure");

    const dropped = "# Locks\n\nNo figure now.\n";
    fs.writeFileSync(file, dropped);
    store.observe(file, dropped);
    t = store.threadsAt(file).threads.find((x) => x.id === id);
    assert.deepEqual([t.state, t.figure.index], ["outdated", null]);

    assert.throws(() => store.createThread({ file, content: dropped, figure: 0, rect: { x: 0, y: 0, w: 1, h: 1 }, body: "x", author: human }), /no figure 0\. It embeds none/);
    assert.throws(() => store.createThread({ file, content: DOC, figure: 0, rect: { x: 0, y: 0, w: 2, h: 1 }, body: "x", author: human }), /fractions of the figure/);
  } finally {
    store.close();
  }
});
