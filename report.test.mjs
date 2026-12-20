import test from 'node:test';
import assert from 'node:assert/strict';
import { compareSnapshots, normalizeLadder, validateSnapshot } from './report.mjs';

const bot = (name = 'alpha', overrides = {}) => ({
  bot: name, version: 'v1', rank: 5, rating: 1500, rd: 50,
  games: 10, wins: 4, losses: 3, draws: 3, ...overrides,
});
const snapshot = (timestamp, entries, overrides = {}) => ({
  schema: 1, ladder: 'public', theater: 'armor', rules: 's3.0.1', timestamp, entries, ...overrides,
});

test('rank improvement and version-scoped outcome deltas', () => {
  const a = snapshot(1000, [bot()]);
  const b = snapshot(2000, [bot('alpha', { rank: 3, rating: 1530, games: 14, wins: 6, losses: 4, draws: 4 })]);
  const [row] = compareSnapshots(a, b).rows;
  assert.equal(row.rankImprovement, 2);
  assert.equal(row.ratingChange, 30);
  assert.deepEqual(row.outcomes, { games: 4, wins: 2, losses: 1, draws: 1 });
  assert.equal(row.pointsRate, 0.625);
});

test('changed controller version suppresses performance attribution', () => {
  const [row] = compareSnapshots(snapshot(1000, [bot()]), snapshot(2000, [bot('alpha', { version: 'v2' })])).rows;
  assert.equal(row.status, 'version-changed');
  assert.equal(row.outcomes, null);
});

test('new and missing bots are distinct from continuing entries', () => {
  const report = compareSnapshots(snapshot(1, [bot('old')]), snapshot(2, [bot('new')]));
  assert.deepEqual(report.rows.map(({ bot, status }) => [bot, status]), [['new', 'new'], ['old', 'missing']]);
});

test('duplicate names fail clearly', () => {
  assert.throws(() => validateSnapshot(snapshot(1, [bot(), bot()])), /Duplicate bot/);
});

test('negative and inconsistent counters are rejected', () => {
  for (const overrides of [{ wins: -1 }, { games: 11 }, { draws: 3.5 }]) {
    assert.throws(() => validateSnapshot(snapshot(1, [bot('alpha', overrides)])), /Invalid counters/);
  }
});

test('counter resets do not create negative performance', () => {
  const [row] = compareSnapshots(snapshot(1, [bot()]), snapshot(2, [bot('alpha', { games: 1, wins: 0, losses: 1, draws: 0 })])).rows;
  assert.equal(row.status, 'counter-reset'); assert.equal(row.outcomes, null);
});

test('incompatible and non-chronological snapshots fail', () => {
  const a = snapshot(1, [bot()]);
  for (const overrides of [{ theater: 'air' }, { rules: 's4' }, { ladder: 'cup' }]) {
    assert.throws(() => compareSnapshots(a, snapshot(2, [bot()], overrides)), /same ladder/);
  }
  assert.throws(() => compareSnapshots(a, a), /chronological/);
});

test('no new games means no measured points rate', () => {
  const [row] = compareSnapshots(snapshot(1, [bot()]), snapshot(2, [bot()])).rows;
  assert.equal(row.pointsRate, null);
});

test('normalize uses the documented API shape and retains metadata', () => {
  const data = normalizeLadder({ slug: 'air', theater: 'air', rules_version: 'air-s1.0' }, { snapshot_at: 50, entries: [bot()] });
  assert.equal(data.theater, 'air'); assert.equal(data.timestamp, 50);
  assert.equal(data.entries[0].bot, 'alpha');
});

test('named ladder standings use the recorded observation time', () => {
  const metadata = { slug: 'air', theater: 'air', rules_version: 'air-s1.0' };
  const data = normalizeLadder(metadata, { slug: 'air', rules_version: 'air-s1.0', standings: [bot()] }, 42);
  assert.equal(data.timestamp, 42); assert.equal(data.timestampSource, 'local-observation');
  assert.throws(() => normalizeLadder(metadata, { slug: 'space', standings: [] }, 42), /metadata differs/);
});

test('unpublished entrants have no version and no played games', () => {
  const unplayed = bot('newcomer', { version: null, games: 0, wins: 0, losses: 0, draws: 0 });
  const [row] = compareSnapshots(snapshot(1, [unplayed]), snapshot(2, [unplayed])).rows;
  assert.equal(row.status, 'no-version'); assert.equal(row.outcomes, null);
  assert.throws(() => validateSnapshot(snapshot(1, [bot('invalid', { version: null })])), /Invalid counters/);
});
