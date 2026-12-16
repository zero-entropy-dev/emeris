export async function saveFile(text:string|Blob,suggestedName:string) {
  const picker = (window as Window & {
    showSaveFilePicker?: (options:{suggestedName:string}) => Promise<FileSystemFileHandle>
  }).showSaveFilePicker;
  if (picker) {
    const handle = await picker.call(window,{suggestedName});
    const stream = await handle.createWritable();
    try {
      await stream.write(text);
      await stream.close();
    } catch(error) {
      await stream.abort().catch(()=>{});
      throw error;
    }
    return "Saved " + handle.name;
  }
  const link = document.createElement("a");
  link.download = suggestedName;
  link.href = URL.createObjectURL(text instanceof Blob?text:new Blob([text],{type:"application/json"}));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href),30000);
  return "Download requested · " + suggestedName;
}
