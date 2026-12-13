import {createInterface} from 'node:readline';
import {spawn} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {delimiter} from 'node:path';
import {dirname,join} from 'node:path';
// Resolve the tool used by this task, including Vite's nested dependencies.
export function nativeHelpers(root,kind,platform=process.platform,arch=process.arch){
 const require=createRequire(join(root,'package.json'));
 const consumer=['Play','Build','Release'].includes(kind)?'vite':'tsx';
 let consumerRequire;try{consumerRequire=createRequire(require.resolve(consumer+'/package.json'));}catch{return [];}
 return [['rollup',`@rollup/rollup-${platform}-${arch}-msvc`],['esbuild',`@esbuild/${platform}-${arch}`]].flatMap(([tool,name])=>{
  let toolPackage;try{toolPackage=consumerRequire.resolve(tool+'/package.json');}catch{return [];}
  const toolRequire=createRequire(toolPackage),version=toolRequire(toolPackage).version;
  if(!/^\d+\.\d+\.\d+([+-][A-Za-z0-9.-]+)?$/.test(version))throw new Error('Invalid installed tool version');
  let installed=false;try{installed=toolRequire(name+'/package.json').version===version;}catch{}
  return [{tool,name,version,installed,helperRoot:join(root,'node_modules','.emeris-'+platform+'-'+arch,tool+'-'+version)}];
 });
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
const input=createInterface({input:process.stdin});
input.once('line',async line=>{
 input.close();if(line!=='start')process.exit(1);
 const [kind,root,dest]=process.argv.slice(2);
 const home=dirname(fileURLToPath(import.meta.url));
 const npmCli=join(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
 const npm=args=>{if(!existsSync(npmCli))throw new Error('Bundled npm toolchain is missing. Reinstall the Emeris app.');return [process.execPath,[npmCli,...args]];};
 const run=([command,args])=>new Promise(resolve=>{const child=spawn(command,args,{cwd:root,windowsHide:true,stdio:['ignore','inherit','inherit']});child.on('error',e=>{console.error(e.message);resolve(1);});child.on('exit',code=>resolve(code??1));});
 try {
  if(kind==='Preview'){const {title}=JSON.parse(readFileSync(join(root,'game.json'),'utf8'));if(!/^[a-zA-Z0-9 ._-]+$/.test(title))throw new Error('Invalid release title');process.exitCode=await run([join(root,title+'.exe'),[]]);return;}
  if(!existsSync(join(root,'node_modules'))){
   console.log('Preparing project libraries…');
   const code=await run(npm([existsSync(join(root,'package-lock.json'))?'ci':'install']));
   if(code!==0){console.error('Project preparation failed. Check connectivity and the project lockfile in Activity.');process.exitCode=code;return;}
   console.log('Project libraries ready.');
  }
  // Keep native build helpers for bundled Node separate from an existing ARM64 setup.
  // Exact package versions come from the project's installed tools, never a latest tag.
  if(process.platform==='win32'){
   const paths=[];
   let preparing=false;
   for(const {name,version,installed,helperRoot} of nativeHelpers(root,kind)){
    if(installed)continue;
    let ready=false;try{ready=JSON.parse(readFileSync(join(helperRoot,'node_modules',name,'package.json'),'utf8')).version===version;}catch{}
    if(!ready){
     if(!preparing){console.log('Preparing project libraries…');console.log('Preparing native build helpers for bundled '+process.arch+' tools.');preparing=true;}
     const code=await run(npm(['install','--prefix',helperRoot,'--no-save','--package-lock=false','--ignore-scripts','--no-audit','--no-fund',name+'@'+version]));
     if(code!==0){process.exitCode=code;return;}
    }
    paths.push(join(helperRoot,'node_modules'));
   }
   if(preparing)console.log('Project libraries ready.');
   process.env.NODE_PATH=[...paths,...(process.env.NODE_PATH?[process.env.NODE_PATH]:[])].join(delimiter);
  }
  if(kind==='Release'){
   const {exportGame}=await import('./export-game.mjs');
   console.log('Release stage: Preparing game files');
   const started=Date.now();const code=await run(npm(['run','build']));if(code!==0){process.exitCode=code;return;}
   const {statSync}=await import('node:fs');if(statSync(join(root,'dist/index.html')).mtimeMs<started-1000)throw new Error('Build did not produce a fresh dist/index.html. Release not created.');
   const pkg=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
   const title=root.split(/[\\/]/).pop().replace(/[^A-Za-z0-9 ._-]/g,'-');
   const key=title.toLowerCase().replace(/[^a-z0-9_-]/g,'-');
   const runtimes=JSON.parse(readFileSync(join(home,'bundled-runtimes.json'),'utf8'));
   await exportGame({root,dest,title,key,version:pkg.version??'unversioned',shell:join(home,'PlayerHost'),webview:join(home,'WebView2'),runtimeInfo:runtimes,onProgress:s=>console.log('Release stage: '+s)});
   console.log('Windows release ready: '+dest);process.exitCode=0;return;
  }
  process.exitCode=await run(kind==='Play'?[process.execPath,['scripts/run.mjs']]:npm(['run',kind==='Build'?'build':'smoke']));
 }catch(e){console.error(e.message);process.exitCode=1;}
});
}
