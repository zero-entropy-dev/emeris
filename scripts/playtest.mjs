/** Keep local, runnable editions of trusted production builds, independent of the working tree. */
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { cp, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { SHELL_EXE } from './shell.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const localShelf = join(root, 'exports', 'playtests');
const editionId = /^[0-9a-f]{64}$/;
const projectKey = /^[a-z0-9][a-z0-9_-]{0,63}$/;

async function inventory(directory) {
  const files = [];
  async function walk(folder) {
    if (!(await lstat(folder)).isDirectory()) throw new Error('Expected an ordinary build directory.');
    for (const item of await readdir(folder, { withFileTypes: true })) {
      const path = join(folder, item.name);
      if (item.isDirectory()) { await walk(path); continue; }
      if (!item.isFile()) throw new Error('Linked or special build input: ' + path);
      const hash = createHash('sha256');
      let size = 0;
      for await (const chunk of createReadStream(path)) { size += chunk.length; hash.update(chunk); }
      files.push({ path: relative(directory, path).split('\\').join('/'), size, sha256: hash.digest('hex') });
    }
  }
  await walk(directory);
  return files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}

function identity(project, files) {
  return createHash('sha256').update(JSON.stringify(['emeris-playtest/1', project, files])).digest('hex');
}

async function manifest(shelf, id) {
  if (!editionId.test(id)) throw new Error('Expected a full edition ID.');
  const info = JSON.parse(await readFile(join(shelf, id, 'edition.json'), 'utf8'));
  if (!projectKey.test(info.project) || info.id !== id || identity(info.project, info.files) !== id)
    throw new Error('Invalid edition manifest: ' + id);
  return info;
}

export async function verify(shelf, id) {
  const info = await manifest(shelf, id);
  const files = await inventory(join(shelf, id, 'game'));
  if (identity(info.project, files) !== id) throw new Error('Edition files changed: ' + id);
  return info;
}

function contains(parent, child) {
  const path = relative(parent, child);
  return !path || (!path.startsWith('..' + sep) && path !== '..' && !isAbsolute(path));
}

export async function pin(shelf, source, project, label) {
  if (!projectKey.test(project)) throw new Error('Use a lowercase project key.');
  if (!label?.trim() || label.length > 90 || /[\x00-\x1f\x7f]/.test(label)) throw new Error('Give this build a short single-line name.');
  source = resolve(source); shelf = resolve(shelf);
  if (contains(source, shelf) || contains(shelf, source)) throw new Error('Build and shelf must be separate.');
  if (!(await lstat(source)).isDirectory()) throw new Error('Expected a build directory.');
  await mkdir(shelf, { recursive: true });
  const actualSource = await realpath(source), actualShelf = await realpath(shelf);
  if (contains(actualSource, actualShelf) || contains(actualShelf, actualSource)) throw new Error('Build and shelf must be separate.');
  const files = await inventory(source);
  if (!files.some(file => file.path === 'index.html' && file.size)) throw new Error('Missing playable index.html.');
  const id = identity(project, files);
  const info = { id, project, label: label.trim(), created: new Date().toISOString(), files };
  const stage = await mkdtemp(join(shelf, '.pending-'));
  try {
    await cp(source, join(stage, 'game'), { recursive: true });
    const copied = await inventory(join(stage, 'game'));
    if (identity(project, copied) !== id || identity(project, await inventory(source)) !== id)
      throw new Error('Build changed while pinning. Finish the build and retry.');
    await writeFile(join(stage, 'edition.json'), JSON.stringify(info, null, 2));
    try { await rename(stage, join(shelf, id)); }
    catch (error) {
      if (!['EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES'].includes(error.code)) throw error;
      // Concurrent or repeated publication may already have installed these exact bytes.
      return await verify(shelf, id);
    }
    return info;
  } finally {
    if (dirname(stage) === shelf && basename(stage).startsWith('.pending-')) await rm(stage, { recursive: true, force: true });
  }
}

export async function list(shelf) {
  let entries;
  try { entries = await readdir(shelf, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const editions = await Promise.all(entries.filter(e => e.isDirectory() && editionId.test(e.name)).map(e => manifest(shelf, e.name)));
  return editions.sort((a, b) => b.created.localeCompare(a.created) || a.id.localeCompare(b.id));
}

export async function select(shelf, id) {
  await verify(shelf, id);
  const pending = join(shelf, '.selection-' + randomUUID());
  try { await writeFile(pending, id, { flag: 'wx' }); await rename(pending, join(shelf, 'selected')); }
  finally { await rm(pending, { force: true }); }
}

export async function launchOptions(shelf, id) {
  const info = await verify(shelf, id);
  return ['--content', join(shelf, id, 'game'), '--title', info.label, '--profile', 'edition-' + id];
}

async function currentId() {
  try { return (await readFile(join(localShelf, 'selected'), 'utf8')).trim(); }
  catch (error) { if (error.code === 'ENOENT') return undefined; throw error; }
}

async function main([command = 'menu', ...args]) {
  if (command === 'pin' && args.length === 3) {
    const release = await pin(localShelf, ...args);
    console.log(release.label + '  ' + release.id); return;
  }
  const editions = await list(localShelf), current = await currentId();
  let id;
  if (command === 'list' || command === 'menu') {
    if (!editions.length) { console.log('No saved builds. Pin a production build first.'); return; }
    editions.forEach((e, i) => console.log(`${i + 1}. ${e.label}  [${e.id.slice(0, 12)}]${e.id === current ? '  (selected)' : ''}`));
    if (command === 'list') return;
    const input = createInterface({ input: process.stdin, output: process.stdout });
    try {
      const choice = (await input.question('Play which build? Enter uses the selected build, Q closes. ')).trim();
      if (choice.toLowerCase() === 'q') return;
      id = choice === '' ? current ?? editions[0].id : /^\d+$/.test(choice) ? editions[Number(choice) - 1]?.id : undefined;
    } finally { input.close(); }
  } else if (['use', 'open', 'verify'].includes(command) && args.length <= 1) {
    if (!args.length) id = current;
    else if (/^[a-f0-9]{8,64}$/.test(args[0])) {
      const matches = editions.filter(e => e.id.startsWith(args[0]));
      if (matches.length === 1) id = matches[0].id;
    }
  } else throw new Error('Usage: playtest pin DIST PROJECT "NAME" | list | menu | use ID | verify [ID] | open [ID]');
  if (!id) throw new Error('Choose a listed build number or unique ID.');
  if (command === 'use') { await select(localShelf, id); console.log('Selected ' + id); return; }
  if (command === 'verify') { console.log('Verified ' + (await verify(localShelf, id)).label); return; }
  const options = await launchOptions(localShelf, id);
  const child = spawn(SHELL_EXE, options, { detached: true, stdio: 'ignore', windowsHide: false });
  await new Promise((ok, fail) => { child.once('spawn', ok); child.once('error', fail); });
  child.unref();
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
}
