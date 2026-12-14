/* ==========================================================================
   QuizBowl Live – Client
   ========================================================================== */

const $ = (id) => document.getElementById(id);

// ── DOM refs ───────────────────────────────────────────────────────────────
// Lobby
const lobbyView       = $('lobby-view');
const gameView        = $('game-view');
const usernameInput   = $('username-input');
const roomInput       = $('room-input');
const joinBtn         = $('join-btn');
const refreshBtn      = $('refresh-rooms-btn');
const roomListEl      = $('room-list');

// Game
const roomTitle       = $('room-title');
const leaveBtn        = $('leave-btn');
const settingsBtn     = $('settings-btn');
const playerListEl    = $('player-list');
const clearStatsBtn   = $('clear-stats-btn');

const buzzBtn         = $('buzz-btn');
const nextBtn         = $('next-btn');

const answerSection   = $('answer-section');
const answerInput     = $('answer-input');
const submitAnswerBtn = $('submit-answer-btn');
const timerFill       = $('timer-fill');
const promptText      = $('prompt-text');

const timerSecondsDisplay = $('timer-seconds-display');

const spectatorTimer      = $('spectator-timer');
const spectatorTimerLabel = $('spectator-timer-label');
const spectatorTimerSecs  = $('spectator-timer-seconds');
const spectatorTimerFill  = $('spectator-timer-fill');
const liveAnswerDisplay   = $('live-answer-display');

const eventLog        = $('event-log');
const centreCol       = $('centre-col');

// Filter modal (categories + difficulties)
const filterModal     = $('filter-modal');
const filterBtn       = $('filter-btn');
const closeFilterBtn  = $('close-filter-btn');
const diffChecks      = $('difficulty-checks');
const toggleAllCatsBtn= $('toggle-all-cats-btn');
const saveFilterBtn   = $('save-filter-btn');

// Settings modal (game options)
const settingsModal   = $('settings-modal');
const closeSettingsBtn= $('close-settings-btn');
const speedSlider     = $('speed-slider');
const speedVal        = $('speed-val');
const targetScoreInput= $('target-score');
const minYearInput    = $('min-year');
const maxYearInput    = $('max-year');
const bonusesToggle   = $('bonuses-toggle');
const negsToggle      = $('negs-toggle');
const rebuzzToggle    = $('rebuzz-toggle');
const powermarkToggle = $('powermark-toggle');
const standardToggle  = $('standard-toggle');
const saveSettingsBtn = $('save-settings-btn');

// Game over modal
const gameOverModal     = $('game-over-modal');
const gameOverWinner    = $('game-over-winner');
const gameOverLeaderboard=$('game-over-leaderboard');
const continueGameBtn   = $('continue-game-btn');
const newGameBtn        = $('new-game-btn');

// ── Category colors ────────────────────────────────────────────────────────
const CAT_COLORS = {
  'Literature':     '#818cf8',
  'History':        '#4ade80',
  'Science':        '#fb7185',
  'Fine Arts':      '#fbbf24',
  'Religion':       '#e879f9',
  'Mythology':      '#c084fc',
  'Philosophy':     '#94a3b8',
  'Social Science': '#2dd4bf',
  'Current Events': '#fb923c',
  'Geography':      '#60a5fa',
  'Other Academic': '#94a3b8',
  'Pop Culture':    '#f472b6',
};

// ── State ──────────────────────────────────────────────────────────────────
let socket = null;
let myId = '';
let gameState = 'idle';
let canBuzz = false;
let isBonusPlayer = false;
let isAnswering = false;

// Saved settings — re-applied once constants arrive (race condition guard)
let lastSettings = null;

// Current active question block element (for appending words / answers)
let currentQBlock = null;
let currentQText = null;
// Current active bonus block element
let currentBonusBlock = null;
let currentBonusParts = null;

// Constants from server
let categoriesData = [];
let subcategoriesData = {};
let altSubcategoriesData = {};
let difficultiesData = {};

// Per-question buzz tracking (for greying out button after a buzz)
let myBuzzedThisQuestion = false;

// Client-side timer (100 ms interval for decimal countdown + smooth bar)
let clientTimerInterval  = null;
let clientTimerRemaining = 0;
let clientTimerTotal     = 10;
let clientTimerIsAnswer  = false; // true → drives answer UI; false → spectator UI

// Live typing debounce
let liveAnswerTimer = null;

// ── Connect ────────────────────────────────────────────────────────────────
let token;
try { token = sessionStorage.getItem('qbl-session'); } catch {}

function rememberSession(value) {
  token = value;
  try {
    if (value) sessionStorage.setItem('qbl-session', value);
    else sessionStorage.removeItem('qbl-session');
  } catch {}
}

function connectionStatus(message = '') {
  $('connection').textContent = message;
  $('connection').hidden = !message;
}

function showRequestError(data) {
  updateButtons();
  const entry = document.createElement('div');
  entry.className = 'event-log-entry system-entry';
  entry.textContent = data.message;
  function action(text, run) {
    const button = document.createElement('button');
    button.className = 'btn btn-ghost';
    button.textContent = text;
    button.onclick = run;
    entry.append(button);
  }
  if (data.filters) action('Edit filters', () => filterBtn.click());
  if (data.repeats) action('Allow repeats', () => {
    if (!confirm('Clear the room’s seen ' + data.repeats + ' history?')) return;
    socket.emit('allow-repeats', data.repeats);
    entry.remove();
  });
  eventLog.prepend(entry);
}

function connect() {
  socket = io();
  joinBtn.disabled = true;
  socket.on('connect', () => {
    socket.emit('get-constants');
    socket.emit('get-rooms');
    if (token) {
      connectionStatus('Rejoining your room…');
      socket.emit('resume-room', token);
    } else {
      connectionStatus();
      $('app').inert = false;
      joinBtn.disabled = false;
    }
  });
  function offline() {
    clearTimeout(liveAnswerTimer);
    joinBtn.disabled = true;
    $('app').inert = true;
    connectionStatus('Connection lost. Reconnecting…');
  }
  socket.on('disconnect', reason => {
    if (reason !== 'io server disconnect') offline();
    else socket.connect();
  });
  socket.on('connect_error', offline);
  socket.on('session', rememberSession);
  function expired(message) {
    onLeftRoom();
    connectionStatus(message);
    setTimeout(() => {
      if ($('connection').textContent === message) connectionStatus();
    }, 5500);
  }
  socket.on('session-expired', () => expired('Session expired. Join the room again.'));
  socket.on('session-replaced', () => expired('This session moved to another tab.'));
  socket.on('notice', addSystemEntry);
  socket.on('error', showRequestError);
  socket.on('bonus-pending', () => { gameState = 'bonus-start'; updateButtons(); });
  socket.on('bonus-unavailable', () => { gameState = 'answer-revealed'; updateButtons(); });

  socket.on('constants', onConstants);
  socket.on('room-list', onRoomList);
  socket.on('room-state', onRoomState);
  socket.on('left-room', onLeftRoom);

  socket.on('player-join',  onPlayerJoin);
  socket.on('player-leave', onPlayerLeave);
  socket.on('scores',       onScores);

  socket.on('new-tossup',          onNewTossup);
  socket.on('word',                onWord);
  socket.on('reveal-remaining',    onRevealRemaining);
  socket.on('player-buzzed',       onPlayerBuzzed);
  socket.on('timer',               onTimer);
  socket.on('answer-result',       onAnswerResult);
  socket.on('answer-prompt',       onAnswerPrompt);
  socket.on('tossup-end',          onTossupEnd);
  socket.on('resume-reading',      onResumeReading);
  socket.on('end-of-question-window', onEndOfQuestionWindow);
  socket.on('end-question-timer',  onEndQuestionTimer);

  socket.on('bonus-start',    onBonusStart);
  socket.on('bonus-part',     onBonusPart);
  socket.on('bonus-result',   onBonusResult);
  socket.on('bonus-end',      onBonusEnd);

  socket.on('live-answer',     onLiveAnswer);
  socket.on('settings-updated',onSettingsUpdated);
  socket.on('game-over',       onGameOver);

}

// ── Views ──────────────────────────────────────────────────────────────────
function showLobby() {
  lobbyView.classList.add('active');
  gameView.classList.remove('active');
  socket.emit('get-rooms');
}
function showGame() {
  lobbyView.classList.remove('active');
  gameView.classList.add('active');
}

// ══════════════════════════════════════════════════════════════════════════
//  LOBBY
// ══════════════════════════════════════════════════════════════════════════
function onConstants(data) {
  categoriesData     = data.categories || [];
  subcategoriesData  = data.subcategories || {};
  altSubcategoriesData = data.alternateSubcategories || {};
  difficultiesData   = data.difficulties || {};
  // If room-state arrived before constants, re-render settings chips now
  if (lastSettings) applySettings(lastSettings);
}

function onRoomList(rooms) {
  if (!rooms || rooms.length === 0) {
    roomListEl.innerHTML = '<p class="empty-state">No active rooms yet.</p>';
    return;
  }
  roomListEl.innerHTML = rooms.map(r => `
    <div class="room-item" data-room="${esc(r.name)}">
      <span class="room-name">${esc(r.name)}</span>
      <span class="room-players">${r.playerCount} player${r.playerCount !== 1 ? 's' : ''}</span>
    </div>
  `).join('');
  roomListEl.querySelectorAll('.room-item').forEach(el => {
    el.addEventListener('click', () => { roomInput.value = el.dataset.room; });
  });
}

function joinRoom() {
  if (joinBtn.disabled) return;
  const username = usernameInput.value.trim();
  const room = roomInput.value.trim();
  if (!username) { usernameInput.focus(); return; }
  if (!room)     { roomInput.focus(); return; }
  joinBtn.disabled = true;
  try { localStorage.setItem('qbl-name', username); } catch {}
  socket.emit('join-room', { roomName: room, username });
}

// ══════════════════════════════════════════════════════════════════════════
//  ROOM STATE (full sync)
// ══════════════════════════════════════════════════════════════════════════
function onRoomState(data) {
  $('app').inert = false;
  connectionStatus();
  myId = data.playerId;
  for (const modal of document.querySelectorAll('.modal.active')) closeModal(modal);
  showGame();
  roomTitle.textContent = data.roomName;
  renderScores(data.players);
  applySettings(data.settings);

  gameState = data.question?.state || 'idle';
  canBuzz = false;
  isBonusPlayer = false;
  isAnswering = false;
  myBuzzedThisQuestion = data.buzzed;
  stopClientTimer();

  eventLog.innerHTML = '';
  addSystemEntry('Joined room ' + data.roomName);
  hideAnswerUI();
  hideSpectatorTimer();

  const q = data.question;
  if (data.winner) return onGameOver(data);
  if (!q) { updateButtons(); return; }

  if (q.state === 'reading' || q.state === 'buzzing' || q.state === 'answer-revealed' || q.state === 'end-of-question') {
    createQuestionBlock(q);
    if (q.words) currentQText.textContent = q.words;
    if (q.state === 'reading')           { canBuzz = true; }
    if (q.state === 'end-of-question') {
      canBuzz = true;
      showSpectatorTimer('Buzz window — no penalty!', q.remaining, true);
      startClientTimer(q.remaining, 10, false);
    }

    if (q.state === 'answer-revealed') {
      if (q.fullQuestion) currentQText.textContent = q.fullQuestion;
      appendAnswerToBlock(currentQBlock, q.answer, 'dead');
    }
  } else if (q.state?.startsWith('bonus')) {
    if (q.category) {
      createQuestionBlock(q);
      currentQText.textContent = q.fullQuestion || q.words || '';
      if (q.answer) appendAnswerToBlock(currentQBlock, q.answer, 'correct');
    }
    if (q.bonusParts) rebuildBonusUI(q);
  }
  if (q.state === 'buzzing' || q.state === 'bonus-reading') {
    const bonus = q.state === 'bonus-reading';
    isAnswering = (bonus ? q.bonusPlayerId : q.buzzedPlayerId) === myId;
    if (isAnswering) {
      showAnswerUI();
      answerInput.value = q.live || '';
      promptText.textContent = q.judging ? 'Checking answer…' : q.prompt || '';
      promptText.classList.toggle('hidden', !promptText.textContent);
    } else {
      showSpectatorTimer((bonus ? q.bonusPlayer : q.buzzedPlayer) + ' is answering…', q.remaining, false);
      onLiveAnswer({ text: q.live });
    }
    if (!q.judging) startClientTimer(q.remaining, bonus && !q.prompt ? 20 : 10, isAnswering);
  }

  updateButtons();
}

function onLeftRoom() {
  rememberSession(null);
  clearTimeout(liveAnswerTimer);
  stopClientTimer();
  for (const modal of document.querySelectorAll('.modal.active')) closeModal(modal);
  $('app').inert = false;
  joinBtn.disabled = false;
  showLobby();
  currentQBlock = null;
  currentQText = null;
  currentBonusBlock = null;
  currentBonusParts = null;
}

// ══════════════════════════════════════════════════════════════════════════
//  PLAYERS / SCORES
// ══════════════════════════════════════════════════════════════════════════
function onPlayerJoin(p) { addSystemEntry(p.username + ' joined.'); }
function onPlayerLeave(p){ addSystemEntry(p.username + ' left.'); }
function onScores(list) {
  renderScores(list);
  // Flash score-changed highlight on all player items
  document.querySelectorAll('.player-item').forEach(el => {
    el.classList.add('score-changed');
    setTimeout(() => el.classList.remove('score-changed'), 600);
  });
}

function renderScores(players) {
  playerListEl.innerHTML = players.map(p => {
    const isMe = p.id === myId;
    const statsLine = `${p.powers}/${p.tens}/${p.negs}`;
    const ppb = p.bonusesHeard ? (p.bonusPoints / p.bonusesHeard).toFixed(1) : '-';
    return `
      <div class="player-item${isMe ? ' highlight' : ''}">
        <div class="player-info">
          <span class="player-name">${esc(p.username)}${p.away ? " (away)" : ""}</span>
          <span class="player-stats">${statsLine} &middot; PPB ${ppb}</span>
        </div>
        <span class="player-score">${p.points}</span>
      </div>`;
  }).join('');
}

// ══════════════════════════════════════════════════════════════════════════
//  EVENT LOG HELPERS  (newest entries at top via prepend)
// ══════════════════════════════════════════════════════════════════════════
function addSystemEntry(text) {
  const div = document.createElement('div');
  div.className = 'event-log-entry system-entry';
  div.textContent = text;
  eventLog.prepend(div);
}

function addBuzzEntry(username) {
  const div = document.createElement('div');
  div.className = 'event-log-entry buzz-entry';
  div.textContent = '\u{1F514} ' + username + ' buzzed!';
  eventLog.prepend(div);
}

function addResultEntry(text, correct) {
  const div = document.createElement('div');
  div.className = 'event-log-entry result-entry ' + (correct ? 'correct' : 'incorrect');
  div.textContent = text;
  eventLog.prepend(div);
}

// ══════════════════════════════════════════════════════════════════════════
//  QUESTION BLOCK (tossup card in the event log)
// ══════════════════════════════════════════════════════════════════════════
function createQuestionBlock(data) {
  const block = document.createElement('div');
  block.className = 'question-block';

  const label = document.createElement('div');
  label.className = 'q-label';
  label.textContent = 'TOSSUP';
  block.appendChild(label);

  const meta = document.createElement('div');
  meta.className = 'question-meta';
  const tags = [];
  if (data.category)    tags.push(data.category);
  if (data.subcategory) tags.push(data.subcategory);
  if (data.difficulty != null) tags.push('Diff ' + data.difficulty);
  if (data.set)         tags.push(data.set);
  meta.innerHTML = tags.map(t => `<span class="meta-tag">${esc(t)}</span>`).join('');
  block.appendChild(meta);

  const text = document.createElement('div');
  text.className = 'question-text';
  block.appendChild(text);

  eventLog.prepend(block);
  currentQBlock = block;
  currentQText = text;
}

function appendAnswerToBlock(block, answerHtml, kind, label) {
  if (!block) return;
  const existing = block.querySelector('.answer-display');
  if (existing) existing.remove();

  const ad = document.createElement('div');
  ad.className = 'answer-display ' + kind;
  ad.innerHTML =
    `<div class="answer-label ${kind}">${esc(label || 'ANSWER')}</div>` +
    `<div class="answer-text">${answerHtml}</div>`;
  block.appendChild(ad);
}

// ══════════════════════════════════════════════════════════════════════════
//  TOSSUP FLOW
// ══════════════════════════════════════════════════════════════════════════
function onNewTossup(data) {
  gameState = 'reading';
  canBuzz = true;
  isBonusPlayer = false;
  isAnswering = false;
  myBuzzedThisQuestion = false;

  hideAnswerUI();
  hideSpectatorTimer();
  stopClientTimer();

  createQuestionBlock(data);
  updateButtons();
}

function onWord(data) {
  if (!currentQText) return;
  currentQText.append((currentQText.hasChildNodes() ? ' ' : '') + data.word);
}

function onRevealRemaining(data) {
  // Server reveals remaining unread words when end-of-question window starts
  if (!currentQText || !data.text) return;
  const span = document.createElement('span');
  span.className = 'unread-words';
  span.textContent = (currentQText.textContent ? ' ' : '') + data.text;
  currentQText.appendChild(span);
}

function onPlayerBuzzed(data) {
  gameState = 'buzzing';
  canBuzz = false;
  updateButtons();

  // Insert buzz marker in question text
  if (currentQText) {
    const marker = document.createElement('span');
    marker.className = 'buzz-marker';
    marker.title = data.username + ' buzzed';
    currentQText.appendChild(document.createTextNode(' '));
    currentQText.appendChild(marker);
    currentQText.appendChild(document.createTextNode(' '));
  }

  addBuzzEntry(data.username);

  if (data.playerId === myId) {
    myBuzzedThisQuestion = true;
    isAnswering = true;
    showAnswerUI();
    hideSpectatorTimer();
    startClientTimer(10, 10, true);  // start immediately before first server tick
  } else {
    showSpectatorTimer(data.username + ' is answering…', 10, false);
    startClientTimer(10, 10, false);
  }
}

function onTimer(data) {
  const secs  = data.seconds;
  const total = data.total || (data.type === 'bonus' ? 20 : 10);
  // Snap client timer to server tick (corrects any drift)
  clientTimerRemaining = secs;
  // If timer wasn't started yet (e.g. late joiner), start it now
  if (!clientTimerInterval && secs > 0) {
    startClientTimer(secs, total, isAnswering);
  }
}

function onEndOfQuestionWindow(data) {
  gameState = 'end-of-question';
  canBuzz = true;
  isAnswering = false;
  hideAnswerUI();
  showSpectatorTimer('Buzz window — no penalty!', data.seconds || 10, true);
  startClientTimer(data.seconds || 10, 10, false);
  updateButtons();
  addSystemEntry('— End of question: 10-second buzz window (no neg) —');
}

function onEndQuestionTimer(data) {
  // Snap client timer to server tick (corrects any drift)
  clientTimerRemaining = data.seconds;
  // If timer wasn't started yet (e.g. late joiner), start it now
  if (!clientTimerInterval && data.seconds > 0) {
    startClientTimer(data.seconds, data.total || 10, false);
  }
}

function onLiveAnswer(data) {
  if (data.playerId !== myId) {
    liveAnswerDisplay.textContent = data.text || '';
    if (data.text) {
      liveAnswerDisplay.classList.remove('hidden');
    } else {
      liveAnswerDisplay.classList.add('hidden');
    }
  }
}

function onAnswerResult(data) {
  isAnswering = false;
  hideAnswerUI();
  hideSpectatorTimer();

  if (data.directive === 'accept') {
    gameState = 'answer-revealed';
    canBuzz = false;

    appendRemainingWords(data.fullQuestion);
    appendAnswerToBlock(currentQBlock, data.answer, 'correct', data.username + ' +' + data.points);
    addResultEntry('\u2714 ' + data.username + ': "' + data.givenAnswer + '" (+' + data.points + ')', true);
  } else {
    addResultEntry('\u2718 ' + data.username + ': "' + data.givenAnswer + '" (' + data.points + ')', false);
  }
  updateButtons();
}

function onAnswerPrompt(data) {
  promptText.textContent = data.prompt;
  promptText.classList.remove('hidden');
  if (data.playerId === myId) {
    answerInput.disabled = false;
    answerInput.value = '';
    answerInput.focus();
  }
  addSystemEntry('Prompt: ' + data.prompt);
}

function onTossupEnd(data) {
  gameState = 'answer-revealed';
  canBuzz = false;
  isAnswering = false;
  hideAnswerUI();
  hideSpectatorTimer();

  appendRemainingWords(data.fullQuestion);

  const label = data.result === 'skipped' ? 'Skipped' : 'No one answered';
  appendAnswerToBlock(currentQBlock, data.answer, 'dead', label);
  updateButtons();
}

function onResumeReading() {
  gameState = 'reading';
  canBuzz = true;
  isAnswering = false;
  hideAnswerUI();
  hideSpectatorTimer();
  promptText.classList.add('hidden');
  addSystemEntry('Reading resumed…');
  updateButtons();
}

function appendRemainingWords(fullQuestion) {
  if (!fullQuestion || !currentQText) return;
  const shown = currentQText.textContent.trim();
  const remaining = fullQuestion.substring(shown.length).trim();
  if (remaining) {
    const span = document.createElement('span');
    span.className = 'unread-words';
    span.textContent = ' ' + remaining;
    currentQText.appendChild(span);
  }
}

// ══════════════════════════════════════════════════════════════════════════
//  BONUS FLOW
// ══════════════════════════════════════════════════════════════════════════
function onBonusStart(data) {
  gameState = 'bonus-start';
  isBonusPlayer = (data.bonusPlayerId === myId);
  canBuzz = false;
  isAnswering = false;
  hideAnswerUI();
  hideSpectatorTimer();

  const block = document.createElement('div');
  block.className = 'bonus-block';

  const label = document.createElement('div');
  label.className = 'q-label';
  label.textContent = 'BONUS for ' + esc(data.bonusPlayer);
  block.appendChild(label);

  const leadin = document.createElement('div');
  leadin.className = 'bonus-leadin';
  leadin.textContent = data.leadin;
  block.appendChild(leadin);

  const parts = document.createElement('div');
  parts.className = 'bonus-parts';
  block.appendChild(parts);

  eventLog.prepend(block);
  currentBonusBlock = block;
  currentBonusParts = parts;

  addSystemEntry('Bonus for ' + data.bonusPlayer);
  updateButtons();
}

function onBonusPart(data) {
  gameState = 'bonus-reading';
  isAnswering = isBonusPlayer;

  if (currentBonusParts) {
    currentBonusParts.querySelectorAll('.bonus-part-item.active').forEach(el => el.classList.remove('active'));
  }

  const div = document.createElement('div');
  div.className = 'bonus-part-item active';
  div.id = 'bonus-part-' + data.partNumber;
  div.innerHTML = `
    <div class="bonus-part-header">
      <span class="bonus-part-num">Part ${data.partNumber + 1}</span>
      <span class="bonus-part-pts" id="bp-pts-${data.partNumber}"></span>
    </div>
    <div class="bonus-part-text">${esc(data.part)}</div>
    <div class="bonus-part-answer" id="bp-ans-${data.partNumber}"></div>
  `;
  if (currentBonusParts) currentBonusParts.appendChild(div);

  if (isBonusPlayer) {
    showAnswerUI();
    startClientTimer(20, 20, true);
  } else {
    showSpectatorTimer('Bonus answer…', 20, false);
    startClientTimer(20, 20, false);
  }
  updateButtons();
}

function onBonusResult(data) {
  isAnswering = false;
  hideAnswerUI();
  hideSpectatorTimer();

  const ptsEl = $('bp-pts-' + data.partNumber);
  const ansEl = $('bp-ans-' + data.partNumber);
  const itemEl = $('bonus-part-' + data.partNumber);

  if (ptsEl) {
    ptsEl.textContent = data.correct ? '+10' : '0';
    ptsEl.className = 'bonus-part-pts ' + (data.correct ? 'correct' : 'incorrect');
  }
  if (ansEl) {
    ansEl.innerHTML = (data.correct ? '\u2714 ' : '\u2718 ') + data.answer;
  }
  if (itemEl) {
    itemEl.classList.remove('active');
    itemEl.classList.add(data.correct ? 'correct' : 'incorrect');
  }

  const mark = data.correct ? '\u2714' : '\u2718';
  addResultEntry('Part ' + (data.partNumber + 1) + ': "' + data.givenAnswer + '" ' + mark, data.correct);
}

function onBonusEnd(data) {
  gameState = 'bonus-done';
  isBonusPlayer = false;
  isAnswering = false;
  hideAnswerUI();
  hideSpectatorTimer();

  if (currentBonusBlock) {
    const total = document.createElement('div');
    total.className = 'bonus-total';
    total.textContent = 'Bonus total: ' + data.total + '/30';
    currentBonusBlock.appendChild(total);
  }

  updateButtons();
}

function rebuildBonusUI(q) {
  isBonusPlayer = (q.bonusPlayerId === myId);

  const block = document.createElement('div');
  block.className = 'bonus-block';

  const label = document.createElement('div');
  label.className = 'q-label';
  label.textContent = 'BONUS for ' + esc(q.bonusPlayer || '?');
  block.appendChild(label);

  if (q.bonusLeadin) {
    const leadin = document.createElement('div');
    leadin.className = 'bonus-leadin';
    leadin.textContent = q.bonusLeadin;
    block.appendChild(leadin);
  }

  const parts = document.createElement('div');
  parts.className = 'bonus-parts';

  if (q.bonusParts) {
    q.bonusParts.forEach((p, i) => {
      const revealed = p.revealed || (q.state === 'bonus-done');
      const correct = p.points > 0;
      const cls = revealed ? (correct ? 'correct' : 'incorrect') : (i === q.bonusParts.length - 1 && q.state === 'bonus-reading' ? 'active' : '');
      const div = document.createElement('div');
      div.className = 'bonus-part-item ' + cls;
      div.id = 'bonus-part-' + i;
      div.innerHTML = `
        <div class="bonus-part-header">
          <span class="bonus-part-num">Part ${i + 1}</span>
          <span class="bonus-part-pts ${revealed ? (correct ? 'correct' : 'incorrect') : ''}" id="bp-pts-${i}">${revealed ? (correct ? '+10' : '0') : ''}</span>
        </div>
        <div class="bonus-part-text">${esc(p.part)}</div>
        <div class="bonus-part-answer" id="bp-ans-${i}">${p.answer ? ((correct ? '\u2714 ' : '\u2718 ') + p.answer) : ''}</div>
      `;
      parts.appendChild(div);
    });
  }

  block.appendChild(parts);

  if (q.state === 'bonus-done' && q.bonusTotal !== undefined) {
    const total = document.createElement('div');
    total.className = 'bonus-total';
    total.textContent = 'Bonus total: ' + q.bonusTotal + '/30';
    block.appendChild(total);
  }

  eventLog.prepend(block);
  currentBonusBlock = block;
  currentBonusParts = parts;


  updateButtons();
}

// ══════════════════════════════════════════════════════════════════════════
//  GAME OVER
// ══════════════════════════════════════════════════════════════════════════
function onGameOver(data) {
  gameState = 'idle';
  canBuzz = false;
  isAnswering = false;
  isBonusPlayer = false;
  hideAnswerUI();
  hideSpectatorTimer();
  updateButtons();

  gameOverWinner.innerHTML = `
    <div class="game-over-crown">🏆</div>
    <div class="game-over-winner-name">${esc(data.winner)}</div>
    <div class="game-over-subtitle">reaches the target score — game over!</div>
  `;

  gameOverLeaderboard.innerHTML = data.players.map((p, i) => `
    <div class="go-player-row${p.username === data.winner ? ' winner' : ''}">
      <span class="go-rank">${i + 1}</span>
      <span class="go-name">${esc(p.username)}</span>
      <span class="go-pts">${p.points} pts</span>
      <span class="go-stats">${p.powers}/${p.tens}/${p.negs}</span>
    </div>
  `).join('');

  openModal(gameOverModal);
  addSystemEntry('\uD83C\uDFC6 ' + data.winner + ' wins!');
}

// ══════════════════════════════════════════════════════════════════════════
//  SETTINGS
// ══════════════════════════════════════════════════════════════════════════
function onSettingsUpdated(data) {
  const prev = data.prev || lastSettings;
  applySettings(data.settings);

  if (data.type === 'filter') {
    addSystemEntry((data.updatedBy || 'Someone') + ' updated categories & difficulties.');
  } else {
    const changes = diffGameSettings(prev, data.settings);
    if (changes.length > 0) {
      addSystemEntry((data.updatedBy || 'Someone') + ' updated settings: ' + changes.join(', ') + '.');
    } else {
      addSystemEntry((data.updatedBy || 'Someone') + ' updated settings.');
    }
  }
}

function diffGameSettings(prev, next) {
  if (!prev || !next) return [];
  const changes = [];
  if (prev.readingSpeed !== next.readingSpeed)
    changes.push('reading speed \u2192 ' + next.readingSpeed);
  if (prev.minYear !== next.minYear || prev.maxYear !== next.maxYear)
    changes.push('years \u2192 ' + next.minYear + '\u2013' + next.maxYear);
  if (prev.targetScore !== next.targetScore)
    changes.push('target score \u2192 ' + (next.targetScore || 'none'));
  if (prev.bonuses !== next.bonuses)
    changes.push('bonuses ' + (next.bonuses ? 'on' : 'off'));
  if (prev.negs !== next.negs)
    changes.push('negs ' + (next.negs ? 'on' : 'off'));
  if (prev.allowRebuzz !== next.allowRebuzz)
    changes.push('rebuzz ' + (next.allowRebuzz ? 'on' : 'off'));
  if (prev.powermarkOnly !== next.powermarkOnly)
    changes.push('powermark-only ' + (next.powermarkOnly ? 'on' : 'off'));
  if (prev.standardOnly !== next.standardOnly)
    changes.push('standard sets ' + (next.standardOnly ? 'on' : 'off'));
  return changes;
}

function applySettings(s) {
  lastSettings = s;
  speedSlider.value = s.readingSpeed;
  speedVal.textContent = s.readingSpeed;
  targetScoreInput.value = s.targetScore || 0;
  bonusesToggle.checked = s.bonuses;
  negsToggle.checked = s.negs;
  rebuzzToggle.checked = s.allowRebuzz;

  const summary = s.categories.length === categoriesData.length ? 'All categories' :
    s.categories.length <= 2 ? s.categories.join(' + ') : s.categories.length + ' categories';
  filterBtn.title = (s.distribution === 'balanced' ? 'Balanced · ' : '') + summary + ' · Levels ' + s.difficulties.join(', ');
  $('active-filters').textContent = filterBtn.title;
}

const topics = $('topics');
const allLevels = $('all-levels');
const checkedValues = root => [...root.querySelectorAll('input:checked:not(:disabled)')].map(input => input.value);

function choice(container, value, label, selected) {
  const row = document.createElement('label');
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.value = value;
  box.checked = selected;
  row.append(box, label);
  container.append(row);
  return box;
}

function selectGroup(root, checked) {
  for (const input of root.querySelectorAll('input')) input.checked = checked;
  refreshFilter();
}

function buildFilters(s) {
  diffChecks.replaceChildren();
  topics.replaceChildren();
  for (const [n, label] of Object.entries(difficultiesData)) {
    choice(diffChecks, n, n + ' · ' + label, s.difficulties.includes(Number(n)));
  }
  for (const cat of categoriesData) {
    const group = document.createElement('section');
    group.innerHTML = '<div class="topic-head"></div><div class="topic-body" hidden>' +
      '<div class="subs choices"></div><div class="alternates"><p class="filter-help"></p>' +
      '<div class="choices"></div></div></div>';
    const head = group.firstChild;
    const body = group.lastChild;
    const subs = subcategoriesData[cat];
    const alts = altSubcategoriesData[cat] || [];
    const parent = choice(head, cat, cat, s.categories.includes(cat));
    parent.onchange = () => {
      for (const input of body.querySelectorAll('input')) input.checked = parent.checked;
    };
    if (subs.length > 1) {
      for (const sub of subs) {
        choice(body.firstChild, sub, sub, s.subcategories.includes(sub));
      }
    }
    if (subs.length > 1 || alts.length) {
      const expand = document.createElement('button');
      expand.className = 'btn btn-ghost';
      expand.setAttribute('aria-label', cat + ' topics');
      expand.setAttribute('aria-expanded', 'false');
      expand.onclick = () => {
        body.hidden = !body.hidden;
        expand.setAttribute('aria-expanded', String(!body.hidden));
      };
      head.append(expand);
    }
    if (alts.length) {
      const scope = ['Science', 'Fine Arts'].includes(cat) ? 'Other ' + cat : cat;
      body.lastChild.dataset.scope = scope;
      body.lastChild.firstChild.textContent = 'Narrow ' + scope + ' by topic';
      const limited = alts.some(a => s.alternateSubcategories.includes(a));
      for (const alt of alts) {
        const active = scope === cat ? parent.checked : s.subcategories.includes(scope);
        const box = choice(body.lastChild.lastChild, alt, alt, active && (!limited || s.alternateSubcategories.includes(alt)));
        box.onchange = () => {
          if (!box.checked) return;
          // A fine-grained choice can be the first selection after Clear all.
          if (scope !== cat) {
            for (const sub of body.firstChild.querySelectorAll('input')) {
              if (sub.value === scope) sub.checked = true;
            }
          } else if (!parent.checked) {
            parent.checked = true;
            for (const sub of body.firstChild.querySelectorAll('input')) sub.checked = true;
          }
        };
      }
    }
    topics.append(group);
  }
  refreshFilter();
  filterModal.querySelector('.modal-body').scrollTop = 0;
}

function refreshFilter(event) {
  let invalidScope = '';
  for (const group of topics.children) {
    const parent = group.querySelector('.topic-head input');
    const subs = group.querySelector('.subs');
    const alts = group.querySelector('.alternates');
    const scope = alts.dataset.scope;
    const chosen = checkedValues(subs);
    const count = subs.childElementCount;
    if (count) parent.checked = chosen.length > 0;
    if (scope) {
      const enabled = scope === parent.value ? parent.checked : chosen.includes(scope);
      const changedSub = subs.contains(event?.target || null);
      if (!enabled || (changedSub && !checkedValues(alts).length)) {
        for (const box of alts.querySelectorAll('input')) box.checked = enabled;
      }
      if (enabled && !checkedValues(alts).length) invalidScope = scope;
    }
    const boxes = group.querySelectorAll('.topic-body input:enabled');
    const selected = checkedValues(group.lastChild).length;
    const restricted = scope && checkedValues(alts).length < alts.querySelectorAll('input').length;
    parent.indeterminate = parent.checked && (chosen.length < count || restricted);
    const expand = group.querySelector('button');
    if (expand) expand.textContent = 'Topics ' + selected + '/' + boxes.length +
      (group.lastChild.hidden ? ' ▾' : ' ▴');
  }
  const { categories, difficulties, minYear, maxYear, distribution } = collectFilterValues();
  const invalidYears = !minYear || (maxYear !== 'latest' && maxYear < minYear);
  $('distribution-help').textContent = distribution === 'balanced'
    ? 'One question per available category in each shuffled round.'
    : 'Questions are sampled together across the selected categories.';
  const full = categories.length === topics.childElementCount && !topics.querySelector(':indeterminate');
  toggleAllCatsBtn.textContent = full ? 'Clear all' : 'Select all';
  allLevels.textContent = difficulties.length === diffChecks.childElementCount ? 'Clear all' : 'Select all';
  saveFilterBtn.disabled = invalidYears || !categories.length || !difficulties.length || !!invalidScope;
  $('preset-save').disabled = $('preset-update').disabled = saveFilterBtn.disabled;
  $('filter-count').textContent = invalidYears ? 'Check year range' : !difficulties.length ? 'Choose a difficulty' :
    !categories.length ? 'Choose a category' : invalidScope ? 'Choose a topic in ' + invalidScope :
    categories.length + ' of ' + categoriesData.length + ' categories · ' + difficulties.length + ' levels';
}

function collectFilterValues() {
  const values = selector => [...topics.querySelectorAll(selector + ' input:checked:enabled')].map(box => box.value);
  const categories = [...topics.querySelectorAll('.topic-head input')].filter(box => box.checked).map(box => box.value);
  const subcategories = values('.subs');
  const alternateSubcategories = [];
  for (const cat of categories) {
    if (subcategoriesData[cat].length === 1) subcategories.push(...subcategoriesData[cat]);
  }
  for (const group of topics.querySelectorAll('.alternates')) {
    const selected = checkedValues(group);
    if (selected.length < group.querySelectorAll('input').length) alternateSubcategories.push(...selected);
  }
  return {
    categories, subcategories, alternateSubcategories, difficulties: checkedValues(diffChecks).map(Number),
    distribution: $('distribution').value,
    minYear: Number(minYearInput.value),
    maxYear: maxYearInput.value === 'latest' ? 'latest' : Number(maxYearInput.value),
    powermarkOnly: powermarkToggle.checked, standardOnly: standardToggle.checked,
  };
}

// Collect the game-option values into an object
function collectSettingsValues() {
  return {
    readingSpeed: Number(speedSlider.value),

    targetScore:  Number(targetScoreInput.value) || 0,
    bonuses:      bonusesToggle.checked,
    negs:         negsToggle.checked,
    allowRebuzz:  rebuzzToggle.checked,

  };
}

function saveFilter() {
  socket.emit('settings', { ...collectFilterValues(), _type: 'filter' });
  closeModal(filterModal);
}

function saveSettings() {
  socket.emit('settings', { ...collectSettingsValues(), _type: 'game' });
  closeModal(settingsModal);
}

// ══════════════════════════════════════════════════════════════════════════
//  UI HELPERS
// ══════════════════════════════════════════════════════════════════════════

// ── Modal animation helpers ───────────────────────────────────────────────
function openModal(modal) {
  gameView.inert = true;
  modal.classList.remove('hidden');
  // Force reflow so transition starts from initial opacity:0 state
  modal.offsetHeight;
  modal.classList.add('active');
  modal.querySelector('button')?.focus({ preventScroll: true });
}

function closeModal(modal) {
  modal.classList.remove('active');
  gameView.inert = !!document.querySelector('.modal.active');
  if (modal === filterModal) filterBtn.focus();
  const dialog = modal.querySelector('.modal-dialog');
  if (!dialog) { modal.classList.add('hidden'); return; }
  dialog.addEventListener('transitionend', function handler() {
    dialog.removeEventListener('transitionend', handler);
    if (!modal.classList.contains('active')) {
      modal.classList.add('hidden');
    }
  });
}

function updateBuzzBtn() {
  const inBuzzable   = gameState === 'reading' || gameState === 'end-of-question';
  const alreadyBuzzed = myBuzzedThisQuestion && !(lastSettings?.allowRebuzz);

  if (alreadyBuzzed && inBuzzable) {
    buzzBtn.disabled = true;
    buzzBtn.classList.add('already-buzzed');
    buzzBtn.title = 'Already buzzed this question';
  } else {
    buzzBtn.disabled = !canBuzz || !inBuzzable;
    buzzBtn.classList.remove('already-buzzed');
    buzzBtn.title = '';
  }
}

function updateButtons() {
  updateBuzzBtn();
  const idle     = gameState === 'idle';
  const revealed = gameState === 'answer-revealed';
  const bonusDone= gameState === 'bonus-done';
  const reading  = gameState === 'reading';
  const eoq      = gameState === 'end-of-question';

  nextBtn.disabled = !(idle || revealed || bonusDone || reading || eoq);
  if (reading || eoq) {
    nextBtn.innerHTML = 'Skip <span class="key-hint">N</span>';
  } else {
    nextBtn.innerHTML = 'Next <span class="key-hint">N</span>';
  }
}

// Reset a timer bar to 100% instantly (no transition)
function resetTimerFill(fill) {
  fill.classList.add('no-transition');
  fill.style.width = '100%';
  fill.classList.remove('danger');
  fill.getBoundingClientRect(); // force reflow
  fill.classList.remove('no-transition');
}

// ── Client-side timer (100 ms ticks, decimal countdown) ───────────────────
function startClientTimer(secs, total, forAnswer) {
  stopClientTimer();
  clientTimerRemaining = secs;
  clientTimerTotal     = total;
  clientTimerIsAnswer  = !!forAnswer;
  _clientTimerTick();
  clientTimerInterval = setInterval(_clientTimerTick, 100);
}

function stopClientTimer() {
  if (clientTimerInterval) { clearInterval(clientTimerInterval); clientTimerInterval = null; }
}

function _clientTimerTick() {
  // Subtract 100 ms each tick
  clientTimerRemaining = Math.max(0, clientTimerRemaining - 0.1);
  const pct    = Math.max(0, (clientTimerRemaining / clientTimerTotal) * 100);
  const danger = clientTimerRemaining <= 3;
  const text   = clientTimerRemaining.toFixed(1) + 's';

  if (clientTimerIsAnswer) {
    timerFill.style.width = pct + '%';
    timerFill.classList.toggle('danger', danger);
    if (timerSecondsDisplay) {
      timerSecondsDisplay.textContent = clientTimerRemaining > 0 ? text : '';
      timerSecondsDisplay.classList.toggle('danger', danger);
    }
    if (clientTimerRemaining <= 0) {
      // Hide the bar at zero
      const bar = timerFill.closest('.timer-bar');
      if (bar) bar.style.display = 'none';
    }
  } else {
    spectatorTimerFill.style.width = pct + '%';
    spectatorTimerFill.classList.toggle('danger', danger);
    spectatorTimerSecs.textContent = clientTimerRemaining > 0 ? text : '0.0s';
    spectatorTimerSecs.classList.toggle('danger', danger);
  }

  if (clientTimerRemaining <= 0) stopClientTimer();
}

function showAnswerUI() {
  answerInput.disabled = false;
  answerSection.classList.remove('hidden');
  buzzBtn.disabled = true;
  answerInput.value = '';
  promptText.classList.add('hidden');
  // Restore timer bar (may have been hidden at zero)
  const bar = timerFill.closest('.timer-bar');
  if (bar) bar.style.display = '';
  resetTimerFill(timerFill);
  if (timerSecondsDisplay) { timerSecondsDisplay.textContent = ''; timerSecondsDisplay.classList.remove('danger'); }
  // Trigger slide-in transition
  answerSection.offsetHeight; // force reflow
  answerSection.classList.add('visible');
  answerInput.focus();
}

function hideAnswerUI() {
  answerSection.classList.remove('visible');
  if (clientTimerIsAnswer) stopClientTimer();
  // After transition completes, apply display:none via .hidden
  answerSection.addEventListener('transitionend', function handler() {
    answerSection.removeEventListener('transitionend', handler);
    if (!answerSection.classList.contains('visible')) {
      answerSection.classList.add('hidden');
    }
  });
}

function showSpectatorTimer(label, totalSecs, isEOQ) {
  spectatorTimer.classList.remove('hidden');
  spectatorTimer.classList.toggle('eoq-window', !!isEOQ);
  spectatorTimerLabel.textContent = label;
  spectatorTimerSecs.textContent = totalSecs + 's';
  resetTimerFill(spectatorTimerFill);
  liveAnswerDisplay.classList.add('hidden');
  liveAnswerDisplay.textContent = '';
  // Trigger slide-in transition
  spectatorTimer.offsetHeight; // force reflow
  spectatorTimer.classList.add('visible');
}

function hideSpectatorTimer() {
  spectatorTimer.classList.remove('visible');
  spectatorTimer.classList.remove('eoq-window');
  liveAnswerDisplay.classList.add('hidden');
  liveAnswerDisplay.textContent = '';
  if (!clientTimerIsAnswer) stopClientTimer();
  // After transition completes, apply display:none via .hidden
  spectatorTimer.addEventListener('transitionend', function handler() {
    spectatorTimer.removeEventListener('transitionend', handler);
    if (!spectatorTimer.classList.contains('visible')) {
      spectatorTimer.classList.add('hidden');
    }
  });
}

function esc(str) {
  const d = document.createElement('div');
  d.textContent = str || '';
  return d.innerHTML.replaceAll('"', '&quot;');
}

// ══════════════════════════════════════════════════════════════════════════
//  ACTIONS
// ══════════════════════════════════════════════════════════════════════════
function buzz() {
  if (!canBuzz || buzzBtn.disabled) return;
  if (gameState !== 'reading' && gameState !== 'end-of-question') return;
  canBuzz = false;
  myBuzzedThisQuestion = true;
  updateBuzzBtn();
  socket.emit('buzz');
}

function submitAnswer() {
  if (!socket.connected || !isAnswering || answerInput.disabled) return;
  const ans = answerInput.value.trim();
  socket.emit('answer', ans);
  answerInput.disabled = true;
  setTimeout(() => { answerInput.disabled = false; }, 300);
}

function nextQuestion() {
  if (nextBtn.disabled) return;
  nextBtn.disabled = true;
  nextBtn.textContent = gameState === 'reading' || gameState === 'end-of-question' ? 'Skipping…' : 'Loading…';
  socket.emit('next');
}

function sendLiveAnswer() {
  socket.emit('live-answer', answerInput.value);
}

// ══════════════════════════════════════════════════════════════════════════
//  EVENT BINDING
// ══════════════════════════════════════════════════════════════════════════
function bindEvents() {
  // Lobby
  joinBtn.addEventListener('click', joinRoom);
  refreshBtn.addEventListener('click', () => socket.emit('get-rooms'));
  usernameInput.addEventListener('keydown', e => { if (e.key === 'Enter') roomInput.focus(); });
  roomInput.addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom(); });

  // Game controls
  leaveBtn.addEventListener('click', () => { rememberSession(null); socket.emit('leave-room'); });
  buzzBtn.addEventListener('click', buzz);
  submitAnswerBtn.addEventListener('click', submitAnswer);
  nextBtn.addEventListener('click', nextQuestion);
  clearStatsBtn.addEventListener('click', () => socket.emit('clear-stats'));

  // Answer input – Enter submits, live typing broadcast
  answerInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); submitAnswer(); }
  });
  answerInput.addEventListener('input', () => {
    clearTimeout(liveAnswerTimer);
    liveAnswerTimer = setTimeout(sendLiveAnswer, 50);
  });

  // Filter modal (categories + difficulties)
  filterBtn.addEventListener('click', () => {
    presets.open(lastSettings);
    openModal(filterModal);
  });
  closeFilterBtn.addEventListener('click', () => closeModal(filterModal));
  filterModal.querySelector('.modal-backdrop').addEventListener('click', () => closeModal(filterModal));
  saveFilterBtn.addEventListener('click', saveFilter);
  filterModal.addEventListener('change', refreshFilter);
  toggleAllCatsBtn.onclick = () => selectGroup(topics, toggleAllCatsBtn.textContent === 'Select all');
  allLevels.onclick = () => selectGroup(diffChecks, allLevels.textContent === 'Select all');

  // Settings modal (game options)
  settingsBtn.addEventListener('click', () => { applySettings(lastSettings); openModal(settingsModal); });
  closeSettingsBtn.addEventListener('click', () => closeModal(settingsModal));
  settingsModal.querySelector('.modal-backdrop').addEventListener('click', () => closeModal(settingsModal));
  saveSettingsBtn.addEventListener('click', saveSettings);
  speedSlider.addEventListener('input', () => { speedVal.textContent = speedSlider.value; });

  // Game over modal
  continueGameBtn.addEventListener('click', () => closeModal(gameOverModal));
  newGameBtn.addEventListener('click', () => {
    closeModal(gameOverModal);
    socket.emit('clear-stats');
    socket.emit('next');
  });
  gameOverModal.querySelector('.modal-backdrop').addEventListener('click', () => closeModal(gameOverModal));

  // Keyboard shortcuts
  document.addEventListener('keydown', e => {
    const tag = e.target.tagName;
    const isInput = tag === 'INPUT' || tag === 'TEXTAREA';

    // Escape — close topmost visible modal
    if (e.key === 'Escape') {
      const modals = [gameOverModal, settingsModal, filterModal];
      for (const modal of modals) {
        if (!modal.classList.contains('hidden')) {
          closeModal(modal);
          break;
        }
      }
      return;
    }

    if (!socket.connected || $('app').inert || e.repeat || !gameView.classList.contains('active') || document.querySelector('.modal.active')) return;
    if ((e.code === 'Space' || e.key === ' ') && !isInput) {
      e.preventDefault();
      buzz();
      return;
    }

    if ((e.key === 'n' || e.key === 'N') && !isInput) {
      e.preventDefault();
      nextQuestion();
      return;
    }
  });
}

// ══════════════════════════════════════════════════════════════════════════
//  INIT
// ══════════════════════════════════════════════════════════════════════════
(function init() {
  try {
    const saved = localStorage.getItem('qbl-name');
    if (saved) usernameInput.value = saved;
  } catch {}

  connect();
  bindEvents();
})();
