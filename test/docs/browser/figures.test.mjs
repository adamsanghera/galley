import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromeMissing, sharedChrome } from "../helpers/browser.mjs";
import { AGENT, HUMAN, startViewer } from "../helpers/viewer.mjs";

const chrome = sharedChrome();
const options = { skip: chromeMissing };
const SVG = "<svg xmlns='http://www.w3.org/2000/svg' width='400' height='200' viewBox='0 0 400 200'><rect width='400' height='200' fill='#eee'/><text x='40' y='60'>FOR UPDATE</text></svg>";
const BARE = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 200'><rect width='400' height='200' fill='#ddd'/></svg>";

test("dragging across a figure opens the composer on that region, and its thread draws its rectangle there", options, async () => {
  const doc = "# Locks\n\n![Row lock modes](figures/locks.svg)\n\n![No size of its own](figures/bare.svg)\n";
  const viewer = await startViewer({ files: { "plan.md": doc, "figures/locks.svg": SVG, "figures/bare.svg": BARE }, initial: "plan.md", port: 47470 });
  try {
    const file = fs.realpathSync(viewer.file("plan.md"));
    const theirs = viewer.store.createThread({ file, content: doc, figure: 0, rect: { x: 0.5, y: 0.5, w: 0.4, h: 0.4 }, body: "Look here?", author: AGENT });
    const page = await (await chrome()).open(viewer.url);
    await page.waitFor(() => document.querySelector(".figure-region"), { what: "the agent's region" });
    // Regions are percentages of the figure, so they are measured once it has loaded and has a size.
    await page.waitFor(() => [...document.querySelectorAll(".figure img")].every((img) => img.complete && img.offsetWidth > 0), { what: "the figures to load" });
    const placed = await page.eval(() => {
      const frame = document.querySelector('.figure[data-figure="0"]').getBoundingClientRect();
      const region = document.querySelector(".figure-region").getBoundingClientRect();
      return { mark: document.querySelector(".figure-region").dataset.mark, left: (region.left - frame.left) / frame.width, top: (region.top - frame.top) / frame.height, width: region.width / frame.width };
    });
    assert.equal(placed.mark, "turn", "an agent's own thread, asking");
    assert.ok(Math.abs(placed.left - 0.5) < 0.01 && Math.abs(placed.top - 0.5) < 0.01 && Math.abs(placed.width - 0.4) < 0.01, JSON.stringify(placed));
    assert.ok(await page.eval(() => document.querySelector('.figure[data-figure="1"] img').offsetWidth > 0), "a figure with no size of its own still shows");

    await page.eval(() => document.querySelector(".figure-region").click());
    await page.waitFor(() => document.querySelector(`#rail .thread.expanded`)?.dataset.thread, { what: "its thread to open" });
    assert.equal(await page.eval(() => document.querySelector("#rail .thread.expanded").dataset.thread), String(theirs));

    await page.eval(() => {
      const frame = document.querySelector('.figure[data-figure="0"]');
      const box = frame.getBoundingClientRect();
      const at = (fx, fy) => ({ bubbles: true, button: 0, pointerId: 1, isPrimary: true, clientX: box.left + fx * box.width, clientY: box.top + fy * box.height });
      const img = frame.querySelector("img");
      img.dispatchEvent(new PointerEvent("pointerdown", at(0.05, 0.1)));
      img.dispatchEvent(new PointerEvent("pointermove", at(0.35, 0.45)));
      img.dispatchEvent(new PointerEvent("pointerup", at(0.35, 0.45)));
      img.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await page.waitFor(() => !document.querySelector("#composer").hidden, { what: "the composer" });
    assert.equal(await page.eval(() => document.querySelector("#composer-quote").textContent), "Region of: Row lock modes");
    await page.eval(() => {
      document.querySelector("#composer-text").value = "Is FOR UPDATE right here?";
      document.querySelector("#composer-submit").click();
    });
    await page.waitFor(() => document.querySelectorAll(".figure-region:not(.drawing)").length === 2, { what: "the new region" });
    const mine = viewer.store.threadsAt(file).threads.find((t) => t.messages[0].authorKind === "human");
    assert.equal(mine.figure.index, 0);
    assert.ok(Math.abs(mine.figure.rect.x - 0.05) < 0.01 && Math.abs(mine.figure.rect.w - 0.3) < 0.01 && Math.abs(mine.figure.rect.h - 0.35) < 0.01, JSON.stringify(mine.figure.rect));
    assert.deepEqual(page.errors, []);
  } finally {
    await viewer.close();
  }
});
