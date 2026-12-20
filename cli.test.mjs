import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const cli = fileURLToPath(new URL('./cli.mjs', import.meta.url));

test('offline CLI imports two API snapshots, compares them, and refuses overwrite', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'battle-report-'));
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: 'utf8' });
  const json = (name, data) => writeFile(join(dir, name), JSON.stringify(data));
  const entry = { bot: 'sample', version: 'v1', rank: 2, rating: 1500, rd: 50, games: 3, wins: 1, losses: 1, draws: 1 };
  try {
    await json('catalog.json', { ladders: [{ slug: 'public', theater: 'armor', rules_version: 's3.0.1' }] });
    await json('raw1.json', { snapshot_at: 1000, entries: [entry] });
    await json('raw2.json', { snapshot_at: 2000, entries: [{ ...entry, rank: 1, games: 4, wins: 2 }] });
    for (const [raw, snapshot] of [['raw1.json', 'one.json'], ['raw2.json', 'two.json']]) {
      const r = run('import', 'public', 'catalog.json', raw, snapshot);
      assert.equal(r.status, 0, r.stderr);
    }
    const result = run('compare', 'one.json', 'two.json');
    assert.equal(result.status, 0, result.stderr);
    const [row] = JSON.parse(result.stdout).rows;
    assert.equal(row.rankImprovement, 1);
    assert.deepEqual(row.outcomes, { games: 1, wins: 1, losses: 0, draws: 0 });
    const original = await readFile(join(dir, 'one.json'), 'utf8');
    assert.notEqual(run('import', 'public', 'catalog.json', 'raw2.json', 'one.json').status, 0);
    assert.equal(await readFile(join(dir, 'one.json'), 'utf8'), original);
  } finally {
    for (const name of ['catalog.json', 'raw1.json', 'raw2.json', 'one.json', 'two.json']) {
      await rm(join(dir, name), { force: true });
    }
    await rmdir(dir);
  }
});
