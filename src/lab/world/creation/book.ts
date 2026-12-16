import type { Point } from "../composition";
import { instance, makeKind, removeItem, removeKind, type Creation, type Item, type Kind } from "./definition";
import { coast, connections, distance, generate, inside, nextId, surface, wire } from "./generate";
import { maxCount,maxKinds,maxPaint,maxTotal } from "./files";

export class Book {
  private past:Creation[]=[];
  private future:Creation[]=[];
  private before?:Creation;
  land;
  links;
  constructor(public doc:Creation) {
    this.land=surface(doc);
    this.links=connections(doc);
  }
  get canUndo(){return this.past.length>0;}
  get canRedo(){return this.future.length>0;}
  get total(){return this.doc.kinds.reduce((n,k)=>n+k.count,0);}
  get remaining(){return maxTotal-this.total;}
  get(id:number){return this.doc.items.find(p=>p.id===id);}
  kind(id:string){return this.doc.kinds.find(k=>k.id===id)!;}
  begin(){this.before??=structuredClone(this.doc);}
  finish() {
    if(!this.before)return;
    if(JSON.stringify(this.before)!==JSON.stringify(this.doc)){
      this.past.push(this.before);
      if(this.past.length>40)this.past.shift();
      this.future=[];
    }
    this.before=undefined;
  }
  cancel() {
    if(!this.before)return;
    this.doc=this.before;this.before=undefined;
    this.refresh("surface");
  }
  step(redo=false) {
    this.finish();
    const dest=(redo?this.future:this.past).pop();
    if(!dest)return;
    (redo?this.past:this.future).push(this.doc);
    this.doc=dest;
    this.refresh("surface");
  }
  refresh(mode:"surface"|"generate"|"terrain"|"items"|"coast"="items") {
    if(mode==="surface"||mode==="terrain")this.land=surface(this.doc);
    if(mode==="generate"||mode==="terrain"||mode==="coast")generate(this.doc,this.land,mode==="coast");
    this.links=connections(this.doc);
  }
  reseed(seed:number){
    if(this.doc.source.type==="atlas"&&this.doc.source.base==="ocean")this.doc.source.base="terrain";
    this.doc.seed=seed;
    this.refresh("terrain");
  }
  paint(p:Point,radius:number,amount:number|"land"|"water",from=p){
    const s=this.doc.source;
    if(s.type!=="atlas")return;
    const steps=Math.max(1,Math.ceil(distance(from,p)/(radius*.45)));
    for(let i=1;i<=steps;i++){
      const q=inside({x:from.x+(p.x-from.x)*i/steps,y:from.y+(p.y-from.y)*i/steps});
      const stamps=typeof amount==="number"?[{...q,radius,amount}]:coast(s,this.doc.seed,q,radius,amount==="land");
      if(s.relief.length+stamps.length>maxPaint)throw Error("Paint limit reached. Undo a stroke or use Tools → Reset paint.");
      s.relief.push(...stamps);
    }
    this.refresh(typeof amount==="number"?"terrain":"surface");
  }
  addKind(from?:Kind){
    if(this.doc.kinds.length>=maxKinds)throw Error("This world already has "+maxKinds+" kinds.");
    let n=1;
    while(this.kind("kind"+n))n++;
    const k=makeKind(this.doc.source.type,"kind"+n);
    if(from)Object.assign(k,structuredClone(from),{id:"kind"+n,name:(from.name.slice(0,34)+" copy")});
    else {
      k.name="Kind "+n;
      if(this.doc.source.type==="resonance"&&!this.doc.kinds.length){
        k.action="clock";k.count=3;
      }
    }
    k.count=Math.min(this.remaining,k.count);
    this.doc.kinds.push(k);this.refresh("generate");
    return k;
  }
  removeKind(id:string){
    removeKind(this.doc,id);
    this.refresh("generate");
  }
  place(k:Kind,p:Point){
    const actual=this.doc.items.filter(q=>q.kind===k.id).length;
    if(actual>=k.count) {
      if(!this.remaining||k.count>=maxCount)throw Error("Population limit reached. Reduce another count first.");
      k.count++;
    }
    const q=instance(k.id,nextId(this.doc.items),inside(p));
    this.doc.items.push(q);this.refresh();
    return q;
  }
  remove(id:number){removeItem(this.doc,id);this.refresh();}
  pin(p:Item,on:boolean){
    p.pinned=on;
    const s=this.doc.source;
    if(!on&&s.type==="resonance")s.wires=s.wires.filter(w=>w.a!==p.id&&w.b!==p.id);
    this.refresh();
  }
  join(a:Item,b:Item){wire(this.doc,a,b);this.refresh();}
}
