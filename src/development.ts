/** Meadow-local development UI. Reads state; all transitions belong to main.ts. */
import { cameraCentred } from "./draw";
import type { World } from "./sim";
import "./development.css";

export type DevelopmentState = {
  world: World;
  paused: boolean;
  styles: string[];
  styleIndex: number;
  snapshot: { seed: number; tick: number } | null;
};

export function mountDevelopment(
  canvas: HTMLCanvasElement,
  read: () => DevelopmentState,
  actions: {
    pause: () => void;
    step: () => void;
    restart: () => void;
    newSeed: () => void;
    capture: () => void;
    restore: () => void;
    style: (index: number) => void;
  },
) {
  const root = document.createElement("section");
  root.id = "development";
  root.setAttribute("aria-label", "Meadow development controls");
  root.innerHTML = `
    <div class="dev-bar">
      <div class="dev-heading"><strong>Emeris <span> / meadow</span></strong><span class="dev-state"></span></div>
      <div class="dev-controls">
        <button data-action="pause" title="Pause or resume (K)">Pause</button>
        <button data-action="step" title="Advance one tick while paused (.)">Step</button>
        <button data-action="restart" title="Restart this seed at its original size (Shift+N)">Restart</button>
        <button data-action="newSeed" title="Start a new seed (N)">New seed</button>
        <label>Style <select class="dev-style" aria-label="Appearance style"></select></label>
        <button data-action="capture" title="Replace the in-memory snapshot (P)">Snapshot</button>
        <button data-action="restore" title="Restore the captured world (R)">Restore</button>
        <button class="dev-inspect" aria-expanded="false" aria-controls="dev-inspector">Inspect</button>
      </div>
      <p class="dev-meta"></p>
      <p class="dev-message" role="status">Development controls · snapshots last until the page reloads.</p>
    </div>
    <section id="dev-inspector" aria-label="Read-only entity inspection" hidden>
      <div class="dev-heading"><strong>Inspect <span> / read only</span></strong><button class="dev-close" aria-label="Close inspector">Close</button></div>
      <p>Click near an entity in the meadow, or choose one below.</p>
      <label>Entity <select class="dev-entity"><option value="">Choose an entity</option></select></label>
      <pre class="dev-details" tabindex="0" aria-label="Entity state"></pre>
      <p class="dev-source">Behaviour: src/sim/identity.ts<br>Appearance: src/style.ts</p>
      <button class="dev-copy">Copy details for your agent</button>
      <textarea class="dev-copy-fallback" aria-label="Details to copy manually" readonly hidden></textarea>
    </section>`;
  document.body.append(root);
  document.body.classList.add("has-development");

  function element<T extends HTMLElement>(selector: string): T {
    return root.querySelector<T>(selector)!;
  }
  const pause = element<HTMLButtonElement>('[data-action="pause"]');
  const singleStep = element<HTMLButtonElement>('[data-action="step"]');
  const restore = element<HTMLButtonElement>('[data-action="restore"]');
  const style = element<HTMLSelectElement>(".dev-style");
  const entity = element<HTMLSelectElement>(".dev-entity");
  const inspector = element<HTMLElement>("#dev-inspector");
  const inspect = element<HTMLButtonElement>(".dev-inspect");
  const details = element<HTMLElement>(".dev-details");
  const message = element<HTMLElement>(".dev-message");
  let selected: number | null = null;
  let lastUpdate = -Infinity;
  let entityKey = "";
  let styleKey = "";

  function announce(text: string): void {
    message.textContent = text;
    update(performance.now(), true);
  }

  function showInspector(show: boolean): void {
    inspector.hidden = !show;
    inspect.setAttribute("aria-expanded", String(show));
    canvas.classList.toggle("inspecting", show);
    if (show) entity.focus();
    else inspect.focus();
    update(performance.now(), true);
  }

  for (const name of ["pause", "step", "restart", "newSeed", "capture", "restore"] as const) {
    element<HTMLButtonElement>(`[data-action="${name}"]`).addEventListener("click", actions[name]);
  }
  style.addEventListener("change", () => actions.style(style.selectedIndex));
  inspect.addEventListener("click", () => showInspector(inspector.hidden));
  element(".dev-close").addEventListener("click", () => showInspector(false));
  inspector.addEventListener("keydown", (event) => {
    if (event.key === "Escape") showInspector(false);
  });
  entity.addEventListener("change", () => {
    selected = entity.value ? Number(entity.value) : null;
    update(performance.now(), true);
  });
  canvas.addEventListener("click", (event) => {
    if (inspector.hidden) return;
    const { world } = read();
    const rect = canvas.getBoundingClientRect();
    const cam = cameraCentred(world, { width: rect.width, height: rect.height });
    const x = event.clientX - rect.left + cam.x;
    const y = event.clientY - rect.top + cam.y;
    // Position-based picking for this meadow; not a general Mark hit-test contract.
    let distance = 28;
    selected = null;
    for (const candidate of world.entities) {
      const next = Math.hypot(candidate.x - x, candidate.y - y);
      if (next < distance) {
        selected = candidate.id;
        distance = next;
      }
    }
    update(performance.now(), true);
  });
  element(".dev-copy").addEventListener("click", () => {
    const { world, paused, styles, styleIndex } = read();
    const text = JSON.stringify({
      project: "Emeris meadow",
      seed: world.seed,
      tick: world.tick,
      time: world.time,
      extent: { width: world.width, height: world.height },
      paused,
      style: styles[styleIndex],
      entity: world.entities.find((item) => item.id === selected) ?? null,
      source: { behaviour: "src/sim/identity.ts", appearance: "src/style.ts" },
    }, null, 2);
    const copy = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error("Clipboard unavailable"));
    void copy.then(
      () => announce("Copied current details. Paste them into your agent conversation."),
      () => {
        // Keep a selectable fallback rather than claiming the copy succeeded.
        announce("Clipboard unavailable. Select and copy the details shown in the inspector.");
        const fallback = element<HTMLTextAreaElement>(".dev-copy-fallback");
        fallback.hidden = false;
        fallback.value = text;
        fallback.focus();
        fallback.select();
      },
    );
  });

  function update(now: number, force = false): void {
    if (!force && now - lastUpdate < 150) return;
    lastUpdate = now;
    const state = read();
    const { world } = state;
    element(".dev-state").textContent = state.paused ? "Paused" : "Running";
    pause.textContent = state.paused ? "Resume" : "Pause";
    pause.setAttribute("aria-pressed", String(state.paused));
    singleStep.disabled = !state.paused;
    restore.disabled = !state.snapshot;
    restore.title = state.snapshot
      ? `Restore seed ${state.snapshot.seed}, tick ${state.snapshot.tick} (R)`
      : "Capture a snapshot first (P)";
    element(".dev-meta").textContent = `Seed ${world.seed} · tick ${world.tick} · ${world.entities.length} entities · ${world.width} × ${world.height}${state.snapshot ? ` · snapshot: seed ${state.snapshot.seed}, tick ${state.snapshot.tick}` : " · no snapshot"}`;
    const nextStyleKey = JSON.stringify(state.styles);
    if (nextStyleKey !== styleKey) {
      styleKey = nextStyleKey;
      style.replaceChildren(...state.styles.map((name, index) => new Option(name, String(index))));
    }
    style.selectedIndex = state.styleIndex;
    if (inspector.hidden) return;
    const nextEntityKey = world.entities.map((item) => `${item.identity}:${item.id}`).join(",");
    if (nextEntityKey !== entityKey) {
      entityKey = nextEntityKey;
      entity.replaceChildren(new Option("Choose an entity", ""), ...world.entities.map((item) => new Option(`${item.identity} #${item.id}`, String(item.id))));
    }
    entity.value = selected === null ? "" : String(selected);
    const inspected = world.entities.find((item) => item.id === selected);
    details.textContent = inspected ? JSON.stringify(inspected, null, 2)
      : selected === null ? "Choose an entity to see its current state."
      : `Entity #${selected} is no longer present in this world.`;
  }

  function paint(ctx: CanvasRenderingContext2D, view: { width: number; height: number }): void {
    if (inspector.hidden || selected === null) return;
    const { world } = read();
    const target = world.entities.find((item) => item.id === selected);
    if (!target) return;
    const camera = cameraCentred(world, view);
    ctx.save();
    ctx.strokeStyle = "#efffc4";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(target.x - camera.x, target.y - camera.y, 20, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  update(performance.now(), true);
  return { update, announce, paint };
}
