import { addEntity, isNight, random, type Entity, type World } from "../../sim";

const tau = 2 * Math.PI;
const {cos,sin} = Math;

const scenes = [
  {name:"Compass", question:"Drag the lone tuft across the creature. Which way will it turn?"},
  {name:"Twins", question:"Remove the single tuft inside one ring. Which creature gets to eat first?"},
  {name:"Confluence", question:"Paint a second patch near one group. Can you split the crowd?"},
  {name:"Afterglow", question:"Watch the short grass at the centre grow as flowers fade. Move it away and compare."},
];

export const forkScene = {
  name:"Fork", question:"Move the lone grass tuft from right to left of the creature, then press Resume."
};

// Deal each shape once before repeating. The seed still describes the entire arrangement.
export function scenePicker() {
  let remaining:number[] = [], last = -1;
  return () => {
    if (!remaining.length) remaining = scenes.map((_,i)=>i);
    const choices = remaining.filter(i=>i!==last);
    const [roll,seed] = crypto.getRandomValues(new Uint32Array(2));
    last = choices[roll % choices.length];
    remaining.splice(remaining.indexOf(last),1);
    return seed - seed % scenes.length + last;
  };
}

// Only initial conditions. After placement every mark belongs to the normal Meadow simulation.
export function composeMeadow(current:World, seed:number) {
  const world:World = {...current,seed,rngState:seed || 1,nextId:2,
    entities:[{...current.entities[0],id:1,local:{...current.entities[0].local}}]};
  const scene = scenes[seed % scenes.length];
  const between = (low:number,high:number) => low + random(world)*(high-low);
  const sign = () => random(world)<.5 ? -1 : 1;
  const cx = world.width/2, cy = world.height/2 + 12;
  const night = isNight(world);
  const reach = night ? between(53,61) : between(84,105);
  const place = (identity:string,x:number,y:number,local?:Entity["local"],facing=0,speed=0) =>
    addEntity<Entity>(world,{identity,x,y,facing,speed,...(local && {local})});
  const animal = (x:number,y:number,facing:number) =>
    place("creature",x,y,{age:2,fullness:night ? .215 : .51,cooldown:0},facing,44);
  const grass = (x:number,y:number,amount=1) => place("grass",x,y,{amount});
  // Negative age denotes a bud. Staggering maturity sends a wave of colour around a curve.
  function flower(x:number,y:number,age:number) {
    place("flower",x,y,{amount:age<0 ? Math.max(.25,.85+age*.055) : .95,
      bloomed:age>=0,age:Math.max(0,age)});
  }
  function pasture(x:number,y:number,count:number) {
    const turn = between(0,tau);
    for(let i=0;i<count;i++) {
      const r = 15*Math.sqrt(i), a = turn+i*2.4;
      grass(x+r*cos(a),y+r*sin(a)*.78,between(.58,1));
    }
  }
  function grove(x:number,y:number,count:number) {
    const turn = between(0,tau);
    for(let i=0;i<count;i++) {
      const r = Math.sqrt(i)*22, a = turn+i*2.4;
      place("tree",x+r*cos(a),y+r*sin(a)*.72);
    }
  }

  if(scene.name==="Compass") {
    const lobes = Math.floor(between(3,7)), phase = between(0,tau);
    const depth = between(27,48), count = lobes*18;
    for(let i=0;i<count;i++) {
      const a = tau*i/count, r = 176+depth*cos((a-phase)*lobes);
      flower(cx+1.52*r*cos(a),cy+r*sin(a),2+5*cos(2*a+phase));
    }
    for(let i=0;i<lobes;i++) {
      const a = phase+tau*i/lobes;
      pasture(cx+260*cos(a),cy+169*sin(a),8);
    }
    for(const side of [-1,1]) for(const end of [-1,1]) {
      grove(cx+side*between(365,390),cy+end*between(154,190),6);
    }
    grass(cx+reach*cos(phase),cy+reach*sin(phase));
    animal(cx,cy,phase);
  } else if(scene.name==="Twins") {
    const tilt = between(-.72,.72), height = between(142,191), count = Math.floor(between(44,61));
    const shift = between(-35,35);
    const x = cx-222, y = cy+shift;
    for(let i=0;i<count;i++) {
      const a = tau*i/count, r = 1+.09*cos(3*a+tilt);
      flower(x-174*r*cos(a),y+height*r*sin(a),1+4*sin(3*a));
    }
    for(const end of [-1,1]) {
      pasture(x-174,y+end*119,8);
      grove(x-147,cy+end*202,5);
    }
    animal(x-36,y,tilt);
    grass(x-36+reach*cos(tilt),y+reach*sin(tilt));
    // Mirror the actual placements and plant maturity, with independent local state.
    for(const e of world.entities.slice(1)) {
      place(e.identity,2*cx-e.x,e.y,e.local && {...e.local},Math.PI-e.facing,e.speed);
    }
    grove(cx,111,5);
    grove(cx,536,5);
  } else if(scene.name==="Confluence") {
    const bend = between(46,78)*sign(), width = between(92,120);
    const group = Math.floor(between(2,5));
    for(const side of [-1,1]) {
      for(let i=-23;i<=23;i++) {
        const t = i/23;
        flower(cx+438*t,cy+bend*sin(t*Math.PI*1.35)+side*(width+47*t*t),2+5*sin(t*6+side));
      }
      for(let i=0;i<group;i++) {
        const offset = (i-(group-1)/2)*25;
        const dx = side*(reach+14+Math.abs(offset)*.3), dy = offset+bend*dx/120;
        animal(cx+dx,cy+dy,Math.atan2(-dy,-dx));
      }
      for(const end of [-1,1]) {
        const bank = bend*side*end > 0 ? between(340,374) : between(142,196);
        grove(cx+side*bank,cy+end*202,7);
        pasture(cx+side*372,cy+end*52,10);
      }
    }
    pasture(cx,cy,group+3);
  } else {
    const direction = sign(), phase = between(0,tau), turns = between(1.9,2.6);
    // Even spacing along a widening spiral, with the oldest blooms at the centre.
    for(let angle=0;angle<turns*tau;) {
      const t = angle/(turns*tau), a = phase+direction*angle, r = 32+219*t;
      flower(cx+1.34*r*cos(a),cy+r*sin(a),12.9-16*t);
      angle += 18/(r*Math.hypot(1.34*sin(a),cos(a)));
    }
    grass(cx,cy,.35);
    for(const side of [-1,1]) {
      for(const end of [-1,1]) grove(cx+side*between(310,370),cy+end*185,8);
      pasture(cx+side*397,cy,13);
      animal(cx+side*397,cy+side*Math.max(72,reach),-side*Math.PI/2);
    }
  }
  return {world,scene};
}
