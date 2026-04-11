const api = require('./api');
const log = require('./logger');

const STATES = {
  IDLE: 'idle',
  READING: 'reading',
  BUZZING: 'buzzing',
  END_OF_QUESTION: 'end-of-question',
  ANSWER_REVEALED: 'answer-revealed',
  BONUS_START: 'bonus-start',
  BONUS_READING: 'bonus-reading',
  BONUS_DONE: 'bonus-done',
};

const CATEGORIES = [
  'Literature', 'History', 'Science', 'Fine Arts',
  'Religion', 'Mythology', 'Philosophy', 'Social Science',
  'Current Events', 'Geography', 'Other Academic', 'Pop Culture',
];

const SUBCATEGORIES = {
  'Literature': ['American Literature', 'British Literature', 'Classical Literature', 'European Literature', 'World Literature', 'Other Literature'],
  'History': ['American History', 'Ancient History', 'European History', 'World History', 'Other History'],
  'Science': ['Biology', 'Chemistry', 'Physics', 'Other Science'],
  'Fine Arts': ['Visual Fine Arts', 'Auditory Fine Arts', 'Other Fine Arts'],
  'Religion': ['Religion'],
  'Mythology': ['Mythology'],
  'Philosophy': ['Philosophy'],
  'Social Science': ['Social Science'],
  'Current Events': ['Current Events'],
  'Geography': ['Geography'],
  'Other Academic': ['Other Academic'],
  'Pop Culture': ['Movies', 'Music', 'Sports', 'Television', 'Video Games', 'Other Pop Culture'],
};

const ALTERNATE_SUBCATEGORIES = {
  'Literature': ['Drama', 'Long Fiction', 'Poetry', 'Short Fiction', 'Misc Literature'],
  'Science': ['Math', 'Astronomy', 'Computer Science', 'Earth Science', 'Engineering', 'Misc Science'],
  'Fine Arts': ['Architecture', 'Dance', 'Film', 'Jazz', 'Musicals', 'Opera', 'Photography', 'Misc Arts'],
  'Social Science': ['Anthropology', 'Economics', 'Linguistics', 'Psychology', 'Sociology', 'Other Social Science'],
};

const DIFFICULTIES = {
  1: 'Middle School',
  2: 'Easy High School',
  3: 'Regular High School',
  4: 'Hard High School',
  5: 'National High School',
  6: 'Easy College',
  7: 'Regular College',
  8: 'Hard College',
  9: 'Open',
  10: 'National',
};

// ---------------------------------------------------------------------------
// Player
// ---------------------------------------------------------------------------
class Player {
  constructor(id, username, socket) {
    this.id = id;
    this.username = username;
    this.socket = socket;
    this.powers = 0;
    this.tens = 0;
    this.negs = 0;
    this.tuh = 0;
    this.bonusPoints = 0;
    this.bonusesHeard = 0;
  }

  get points() {
    return this.powers * 15 + this.tens * 10 + this.negs * -5 + this.bonusPoints;
  }

  toJSON() {
    return {
      id: this.id,
      username: this.username,
      powers: this.powers,
      tens: this.tens,
      negs: this.negs,
      tuh: this.tuh,
      points: this.points,
      bonusPoints: this.bonusPoints,
      bonusesHeard: this.bonusesHeard,
    };
  }
}

// ---------------------------------------------------------------------------
// Room  – authoritative game state machine
// ---------------------------------------------------------------------------
class Room {
  constructor(name, io) {
    this.name = name;
    this.io = io;
    this.players = new Map();
    this.state = STATES.IDLE;

    // Tossup state
    this.currentTossup = null;
    this.words = [];
    this.wordIndex = 0;
    this.revealedWords = [];
    this.powerIndex = -1;
    this.wordTimer = null;

    // Buzz state
    this.buzzedPlayer = null;
    this.buzzedPlayers = new Set();
    this.answerTimer = null;
    this.answerCountdown = null;
    this.currentLiveAnswer = '';

    // End-of-question window state
    this.endWindowCountdown = null;
    this.buzzedFromEndOfQuestion = false;

    // Bonus state
    this.currentBonus = null;
    this.bonusPlayer = null;
    this.bonusPart = 0;
    this.bonusPartPoints = [];
    this.bonusTimer = null;

    // Win condition
    this._gameOverTriggered = false;

    // Caches
    this.tossupCache = [];
    this.bonusCache = [];
    this._tossupFetchPromise = null;
    this._bonusFetchPromise = null;

    // Settings
    this.settings = {
      categories: [],
      subcategories: [],
      alternateSubcategories: [],
      difficulties: [4, 5],
      readingSpeed: 50,
      bonuses: false,
      negs: true,
      allowRebuzz: false,
      powermarkOnly: false,
      standardOnly: false,
      minYear: 2005,
      maxYear: 2025,
      targetScore: 0,
    };
  }

  // -- helpers ---------------------------------------------------------------

  emit(event, data) {
    this.io.to(this.name).emit(event, data);
  }

  playerList() {
    return Array.from(this.players.values())
      .map(p => p.toJSON())
      .sort((a, b) => b.points - a.points);
  }

  _emitScores() {
    this.emit('scores', this.playerList());
  }

  // -- player management -----------------------------------------------------

  addPlayer(socket, username) {
    const player = new Player(socket.id, username, socket);
    this.players.set(socket.id, player);
    socket.join(this.name);
    log.debug('Player added to room', { room: this.name, playerId: socket.id, username, playerCount: this.players.size });

    // Full state sync for the new player
    socket.emit('room-state', {
      roomName: this.name,
      players: this.playerList(),
      state: this.state,
      settings: this.settings,
      question: this._questionSnapshot(),
    });

    this.emit('player-join', { id: player.id, username: player.username });
    this._emitScores();
  }

  /** @returns {boolean} true when room is now empty */
  removePlayer(socketId) {
    const player = this.players.get(socketId);
    if (!player) return this.players.size === 0;

    this.players.delete(socketId);
    this.emit('player-leave', { id: socketId, username: player.username });
    this._emitScores();

    // Handle mid-game departures
    if (this.buzzedPlayer === socketId) {
      this._clearAnswerTimer();
      this.buzzedPlayer = null;
      if (this.buzzedFromEndOfQuestion) {
        this._startEndOfQuestionWindow();
      } else {
        this._resumeOrReveal();
      }
    }
    if (this.bonusPlayer === socketId && this.state.startsWith('bonus')) {
      this._endBonus();
    }

    return this.players.size === 0;
  }

  // -- live typing -----------------------------------------------------------

  handleLiveAnswer(playerId, text) {
    if (this.state !== STATES.BUZZING && this.state !== STATES.BONUS_READING) return;
    if (this.state === STATES.BUZZING && playerId !== this.buzzedPlayer) return;
    if (this.state === STATES.BONUS_READING && playerId !== this.bonusPlayer) return;
    const player = this.players.get(playerId);
    if (!player) return;
    this.currentLiveAnswer = (text || '').substring(0, 200);
    player.socket.broadcast.to(this.name).emit('live-answer', {
      playerId,
      username: player.username,
      text: this.currentLiveAnswer,
    });
  }

  // -- snapshot for late joiners ---------------------------------------------

  _questionSnapshot() {
    const snap = { state: this.state, words: this.revealedWords.join(' ') };

    if (this.buzzedPlayer) {
      const bp = this.players.get(this.buzzedPlayer);
      snap.buzzedPlayer = bp ? bp.username : null;
      snap.buzzedPlayerId = this.buzzedPlayer;
    }

    if (this.state === STATES.ANSWER_REVEALED && this.currentTossup) {
      snap.fullQuestion = this.currentTossup.question_sanitized;
      snap.answer = this.currentTossup.answer;
    }

    if (this.currentTossup) {
      snap.category = this.currentTossup.category;
      snap.subcategory = this.currentTossup.subcategory;
      snap.difficulty = this.currentTossup.difficulty;
      snap.set = this.currentTossup.set?.name;
    }

    if (this.state.startsWith('bonus') && this.currentBonus) {
      snap.bonusLeadin = this.currentBonus.leadin_sanitized || this.currentBonus.leadin;
      snap.bonusPlayerId = this.bonusPlayer;
      snap.bonusPlayer = this.players.get(this.bonusPlayer)?.username;
      snap.bonusParts = [];
      const limit = this.state === STATES.BONUS_DONE
        ? this.currentBonus.parts.length
        : this.bonusPart + 1;
      for (let i = 0; i < limit && i < this.currentBonus.parts.length; i++) {
        snap.bonusParts.push({
          part: this.currentBonus.parts_sanitized[i],
          answer: i < this.bonusPart ? this.currentBonus.answers[i] : undefined,
          points: this.bonusPartPoints[i],
          revealed: i < this.bonusPart,
        });
      }
      if (this.state === STATES.BONUS_DONE) {
        snap.bonusTotal = this.bonusPartPoints.reduce((a, b) => a + b, 0);
      }
    }

    return snap;
  }

  // -- question caching ------------------------------------------------------

  _refillTossups() {
    if (this._tossupFetchPromise) return this._tossupFetchPromise;
    log.debug('Refilling tossup cache', { room: this.name, currentSize: this.tossupCache.length });
    const s = this.settings;
    this._tossupFetchPromise = api.getRandomTossups({
      number: 20,
      difficulties: s.difficulties.length ? s.difficulties : undefined,
      categories: s.categories.length ? s.categories : undefined,
      subcategories: s.subcategories.length ? s.subcategories : undefined,
      alternateSubcategories: s.alternateSubcategories.length ? s.alternateSubcategories : undefined,
      minYear: s.minYear,
      maxYear: s.maxYear,
      powermarkOnly: s.powermarkOnly || undefined,
      standardOnly: s.standardOnly || undefined,
    }).then(data => {
      const count = (data.tossups || []).length;
      this.tossupCache.push(...(data.tossups || []));
      log.debug('Tossup cache refilled', { room: this.name, fetched: count, newSize: this.tossupCache.length });
      if (count === 0) log.warn('Tossup fetch returned 0 results — check category/difficulty filters', { room: this.name });
    }).catch(e => {
      log.error('Tossup fetch failed', { room: this.name, error: e.message });
    }).finally(() => {
      this._tossupFetchPromise = null;
    });
    return this._tossupFetchPromise;
  }

  _refillBonuses() {
    if (this._bonusFetchPromise) return this._bonusFetchPromise;
    log.debug('Refilling bonus cache', { room: this.name, currentSize: this.bonusCache.length });
    const s = this.settings;
    this._bonusFetchPromise = api.getRandomBonuses({
      number: 20,
      difficulties: s.difficulties.length ? s.difficulties : undefined,
      categories: s.categories.length ? s.categories : undefined,
      subcategories: s.subcategories.length ? s.subcategories : undefined,
      alternateSubcategories: s.alternateSubcategories.length ? s.alternateSubcategories : undefined,
      minYear: s.minYear,
      maxYear: s.maxYear,
      standardOnly: s.standardOnly || undefined,
    }).then(data => {
      const count = (data.bonuses || []).length;
      this.bonusCache.push(...(data.bonuses || []));
      log.debug('Bonus cache refilled', { room: this.name, fetched: count, newSize: this.bonusCache.length });
      if (count === 0) log.warn('Bonus fetch returned 0 results — check category/difficulty filters', { room: this.name });
    }).catch(e => {
      log.error('Bonus fetch failed', { room: this.name, error: e.message });
    }).finally(() => {
      this._bonusFetchPromise = null;
    });
    return this._bonusFetchPromise;
  }

  async _nextTossup() {
    if (this.tossupCache.length === 0) {
      await this._refillTossups();
    } else if (this.tossupCache.length < 5 && this.settings.categories.length > 0) {
      this._refillTossups(); // background fill, no await
    }
    return this.tossupCache.shift();
  }

  async _nextBonus() {
    if (this.bonusCache.length === 0) {
      await this._refillBonuses();
    } else if (this.bonusCache.length < 5 && this.settings.categories.length > 0) {
      this._refillBonuses(); // background fill, no await
    }
    return this.bonusCache.shift();
  }

  // -- word parsing ----------------------------------------------------------

  _parseWords(text) {
    const raw = text.split(/\s+/).filter(Boolean);
    const words = [];
    this.powerIndex = -1;
    for (const w of raw) {
      if (w === '(*)' || w === '[*]') { this.powerIndex = words.length; continue; }
      words.push(w);
    }
    return words;
  }

  _wordDelay(word) {
    const speed = this.settings.readingSpeed;
    const base = Math.max(30, 350 - speed * 3);
    if (/[.!?]["'\u201D\u2019)]*$/.test(word)) return base + 400;
    if (/[,;:]$/.test(word)) return base + 150;
    return base;
  }

  // -- tossup flow -----------------------------------------------------------

  async handleNext() {
    if (this.settings.categories.length === 0) {
      log.warn('handleNext blocked — no categories selected', { room: this.name });
      this.emit('error', { message: 'Please select at least one category in the filter before fetching a question.' });
      return;
    }
    if (this.state === STATES.IDLE ||
        this.state === STATES.ANSWER_REVEALED ||
        this.state === STATES.BONUS_DONE) {
      await this._startTossup();
    } else if (this.state === STATES.READING) {
      this._skipTossup();
    } else if (this.state === STATES.END_OF_QUESTION) {
      this._skipTossup();
    }
  }

  async _startTossup() {
    this._clearAllTimers();
    this._gameOverTriggered = false;
    this.state = STATES.IDLE;

    const tossup = await this._nextTossup();
    if (!tossup) {
      log.warn('No tossup available after cache refill', { room: this.name });
      this.emit('error', { message: 'No questions found. Try adjusting filters.' });
      return;
    }

    this.currentTossup = tossup;
    this.currentBonus = null;
    this.words = this._parseWords(tossup.question_sanitized);
    this.wordIndex = 0;
    this.revealedWords = [];
    this.buzzedPlayer = null;
    this.buzzedPlayers = new Set();
    this.buzzedFromEndOfQuestion = false;
    this.currentLiveAnswer = '';

    for (const p of this.players.values()) p.tuh++;

    log.info('Tossup started', { room: this.name, category: tossup.category, subcategory: tossup.subcategory, difficulty: tossup.difficulty, set: tossup.set?.name, words: this.words.length });
    this.state = STATES.READING;
    this.emit('new-tossup', {
      category: tossup.category,
      subcategory: tossup.subcategory,
      difficulty: tossup.difficulty,
      set: tossup.set?.name,
      number: tossup.number,
    });
    this._emitWord();
  }

  _emitWord() {
    if (this.state !== STATES.READING) return;
    if (this.wordIndex >= this.words.length) { this._startEndOfQuestionWindow(); return; }

    const word = this.words[this.wordIndex];
    this.revealedWords.push(word);
    this.wordIndex++;

    this.emit('word', {
      word,
      index: this.wordIndex,
      isPower: this.powerIndex >= 0 && this.wordIndex <= this.powerIndex,
    });

    this.wordTimer = setTimeout(() => this._emitWord(), this._wordDelay(word));
  }

  // -- end-of-question window ------------------------------------------------

  _startEndOfQuestionWindow() {
    this._clearAllTimers();

    // Reveal any unread words
    if (this.wordIndex < this.words.length) {
      const remaining = this.words.slice(this.wordIndex).join(' ');
      this.revealedWords.push(...this.words.slice(this.wordIndex));
      this.wordIndex = this.words.length;
      if (remaining) this.emit('reveal-remaining', { text: remaining });
    }

    // Check if any player can still buzz in this window
    const anyCanBuzz = this.settings.allowRebuzz
      ? this.players.size > 0
      : [...this.players.keys()].some(id => !this.buzzedPlayers.has(id));

    if (!anyCanBuzz) {
      this._deadQuestion();
      return;
    }

    log.info('End-of-question window opened', { room: this.name, buzzedCount: this.buzzedPlayers.size });
    this.state = STATES.END_OF_QUESTION;
    // Keep buzzedPlayers intact — players who already buzzed cannot buzz again
    // in this window unless allowRebuzz is on.
    this.buzzedPlayer = null;

    let remaining = 10;
    this.emit('end-of-question-window', { seconds: remaining });

    this.endWindowCountdown = setInterval(() => {
      remaining--;
      this.emit('end-question-timer', { seconds: remaining, total: 10 });
      if (remaining <= 0) {
        clearInterval(this.endWindowCountdown);
        this.endWindowCountdown = null;
        this._deadQuestion();
      }
    }, 1000);
  }

  _deadQuestion() {
    this._clearAllTimers();
    log.info('Tossup dead (no correct answer)', { room: this.name, answer: this.currentTossup?.answer });
    this.state = STATES.ANSWER_REVEALED;
    this.emit('tossup-end', {
      answer: this.currentTossup.answer,
      answer_sanitized: this.currentTossup.answer_sanitized,
      fullQuestion: this.currentTossup.question_sanitized,
      result: 'dead',
    });
    this._emitScores();
  }

  _skipTossup() {
    this._clearAllTimers();
    log.info('Tossup skipped', { room: this.name, answer: this.currentTossup?.answer });
    for (const p of this.players.values()) p.tuh = Math.max(0, p.tuh - 1);
    this.state = STATES.ANSWER_REVEALED;
    this.emit('tossup-end', {
      answer: this.currentTossup?.answer,
      answer_sanitized: this.currentTossup?.answer_sanitized,
      fullQuestion: this.currentTossup?.question_sanitized,
      result: 'skipped',
    });
  }

  // -- buzzing ---------------------------------------------------------------

  handleBuzz(playerId) {
    const inReading = this.state === STATES.READING;
    const inEOQ = this.state === STATES.END_OF_QUESTION;
    if (!inReading && !inEOQ) return;
    // Rebuzz check applies to the whole question (reading + EOQ window)
    if (!this.settings.allowRebuzz && this.buzzedPlayers.has(playerId)) return;

    const player = this.players.get(playerId);
    if (!player) return;

    if (inReading) {
      clearTimeout(this.wordTimer);
      this.wordTimer = null;
      this.buzzedFromEndOfQuestion = false;
    }

    if (inEOQ) {
      if (this.endWindowCountdown) { clearInterval(this.endWindowCountdown); this.endWindowCountdown = null; }
      this.buzzedFromEndOfQuestion = true;
    }

    this.buzzedPlayer = playerId;
    this.buzzedPlayers.add(playerId);
    this.state = STATES.BUZZING;
    this.currentLiveAnswer = '';

    log.info('Buzz', { room: this.name, player: player.username, wordIndex: this.wordIndex, fromEOQ: inEOQ });
    this.emit('player-buzzed', {
      playerId,
      username: player.username,
      wordIndex: this.wordIndex,
      isPower: this.powerIndex >= 0 && this.wordIndex <= this.powerIndex,
      fromEndOfQuestion: this.buzzedFromEndOfQuestion,
    });

    this._startAnswerTimer(10);
  }

  _startAnswerTimer(seconds) {
    let remaining = seconds;
    this.emit('timer', { seconds: remaining, total: seconds, type: 'tossup' });

    this.answerCountdown = setInterval(() => {
      remaining--;
      this.emit('timer', { seconds: remaining, total: seconds, type: 'tossup' });
      if (remaining <= 0) {
        this._clearAnswerTimer();
        this.handleAnswer(this.buzzedPlayer, '');
      }
    }, 1000);
  }

  _clearAnswerTimer() {
    if (this.answerCountdown) { clearInterval(this.answerCountdown); this.answerCountdown = null; }
    if (this.answerTimer) { clearTimeout(this.answerTimer); this.answerTimer = null; }
  }

  // -- answer judging --------------------------------------------------------

  async handleAnswer(playerId, givenAnswer) {
    if (this.state === STATES.BUZZING && playerId === this.buzzedPlayer) {
      await this._judgeTossup(playerId, givenAnswer);
    } else if (this.state === STATES.BONUS_READING && playerId === this.bonusPlayer) {
      await this._judgeBonus(playerId, givenAnswer);
    }
  }

  async _judgeTossup(playerId, givenAnswer) {
    this._clearAnswerTimer();
    const player = this.players.get(playerId);
    if (!player) return;

    let result;
    try {
      result = await api.checkAnswer(this.currentTossup.answer, givenAnswer);
    } catch (e) {
      log.error('Tossup check-answer API error', { room: this.name, error: e.message });
      result = { directive: 'reject' };
    }

    // Prompt: let them try again; reset timer
    if (result.directive === 'prompt') {
      this.emit('answer-prompt', {
        playerId,
        username: player.username,
        givenAnswer,
        prompt: result.directedPrompt || 'Be more specific.',
      });
      this._startAnswerTimer(10);
      return;
    }

    const fromEOQ = this.buzzedFromEndOfQuestion;
    const isPower = !fromEOQ && this.powerIndex >= 0 && this.wordIndex <= this.powerIndex;

    if (result.directive === 'accept') {
      if (isPower) player.powers++; else player.tens++;
      log.info('Answer accepted', { room: this.name, player: player.username, givenAnswer, points: isPower ? 15 : 10, isPower });

      this.state = STATES.ANSWER_REVEALED;
      this.emit('answer-result', {
        playerId,
        username: player.username,
        givenAnswer,
        directive: 'accept',
        points: isPower ? 15 : 10,
        answer: this.currentTossup.answer,
        answer_sanitized: this.currentTossup.answer_sanitized,
        fullQuestion: this.currentTossup.question_sanitized,
      });
      this._emitScores();
      this._checkWinCondition();

      if (!this._gameOverTriggered && this.settings.bonuses) {
        this.bonusPlayer = playerId;
        setTimeout(() => this._startBonus(), 1500);
      }
    } else {
      // reject
      if (!fromEOQ && this.settings.negs) player.negs++;
      log.info('Answer rejected', { room: this.name, player: player.username, givenAnswer, points: (!fromEOQ && this.settings.negs) ? -5 : 0 });

      this.emit('answer-result', {
        playerId,
        username: player.username,
        givenAnswer,
        directive: 'reject',
        points: (!fromEOQ && this.settings.negs) ? -5 : 0,
      });
      this._emitScores();

      this.buzzedPlayer = null;
      if (fromEOQ) {
        // Return to end-of-question window (no penalty, try again)
        this._startEndOfQuestionWindow();
      } else {
        this._resumeOrReveal();
      }
    }
  }

  _resumeOrReveal() {
    const canBuzz = this.settings.allowRebuzz
      ? true
      : [...this.players.keys()].some(id => !this.buzzedPlayers.has(id));
    if (canBuzz && this.wordIndex < this.words.length) {
      this.state = STATES.READING;
      this.emit('resume-reading', {});
      this.wordTimer = setTimeout(() => this._emitWord(), 500);
    } else {
      this._startEndOfQuestionWindow();
    }
  }

  // -- win condition ---------------------------------------------------------

  _checkWinCondition() {
    if (this._gameOverTriggered) return;
    const ts = Number(this.settings.targetScore) || 0;
    if (ts <= 0) return;
    const winner = this.playerList().find(p => p.points >= ts);
    if (winner) this._triggerGameOver(winner);
  }

  _triggerGameOver(winner) {
    this._gameOverTriggered = true;
    this._clearAllTimers();
    log.info('Game over', { room: this.name, winner: winner.username, points: winner.points, targetScore: this.settings.targetScore });
    this.state = STATES.IDLE;
    this.emit('game-over', {
      winner: winner.username,
      players: this.playerList(),
    });
  }

  // -- bonus flow ------------------------------------------------------------

  async _startBonus() {
    const bonus = await this._nextBonus();
    if (!bonus || !bonus.parts || bonus.parts.length === 0) {
      this.state = STATES.IDLE;
      this.emit('error', { message: 'No bonus questions available.' });
      return;
    }

    this.currentBonus = bonus;
    this.bonusPart = 0;
    this.bonusPartPoints = [];
    this.currentLiveAnswer = '';

    const player = this.players.get(this.bonusPlayer);
    if (player) player.bonusesHeard++;

    log.info('Bonus started', { room: this.name, player: player?.username, category: bonus.category, parts: bonus.parts.length });
    this.state = STATES.BONUS_START;
    this.emit('bonus-start', {
      leadin: bonus.leadin_sanitized || bonus.leadin,
      category: bonus.category,
      bonusPlayer: player?.username,
      bonusPlayerId: this.bonusPlayer,
      numParts: bonus.parts.length,
    });

    setTimeout(() => this._showBonusPart(), 2000);
  }

  _showBonusPart() {
    if (!this.currentBonus || this.bonusPart >= this.currentBonus.parts.length) {
      this._endBonus();
      return;
    }
    this.state = STATES.BONUS_READING;
    this.currentLiveAnswer = '';
    this.emit('bonus-part', {
      partNumber: this.bonusPart,
      part: this.currentBonus.parts_sanitized[this.bonusPart],
      bonusPlayerId: this.bonusPlayer,
    });
    this._startBonusTimer(20);
  }

  _startBonusTimer(seconds) {
    let remaining = seconds;
    this.emit('timer', { seconds: remaining, total: seconds, type: 'bonus' });

    this.bonusTimer = setInterval(() => {
      remaining--;
      this.emit('timer', { seconds: remaining, total: seconds, type: 'bonus' });
      if (remaining <= 0) {
        clearInterval(this.bonusTimer);
        this.bonusTimer = null;
        this.handleAnswer(this.bonusPlayer, '');
      }
    }, 1000);
  }

  async _judgeBonus(playerId, givenAnswer) {
    if (this.bonusTimer) { clearInterval(this.bonusTimer); this.bonusTimer = null; }
    const player = this.players.get(playerId);
    if (!player) return;

    let result;
    try {
      result = await api.checkAnswer(this.currentBonus.answers[this.bonusPart], givenAnswer);
    } catch (e) {
      log.error('Bonus check-answer API error', { room: this.name, error: e.message });
      result = { directive: 'reject' };
    }

    if (result.directive === 'prompt') {
      this.emit('answer-prompt', {
        playerId,
        username: player.username,
        givenAnswer,
        prompt: result.directedPrompt || 'Be more specific.',
      });
      this._startBonusTimer(10);
      return;
    }

    const correct = result.directive === 'accept';
    const pts = correct ? 10 : 0;
    this.bonusPartPoints.push(pts);
    if (correct) player.bonusPoints += 10;

    this.emit('bonus-result', {
      partNumber: this.bonusPart,
      correct,
      givenAnswer,
      answer: this.currentBonus.answers[this.bonusPart],
      points: pts,
    });
    this._emitScores();
    if (correct) this._checkWinCondition();
    if (this._gameOverTriggered) return;

    this.bonusPart++;
    if (this.bonusPart < this.currentBonus.parts.length) {
      setTimeout(() => this._showBonusPart(), 1500);
    } else {
      setTimeout(() => this._endBonus(), 1500);
    }
  }

  _endBonus() {
    if (this.bonusTimer) { clearInterval(this.bonusTimer); this.bonusTimer = null; }
    this.state = STATES.BONUS_DONE;
    const total = this.bonusPartPoints.reduce((a, b) => a + b, 0);
    this.emit('bonus-end', {
      total,
      parts: (this.currentBonus?.parts_sanitized || []).map((part, i) => ({
        part,
        answer: this.currentBonus.answers[i],
        points: this.bonusPartPoints[i] ?? 0,
      })),
    });
    this.bonusPlayer = null;
  }

  // -- chat ------------------------------------------------------------------

  handleChat(playerId, message) {
    const player = this.players.get(playerId);
    if (!player || !message || !message.trim()) return;
    this.emit('chat', {
      username: player.username,
      message: message.trim().substring(0, 500),
      playerId,
    });
  }

  // -- settings --------------------------------------------------------------

  handleSettings(playerId, s) {
    const prevSettings = { ...this.settings };

    if (s.categories !== undefined)               this.settings.categories = s.categories;
    if (s.subcategories !== undefined)            this.settings.subcategories = s.subcategories;
    if (s.alternateSubcategories !== undefined)   this.settings.alternateSubcategories = s.alternateSubcategories;
    if (s.difficulties !== undefined)             this.settings.difficulties = s.difficulties;
    if (s.readingSpeed !== undefined)             this.settings.readingSpeed = Math.max(0, Math.min(100, s.readingSpeed));
    if (s.bonuses !== undefined)                  this.settings.bonuses = s.bonuses;
    if (s.negs !== undefined)                     this.settings.negs = s.negs;
    if (s.allowRebuzz !== undefined)              this.settings.allowRebuzz = s.allowRebuzz;
    if (s.powermarkOnly !== undefined)            this.settings.powermarkOnly = s.powermarkOnly;
    if (s.standardOnly !== undefined)             this.settings.standardOnly = s.standardOnly;
    if (s.minYear !== undefined)                  this.settings.minYear = s.minYear;
    if (s.maxYear !== undefined)                  this.settings.maxYear = s.maxYear;
    if (s.targetScore !== undefined)              this.settings.targetScore = Math.max(0, Number(s.targetScore) || 0);

    // Invalidate caches (including any in-flight fetches)
    this.tossupCache = [];
    this.bonusCache = [];
    this._tossupFetchPromise = null;
    this._bonusFetchPromise = null;

    const player = this.players.get(playerId);
    log.info('Settings updated', { room: this.name, updatedBy: player?.username, type: s._type || 'game', categories: this.settings.categories.length, difficulties: this.settings.difficulties });
    this.emit('settings-updated', {
      settings: this.settings,
      updatedBy: player?.username,
      type: s._type || 'game',
      prev: prevSettings,
    });
  }

  handleClearStats() {
    for (const p of this.players.values()) {
      p.powers = p.tens = p.negs = p.tuh = p.bonusPoints = p.bonusesHeard = 0;
    }
    this._emitScores();
  }

  // -- cleanup ---------------------------------------------------------------

  _clearAllTimers() {
    if (this.wordTimer)          { clearTimeout(this.wordTimer);         this.wordTimer = null; }
    if (this.answerCountdown)    { clearInterval(this.answerCountdown);  this.answerCountdown = null; }
    if (this.answerTimer)        { clearTimeout(this.answerTimer);       this.answerTimer = null; }
    if (this.bonusTimer)         { clearInterval(this.bonusTimer);       this.bonusTimer = null; }
    if (this.endWindowCountdown) { clearInterval(this.endWindowCountdown); this.endWindowCountdown = null; }
  }

  destroy() { this._clearAllTimers(); }
}

// ---------------------------------------------------------------------------
// RoomManager
// ---------------------------------------------------------------------------
class RoomManager {
  constructor(io) {
    this.io = io;
    this.rooms = new Map();
  }

  getOrCreate(name) {
    if (!this.rooms.has(name)) this.rooms.set(name, new Room(name, this.io));
    return this.rooms.get(name);
  }

  list() {
    return [...this.rooms.values()]
      .filter(r => r.players.size > 0)
      .map(r => ({ name: r.name, playerCount: r.players.size, state: r.state }));
  }

  handleDisconnect(socket) {
    if (!socket.currentRoom) return;
    const room = socket.currentRoom;
    const empty = room.removePlayer(socket.id);
    if (empty) { room.destroy(); this.rooms.delete(room.name); }
  }

  cleanup() {
    for (const [name, room] of this.rooms) {
      if (room.players.size === 0) { room.destroy(); this.rooms.delete(name); }
    }
  }
}

module.exports = { Room, RoomManager, CATEGORIES, SUBCATEGORIES, ALTERNATE_SUBCATEGORIES, DIFFICULTIES, STATES };
