/** Versioned output permits rebuilding while an older Emeris window stays open. */
import {readFileSync,writeFileSync,cpSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {dirname,resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const {version}=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
if(!/^\d+\.\d+\.\d+$/.test(version))throw new Error('Engine version must be a plain release version.');
const output=join(root,'app',version,'build-'+Date.now());
function run(command,args){const result=spawnSync(command,args,{cwd:root,stdio:'inherit',windowsHide:true});if(result.error)throw result.error;if(result.status!==0)process.exit(result.status??1);}
const bundle=!process.argv.includes('--framework-dependent');
const runtimes=bundle?JSON.parse(readFileSync(join(root,'.cache/bundled-runtimes.json'),'utf8').replace(/^\uFEFF/,'')):null;
run('dotnet',['publish','companion/Companion.csproj','-c','Release','-o',output,'--self-contained',bundle?'true':'false',...(bundle?['-r','win-x64']:[]),...(process.argv.includes('--no-restore')?['--no-restore']:[]),`-p:Version=${version}`]);
if(bundle){run('dotnet',['publish','shell/EmerisShell.csproj','-c','Release','-r','win-x64','-o',join(output,'PlayerHost'),'--self-contained','true']);cpSync(runtimes.webviewPath,join(output,'WebView2'),{recursive:true});cpSync(runtimes.nodePath,join(output,'Toolchain'),{recursive:true});writeFileSync(join(output,'bundled-runtimes.json'),JSON.stringify({webviewVersion:runtimes.webviewVersion,webviewCabSha256:runtimes.webviewCabSha256,nodeVersion:runtimes.nodeVersion,nodeZipSha256:runtimes.nodeZipSha256},null,2));}
if(process.argv.includes('--check')){run(process.execPath,['companion/ui-smoke.mjs']);run(process.execPath,['companion/overview-smoke.mjs']);run(join(output,'Emeris.exe'),['--self-test']);}
// Open Emeris.cmd always starts the hub. It discovers versioned companion builds.
console.log(`Emeris ${version} ready: ${output}`);
