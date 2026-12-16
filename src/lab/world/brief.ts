import "./brief.css";
import { initialCount, readDraft, choices, type Brief } from "./draft";

const key="emeris.world.brief.v1";

export function mountBrief(host:HTMLElement,open:(brief:Brief)=>void,playStudy?:()=>void){
  let draft:Brief={},writable=true;
  try{draft=readDraft(localStorage.getItem(key));}catch{writable=false;}
  host.innerHTML=`
    <div class="wb-orbit" aria-hidden="true"><i></i></div>
    <div class="wb-sheet">
      <div class="wb-caption"><button data-meadow>← Meadow</button> &nbsp; / &nbsp; Creative brief</div>
      <input name="title" aria-label="World name" maxlength="80" placeholder="Untitled world" autocomplete="off">
      <textarea name="idea" aria-label="Creative direction" maxlength="2000" rows="2" placeholder="What are you imagining?"></textarea>
      <div class="wb-grid">
        ${Object.entries(choices).map(([name,values])=>`<label>${name}
          <select name="${name}"><option value="">Open</option>${values.map(v=>`<option>${v}</option>`).join("")}</select>
        </label>`).join("")}
        <label>Genre<input name="genre" maxlength="80" placeholder="Open" autocomplete="off"></label>
      </div>
      <button data-open>Open canvas →</button>
      <button data-study hidden>♫ &nbsp; Visualise Salt Road</button>
      <div class="wb-foot"><span role="status"></span><span>All fields optional</span></div>
    </div>`;
  const status=host.querySelector("span[role]")!;
  const launch=host.querySelector<HTMLButtonElement>("[data-open]")!;
  const study=host.querySelector<HTMLButtonElement>("[data-study]")!;
  if(playStudy){study.hidden=false;study.onclick=playStudy;}
  const announce=()=>{
    status.textContent=writable?(Object.keys(draft).length?"Draft saved locally":"No content yet"):"Session only · local saving unavailable";
    host.style.setProperty("--orbit",String(Math.sqrt(initialCount(draft)/96)));
  };
  for(const input of host.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>("[name]")){
    const name=input.name as keyof Brief;
    input.value=draft[name]??"";
    input.oninput=()=>{
      const value=input.value.trim();
      if(value)draft[name]=value;else delete draft[name];
      if(writable)try{localStorage.setItem(key,JSON.stringify(draft));}catch{writable=false;}
      announce();
    };
  }
  launch.onclick=()=>open({...draft});
  announce();
  return ()=>{launch.textContent="Return to canvas →";launch.focus();};
}
