import type { ResourceRef } from "../resource.js";
export type SetGroup="saved"|"archive"|"recovery";
export type SetInfo=ResourceRef & {name:string;created:string;count:number;group:SetGroup};

/** Recognise older automated snapshots without renaming or moving anyone's files. */
export function setGroup(id:string,data:{name?:string;group?:string}):SetGroup{
  if(id.startsWith("recovery-")||data.group==="recovery")return "recovery";
  if(data.group==="saved"||data.group==="archive")return data.group;
  if(/-drafts(?:-|$)/.test(id)||/ \+ browser edits$|^Before (phrasing|arrangement) · \d{1,2} [A-Za-z]{3}$/.test(data.name??""))return "recovery";
  return "saved";
}
