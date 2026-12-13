import { fades, type NoteFades } from "./model";

/** Extra gain envelope on top of the instrument's own articulation. */
export function noteBus(bus:AudioNode,note:NoteFades&{duration:number},at:number,offset:number){
  const {fadeIn=0,fadeOut=0}=fades(note);
  if(!fadeIn&&!fadeOut)return bus;
  const node=bus.context.createGain(),gain=node.gain;
  const end=note.duration,up=fadeIn*end,down=(1-fadeOut)*end;
  const level=offset<up?offset/up:offset>down?Math.max(0,(end-offset)/(end-down)):1;
  gain.setValueAtTime(level,at);
  if(offset<up)gain.linearRampToValueAtTime(1,at+(up-offset));
  if(fadeOut&&offset<end){
    if(offset<down&&down>up)gain.setValueAtTime(1,at+(down-offset));
    gain.linearRampToValueAtTime(0,at+(end-offset));
  }
  node.connect(bus);
  return node;
}
