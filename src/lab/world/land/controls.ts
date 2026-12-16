import {emblem} from "../creation/emblems";
import "./place.css";

function slider(id:string,name:string,lo:number,hi:number,step=1){
  return `<label>${name}<input type="range" data-knob="${id}" min="${lo}" max="${hi}" step="${step}"></label>`;
}
const key=(action:string,name:string)=>`<button data-land="${action}">${name}</button>`;
const symbols={
  space:`<g fill="none" stroke="#a6dfff" stroke-width="1.4" transform="rotate(-28 32 32)">
    <circle cx="32" cy="32" r="21" fill="#75baff29"/><ellipse cx="32" cy="32" rx="9" ry="21"/>
    <ellipse cx="32" cy="32" rx="29" ry="7"/><path d="M13 22q21 8 38 0M13 42q21 8 38 0" opacity=".6"/>
    <circle cx="58" cy="29" r="2" fill="white"/></g>`,
  terrain:`<g fill="#529a8f50" stroke="#9ff5cd" stroke-width="1.5" stroke-linejoin="round">
    <path d="M4 42 24 15 30 25 39 12 60 40 34 53Z"/>
    <path d="M4 42 30 25 34 53 39 12 49 36 34 53M17 48 30 25 49 36 60 40" fill="none" stroke-width="1.1"/>
    <path d="M24 15 17 33 4 42Z M39 12 49 36 30 25Z" fill="#b7ffdf91"/></g>`,
  light:`<defs><radialGradient id="lp-glow"><stop stop-color="#fff8cc"/><stop offset=".5" stop-color="#ffc078" stop-opacity=".8"/><stop offset="1" stop-color="#ff9656" stop-opacity="0"/></radialGradient></defs>
    <circle cx="32" cy="32" r="24" fill="url(#lp-glow)"/><circle cx="32" cy="32" r="11" fill="#fff4c9"/>
    <circle cx="32" cy="32" r="21" fill="none" stroke="#ffdc94" stroke-dasharray="1 5" stroke-width="7"/>`
};

export function placeControls(root:HTMLElement){
  root.classList.add("lp");
  root.insertAdjacentHTML("afterbegin",`<canvas class="lp-ground" tabindex="0" aria-label="Landscape. Drag to orbit, shift-drag to move, scroll to zoom."></canvas>`);
  root.insertAdjacentHTML("beforeend",`<div class="lp-dock">
    <div class="lp-tools" data-pane="space">
      ${key("orbit","Orbit")}${key("pan","Move")}${key("reset","Reset view")}
    </div>
    <div class="lp-tools" data-pane="terrain" hidden>
      ${key("raise","Raise")}${key("lower","Lower")}${slider("radius","Brush",18,140)}
      ${slider("height","Height",0,180)}${slider("scale","Scale",2,8,.1)}
      ${key("flat","Flatten")}
    </div>
    <div class="lp-tools" data-pane="light" hidden>
      ${slider("direction","Direction",0,360)}${slider("elevation","Elevation",1,90)}${slider("strength","Intensity",0,2,.01)}
      <label>Colour<input type="color" data-knob="color"></label>
    </div>
    <div class="lp-tabs">
      ${Object.entries(symbols).map(([id,svg])=>key(id,`<svg viewBox="0 0 64 64" aria-hidden="true">${svg}</svg>${id[0].toUpperCase()+id.slice(1)}`)).join("")}
      ${key("generate",'<canvas aria-hidden="true"></canvas>Generate')}
    </div>
    <div class="lp-hint"></div>
  </div>`);
  emblem(root.querySelector(".lp-tabs canvas")!,"generate");
  return root.querySelector<HTMLCanvasElement>(".lp-ground")!;
}
