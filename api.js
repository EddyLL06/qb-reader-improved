const API_BASE = 'https://www.qbreader.org/api';

const { setTimeout: delay } = require('node:timers/promises');
let rateLimitedUntil = 0;

async function fetchJSON(endpoint, params = {}, signal) {
  const url = new URL(API_BASE + endpoint);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      if (value.length) url.searchParams.set(key, value.join(','));
    } else {
      url.searchParams.set(key, String(value));
    }
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    signal?.throwIfAborted();
    if (rateLimitedUntil > Date.now()) throw Error('QBReader rate limited');
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(cancel, endpoint === '/check-answer' ? 3000 : 6000);
    let wait = 300 * 2 ** attempt;
    let retry = true;
    try {
      const res = await fetch(url.toString(), { signal: controller.signal });
      if (res.ok) return await res.json();
      res.body?.cancel().catch(() => {});
      retry = res.status >= 500 || [408, 429].includes(res.status);
      if (res.status === 429) {
        const header = res.headers?.get('retry-after');
        const ms = Number(header) * 1000 || Date.parse(header) - Date.now();
        wait = Math.max(wait, ms || 1000);
        rateLimitedUntil = Date.now() + wait;
        if (wait > 3000) retry = false;
      }
      throw Error('QBReader API ' + res.status + ' ' + endpoint);
    } catch (error) {
      if (!retry || attempt === 2 || signal?.aborted) throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
    await delay(wait, undefined, { signal });
  }
}

async function getRandomTossups(opts = {}) {
  return fetchJSON('/random-tossup', {
    number: opts.number || 20,
    difficulties: opts.difficulties,
    categories: opts.categories,
    subcategories: opts.subcategories,
    alternateSubcategories: opts.alternateSubcategories,
    minYear: opts.minYear,
    maxYear: opts.maxYear,
    powermarkOnly: opts.powermarkOnly,
    standardOnly: opts.standardOnly,
  }, opts.signal);
}

async function getRandomBonuses(opts = {}) {
  return fetchJSON('/random-bonus', {
    number: opts.number || 20,
    difficulties: opts.difficulties,
    categories: opts.categories,
    subcategories: opts.subcategories,
    alternateSubcategories: opts.alternateSubcategories,
    minYear: opts.minYear,
    maxYear: opts.maxYear,
    threePartBonuses: true,
    standardOnly: opts.standardOnly,
  }, opts.signal);
}

async function checkAnswer(answerline, givenAnswer) {
  if (!givenAnswer.trim()) return { directive: 'reject' };
  const result = await fetchJSON('/check-answer', { answerline, givenAnswer });
  if (!['accept', 'reject', 'prompt'].includes(result?.directive)) throw Error('Invalid judgment');
  return result;
}

async function getRandomName() {
  const data = await fetchJSON('/random-name');
  return data.randomName;
}

module.exports = { getRandomTossups, getRandomBonuses, checkAnswer, getRandomName };
