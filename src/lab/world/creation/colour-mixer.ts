// Keep the hue when a swatch passes through grey, white or black.
export function colourMixer(root:HTMLElement,edit:(key:"base"|"tint",value:string)=>void,commit:()=>void){
  const box=document.createElement("div");
  box.className="sl-mix";box.hidden=true;
  box.innerHTML=["Hue","Saturation","Lightness"].map((label,i)=>
    `<label>${label}<span></span><input type="range" min="0" max="${i?100:359}"></label>`).join("");
  const controls=[...box.querySelectorAll("input")];
  let key:"base"|"tint"="base";
  const button=(k:string)=>root.querySelector<HTMLButtonElement>('[data-swatch="'+k+'"]')!;
  function show(){
    const [h,s,l]=controls.map(f=>f.valueAsNumber);
    const hsl=(sat:number,light:number)=>`hsl(${h} ${sat}% ${light}%)`;
    controls.forEach((f,i)=>{
      f.previousElementSibling!.textContent=f.value+(i?"%":"°");
    });
    controls[1].style.backgroundImage=`linear-gradient(90deg,${hsl(0,l)},${hsl(100,l)})`;
    controls[2].style.backgroundImage=`linear-gradient(90deg,#000,${hsl(s,50)},#fff)`;
  }
  let mixed="";
  function reset(){
    if(box.hidden)return;
    if(button(key).closest<HTMLElement>(".sl-row")!.hidden){
      box.hidden=true;button(key).setAttribute("aria-expanded","false");return;
    }
    const value=button(key).dataset.value!;
    if(value===mixed)return;
    mixed=value;
    const [r,g,b]=value.slice(1).match(/../g)!.map(c=>parseInt(c,16)/255);
    const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min,l=(max+min)/2;
    if(d){
      const hue=max===r?(g-b)/d:max===g?2+(b-r)/d:4+(r-g)/d;
      controls[0].value=String(Math.round(60*hue+360)%360);
    }
    controls[1].value=String(d?Math.round(100*d/(1-Math.abs(2*l-1))):0);
    controls[2].value=String(Math.round(l*100));show();
  }
  for(const k of ["base","tint"] as const)button(k).onclick=()=>{
    const close=k===key&&!box.hidden;
    button(key).setAttribute("aria-expanded","false");key=k;
    button(k).closest(".sl-row")!.after(box);box.hidden=close;
    mixed="";button(k).setAttribute("aria-expanded",String(!close));reset();
  };
  for(const field of controls){
    field.oninput=()=>{
      const [h,s,l]=controls.map(f=>f.valueAsNumber);
      const channel=(n:number)=>{
        const k=(n+h/30)%12;
        const v=l/100-s/100*Math.min(l/100,1-l/100)*Math.max(-1,Math.min(k-3,9-k,1));
        return Math.round(255*v).toString(16).padStart(2,"0");
      };
      mixed="#"+channel(0)+channel(8)+channel(4);
      edit(key,mixed);show();
    };
    field.onchange=commit;
  }
  return reset;
}
