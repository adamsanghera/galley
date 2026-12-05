import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describeChanges } from "../../lib/board/drawer.mjs";
import { emptyBoard } from "../../lib/board/model.mjs";
import { openBoardStore } from "../../lib/board/store.mjs";
import { startServer } from "../../lib/server.mjs";
import { openStore } from "../../lib/store.mjs";

const card = (id, extra = {}) => ({ id, title: `Card ${id}`, status: "todo", deps: [], ...extra });
const boardOf = (...items) => ({ ...emptyBoard("Plan"), phases: [{ id: "p1", label: "Housekeeping", color: "#0ea5e9" }], items });

test("a card's history reads in the board's own words", () => {
  const before = boardOf(card(1), card(2, { label: "2a" }));
  const after = boardOf(card(1), card(2, { label: "2a", status: "pr", pr: 816, deps: [1], phase: "p1", note: "CI green" }));
  assert.deepEqual(describeChanges(before, after, 2), ["Not started → PR open", "PR #816", "phase none → Housekeeping", "waits on 1", "note: CI green"]);
  assert.deepEqual(describeChanges(null, before, 1), ["added"]);
  assert.deepEqual(describeChanges(before, boardOf(card(2, { label: "2a" })), 1), ["removed"]);
  assert.deepEqual(describeChanges(before, before, 1), []);
});

test("a card's page opens its drawer; the board alone has none; and Reply leaves an ask open, waiting on the agent", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "galley-drawer-"));
  const boards = await openBoardStore(home);
  const agent = { name: "agent", kind: "agent", session: "s" };
  const { key } = boards.init({ worktree: home, feat: "plan", board: boardOf(card(1), card(2, { deps: [1], note: "Draft is in the session." }), card(3, { deps: [2] })), author: agent });
  const id = boards.ask(key, "2", "send the correction", agent);
  const after = boards.cursor(key);
  const started = await startServer({ home, port: 0, store: await openStore(home), boards });
  try {
    const main = await (await fetch(`${started.origin}/p/plan/card/2?main`)).text();
    const drawer = /<aside class="drawer"[\s\S]*<\/aside>/.exec(main)?.[0];
    assert.ok(drawer, "the card's page has its drawer");
    assert.match(drawer, /<a class="drawer-close" href="\/p\/plan\/"/);
    assert.match(drawer, /Draft is in the session\./);
    assert.match(drawer, /<h3>Waits on<\/h3><ul><li><a href="\/p\/plan\/card\/1">1\. Card 1<\/a>/);
    assert.match(drawer, /<h3>Unblocks<\/h3><ul><li><a href="\/p\/plan\/card\/3">3\. Card 3<\/a>/);
    assert.match(drawer, /<form class="ask-reply-form" data-ask="\d+">/);
    assert.doesNotMatch(await (await fetch(`${started.origin}/p/plan/?main`)).text(), /class="drawer"/);

    const post = (body) => fetch(`${started.origin}/api/asks/${id}/reply`, { method: "POST", headers: { origin: started.origin, "content-type": "application/json" }, body: JSON.stringify(body) });
    assert.equal((await post({ body: "  " })).status, 400);
    assert.equal((await post({ body: "which chat?" })).status, 200);
    const [ask] = boards.asks(key);
    assert.deepEqual([ask.status, ask.waitingOn, ask.answer], ["open", "agent", "which chat?"]);
    assert.deepEqual(boards.answeredSince(key, after).map((a) => a.id), [id], "a reply wakes board wait");
  } finally {
    started.server.closeAllConnections();
    started.server.close();
  }
});
