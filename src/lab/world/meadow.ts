import { addEntity, createWorld, deserialize, removeEntity, serialize, step, type Entity, type World } from "../../sim";
import { readMeadow, writeMeadow } from "./meadow-file";
import { composeMeadow, forkScene } from "./meadow-scenes";
import { styles } from "../../style";

export const kinds = ["grass", "tree", "flower", "creature"] as const;
export type Kind = typeof kinds[number];
export type Point = { x: number; y: number };

export function inside(world: World, {x,y}: Point) {
  return { x: Math.max(0, Math.min(world.width,x)), y: Math.max(0, Math.min(world.height,y)) };
}

// Sample in world units so fast drags and different zoom levels leave the same trail.
export function extendTrail(points: Point[], kind: "grass" | "flower", start: Point, end: Point) {
  const spacing = kind === "grass" ? 15 : 26;
  const dx = end.x-start.x, dy = end.y-start.y, length = Math.hypot(dx,dy);
  let cursor = start;
  for (let d=spacing; d<=length; d+=spacing) {
    const point = {x:start.x+dx*d/length, y:start.y+dy*d/length};
    cursor = point;
    if (points.some(p => Math.hypot(p.x-point.x,p.y-point.y) < spacing*.8)) continue;
    points.push(point);
  }
  return cursor;
}

export function brushMark(identity: Kind, point: Point): Omit<Entity,"id"> {
  const local = identity === "grass" ? {amount: .8} :
    identity === "flower" ? {amount: .7, bloomed: false, age: 0} :
    identity === "creature" ? {fullness: .8, age: 0, cooldown: 0} : undefined;
  return {identity, x:point.x, y:point.y, facing:0, speed:identity === "creature" ? 36 : 0,
    ...(local && {local})};
}

type Experiment = {name:string; question:string; start:string};

// Authoring happens between ticks. Undo restores even the consequences of an edit.
export class Meadow {
  world = createWorld();
  style = styles[0].name;
  paused = false;
  experiment?: Experiment;
  private past: {world:string; style?:string; experiment?:Experiment}[] = [];

  get canUndo() { return this.past.length > 0; }
  private remember(style?:string) {
    this.past.push({world:serialize(this.world),style,experiment:this.experiment});
    if (this.past.length > 32) this.past.shift();
  }
  save() {
    return writeMeadow(this.world,this.style);
  }
  open(text:string, keepCurrent = true) {
    this.replace(readMeadow(text),keepCurrent);
  }
  start(keepCurrent = true) {
    const world = createWorld();
    world.entities = world.entities.filter(e => e.identity === "day");
    this.replace({world,style:styles[0].name},keepCurrent);
  }
  randomise(seed:number) {
    const {world,scene} = composeMeadow(this.world,seed);
    this.remember();
    this.world = world;
    this.experiment = {...scene,start:serialize(world)};
  }
  openFork(text:string) {
    this.open(text);
    this.experiment = {...forkScene,start:serialize(this.world)};
  }
  restart() {
    if (!this.experiment) return;
    this.remember();
    this.world = deserialize(this.experiment.start);
    this.paused = true;
  }
  private replace(scene:{world:World; style:string}, keepCurrent:boolean) {
    if (keepCurrent) this.remember(this.style);
    this.world = scene.world;
    this.style = scene.style;
    this.experiment = undefined;
    this.paused = true;
  }
  undo() {
    const snapshot = this.past.pop();
    if (!snapshot) return;
    this.world = deserialize(snapshot.world);
    this.experiment = snapshot.experiment;
    this.style = snapshot.style ?? this.style;
    this.paused = true;
  }
  tick() {
    if (!this.paused) step(this.world, 1/60, {});
  }
  find(id?: number) {
    return this.world.entities.find(e => e.id === id && e.identity !== "day");
  }
  pick({x,y}: Point, glyphs = false) {
    let hit: Entity | undefined, best = Infinity;
    for (const e of this.world.entities) {
      if (e.identity === "day") continue;
      const tree = e.identity === "tree" && !glyphs;
      const height = tree ? 36 : e.identity === "flower" || e.identity === "grass" ? 16 : 8;
      const dy = e.y - y;
      const distance = Math.hypot(x-e.x, dy-Math.max(0,Math.min(height,dy)));
      const radius = tree && dy > 14 ? 23 : 11;
      if (distance <= radius && distance <= best) { hit = e; best = distance; }
    }
    return hit;
  }
  place(identity: Kind, point: Point, ...rest: Point[]) {
    this.remember();
    const plant = (p:Point) => addEntity<Entity>(this.world,brushMark(identity,inside(this.world,p)));
    const first = plant(point);
    rest.forEach(plant);
    return first;
  }
  move(id: number, point: Point) {
    const e = this.find(id), next = inside(this.world,point);
    if (!e || (e.x === next.x && e.y === next.y)) return;
    this.remember();
    Object.assign(e, next);
  }
  erase(id: number) {
    if (!this.find(id)) return;
    this.remember();
    removeEntity(this.world,id);
  }
  clear() {
    if (!this.world.entities.some(e => e.identity !== "day")) return;
    this.remember();
    this.experiment = undefined;
    this.world.entities = this.world.entities.filter(e => e.identity === "day");
  }
}
