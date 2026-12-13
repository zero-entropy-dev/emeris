import { presetInfo, presetName } from "./presets";

export function presetMenu(choose:(id:string|undefined)=>void){
  const control=document.createElement("div"),label=document.createElement("label");
  const trigger=document.createElement("button"),menu=document.createElement("div");
  control.className="ml-control";
  label.textContent="Instrument";label.htmlFor=trigger.id="ml-preset";
  trigger.className="ml-preset-trigger";trigger.type="button";
  menu.className="ml-preset-menu";menu.popover="auto";menu.id="ml-voices";
  menu.setAttribute("role","menu");menu.setAttribute("aria-label","Instruments");
  trigger.setAttribute("aria-haspopup","menu");trigger.setAttribute("aria-controls",menu.id);
  trigger.setAttribute("popovertarget",menu.id);
  control.append(label,trigger,menu);
  const buttons:HTMLButtonElement[]=[];
  let original="",choices:readonly string[]=[],current="",mixed=false;
  function caption(el:HTMLElement,id:string){
    const name=document.createElement("span"),hint=document.createElement("small");
    name.textContent=id?presetName(id):mixed?"Original score":presetName(original);
    hint.textContent=id?presetInfo(id)?.character??"":"Original";
    el.replaceChildren(name,hint);
  }
  function option(id:string){
    const row=document.createElement("button");row.type="button";row.tabIndex=-1;
    row.setAttribute("role","menuitemradio");
    row.setAttribute("aria-checked",String(id===current));
    caption(row,id);
    if(!id&&!mixed)row.querySelector("small")!.textContent="Original · "+(presetInfo(original)?.character??"Scored");
    row.onclick=()=>{menu.hidePopover();trigger.focus({preventScroll:true});choose(id||undefined);};
    menu.append(row);buttons.push(row);
  }
  function build(){
    menu.replaceChildren();buttons.length=0;
    option("");
    let group="";
    for(const id of choices){
      if(!mixed&&id===original)continue;
      const info=presetInfo(id)!;
      if(info.group!==group){
        const heading=document.createElement("div");heading.className="ml-preset-group";
        heading.textContent=group=info.group;menu.append(heading);
      }
      option(id);
    }
  }
  function position(){
    const rect=trigger.getBoundingClientRect(),gap=6,w=menu.offsetWidth,h=menu.offsetHeight;
    const clamp=(value:number,max:number)=>Math.max(8,Math.min(value,max-8));
    let x=rect.left,y=rect.bottom+gap;
    if(y+h>innerHeight-8){
      if(rect.top>h+gap+8)y=rect.top-h-gap;
      else {
        const card=control.parentElement!.getBoundingClientRect();
        x=card.right+w+gap<innerWidth-8?card.right+gap:card.left-w-gap;
        y=rect.top-h*.25;
      }
    }
    menu.style.left=clamp(x,innerWidth-w)+"px";menu.style.top=clamp(y,innerHeight-h)+"px";
  }
  menu.addEventListener("beforetoggle",e=>{
    const open=(e as ToggleEvent).newState==="open";
    trigger.setAttribute("aria-expanded",String(open));
    if(open)build();
  });
  menu.addEventListener("toggle",()=>{
    if(!menu.matches(":popover-open"))return;
    position();
    (buttons.find(b=>b.getAttribute("aria-checked")==="true")??buttons[0]!).focus();
  });
  trigger.onkeydown=e=>{
    if(e.key===" "||e.key==="Enter")e.stopPropagation();
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();e.stopPropagation();menu.showPopover();}
  };
  menu.onkeydown=e=>{
    e.stopPropagation();
    if(e.key==="Tab"){menu.hidePopover();trigger.focus();return;}
    const index=buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next=e.key==="Home"?0:e.key==="End"?buttons.length-1:
      e.key==="ArrowDown"?index+1:e.key==="ArrowUp"?index-1:undefined;
    if(next!==undefined){e.preventDefault();buttons[(next+buttons.length)%buttons.length]!.focus();}
  };
  return {control,sync(ids:readonly string[],voice:string,preset:string|undefined,multiple:boolean){
    control.hidden=!ids.length;
    if(!ids.length)return;
    const value=preset&&ids.includes(preset)&&(multiple||preset!==voice)?preset:"";
    if(choices===ids&&original===voice&&current===value&&mixed===multiple)return;
    choices=ids;original=voice;current=value;mixed=multiple;
    caption(trigger,current);
    if(menu.matches(":popover-open"))menu.hidePopover();
  }};
}
