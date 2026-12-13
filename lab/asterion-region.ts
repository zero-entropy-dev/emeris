/** The only World Lab code coupled to Asterion. No game entry point, storage or renderer. */
import { generateRegion,generateHistoricCoast } from "../../games/asterion/src/sim/region/generate";
import { generateCountry } from "../../games/asterion/src/sim/region/country";
import { random } from "../../games/asterion/src/sim/region/random";
import { landforms } from "../../games/asterion/src/sim/region/types";
import { validateRegion } from "../../games/asterion/src/sim/region/validation";
import { surveyCoast,detailedChartSize } from "../../games/asterion/src/exploration/chart-plate";
import type { Recipe } from "../src/lab/world/session";
import { version as gameVersion } from "../../games/asterion/package.json";

export const choices=["auto",...landforms,"coast"];
export function buildRegion({seed,form}:Recipe,report?:(fraction:number,stage:string)=>void){
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw Error("Use a whole seed from 0 to 4294967295.");
  if(form==="auto")return generateRegion(seed,report);
  if(form==="coast")return generateHistoricCoast(seed,report,4);
  const shape=landforms.find(item=>item===form);
  if(!shape)throw Error("This landform is unavailable.");
  // Asterion consumes its first draw choosing the landform. Override only that choice.
  const next=random(seed^0xf3ac51e7);
  next();
  return generateCountry(seed,shape,next,report);
}

export function survey(recipe:Recipe,report?:(fraction:number,stage:string)=>void){
  const region=buildRegion(recipe,report);
  report?.(.97,"Checking the region");
  if(!validateRegion(region))throw Error("Asterion rejected this region. Try another seed or landform.");
  report?.(.99,"Tracing contours and shoreline");
  const {pixels,size}=surveyCoast(region,detailedChartSize);
  const {name,version,ecology,history,landform,halfSize,spawn,sites,paths,oldPath,fingerprint,diagnostics}=region;
  const terrain={heights:Int32Array.from(region.heights),cells:region.cells,water:region.waterLevel};
  return {recipe,gameVersion,name,version,ecology,history,landform,halfSize,spawn,sites,paths,oldPath,terrain,
    fingerprint,metres:diagnostics.routeMetres,pixels,size};
}
