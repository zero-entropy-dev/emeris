import "./world-home.css";

import {emblem} from "./creation/emblems";

export function worldHome(kind:"space"|"landscape"|"drawing"="space"){
  const home=document.createElement("div");
  home.className="world-home";
  home.hidden=kind!=="space";
  home.innerHTML=`
    <header>
      <button data-world="menu" aria-label="World menu" title="New, load and rename" aria-expanded="false">
        <span>Untitled</span> <small>⌄</small>
      </button>
      <button data-world="undo" title="Undo" aria-label="Undo">↶</button>
      <button data-world="redo" title="Redo" aria-label="Redo">↷</button>
      <button data-world="save" title="Save world as a file">Save as…</button>
    </header>
    <div class="wh-menu" hidden>
      <input aria-label="World name" maxlength="80" placeholder="Untitled">
      <button data-world="new">New World</button>
      <button data-world="load">Load <small></small></button>
      <div class="wh-load" id="wh-load" hidden>
        <button data-world="draft">Meadow draft <small></small></button>
        <button data-world="file">Choose a file…</button>
      </div>
    </div>
    <output role="status"></output>`;
  if(kind!=="space"){
    home.querySelector(".wh-load")!.removeAttribute("id");
    const back=home.querySelector<HTMLButtonElement>('[data-world="menu"]')!;
    back.prepend("← ");back.title="Back to world";back.setAttribute("aria-label",back.title);
    back.querySelector("small")!.remove();
    if(kind==="landscape")return home;
  }else{
    home.querySelector(".wh-menu")!.insertAdjacentHTML("beforeend",'<button data-world="landscape">Landscape <small>Earlier experiment</small></button>');
    return home;
  }
  home.insertAdjacentHTML("beforeend",`
    <div class="wh-air"></div><div class="wh-light"></div>
    <div class="wh-space" tabindex="0" aria-label="Drag to cast light. Drag a light by its centre to move it."></div>
    <div class="wh-invite">Drag to cast light</div>
    <div class="wh-controls" hidden>
      <button data-world="again">↻ Again</button>
      <input type="color" aria-label="Colour" title="Colour">
      <label>Shape<input type="range" aria-label="Shape" min="0" max="100"></label>
      <label>Size<input type="range" aria-label="Size" min="2" max="160"></label>
      <button data-world="motion">Motion</button>
      <button data-world="remove" aria-label="Remove object" title="Remove object">×</button>
    </div>
    <div class="wh-actions">${["Generate","Create","Import"].map(name=>
      `<button data-world="${name.toLowerCase()}"><canvas aria-hidden="true"></canvas><span>${name}</span></button>`
    ).join("")}</div>`);
  for(const c of home.querySelectorAll<HTMLCanvasElement>(".wh-actions canvas"))emblem(c,c.parentElement!.dataset.world!);
  return home;
}
