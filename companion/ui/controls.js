// A common keyboard convention for compact view selectors, including the editor.
document.addEventListener("keydown", event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (!["ArrowLeft","ArrowRight","Home","End"].includes(event.key)) return;
  const group=event.target.closest?.(".tabs, .workspace-tabs, .ml-top .ml-seg, .atlas-controls, #log-bars, #atlas-map");
  if (!group || !event.target.matches("button")) return;
  const buttons=[...group.querySelectorAll("button:enabled")].filter(b=>!b.hidden && b.getClientRects().length);
  const index=buttons.indexOf(event.target);
  if(index<0)return;
  event.preventDefault();event.stopPropagation();
  const next=event.key==="Home"?0:event.key==="End"?buttons.length-1:
    (index+(event.key==="ArrowLeft"?-1:1)+buttons.length)%buttons.length;
  if(group.id==="log-bars"||group.id==="atlas-map"){
    buttons[index].tabIndex=-1;
    buttons[next].tabIndex=0;
  }
  buttons[next].focus();
},true);
