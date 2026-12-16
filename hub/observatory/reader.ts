export function el<K extends keyof HTMLElementTagNameMap>(tag:K, cls="", text=""){
  const node=document.createElement(tag);
  if(cls) node.className=cls;
  if(text) node.textContent=text;
  return node;
}

export function button(text:string, action:()=>void, cls="ob-btn"){
  const b=el("button",cls,text);
  b.type="button";
  b.addEventListener("click",action);
  return b;
}

// Project records are text. Never interpret HTML or load URLs from them.
export const plain=(text:string)=>text.replace(/\[([^\]]+)\]\([^)]+\)/g,"$1").replace(/\*\*|\x60/g,"").replace(/^(?:#+ |[-*] |\d+\. )/gm,"").trim();

function inline(host:HTMLElement,line:string){
  for(const bit of line.replace(/\[([^\]]+)\]\([^)]+\)/g,"$1").split(/(\*\*.+?\*\*|\x60[^\x60]+\x60)/g)){
    if(bit.startsWith("**"))host.append(el("strong","",bit.slice(2,-2)));
    else if(bit.startsWith("`"))host.append(el("code","",bit.slice(1,-1)));
    else host.append(bit);
  }
}

export function article(source:string, contents?:HTMLElement){
  const page=el("article","ob-copy");
  let table:HTMLTableElement|undefined;
  let list:HTMLUListElement|HTMLOListElement|undefined;
  for(const raw of source.split("\n")){
    const line=raw.trim();
    if(!line || line==="---") continue;
    if(line.startsWith("|")){
      if(/^\|[-:| ]+$/.test(line))continue;
      if(!table){table=el("table");page.append(table);}
      const tr=table.insertRow();
      for(const part of line.slice(1,-1).split("|")){
        const cell=el(tr.rowIndex===0?"th":"td");
        inline(cell,part.trim());tr.append(cell);
      }
      continue;
    }
    table=undefined;
    const item=line.match(/^(-|\d+\.) (.+)/);
    if(item){
      const tag=item[1]==="-"?"ul":"ol";
      if(list?.localName!==tag){list=el(tag);page.append(list);}
      const li=el("li");inline(li,item[2]);list.append(li);continue;
    }
    list=undefined;
    const heading=line.match(/^(#+) (.*)/);
    if(heading){
      const level=heading[1].length;
      const title=el(level<=2?"h2":"h3","",plain(heading[2]));
      title.tabIndex=-1;
      page.append(title);
      if(contents && level>1){
        const jump=button(title.textContent,()=>{
          title.focus({preventScroll:true});
          title.scrollIntoView({block:"start"});
        },"ob-jump");
        if(level>2)jump.classList.add("ob-sub");
        contents.append(jump);
      }
    }else{
      const p=el("p");inline(p,line);page.append(p);
    }
  }
  return page;
}

export function reader(text:string,source:string){
  if(!text)return el("p","ob-empty","No record found in "+source);
  const reader=el("div","ob-reader ob-width");
  const contents=el("aside");
  contents.append(el("small","ob-label",source));
  const page=article(text,contents);
  reader.append(contents,page);
  return reader;
}
