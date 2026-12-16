/** A hub tab can be hidden while the document itself remains visible. */
export function watchVisible(root: HTMLElement, change: (visible: boolean) => void) {
  let shown = false, disposed = false;
  function check() {
    if (disposed) return;
    const next = !document.hidden && root.getClientRects().length > 0;
    if (next === shown) return;
    shown = next;
    change(shown);
  }
  const size = new ResizeObserver(check);
  size.observe(root);
  document.addEventListener("visibilitychange", check);
  check();
  return () => {
    disposed = true;
    size.disconnect();
    document.removeEventListener("visibilitychange", check);
  };
}

/** The transport owns time. Paint once on return, including a track that ended offscreen. */
export function playbackFrames(root: HTMLElement, playing: () => boolean, paint: () => void) {
  let frame: number | undefined, visible = false;
  function refresh() {
    if (!visible) return;
    paint();
    if (!playing()) stop();
    else if (frame === undefined) frame = requestAnimationFrame(tick);
  }
  function tick() {
    frame = undefined;
    refresh();
  }
  function stop() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
  }
  const disconnect = watchVisible(root, shown => {
    visible = shown;
    if (shown) refresh();
    else stop();
  });
  return { refresh, dispose() { visible = false; stop(); disconnect(); } };
}
