/**
 * The games Emeris Music Lab can open. Each client is a game that has written a music adapter; the lab loads
 * the adapter on demand and saves into that game's own `lab-data/<id>/` folder, where its agents read it.
 * Register the adapter here and its writable directory only in vite.hub.config.ts.
 */
import type { LabAdapter, LabNote } from "../src/lab/music";

export const saltRoad = { client: "asterion", track: "salt-road-v2" };

export type LabClient={
  id:string;
  name:string;
  /** Where the running game lives in dev, for the links in the lab's header. */
  dev:string;
  load():Promise<LabAdapter<LabNote>>;
};

export const clients:readonly LabClient[]=[
  {
    id:"asterion",name:"Asterion",dev:"http://localhost:5173/",
    load:async()=>(await import("../../games/asterion/src/lab/music-adapter")).asterionMusic as unknown as LabAdapter<LabNote>,
  },
];
