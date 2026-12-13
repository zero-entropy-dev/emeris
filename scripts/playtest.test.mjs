import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { pin, list, verify, select, launchOptions } from './playtest.mjs';

test('pin, update, switch back and verify the files given to the native player', async (t) => {
  const temp = resolve(tmpdir());
  const work = await mkdtemp(join(temp, 'emeris-playtest-'));
  t.after(async () => {
    if (dirname(work) === temp && basename(work).startsWith('emeris-playtest-')) await rm(work, { recursive: true, force: true });
  });
  const source = join(work, 'build'), shelf = join(work, 'shelf');
  await mkdir(source);
  await writeFile(join(source, 'index.html'), 'first build');
  const [a, duplicate] = await Promise.all([pin(shelf, source, 'fixture', 'First'), pin(shelf, source, 'fixture', 'First')]);
  assert.equal(a.id, duplicate.id);
  await select(shelf, a.id);
  await writeFile(join(source, 'index.html'), 'second build');
  const b = await pin(shelf, source, 'fixture', 'Second');
  assert.notEqual(b.id, a.id);
  assert.equal(await readFile(join(shelf, 'selected'), 'utf8'), a.id);
  await select(shelf, b.id);
  await mkdir(join(shelf, '.pending-interrupted'));
  assert.equal((await list(shelf)).length, 2);
  await select(shelf, a.id);
  const args = await launchOptions(shelf, a.id);
  assert.equal(await readFile(join(args[1], 'index.html'), 'utf8'), 'first build');
  assert.equal(args[0], '--content');
  assert.notEqual(args.at(-1), (await launchOptions(shelf, b.id)).at(-1));
  await writeFile(join(shelf, b.id, 'game', 'index.html'), 'damaged');
  await assert.rejects(select(shelf, b.id), /files changed/);
  await assert.rejects(launchOptions(shelf, b.id), /files changed/);
  assert.equal(await readFile(join(shelf, 'selected'), 'utf8'), a.id);
  await assert.rejects(pin(shelf, source, 'fixture', 'Repeat'), /files changed/);
  await assert.rejects(verify(shelf, '../bad'), /edition ID/);
  await assert.rejects(pin(join(source, 'inside'), source, 'fixture', 'Bad'), /separate/);
});
