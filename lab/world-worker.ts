import { choices,survey } from "./asterion-region";
import type { Recipe,Reply } from "../src/lab/world/session";

const send=(message:Reply)=>self.postMessage(message,{
  transfer:message.kind==="ready"?[message.result.pixels.buffer,message.result.terrain.heights.buffer]:[]
});
send({kind:"choices",choices});
self.onmessage=({data}:MessageEvent<Recipe>)=>{
  try{
    const result=survey(data,(fraction,stage)=>send({kind:"progress",fraction,stage}));
    send({kind:"ready",result});
  }catch(error){
    send({kind:"error",message:error instanceof Error?error.message:String(error)});
  }
};
