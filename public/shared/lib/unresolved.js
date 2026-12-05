/**
 * The pills in both views' file lists counting what waits on whom in a file:
 * {human, agent} unresolved threads by whose turn it is; of `human`,
 * `suggested` those an agent suggests resolving and `answered` those that
 * answer the human's own comments (the rest are agents asking); and in the
 * docs view `fields`, form fields nobody has answered, which wait on you too.
 */
import { escapeHtml } from "./format.js";

export const NONE = Object.freeze({ human: 0, agent: 0, answered: 0, suggested: 0, fields: 0 });

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** `a` plus `b`, side by side. */
export function addCounts(a, b) {
  const sum = (k) => (a[k] ?? 0) + (b[k] ?? 0);
  return { human: sum("human"), agent: sum("agent"), answered: sum("answered"), suggested: sum("suggested"), fields: sum("fields") };
}

/**
 * Pills counting what waits on you, in the colors the cards use: suggested
 * resolves (green), answers to your comments (magenta), then agents asking and
 * empty fields (blue), then what waits on an agent; each left out at zero.
 * `where` ends their titles.
 */
export function unresolvedBadges({ human, agent, answered = 0, suggested = 0, fields = 0 }, where = "") {
  const pill = (side, n, title) => (n ? `<span class="unresolved" data-waiting-on="${side}" title="${escapeHtml(title + where)}">${n}</span>` : "");
  const asks = human - answered - suggested;
  const yours = [asks && plural(asks, "thread"), fields && plural(fields, "empty field")].filter(Boolean).join(" and ");
  return (
    pill("suggested", suggested, `${plural(suggested, "thread")} an agent suggests resolving`) +
    pill("answered", answered, `${plural(answered, "answer")} to your comments`) +
    pill("human", asks + fields, `${yours} waiting on you`) +
    pill("agent", agent, `${plural(agent, "thread")} waiting on an agent`)
  );
}
