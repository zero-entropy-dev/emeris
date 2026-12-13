// A blend is a pair of native voices, not a new instrument ID for the game to interpret.
type Blend={body:string;detail:string;mix:number;colour:number};
type Preset={id:string;character:string;group:string;blend?:Blend};
const palette:Preset[]=[];
function family(group:string,entries:[string,string,Blend?][]){
  for(const [id,character,blend] of entries)palette.push({id,character,group,blend});
}
family("Winds",[
  ["clay-pipe","Warm · earthy"],["cane-reed","Nasal · reedy"],["shell-flute","Soft · airy"],
  ["breath-reed","Mellow · breathy",{body:"shell-flute",detail:"cane-reed",mix:.29,colour:.36}]
]);
family("Keys & strings",[
  ["felt-keys","Muted · intimate",{body:"wood-key",detail:"gut-pluck",mix:.24,colour:.16}],
  ["wood-key","Dry · hollow"],["gut-pluck","Wiry · crisp"],
  ["silver-harp","Bright · delicate",{body:"gut-pluck",detail:"shell-chime",mix:.27,colour:.78}],
  ["bass-lyre","Deep · resonant"],
  ["round-bass","Warm · percussive",{body:"bass-lyre",detail:"wood-key",mix:.3,colour:.21}]
]);
family("Bells & mallets",[
  ["music-box","Tiny · sparkling",{body:"ceramic-chime",detail:"glass-chime",mix:.42,colour:.88}],
  ["shell-chime","Light · woody"],["glass-chime","Clear · crystalline"],
  ["ceramic-chime","Round · hollow"],["bronze-bell","Rich · metallic"]
]);
const voices=palette.map(p=>p.id);
family("Strings & voices",[
  ["cloud-strings","Smooth · bowed"],
  ["velvet-strings","Dark · plush",{body:"cloud-strings",detail:"cloud-veil",mix:.38,colour:.19}],
  ["far-voice","Distant · vocal"],
  ["dusk-choir","Warm · layered",{body:"far-voice",detail:"cloud-strings",mix:.43,colour:.45}]
]);
family("Air & drones",[
  ["cloud-veil","Soft · diffuse"],["coast-pipe","Low · reedy"],["shore-air","Thin · windblown"],
  ["mist-organ","Hollow · spacious",{body:"coast-pipe",detail:"far-voice",mix:.34,colour:.58}]
]);
const textures=palette.slice(voices.length).map(p=>p.id);
const known=new Map(palette.map(p=>[p.id,p]));
export const presetInfo=(id:string)=>known.get(id);
const empty:string[]=[];
type Shape={pitched:boolean;sustained:boolean};

export function presetsFor(project:string,shape?:Shape):readonly string[]{
  if(project!=="asterion"||!shape?.pitched)return empty;
  return shape.sustained?textures:voices;
}
export const validPreset=(id:unknown):id is string=>typeof id==="string"&&known.has(id);
export const presetName=(id:string)=>id.split("-").map(word=>word.charAt(0).toUpperCase()+word.slice(1)).join(" ");

/** Split the original gain budget. Keep one editable note and expand only for playback or bake. */
export function presetNotes<N extends {volume:number}>(note:N,project:string,shape:Shape|undefined,id?:string):N[]{
  if(!id||!presetsFor(project,shape).includes(id)||!("instrument" in note))return [note];
  const blend=known.get(id)?.blend;
  if(!blend)return [{...note,instrument:id}];
  const {body,detail,mix,colour}=blend;
  return [{...note,instrument:body,volume:note.volume*(1-mix),colour},
    {...note,instrument:detail,volume:note.volume*mix,colour}];
}
