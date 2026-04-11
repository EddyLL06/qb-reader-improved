const API_BASE = 'https://www.qbreader.org/api';

async function fetchJSON(endpoint, params = {}) {
  const url = new URL(API_BASE + endpoint);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      value.forEach(v => url.searchParams.append(key, String(v)));
    } else {
      url.searchParams.set(key, String(value));
    }
  }
  const res = await fetch(url.toString());
  if (!res.ok) throw new Error(`QBReader API ${res.status}: ${endpoint}`);
  return res.json();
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
  });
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
  });
}

async function checkAnswer(answerline, givenAnswer) {
  return fetchJSON('/check-answer', { answerline, givenAnswer });
}

async function getRandomName() {
  const data = await fetchJSON('/random-name');
  return data.randomName;
}

module.exports = { getRandomTossups, getRandomBonuses, checkAnswer, getRandomName };
