export const choices={
  scale:["Room","Level","Region","World"],
  camera:["Top-down","Isometric","Side view","First person","Third person","Free","Abstract"],
  play:["Single player","Local multiplayer","Online","Hybrid"]
};
export type Brief=Partial<Record<keyof typeof choices|"title"|"idea"|"genre",string>>;

export function initialCount({scale}:Brief){
  switch(scale){
    case "Room":return 12;
    case "Level":return 36;
    case "Region":return 96;
    case "World":return 192;
    default:return 96;
  }
}

export function readDraft(raw:string|null):Brief{
  if(raw===null)return {};
  const value=JSON.parse(raw);
  if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid draft");
  for(const [key,item] of Object.entries(value)){
    if(typeof item!=="string"||item.length>(key==="idea"?2000:80))throw Error("Invalid field");
    if(["title","genre","idea"].includes(key))continue;
    if(!Object.hasOwn(choices,key)||!choices[key as keyof typeof choices].includes(item))throw Error("Unknown choice");
  }
  return value;
}
