const test = require('node:test');
const assert = require('node:assert/strict');
const api = require('./api');
const { Room, CATEGORIES, SUBCATEGORIES, ALTERNATE_SUBCATEGORIES, DIFFICULTIES } = require('./game');

function room() {
  return new Room('test', { to: () => ({ emit() {} }) });
}

test('new rooms cover the complete QBReader taxonomy', () => {
  const { settings } = room();
  assert.equal(new Set(CATEGORIES).size, 12);
  assert.deepEqual(settings.categories, CATEGORIES);
  assert.deepEqual(settings.subcategories, CATEGORIES.flatMap(c => SUBCATEGORIES[c]));
  assert.equal(new Set(settings.subcategories).size, 31);
  assert.equal(new Set(Object.values(ALTERNATE_SUBCATEGORIES).flat()).size, 25);
  assert.deepEqual(Object.keys(DIFFICULTIES).map(Number), Array.from({ length: 11 }, (_, i) => i));
});

test('tossup and bonus URLs encode lists and preserve difficulty zero', async t => {
  const urls = [];
  t.mock.method(global, 'fetch', async url => {
    urls.push(new URL(url));
    return { ok: true, json: async () => ({}) };
  });
  const options = { categories: ['Pop Culture', 'History'], difficulties: [0, 4], alternateSubcategories: [] };
  await api.getRandomTossups(options);
  await api.getRandomBonuses(options);
  for (const { searchParams } of urls) {
    assert.deepEqual(searchParams.getAll('categories'), ['Pop Culture,History']);
    assert.equal(searchParams.get('difficulties'), '0,4');
    assert.equal(searchParams.has('alternateSubcategories'), false);
  }
  assert.equal(urls[1].searchParams.get('threePartBonuses'), 'true');
});

test('discard stale results, retain caches for speed changes and strip unrelated topics', async t => {
  const game = room();
  const resolveFetch = [];
  t.mock.method(api, 'getRandomTossups', () => new Promise(resolve => resolveFetch.push(resolve)));
  const first = game.pools.tossups.refill();
  game.handleSettings('player', {
    categories: ['Science', 'History', 'bad'], difficulties: [4, 99],
    subcategories: ['Other Science', 'Ancient History', 'Movies'],
    alternateSubcategories: ['Math', 'Poetry']
  });
  assert.deepEqual(game.settings.subcategories, ['Ancient History', 'Other Science']);
  assert.deepEqual(game.settings.alternateSubcategories, ['Math']);
  assert.deepEqual(game.settings.difficulties, [4]);
  const second = game.pools.tossups.refill();
  resolveFetch[0]({ tossups: [question('stale')] });
  await first;
  assert.equal(game.pools.tossups.refill(), second);
  resolveFetch[1]({ tossups: [question('fresh')] });
  await second;
  game.handleSettings('player', { readingSpeed: 60 });
  assert.deepEqual(game.pools.tossups.queue, [question('fresh')]);
  assert.equal(resolveFetch.length, 2);
});

function question(id, category = 'Science', subcategory = 'Other Science') {
  return {
    _id: id, category, subcategory, difficulty: 4, alternate_subcategory: 'Math',
    question_sanitized: 'Identical question text', answer: 'Answer',
  };
}

test('random uses only a shared queue and deduplicates IDs, never text', async t => {
  const game = room();
  const pool = game.pools.tossups;
  assert.equal(game.settings.distribution, 'random');
  assert.equal(pool.queues, undefined);
  assert.equal(game.pools.bonuses.queues, undefined);
  let calls = 0;
  t.mock.method(api, 'getRandomTossups', async opts => {
    calls++;
    assert.deepEqual(opts.categories, CATEGORIES);
    assert.equal(opts.maxYear, new Date().getFullYear());
    return { tossups: [question('a'), question('a'), question('b')] };
  });
  await pool.refill();
  assert.equal(pool.seen.size, 0);
  for (const id of ['a', 'b']) {
    const q = await pool.next();
    assert.equal(q._id, id);
    pool.presented(q);
    await pool.pending;
  }
  assert.equal(await game.draw('tossups'), undefined);
  assert.ok(calls <= 6);
  assert.equal(game.exhausted, 'tossups');
  game.handleClearStats();
  assert.equal(pool.seen.size, 2);
  game.allowRepeats('tossups');
  assert.equal((await pool.next())._id, 'a');
});

test('balanced cycles, targeted refills and returning to random retain seen IDs', async t => {
  const game = room();
  const categories = ['History', 'Science'];
  let id = 0;
  const requests = [];
  t.mock.method(api, 'getRandomTossups', async opts => {
    requests.push(opts);
    return { tossups: opts.categories.map(c => question(String(++id), c, c === 'Science' ? 'Other Science' : 'Ancient History')) };
  });
  game.handleSettings('player', { distribution: 'balanced', categories,
    subcategories: ['Ancient History', 'Other Science'], alternateSubcategories: ['Math'], difficulties: [4] });
  const pool = game.pools.tossups;
  assert.equal(pool.queue, undefined);
  const order = [];
  for (let i = 0; i < 12; i++) {
    const q = await pool.next();
    pool.presented(q);
    order.push(q.category);
    if (i) assert.notEqual(order[i - 1], q.category);
  }
  assert.equal(order.filter(c => c === 'History').length, 6);
  assert.ok(requests.some(o => o.categories.length === 1));
  for (const o of requests.filter(o => o.categories.length === 1 && o.categories[0] === 'History')) {
    assert.deepEqual(o.subcategories, ['Ancient History']);
    assert.deepEqual(o.alternateSubcategories, []);
  }
  game.handleSettings('player', { distribution: 'random' });
  assert.equal(game.pools.tossups.queues, undefined);
  assert.equal(pool.controller.signal.aborted, true);
  assert.equal(game.history.tossups.size, 12);
  assert.equal(game.history.bonuses.size, 0);
});

test('balanced skips unavailable categories without widening filters', async t => {
  const game = room();
  let n = 0;
  t.mock.method(api, 'getRandomTossups', async opts => ({
    tossups: opts.categories.includes('Science') ? [question(String(++n))] : [],
  }));
  game.handleSettings('player', { distribution: 'balanced', categories: ['History', 'Science'],
    subcategories: [], alternateSubcategories: [], difficulties: [4] });
  const pool = game.pools.tossups;
  pool.cycle = ['History', 'Science'];
  assert.equal((await pool.next()).category, 'Science');
  assert.ok(pool.retryAt.get('History') > Date.now());
});

test('bad year ranges leave room settings unchanged', () => {
  const game = room();
  for (const maxYear of [1999, 2004, new Date().getFullYear() + 1, '2022', null]) {
    game.handleSettings('player', { maxYear, distribution: 'balanced' });
    assert.equal(game.settings.maxYear, 'latest');
    assert.equal(game.settings.distribution, 'random');
  }
});

test('API retries transient errors, rejects permanent errors immediately', async t => {
  let calls = 0;
  t.mock.method(global, 'fetch', async () => {
    calls++;
    return calls === 1 ? { ok: false, status: 503 } : { ok: false, status: 400 };
  });
  await assert.rejects(api.getRandomTossups(), /400/);
  assert.equal(calls, 2);
});

test('malformed batches fail distinctly from a valid empty pool', async t => {
  const pool = room().pools.tossups;
  t.mock.method(api, 'getRandomTossups', async () => ({ tossups: [{}] }));
  await assert.rejects(pool.next(), /Invalid/);
  assert.equal(pool.queue.length, 0);
});

test('bonus queue validates all three parts and uses independent history', async t => {
  const game = room();
  game.history.tossups.add('a');
  const parts = ['one', 'two', 'three'];
  const bonus = { ...question('a'), parts, parts_sanitized: parts, answers: parts };
  t.mock.method(api, 'getRandomBonuses', async () => ({
    bonuses: [{ ...bonus, _id: 'bad', answers: [] }, bonus, bonus],
  }));
  const pool = game.pools.bonuses;
  const q = await pool.next();
  assert.equal(q._id, 'a');
  pool.presented(q);
  assert.equal(pool.seen.size, 1);
  await pool.pending;
  assert.equal(pool.queue.length, 0);
});
