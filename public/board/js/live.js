/**
 * Keeps a board page or the home page current: when the store changes (a
 * board written, a comment made), fetches the page's <main> again and swaps
 * it in. It also sends an ask's Done form, which a plain form can't: writes
 * are JSON from galley's own page. And it keeps open what the human opened
 * (<details data-fold>, which start folded), across these swaps and visits.
 * Everything else on these pages is links.
 */
const SETTLE_MS = 150;
// How often a refresh put off by typing is tried again.
const RETRY_MS = 1000;

let timer = null;

const OPENED_KEY = "galley.board.opened";
const opened = new Set(JSON.parse(localStorage.getItem(OPENED_KEY) ?? "[]"));

/** Opens what the human opened before; anything new starts folded. */
function restoreFolds() {
  for (const details of document.querySelectorAll("details[data-fold]")) details.open = opened.has(details.dataset.fold);
}

document.addEventListener(
  "toggle",
  (event) => {
    const key = event.target.dataset?.fold;
    if (!key) return;
    if (event.target.open) opened.add(key);
    else opened.delete(key);
    localStorage.setItem(OPENED_KEY, JSON.stringify([...opened]));
  },
  // toggle doesn't bubble, so it's heard on its way down.
  true,
);
restoreFolds();

/** Whether the human is typing into a form on the page (a note, a reply), which swapping the page would throw away. */
function typing() {
  const field = document.activeElement;
  return Boolean(field?.closest?.("main form") && field.value);
}

async function refresh() {
  if (typing()) {
    // Tried again shortly, rather than on blur, which a window without focus never sends.
    clearTimeout(timer);
    timer = setTimeout(refresh, RETRY_MS);
    return;
  }
  const url = new URL(location.href);
  url.searchParams.set("main", "");
  const res = await fetch(url, { cache: "no-store" });
  if (res.ok) {
    document.querySelector("main").innerHTML = await res.text();
    restoreFolds();
  }
}

const events = new EventSource("/api/store-events");
events.addEventListener("change", () => {
  clearTimeout(timer);
  timer = setTimeout(refresh, SETTLE_MS);
});

// The ask forms, and the field each one sends: Done with an optional note, or a reply that leaves the ask open.
const ASK_FORMS = { "ask-done": { verb: "done", field: "note" }, "ask-reply-form": { verb: "reply", field: "body" } };

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("form.ask-done, form.ask-reply-form");
  if (!form) return;
  event.preventDefault();
  const { verb, field } = ASK_FORMS[[...form.classList].find((c) => c in ASK_FORMS)];
  const button = form.querySelector("button");
  const fail = (message) => {
    button.disabled = false;
    let error = form.nextElementSibling?.classList.contains("ask-error") ? form.nextElementSibling : null;
    if (!error) {
      error = document.createElement("p");
      error.className = "ask-error";
      form.after(error);
    }
    error.textContent = message;
  };
  button.disabled = true;
  let res;
  try {
    res = await fetch(`/api/asks/${form.dataset.ask}/${verb}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ [field]: form.elements[field].value }),
    });
  } catch {
    return fail("Couldn't reach galley. Is it running? Try again.");
  }
  if (!res.ok) return fail((await res.json().catch(() => null))?.error ?? `That failed: ${res.status}`);
  // Sent, so the field is cleared before the refresh, which would otherwise wait for the human to stop "typing".
  form.elements[field].value = "";
  refresh();
});

// Esc closes a card's drawer, as its × does.
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || event.target.closest?.("input, textarea")) return;
  const close = document.querySelector(".drawer-close");
  if (close) location.href = close.href;
});
