import { test } from "node:test";
import assert from "node:assert/strict";
import { chromeMissing, sharedChrome } from "../helpers/browser.mjs";
import { startViewer } from "../helpers/viewer.mjs";

const chrome = sharedChrome();
const options = { skip: chromeMissing };

test("clicking a heading in the outline jumps to it at once, with no animated scroll", options, async () => {
  const filler = Array.from({ length: 60 }, (_, i) => `Paragraph ${i} of filler, long enough to push the next section well down the page.`).join("\n\n");
  const doc = `# Plan\n\n## First\n\n${filler}\n\n## Second\n\n${filler}\n\n## Third\n\nThe end.\n`;
  const viewer = await startViewer({ files: { "plan.md": doc }, initial: "plan.md", port: 47480 });
  try {
    const page = await (await chrome()).open(viewer.url, { width: 1400, height: 800 });
    await page.waitFor(() => document.querySelector('#toc a[data-id="third"]'), { what: "the outline" });
    // Read in the same task as the click, and again once any animation would have run its course: an animated scroll would still be far from its end at the first read.
    const seen = await page.eval(async () => {
      const top = () => Math.round(document.getElementById("third").getBoundingClientRect().top);
      const before = top();
      document.querySelector('#toc a[data-id="third"]').click();
      const atOnce = top();
      await new Promise((r) => setTimeout(r, 600));
      return { before, atOnce, settled: top() };
    });
    assert.ok(seen.before > 2000, `the heading starts far down the page: ${JSON.stringify(seen)}`);
    assert.equal(seen.atOnce, seen.settled, `it is where it ends up as soon as the click is handled: ${JSON.stringify(seen)}`);
  } finally {
    await viewer.close();
  }
});
