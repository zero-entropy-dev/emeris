/** A small authored table for one guaranteed draw. No connection to game saves. */
export function odds(weights:readonly number[]){
  if(weights.some(n=>!Number.isSafeInteger(n)||n<0))throw Error("Weights must be non-negative whole numbers.");
  const total=weights.reduce((a,b)=>a+b,0);
  return total?weights.map(n=>100*n/total):undefined;
}

export function mountRewards(panel:HTMLElement){
  const names=["Coins","Provisions","Healing herb","Runestone","Relic"];
  const original=[40,30,18,9,3],base=odds(original)!;
  panel.innerHTML=`
    <article>
      <small>Example · Authored rewards</small>
      <h2>Roadside cache</h2>
      <p>One reward per cache. Increase a weight to make that reward more common. The original table stays unchanged.</p>
      <div class="wl-odds wl-caption"><span>Reward</span><span>Weight</span><span class="wl-key">Chance · gold tick marks original</span><span>Original</span><span>Current</span></div>
      <div data-rows></div>
      <div class="wl-summary"><output aria-live="polite"></output><button>Reset weights</button></div>
    </article>`;
  const list=panel.querySelector("[data-rows]")!,output=panel.querySelector("output")!;
  const rows=names.map((name,i)=>{
    const row=document.createElement("label");
    row.className="wl-odds";
    row.innerHTML=`<b></b><input type="number" min="0" max="9999" step="1" required>
      <span class="wl-track"><i></i></span><span class="wl-base"></span><strong></strong>`;
    row.querySelector("b")!.textContent=name;
    const input=row.querySelector("input")!;
    input.setAttribute("aria-label",name+" weight");
    row.querySelector(".wl-base")!.textContent=base[i]!.toFixed(1)+"%";
    row.style.setProperty("--original",base[i]+"%");
    input.oninput=refresh;
    list.append(row);
    return {input,bar:row.querySelector("i")!,value:row.querySelector("strong")!};
  });
  function refresh(){
    const values=rows.map(row=>row.input.valueAsNumber);
    const invalid=rows.some(row=>!row.input.validity.valid);
    const chances=invalid?undefined:odds(values);
    rows.forEach(({bar,value},i)=>{
      const chance=chances?.[i];
      bar.style.width=(chance??0)+"%";
      value.textContent=chance===undefined?"—":chance>0&&chance<.05?"<0.1%":chance.toFixed(1)+"%";
    });
    output.textContent=invalid?"Enter whole weights from 0 to 9999.":!chances?"Give at least one reward a weight.":
      "Total weight "+values.reduce((a,b)=>a+b,0)+" · Session only";
  }
  function reset(){rows.forEach(({input},i)=>input.value=String(original[i]));refresh();}
  panel.querySelector("button")!.onclick=reset;
  reset();
}
