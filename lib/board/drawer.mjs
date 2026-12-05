/**
 * A card's drawer: everything about one card, down the right side of its
 * board while the board traces its chain (/p/<project>/card/<name>). The
 * kanban column is too narrow for a card's note, its asks and their
 * replies, and its history, which is the drawer's reason to exist: when
 * the card appeared, each move it made, how long it waited, and what the
 * human answered. Closing it is a link back to the board.
 */
import { cardName } from "./model.mjs";
import { analyze, escapeHtml, prLink, renderAsk } from "./render.mjs";

/**
 * How a card changed between two revisions, in words: "added", "Not
 * started → In progress", "PR #816", "note: ...", and so on, or [] when it
 * didn't. Statuses, phases and cards it waits on go by the names the board
 * shows, as of the later revision.
 */
export function describeChanges(before, after, id) {
  const was = before?.items.find((i) => String(i.id) === String(id));
  const now = after?.items.find((i) => String(i.id) === String(id));
  if (!was && !now) return [];
  if (!was) return ["added"];
  if (!now) return ["removed"];
  const status = (s) => after.statuses.find((x) => x.id === s)?.label ?? before.statuses.find((x) => x.id === s)?.label ?? s;
  const phase = (p) => after.phases.find((x) => x.id === p)?.label ?? p ?? "none";
  const card = (d) => cardName(after.items.find((i) => String(i.id) === String(d)) ?? before.items.find((i) => String(i.id) === String(d)) ?? { id: d });
  const lines = [];
  if (was.status !== now.status) lines.push(`${status(was.status)} → ${status(now.status)}`);
  if (was.title !== now.title) lines.push(`renamed from "${was.title}"`);
  if (was.pr !== now.pr) lines.push(now.pr ? `PR #${now.pr}` : "PR removed");
  if (was.repo !== now.repo) lines.push(now.repo ? `PR repo ${now.repo}` : "PR repo removed");
  if (was.phase !== now.phase) lines.push(`phase ${phase(was.phase)} → ${phase(now.phase)}`);
  if (was.kind !== now.kind) lines.push(now.kind === "op" ? "now a step done by hand" : "no longer a step done by hand");
  if (was.label !== now.label) lines.push(now.label ? `called ${now.label}` : "label removed");
  if (JSON.stringify(was.deps) !== JSON.stringify(now.deps)) lines.push(now.deps.length ? `waits on ${now.deps.map(card).join(", ")}` : "waits on nothing");
  if (was.note !== now.note) lines.push(now.note ? `note: ${now.note}` : "note removed");
  return lines;
}

/**
 * The drawer for `item` on `board`: `asks` are all of the board's asks
 * (lib/board/store.mjs), `history` its revisions, `cardHref(card)` links a
 * card, `closeHref` goes back to the whole board, and `ago(iso)` says when.
 */
export function renderDrawer(board, item, { asks, history, cardHref, closeHref, ago }) {
  const facts = analyze(board);
  const id = String(item.id);
  const status = board.statuses.find((s) => s.id === item.status)?.label ?? item.status;
  const phase = board.phases.find((p) => p.id === item.phase);
  const pr = prLink(board, item);
  const link = (card) => `<a href="${escapeHtml(cardHref(card))}">${escapeHtml(cardName(card))}. ${escapeHtml(card.title)}</a>`;
  const waitsOn = item.deps.map((d) => facts.byId.get(String(d))).filter(Boolean);
  const unblocks = board.items.filter((c) => c.deps.map(String).includes(id));
  const mine = asks.filter((a) => a.cardId === id);

  // The card's history, newest first: each revision in which it changed.
  const moves = [];
  for (let i = 0; i < history.length; i++) {
    const changes = describeChanges(i ? history[i - 1].board : null, history[i].board, item.id);
    if (changes.length) moves.push({ ...history[i], changes });
  }
  moves.reverse();

  const badges = [
    `<span class="drawer-status s-${escapeHtml(item.status)}">${escapeHtml(status)}</span>`,
    phase ? `<span class="chip"><span class="dot" style="background:${escapeHtml(phase.color ?? "#64748b")}"></span>${escapeHtml(phase.label)}</span>` : "",
    item.kind === "op" ? `<span class="tag op">by hand</span>` : "",
    facts.isReady(item) ? `<span class="tag ready">ready</span>` : "",
    pr ? `<a href="${escapeHtml(pr.href)}">${escapeHtml(pr.text)}</a>` : "",
  ].join("");
  const list = (cards) => (cards.length ? `<ul>${cards.map((c) => `<li>${link(c)}</li>`).join("")}</ul>` : `<p class="muted">None.</p>`);
  return `<aside class="drawer" aria-label="Card ${escapeHtml(cardName(item))}">
  <a class="drawer-close" href="${escapeHtml(closeHref)}" title="Back to the board (Esc)" aria-label="Back to the board">×</a>
  <h2><b>${escapeHtml(cardName(item))}.</b> ${escapeHtml(item.title)}</h2>
  <div class="drawer-facts">${badges}</div>
  ${item.note ? `<p class="drawer-note">${escapeHtml(item.note)}</p>` : ""}
  ${mine.length ? `<h3>Asks</h3>${mine.map((a) => renderAsk(a, { thread: true })).join("")}` : ""}
  <h3>Waits on</h3>${list(waitsOn)}
  <h3>Unblocks</h3>${list(unblocks)}
  <h3>History</h3>
  <ol class="drawer-history">${moves.map((m) => `<li><span class="muted">v${m.seq} · ${escapeHtml(ago(m.writtenAt))} · ${escapeHtml(m.author)}</span>${m.changes.map((c) => `<div>${escapeHtml(c)}</div>`).join("")}</li>`).join("")}</ol>
</aside>`;
}
