const api = require('./api');

const validText = s => typeof s === 'string' && s.trim().length > 0;
const three = a => Array.isArray(a) && a.length === 3 && a.every(validText);

function valid(q, bonus) {
  if (!validText(q?._id) || !validText(q.category) || !validText(q.subcategory)) return false;
  return bonus
    ? three(q.parts) && three(q.parts_sanitized) && three(q.answers)
    : validText(q.question_sanitized) && validText(q.answer);
}

class QuestionPool {
  constructor(kind, seen, settings, taxonomy, notify) {
    this.kind = kind;
    this.seen = seen;
    this.settings = { ...settings };
    this.taxonomy = taxonomy;
    this.notify = notify;
    this.queued = new Set();
    this.controller = new AbortController();
    if (settings.distribution === 'balanced') {
      this.queues = new Map(settings.categories.map(c => [c, []]));
      this.cycle = [];
      this.retryAt = new Map();
    } else {
      this.queue = [];
    }
  }

  dispose() { this.controller.abort(); }

  options(category) {
    const s = this.settings;
    const categories = category ? [category] : s.categories;
    const subs = categories.flatMap(c => this.taxonomy.subs[c]);
    const alts = categories.flatMap(c => this.taxonomy.alts[c] || []);
    return {
      number: category ? 6 : 20,
      categories,
      difficulties: s.difficulties,
      subcategories: s.subcategories.filter(x => subs.includes(x)),
      alternateSubcategories: s.alternateSubcategories.filter(x => alts.includes(x)),
      minYear: s.minYear,
      maxYear: s.maxYear === 'latest' ? new Date().getFullYear() : s.maxYear,
      standardOnly: s.standardOnly || undefined,
      powermarkOnly: s.powermarkOnly || undefined,
      signal: this.controller.signal,
    };
  }

  // Serialize refills per question type, including background work.
  refill(category) {
    if (this.pending) return this.pending;
    this.pending = this.fetchBatch(category).finally(() => { this.pending = null; });
    return this.pending;
  }

  async fetchBatch(category) {
    const opts = this.options(category);
    const bonus = this.kind === 'bonuses';
    const data = await (bonus ? api.getRandomBonuses(opts) : api.getRandomTossups(opts));
    if (opts.signal.aborted) return;
    const batch = data?.[this.kind];
    if (!Array.isArray(batch)) throw Error('Malformed QBReader response');
    let usable = 0;
    for (const q of batch) {
      if (!valid(q, bonus) || !opts.categories.includes(q.category) ||
          !opts.subcategories.includes(q.subcategory) || !opts.difficulties.includes(q.difficulty)) continue;
      const scoped = this.taxonomy.alts[q.category] || [];
      const limited = opts.alternateSubcategories.filter(a => scoped.includes(a));
      const applicable = ['Other Science', 'Other Fine Arts', 'Social Science'].includes(q.subcategory)
        || q.category === 'Literature';
      if (applicable && limited.length && !limited.includes(q.alternate_subcategory)) continue;
      usable++;
      if (this.seen.has(q._id) || this.queued.has(q._id)) {
        this.duplicates = true;
        continue;
      }
      const queue = this.queues ? this.queues.get(q.category) : this.queue;
      if (queue.length >= 24) continue;
      this.retryAt?.delete(q.category);
      queue.push(q);
      this.queued.add(q._id);
    }
    if (batch.length && !usable) throw Error('Invalid or mismatched QBReader questions');
    if (!category) this.initialized = true;
  }

  shuffle() {
    const choices = this.settings.categories.filter(c => !(this.retryAt.get(c) > Date.now()));
    for (let i = choices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [choices[i], choices[j]] = [choices[j], choices[i]];
    }
    if (choices.length > 1 && choices[0] === this.last) {
      [choices[0], choices[1]] = [choices[1], choices[0]];
    }
    this.cycle = choices;
  }

  async next() {
    if (!this.queued.size && this.pending) await this.pending;
    if (this.queues && !this.initialized) await this.refill();
    // Avoid probing every category when the combined query returns nothing.
    if (this.queues && !this.queued.size && !this.cycle.length) {
      for (let retry = 0; retry < 2 && !this.queued.size; retry++) {
        if (this.controller.signal.aborted) return;
        await this.refill();
      }
      if (!this.queued.size) return;
    }
    // A scheduled category is retried once before sitting out for 60 seconds.
    for (let i = 0; i < this.settings.categories.length; i++) {
      if (this.controller.signal.aborted) return;
      if (this.queues && !this.cycle.length) this.shuffle();
      const category = this.cycle?.[0];
      if (this.queues && !category) break;
      const queue = this.queues ? this.queues.get(category) : this.queue;
      for (let n = 0; n < (category ? 2 : 3) && !queue.length; n++) {
        if (this.controller.signal.aborted) return;
        await this.refill(category);
      }
      if (this.controller.signal.aborted) return;
      if (!queue.length) {
        if (!category) break;
        this.retryAt.set(category, Date.now() + 60000);
        this.cycle.shift();
        this.notify(category + ' temporarily unavailable for ' + this.kind + '. Retrying later.');
        continue;
      }
      const question = queue.shift();
      // Reserve the ID through background prefetch until the room presents it.
      this.duplicates = false;
      if (category) {
        this.last = this.cycle.shift();
        if (!this.cycle.length) this.shuffle();
        const upcoming = this.cycle[0];
        if (upcoming && this.queues.get(upcoming).length < 2) this.prefetch(upcoming);
      } else if (queue.length < 5) {
        this.prefetch();
      }
      return question;
    }
  }

  prefetch(category) {
    this.refill(category).catch(() => {}); // A foreground retry reports any persistent failure.
  }

  presented(question) {
    this.queued.delete(question._id);
    this.seen.add(question._id);
    if (this.seen.size > 10000) this.seen.delete(this.seen.values().next().value);
  }
}

module.exports = QuestionPool;
