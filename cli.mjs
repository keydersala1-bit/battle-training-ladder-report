import { readFile, stat, writeFile } from 'node:fs/promises';
import { compareSnapshots, normalizeLadder } from './report.mjs';

const base = 'https://api.battle.training/api';

async function getJSON(path) {
  const response = await fetch(`${base}/${path}`, {
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`API returned HTTP ${response.status} for ${path}`);
  return response.json();
}

async function capture(slug, output) {
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error('Invalid ladder slug');
  const catalog = await getJSON('ladders');
  const metadata = catalog.ladders?.find(ladder => ladder.slug === slug);
  if (!metadata) throw new Error(`Unknown ladder: ${slug}`);
  const response = await getJSON(slug === 'public' ? 'ladder' : `ladders/${slug}`);
  await saveSnapshot(metadata, response, output);
}

async function saveSnapshot(metadata, response, output, observedAt) {
  const snapshot = normalizeLadder(metadata, response, observedAt);
  await writeFile(output, JSON.stringify(snapshot, null, 2) + '\n', { flag: 'wx' });
  console.log(`Captured ${snapshot.entries.length} entries for ${metadata.slug}: ${output}`);
}

async function importCapture(slug, catalogPath, responsePath, output) {
  const [catalog, response] = await Promise.all([catalogPath, responsePath].map(async path => JSON.parse(await readFile(path, 'utf8'))));
  const metadata = catalog.ladders?.find(ladder => ladder.slug === slug);
  if (!metadata) throw new Error(`Unknown ladder: ${slug}`);
  await saveSnapshot(metadata, response, output, Math.trunc((await stat(responsePath)).mtimeMs));
}

async function compare(first, second) {
  const [before, after] = await Promise.all([first, second].map(async path => JSON.parse(await readFile(path, 'utf8'))));
  console.log(JSON.stringify(compareSnapshots(before, after), null, 2));
}

const [command, ...args] = process.argv.slice(2);
try {
  if (command === 'capture' && args.length === 2) await capture(...args);
  else if (command === 'compare' && args.length === 2) await compare(...args);
  else if (command === 'import' && args.length === 4) await importCapture(...args);
  else throw new Error('Usage: node cli.mjs capture <ladder> <output.json>\n       node cli.mjs compare <older.json> <newer.json>\n       node cli.mjs import <ladder> <catalog.json> <response.json> <output.json>');
} catch (error) {
  console.error(error.message, error.cause?.code ?? '');
  process.exitCode = 1;
}
