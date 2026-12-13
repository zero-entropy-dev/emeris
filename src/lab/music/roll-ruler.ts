import { magnet } from "./pattern-timing";
import { clamp,type RollLayout } from "./roll-layout";

export type LoopRange={from:number;to:number};

export function bindRuler(timebar:HTMLCanvasElement,layout:RollLayout,actions:{
  placeTime:(value:number,free:boolean)=>number;
  preview:(range?:LoopRange)=>void;
  loop:(range:LoopRange)=>void;
  seekPattern:(at:number)=>void;
  start:()=>number;
  position:()=>number;
}){
  const {len,beat,pps,timeAt}=layout;
  const {placeTime,seekPattern}=actions;
  const timelineTime=(e:PointerEvent)=>timeAt(e.clientX-timebar.getBoundingClientRect().left);
  timebar.addEventListener("pointerdown",event=>{
    if(event.button!==0)return;
    event.preventDefault();timebar.focus({preventScroll:true});
    const start=timelineTime(event),minSpan=Math.max(.11,beat/2);
    timebar.setPointerCapture(event.pointerId);
    let range:LoopRange|undefined;
    const move=(e:PointerEvent)=>{
      const end=timelineTime(e);
      const a=clamp(placeTime(Math.min(start,end),e.altKey),0,len);
      const b=clamp(placeTime(Math.max(start,end),e.altKey),0,len);
      range=Math.abs(e.clientX-event.clientX)>5&&b-a>=minSpan?{from:a,to:b}:undefined;
      actions.preview(range);
    };
    const finish=(e:PointerEvent)=>{
      timebar.removeEventListener("pointermove",move);timebar.removeEventListener("pointerup",finish);timebar.removeEventListener("pointercancel",finish);
      actions.preview();
      if(e.type==="pointercancel")return;
      if(range)actions.loop(range);
      else seekPattern(clamp(magnet(start,event.altKey?0:beat,pps),0,Math.max(0,len-.05)));
    };
    timebar.addEventListener("pointermove",move);timebar.addEventListener("pointerup",finish);timebar.addEventListener("pointercancel",finish);
  });
  timebar.addEventListener("keydown",e=>{
    const step=beat;
    if(e.key==="Home")seekPattern(actions.start());
    else if(e.key==="ArrowLeft"||e.key==="ArrowRight")seekPattern(actions.position()+(e.key==="ArrowLeft"?-step:step));
    else return;
    e.stopPropagation();e.preventDefault();
  });
}
