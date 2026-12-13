import {cleanLanes, type DrumLane, type DrumSound, type SavedLane} from "./kit";
import {presetName} from "./presets";
import {showRange} from "./ranges";
import type {LayerEdit} from "./model";

type Actions={
  soloToggle:(label:string,click:()=>void)=>HTMLButtonElement;
  project:string; sounds:readonly DrumSound[];lanes:DrumLane[];
  mix:(id:string)=>LayerEdit;patch:(id:string,change:Partial<LayerEdit>)=>void;
  update:(lane:DrumLane,hear?:boolean)=>void;preview:(lane:DrumLane)=>void;
  add:(sound:string)=>void;remove:(id:string)=>void;apply:(preset:SavedLane[])=>void;
};

function button(text:string,title:string,click:()=>void){
  const el=document.createElement("button");
  el.type="button";el.textContent=text;el.title=title;el.setAttribute("aria-label",title);el.onclick=click;
  return el;
}
function input(type:string,title:string,value:string){
  const el=document.createElement("input");
  el.type=type;el.title=title;el.setAttribute("aria-label",title);el.value=value;return el;
}
function presets(actions:Actions){
  const storage="emeris-drum-kits:"+actions.project;
  const menu=document.createElement("div"),title=document.createElement("strong"),hint=document.createElement("p");
  menu.popover="auto";menu.className="ml-kit-presets";
  title.textContent="Kit presets";
  hint.textContent="Apply sounds, names, tuning and levels by lane. Extra lanes stay. Rhythms are untouched.";
  const name=input("text","Kit preset name","");name.maxLength=40;name.placeholder="Name this kit";
  const list=document.createElement("div");
  const read=()=>{
    const raw=JSON.parse(localStorage.getItem(storage)??"[]");
    if(!Array.isArray(raw))throw Error("Unreadable kit library");
    return raw as {name:string;lanes:SavedLane[]}[];
  };
  const refresh=()=>{
    list.replaceChildren();
    for(const item of read()){
      const row=document.createElement("div");
      const apply=button(item.name+" · "+item.lanes.length,"Apply "+item.name,()=>{
        const lanes=cleanLanes(item.lanes);
        if(!lanes||!lanes.every(l=>actions.sounds.some(s=>s.id===l.sound))){
          hint.textContent="This kit uses unavailable sounds.";return;
        }
        menu.hidePopover();
        actions.apply(lanes.map((lane,i)=>({...lane,volume:item.lanes[i]!.volume})));
      });
      row.append(apply,button("×","Forget "+item.name,()=>{
        if(!confirm("Remove this preset? Songs using it will keep their sounds."))return;
        localStorage.setItem(storage,JSON.stringify(read().filter(p=>p.name!==item.name)));refresh();
      }));
      list.append(row);
    }
  };
  const save=button("Save kit","Save this kit in this browser",()=>{
    const label=name.value.trim();
    if(!label){name.focus();return;}
    try{
      const all=read(),rest=all.filter(k=>k.name.toLowerCase()!==label.toLowerCase());
      if(rest.length!==all.length&&!confirm("Update the existing kit preset?"))return;
      const lanes=actions.lanes.map(l=>({...l,volume:actions.mix(l.id).volume}));
      localStorage.setItem(storage,JSON.stringify([{name:label,lanes},...rest]));
      name.value="";refresh();
    }catch{hint.textContent="Could not save the kit in this browser.";}
  });
  const form=document.createElement("div");form.append(name,save);
  menu.append(title,hint,form,list);
  const open=button("Kits ▾","Save or apply a kit preset",()=>{
    try{refresh();}catch{hint.textContent="Could not read saved kits.";}
    menu.showPopover();
    const rect=open.getBoundingClientRect();
    menu.style.top=Math.max(8,Math.min(rect.bottom+4,innerHeight-menu.offsetHeight-8))+"px";
    menu.style.left=Math.max(8,Math.min(rect.left,innerWidth-menu.offsetWidth-8))+"px";
  });
  return [open,menu];
}

export function kitControls(a:Actions){
  const rack=document.createElement("div"),tools=document.createElement("div");
  rack.className="ml-kit-rack";tools.className="ml-kit-tools";
  const menu=document.createElement("div");menu.className="ml-drum-bank";menu.popover="auto";
  const choose=(trigger:HTMLElement,lane?:DrumLane)=>{
    menu.replaceChildren();
    let group="";
    for(const sound of a.sounds){
      if(sound.group!==group){
        group=sound.group;const heading=document.createElement("h4");heading.textContent=group;menu.append(heading);
      }
      const row=document.createElement("div");
      const next={id:lane?.id??"",name:lane?.name??"",sound:sound.id,tune:lane?.tune??0};
      const play=button("▶","Hear "+presetName(sound.id),()=>a.preview(next));
      const select=button(presetName(sound.id),(lane?"Use ":"Add ")+presetName(sound.id),()=>{
        menu.hidePopover();
        if(lane){lane.sound=sound.id;a.update(lane);sync();}else a.add(sound.id);
      });
      const hint=document.createElement("small");hint.textContent=sound.character;select.append(hint);
      select.setAttribute("aria-pressed",String(lane?.sound===sound.id));
      row.append(play,select);menu.append(row);
    }
    menu.showPopover();
    const rect=trigger.getBoundingClientRect();
    menu.style.left=Math.max(8,Math.min(rect.right+6,innerWidth-menu.offsetWidth-8))+"px";
    menu.style.top=Math.max(8,Math.min(rect.top,innerHeight-menu.offsetHeight-8))+"px";
    const active=menu.querySelector<HTMLElement>('[aria-pressed="true"]');
    menu.scrollTop=active?Math.max(0,active.offsetTop-menu.clientHeight/2):0;
  };
  const add=button("+ Lane","Choose a new drum",()=>choose(add));
  tools.append(add,...presets(a),menu);
  const updates=a.lanes.map(lane=>{
    const row=document.createElement("div"),label=document.createElement("div");
    const play=button("▶","Audition "+lane.name,()=>a.preview(lane));
    const name=input("text","Lane name",lane.name);name.maxLength=28;
    name.onchange=()=>{name.value=name.value.trim()||lane.name;lane.name=name.value;a.update(lane,false);sync();};
    const select=button("","Choose drum sound",()=>choose(select,lane));
    label.append(name,select);
    const tune=input("number","Tuning in semitones",String(lane.tune));tune.min="-12";tune.max="12";tune.step="1";
    tune.onchange=()=>{
      lane.tune=Math.min(12,Math.max(-12,Math.round(Number(tune.value))));tune.value=String(lane.tune);
      a.update(lane);
    };
    for(const field of [name,tune])field.onkeydown=e=>{if(e.key==="Enter")field.blur();};
    const gain=input("range","Lane volume","0");gain.min="0";gain.max="200";gain.step=".1";
    gain.oninput=()=>{a.patch(lane.id,{volume:Number(gain.value)/100});sync();};
    gain.ondblclick=()=>{a.patch(lane.id,{volume:1});sync();};
    const mute=button("M","Mute "+lane.name,()=>{a.patch(lane.id,{mute:!a.mix(lane.id).mute});sync();});
    const solo=a.soloToggle("Solo "+lane.name,()=>{a.patch(lane.id,{solo:!a.mix(lane.id).solo});sync();});
    solo.classList.add("ml-kit-solo");
    const remove=button("×","Remove "+lane.name,()=>a.remove(lane.id));remove.disabled=a.lanes.length===1;
    row.append(play,label,tune,gain,mute,solo,remove);rack.append(row);
    return ()=>{
      const mix=a.mix(lane.id);
      select.textContent=presetName(lane.sound)+" ▾";
      showRange(gain,mix.volume*100);gain.title=lane.name+" · "+gain.value+"%";
      mute.setAttribute("aria-pressed",String(mix.mute));solo.setAttribute("aria-pressed",String(mix.solo));
      row.dataset.off=String(mix.mute);
    };
  });
  function sync(){for(const update of updates)update();}
  sync();
  return {rack,tools,sync};
}
