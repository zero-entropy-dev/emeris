/** Position refers to the thumb centre, including clicks inside the thumb itself. */
export function rangeAt(x:number,width:number,thumb:number,min:number,max:number){
  const fraction=(x-thumb/2)/Math.max(1,width-thumb);
  return min+(max-min)*Math.min(1,Math.max(0,fraction));
}

export function showRange(input:HTMLInputElement,value:number){
  if(input.valueAsNumber!==value)input.value=String(value);
  paintRange(input);
}

function paintRange(input:HTMLInputElement){
  const lo=Number(input.min),span=Number(input.max||100)-lo;
  const fill=span>0?(input.valueAsNumber-lo)/span*100:0;
  const progress=fill+"%";
  if(input.style.getPropertyValue("--progress")!==progress)input.style.setProperty("--progress",progress);
}

/** Keep native stepping, keyboard access and change-on-release, without the thumb's grab offset. */
export function bindRanges(root:HTMLElement){
  root.addEventListener("input",e=>{
    if(e.target instanceof HTMLInputElement&&e.target.type==="range")paintRange(e.target);
  });
  root.addEventListener("pointerdown",event=>{
    const input=event.target;
    if(!(input instanceof HTMLInputElement)||input.type!=="range"||input.disabled||
      event.button!==0||!event.isPrimary||event.defaultPrevented)return;
    event.preventDefault();
    input.focus({preventScroll:true});
    if(!input.isConnected||input.disabled)return;
    const rect=input.getBoundingClientRect(),thumb=parseFloat(getComputedStyle(input).getPropertyValue("--knob"))||0;
    const lo=Number(input.min),hi=Number(input.max||100);
    const id=event.pointerId;
    let changed=false;
    const move=(e:PointerEvent)=>{
      if(e.pointerId!==id)return;
      const before=input.value;
      input.valueAsNumber=rangeAt(e.clientX-rect.left,rect.width,thumb,lo,hi);
      if(input.value===before)return;
      changed=true;
      input.dispatchEvent(new Event("input",{bubbles:true}));
    };
    const end=(e:PointerEvent)=>{
      if(e.pointerId!==id)return;
      input.removeEventListener("pointermove",move);
      input.removeEventListener("pointerup",end);
      input.removeEventListener("pointercancel",end);
      input.removeEventListener("lostpointercapture",end);
      if(changed)input.dispatchEvent(new Event("change",{bubbles:true}));
    };
    input.setPointerCapture(id);
    input.addEventListener("pointermove",move);
    input.addEventListener("pointerup",end);
    input.addEventListener("pointercancel",end);
    input.addEventListener("lostpointercapture",end);
    move(event);
  });
}
