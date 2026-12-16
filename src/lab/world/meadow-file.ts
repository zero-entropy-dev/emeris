import { MEADOW_HEIGHT, MEADOW_WIDTH, type Entity, type World } from "../../sim";
import { styles } from "../../style";

export const maxFileBytes = 8 * 1024 * 1024;
const format = "emeris-meadow";
const version = 1;
const fraction = (n?:number) => typeof n === "number" && n >= 0 && n <= 1;
const nonnegative = (n?:number) => typeof n === "number" && Number.isFinite(n) && n >= 0;
const uint = (n:number) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff;

function validLocal({identity,local}:Entity) {
  switch (identity) {
    case "day": return fraction(local?.cycle);
    case "tree": return local === undefined;
    case "grass": return fraction(local?.amount);
    case "flower": return fraction(local?.amount) && typeof local?.bloomed === "boolean" && nonnegative(local.age);
    case "creature": return fraction(local?.fullness) && nonnegative(local?.age) && nonnegative(local?.cooldown);
    default: return false;
  }
}

// Files can be edited outside Emeris. Undo snapshots never cross this boundary.
export function readMeadow(text:string): {world:World; style:string} {
  let file;
  try { file = JSON.parse(text); }
  catch { throw Error("The file contains invalid JSON."); }
  if (file?.format !== format) throw Error("Choose a Meadow file (.meadow.json).");
  if (file.version !== version) throw Error("This Meadow file version is unsupported.");
  if (!styles.some(s => s.name === file.style)) throw Error("Unknown Meadow style.");
  const w:World = file.world;
  if (w?.width !== MEADOW_WIDTH || w.height !== MEADOW_HEIGHT ||
      !uint(w.seed) || !uint(w.rngState) || !nonnegative(w.time) ||
      !Number.isSafeInteger(w.tick) || w.tick < 0 || !Number.isSafeInteger(w.nextId) ||
      !Array.isArray(w.entities) || w.entities[0]?.identity !== "day") {
    throw Error("Check the Meadow size, clock and seed. The first entity must be day.");
  }
  const ids = new Set<number>();
  for (const [i,e] of w.entities.entries()) {
    if (!Number.isSafeInteger(e?.id) || e.id < 1 || e.id >= w.nextId || ids.has(e.id)) {
      throw Error(`Entity ${i+1} needs a unique positive id below nextId.`);
    }
    if ((i > 0 && e.identity === "day") || !validLocal(e) || !Number.isFinite(e.facing) ||
        !nonnegative(e.speed) || !nonnegative(e.x) || e.x > w.width || !nonnegative(e.y) || e.y > w.height) {
      throw Error(`Check identity, position and state on entity id ${e.id}.`);
    }
    ids.add(e.id);
  }
  return {world:w,style:file.style};
}

export function writeMeadow(world:World, style:string) {
  const text = JSON.stringify({format, version, style, world}, null, 2) + "\n";
  if (new TextEncoder().encode(text).length > maxFileBytes) throw Error("Meadow files support up to 8 MB.");
  return text;
}
