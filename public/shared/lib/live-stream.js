/**
 * Live-reload streams that are open only while their tab can be seen.
 *
 * A browser allows six connections to one host over HTTP/1.1, and an
 * EventSource holds one for as long as it is open. Every galley page keeps
 * a stream or two, so a handful of galley tabs left open in the background
 * used all six, and every new page on the server then waited forever for a
 * connection. So a stream closes when its tab is hidden and opens again
 * when the tab is shown; `resume` runs then, since nothing rang for the
 * changes made while it was closed.
 */

/**
 * Opens an EventSource on `url` while the tab is visible. `attach(source)`
 * adds its listeners, each time a source opens. Returns {close()}, which
 * stops it for good (a page moving to another stream).
 */
export function visibleStream(url, attach, { resume = () => {} } = {}) {
  let source = null;
  let stopped = false;
  const open = () => {
    if (source || stopped) return;
    source = new EventSource(url);
    attach(source);
  };
  const shut = () => {
    source?.close();
    source = null;
  };
  const onVisibility = () => {
    if (document.visibilityState === "visible") {
      const wasClosed = !source;
      open();
      if (wasClosed) resume();
    } else {
      shut();
    }
  };
  document.addEventListener("visibilitychange", onVisibility);
  if (document.visibilityState === "visible") open();
  return {
    close() {
      stopped = true;
      shut();
      document.removeEventListener("visibilitychange", onVisibility);
    },
  };
}
