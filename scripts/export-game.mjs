/** Export an already-built game; never launches it or overwrites an existing export. */
import { cp, mkdir, access, writeFile, rm, readFile, copyFile, readdir, stat, lstat, rename } from 'node:fs/promises';
import { resolve, join, dirname, relative, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const shellDefault = resolve(dirname(fileURLToPath(import.meta.url)), '../shell/release');
export async function exportGame({ root, dest, title, key, shell = shellDefault, webview, runtimeInfo, version="unversioned", fullscreen=false, onProgress=()=>{} }) {
  const windowFlag = fullscreen ? ' --fullscreen' : '';
  if (!/^[a-zA-Z0-9 ._-]+$/.test(title) || !/^[a-zA-Z0-9_-]+$/.test(key)) throw new Error('Use a simple title and an alphanumeric profile key.');
  root = resolve(root); dest = resolve(dest);
  await access(join(root, 'dist/index.html')); await access(join(shell, 'EmerisShell.exe'));
  await access(join(shell, 'EmerisShell.runtimeconfig.json'));
  for (const source of [resolve(root, 'dist'), resolve(shell),...(webview?[resolve(webview)]:[])]) {
    const inside = relative(source, dest);
    if (!inside || (!inside.startsWith('..') && !isAbsolute(inside))) throw new Error('Export destination must be outside its source folders.');
  }
  async function regularTree(dir){
    if((await lstat(dir)).isSymbolicLink())throw new Error('Release inputs must not be linked folders.');
    for(const item of await readdir(dir,{withFileTypes:true})){
      const path=join(dir,item.name);if(item.isSymbolicLink())throw new Error('Release input contains a linked path: '+path);
      if(item.isDirectory())await regularTree(path);else if(!item.isFile())throw new Error('Release input is not an ordinary file: '+path);
    }
  }
  for(const source of [join(root,'dist'),shell,...(webview?[webview]:[])])await regularTree(source);
  if(webview){await access(join(shell,'coreclr.dll'));await access(join(shell,'hostfxr.dll'));await access(join(webview,'msedgewebview2.exe'));}
  // Atomic directory claim: an existing export is always preserved.
  await mkdir(dirname(dest), { recursive: true });
  await mkdir(dest);
  try {
    onProgress("Copying Windows host and .NET");
    await cp(shell, dest, { recursive: true });
    onProgress('Copying game files');
    await cp(join(root, 'dist'), join(dest, 'game'), { recursive: true });
    await writeFile(join(dest, 'Play.cmd'), '@echo off\r\nstart "" "%~dp0EmerisShell.exe" --content "%~dp0game" --title "' + title + '" --profile "' + key + '"' + windowFlag + '\r\n');
    if(webview){
      onProgress('Copying bundled WebView2');
      await cp(webview,join(dest,'WebView2'),{recursive:true});
      await copyFile(join(dest,'EmerisShell.exe'),join(dest,title+'.exe'));await rm(join(dest,'EmerisShell.exe'));
      await writeFile(join(dest,'game.json'),JSON.stringify({title,key,...(fullscreen?{fullscreen:true}:{})},null,2));
      await writeFile(join(dest,'Play.cmd'),'@echo off\r\nstart "" "%~dp0'+title+'.exe"\r\n');
      await writeFile(join(dest,'README.txt'),title+'\nOpen '+title+'.exe. Keep the whole folder together.\nBundled Windows x64 game: no Node, development server, separate .NET installation or separate WebView2 installation is required.\nStartup, hardware and clean-machine acceptance still need testing.\n');
      onProgress('Verifying package and writing report');
      let bytes=0,files=0;async function count(dir){for(const item of await readdir(dir,{withFileTypes:true})){if(item.isDirectory())await count(join(dir,item.name));else{files++;bytes+=(await stat(join(dir,item.name))).size;}}}await count(dest);
      const report={title,version,target:'Windows x64',runtimeMode:'Bundled .NET + fixed WebView2',files,bytes,runtimes:runtimeInfo??null,cleanMachineVerified:false};
      await writeFile(join(dest,'BUILD-REPORT.pending'),JSON.stringify(report,null,2));
      await writeFile(join(dest,'BUILD-REPORT.txt'),title+' — bundled Windows game\n'+files+' files · '+(bytes/1024/1024).toFixed(1)+' MiB before this report\n.NET: included\nWebView2: included\nNode / npm: not required by player\nClean-machine startup: pending director verification\n');
      for(let pass=0;pass<4;pass++){
        files=0;bytes=0;await count(dest);report.files=files;report.bytes=bytes;
        await writeFile(join(dest,'BUILD-REPORT.pending'),JSON.stringify(report,null,2));
        await writeFile(join(dest,'BUILD-REPORT.txt'),title+' '+version+' — Windows x64\n'+files+' files · '+(bytes/1048576).toFixed(1)+' MiB\n.NET and fixed WebView2 included. Keep the complete folder together.\nClean-machine play test pending.\n');
      }
      await rename(join(dest,'BUILD-REPORT.pending'),join(dest,'BUILD-REPORT.json'));
      return dest;
    }
    await writeFile(join(dest, 'README.txt'), title + '\nOpen Play.cmd. No Node, Vite, source checkout or local server is needed.\nWindows requires .NET 8 Desktop Runtime and Microsoft Edge WebView2 Runtime.\nKeep the whole folder together. Player data is stored separately in the shell profile.\n');
  } catch (error) { await rm(dest, { recursive: true, force: true }); throw error; }
  return dest;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const fullscreen=process.argv.includes('--fullscreen');
  const [root, dest, title, key, mode] = process.argv.slice(2).filter(arg=>arg!=='--fullscreen');
  const bundled=mode!=='--framework-dependent';
  const runtimes=bundled?JSON.parse(await readFile(resolve(dirname(fileURLToPath(import.meta.url)),'../.cache/bundled-runtimes.json'),'utf8').then(s=>s.replace(/^\uFEFF/,''))):null;
  if (!root || !dest || !title || !key) throw new Error('Usage: node scripts/export-game.mjs ROOT NEW_DEST TITLE PROFILE_KEY');
  console.log(await exportGame({ root, dest, title, key, fullscreen, ...(bundled?{shell:resolve(dirname(fileURLToPath(import.meta.url)),'../shell/bundled'),webview:runtimes.webviewPath,runtimeInfo:{webviewVersion:runtimes.webviewVersion,webviewCabSha256:runtimes.webviewCabSha256}}:{}) }));
}
