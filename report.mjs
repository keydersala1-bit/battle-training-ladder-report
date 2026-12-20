const counters = ['games', 'wins', 'losses', 'draws'];
const numberFields = ['rating', 'rd'];

export function validateSnapshot(snapshot) {
  if (!snapshot || snapshot.schema !== 1 || typeof snapshot.ladder !== 'string' ||
      typeof snapshot.rules !== 'string' || typeof snapshot.theater !== 'string' ||
      !Number.isSafeInteger(snapshot.timestamp) || !Array.isArray(snapshot.entries)) {
    throw new Error('Invalid snapshot envelope');
  }
  const bots = new Set();
  for (const entry of snapshot.entries) {
    const validVersion = typeof entry.version === 'string' || (entry.version === null && entry.games === 0);
    if (typeof entry.bot !== 'string' || !entry.bot || !validVersion ||
        !Number.isSafeInteger(entry.rank) || entry.rank < 1 ||
        numberFields.some(field => !Number.isFinite(entry[field])) || entry.rd < 0 ||
        counters.some(field => !Number.isSafeInteger(entry[field]) || entry[field] < 0) ||
        entry.wins + entry.losses + entry.draws !== entry.games) {
      throw new Error(`Invalid counters or fields for ${entry.bot ?? 'unknown bot'}`);
    }
    if (bots.has(entry.bot)) throw new Error(`Duplicate bot: ${entry.bot}`);
    bots.add(entry.bot);
  }
  return snapshot;
}

export function normalizeLadder(metadata, response, observedAt = Date.now()) {
  const entries = response.entries ?? response.standings;
  if (!Array.isArray(entries)) throw new Error('API response has no entries or standings array');
  if ((response.slug && response.slug !== metadata.slug) ||
      (response.rules_version && response.rules_version !== metadata.rules_version) ||
      (response.theater && response.theater !== metadata.theater)) {
    throw new Error('API ladder metadata differs from catalog');
  }
  const serverTimestamp = response.snapshot_at ?? response.updated_at;
  return validateSnapshot({
    schema: 1,
    ladder: metadata.slug,
    theater: metadata.theater,
    rules: metadata.rules_version,
    timestamp: serverTimestamp ?? observedAt,
    timestampSource: serverTimestamp == null ? 'local-observation' : 'server',
    entries: entries.map(entry => ({
      bot: entry.bot, version: entry.version, rank: entry.rank,
      rating: entry.rating, rd: entry.rd,
      games: entry.games, wins: entry.wins, losses: entry.losses, draws: entry.draws,
    })),
  });
}

function compareEntry(before, after) {
  if (!before) return { bot: after.bot, status: 'new', rank: after.rank };
  if (!after) return { bot: before.bot, status: 'missing', previousRank: before.rank };

  const common = {
    bot: after.bot,
    rank: after.rank,
    rankImprovement: before.rank - after.rank,
    ratingChange: after.rating - before.rating,
    previousVersion: before.version,
    version: after.version,
  };
  if (before.version !== after.version) return { ...common, status: 'version-changed', outcomes: null };
  if (after.version === null) return { ...common, status: 'no-version', outcomes: null };

  const outcomes = Object.fromEntries(counters.map(field => [field, after[field] - before[field]]));
  if (Object.values(outcomes).some(value => value < 0)) {
    return { ...common, status: 'counter-reset', outcomes: null };
  }
  const pointsRate = outcomes.games === 0 ? null : (outcomes.wins + outcomes.draws / 2) / outcomes.games;
  return { ...common, status: 'same-version', outcomes, pointsRate };
}

export function compareSnapshots(before, after) {
  validateSnapshot(before);
  validateSnapshot(after);
  if (before.ladder !== after.ladder || before.theater !== after.theater || before.rules !== after.rules) {
    throw new Error('Snapshots must use the same ladder, theater, and rules');
  }
  if (before.timestamp >= after.timestamp) throw new Error('Snapshots must be strictly chronological');
  const previous = new Map(before.entries.map(entry => [entry.bot, entry]));
  const current = new Map(after.entries.map(entry => [entry.bot, entry]));
  const rows = [...new Set([...previous.keys(), ...current.keys()])]
    .map(bot => compareEntry(previous.get(bot), current.get(bot)))
    .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.bot.localeCompare(b.bot));
  return { ladder: after.ladder, rules: after.rules, from: before.timestamp, to: after.timestamp, rows };
}
