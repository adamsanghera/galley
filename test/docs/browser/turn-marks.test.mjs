import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromeMissing, sharedChrome } from "../helpers/browser.mjs";
import { AGENT, HUMAN, startViewer } from "../helpers/viewer.mjs";
import { highlighted } from "../helpers/viewer-page.mjs";

const chrome = sharedChrome();
const options = { skip: chromeMissing };

test("a doc's highlights and outline ticks tell an answered comment from an agent asking and from waiting on the agent", options, async () => {
  const doc = "# Plan\n\n## One\n\nMine, answered.\n\n## Two\n\nThe agent asks.\n\n## Three\n\nStill with the agent.\n";
  const viewer = await startViewer({ files: { "plan.md": doc }, initial: "plan.md", port: 47460 });
  try {
    const file = fs.realpathSync(viewer.file("plan.md"));
    const mine = viewer.store.createThread({ file, content: doc, line: 5, body: "Why?", author: HUMAN });
    viewer.store.reply(mine, "Because.", AGENT);
    viewer.store.createThread({ file, content: doc, line: 9, body: "Can you check this?", author: AGENT });
    viewer.store.createThread({ file, content: doc, line: 13, body: "Fix this", author: HUMAN });
    const page = await (await chrome()).open(viewer.url);
    await page.waitFor(() => document.querySelectorAll(".toc-mark").length === 3, { what: "three ticks" });
    assert.deepEqual(await highlighted(page, "answered"), ["Mine, answered."]);
    assert.deepEqual(await highlighted(page, "turn"), ["The agent asks."]);
    assert.deepEqual(await highlighted(page, "open"), ["Still with the agent."]);
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll(".toc-mark")].map((m) => m.dataset.kind).sort()), ["answered", "open", "turn"]);
  } finally {
    await viewer.close();
  }
});
