// Original miniature landscapes, drawn in layers. The terrain is stable on every visit.
type Palette = [string,string,string,string,string,string];
const colours:Record<string,Palette>={
  emeris:["#102b3d","#83c5ae","#ffe9ae","#447f79","#234e50","#0a2128"],
  waymark:["#251d32","#b75f45","#ffdb87","#874436","#542d31","#1b1927"],
  asterion:["#132547","#5286ab","#c4efff","#476586","#2c4767","#0c2135"]
};
let serial=0;
export function landscape(key:string) {
  const id="vista"+(++serial);
  const [sky,haze,sun,far,mid,near]=colours[key];
  let seed=83;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  const repeat=(count:number,draw:(i:number)=>string)=>Array.from({length:count},(_,i)=>draw(i)).join("");
  const meadow=key==="emeris", sea=key==="asterion";
  const path=(d:string,fill:string)=>`<path d="${d}" fill="${fill}"/>`;
  const layer=(height:number,amp:number,colour:string,phase:number)=>{
    const y=(x:number)=>height+amp*(Math.sin(x/51+phase)+.45*Math.sin(x/27+phase)+.2*Math.sin(x/8)+rand()*.25);
    return path("M-5 320"+repeat(103,i=>`L${i*5} ${y(i*5).toFixed(1)}`)+"V320Z",colour);
  };
  const pine=(x:number,y:number,h:number,c:string)=>`<g transform="translate(${x} ${y}) scale(${h/100})">${path("M0 -100L-9 -68L-5 -70L-15 -46L-9 -49L-20 -24L-13 -27L-24 -5L-2 -9V0H2V-9L24 -5L13 -27L20 -24L9 -49L15 -46L5 -70L9 -68Z",c)}</g>`;
  const field=()=>{
    const longGrass=repeat(140,()=>{
      const x=rand()*500,y=220+rand()*63,h=12+rand()*52;
      return path(`M${x} ${y}q3 -15 -9 -${h}q16 ${h*.7} 14 ${h}Z`,rand()<.4?mid:near);
    });
    const blossoms=repeat(34,()=>{
      const x=rand()*510,y=174+rand()*76;
      return `<g transform="translate(${x} ${y}) scale(${rand()*.8+.35})"><path d="M0 0q-10 30 4 89M-4 34q-4 -14 -19 -14Q-16 33 -4 34" stroke="#6baf8c" fill="none" stroke-width="2"/><g class="ob-bloom">${repeat(6,i=>`<ellipse cy="-5" rx="2.6" ry="5" fill="#d7fff1" transform="rotate(${60*i})"/>`)}<circle r="3" fill="#e6bd68"/></g></g>`;
    });
    return layer(156,13,mid,4)+layer(206,19,near,3)+longGrass+blossoms;
  };
  const beacon=()=>layer(175,18,mid,4)+repeat(46,()=>pine(rand()*510,205,35+rand()*45,mid))+
    path("M0 220L125 207L183 186L224 160L253 151L285 155L316 178L388 207L500 172V320H0Z",near)+
    path("M262 153Q194 176 258 179T196 224Q174 232 158 276H246Q212 235 277 211T265 175Q218 174 262 153","#d99a5c")+
    path("M242 157L247 114H274L279 157ZM243 113L260 89L278 113Z",near)+
    path("M256 141V123L261 117L266 123V141Z",sun)+
    `<circle class="ob-light" cx="261" cy="129" r="30" fill="url(#${id}glow)"/>`+
    repeat(30,i=>pine(i%2?rand()*137:500-rand()*142,244,55+rand()*131,near));
  const coast=()=>`<rect y="152" width="500" height="170" fill="url(#${id}water)"/>`+
    repeat(118,()=>{const x=rand()*500,y=155+rand()*82;return `<path class="ob-ripple" style="animation-delay:-${rand()*5}s" d="M${x} ${y}h${rand()*26+1}" stroke="${Math.abs(x-270)<38?sun:haze}" opacity=".48"/>`;})+
    path("M-5 73L58 81L103 100L164 111L188 149L179 168L159 166Q143 111 106 139L90 165L98 179L10 186L-5 188Z",mid)+
    path("M500 96L399 126L382 159L346 170L338 184L465 194L500 182ZM0 140L35 148L55 188L133 206L141 224L225 234L235 267L0 290Z",near)+
    repeat(5,i=>`<path d="M${290+i*23} ${94+rand()*28}q5 -2 9 3q3 -6 9 -6" stroke="${near}" fill="none" stroke-width="1.5"/>`);

  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 500 300");
  svg.setAttribute("preserveAspectRatio","xMidYMid slice");
  svg.setAttribute("aria-hidden","true");
  svg.classList.add("ob-art");
  // Only constants and generated coordinates enter the SVG.
  svg.innerHTML=`<defs>
    <linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset=".52" stop-color="${haze}"/><stop offset="1" stop-color="${near}"/></linearGradient>
    <linearGradient id="${id}water" x2="0" y2="1"><stop stop-color="${haze}"/><stop offset="1" stop-color="${near}"/></linearGradient>
    <radialGradient id="${id}glow"><stop stop-color="${sun}"/><stop offset="1" stop-color="${sun}" stop-opacity="0"/></radialGradient>
    </defs><rect width="500" height="300" fill="url(#${id})"/>
    ${repeat(74,()=>`<circle cx="${rand()*500}" cy="${rand()*115}" r="${.25+rand()}" fill="#fff" opacity="${rand()*.75}"/>`)}
    <g transform="translate(265 89)"><circle r="91" fill="url(#${id}glow)" opacity=".5"/>
    <circle r="${meadow?25:38}" fill="${sun}"/>
    <g class="ob-orbit"><circle r="55" fill="none" stroke="${sun}" stroke-opacity=".55" stroke-width=".8"/><circle r="3" cy="-55" fill="${sun}"/></g></g>
    ${layer(131,sea?9:21,far,2)}${sea?coast():meadow?field():beacon()}
    ${repeat(21,()=>`<circle class="ob-mote" cx="${rand()*500}" cy="${105+rand()*151}" r="${rand()*1.8+.6}" fill="${sun}" style="animation-delay:-${rand()*12}s"/>`)}`;
  return svg;
}
