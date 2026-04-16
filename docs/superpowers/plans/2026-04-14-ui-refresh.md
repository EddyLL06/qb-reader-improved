# UI Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply Glassy Depth visual treatment and subtle polish animations to the QuizBowl Live interface.

**Architecture:** CSS-only visual overhaul — glassy panels with `backdrop-filter`, purple buzz button replacing red, animation keyframes for state transitions. Minor JS additions for class-toggle animations (score highlight, modal entrance/exit, escape key, slide-in/out transitions). No HTML structure changes, no new dependencies.

**Tech Stack:** Vanilla CSS (keyframes, transitions, backdrop-filter), Vanilla JS (class toggles, transitionend events)

**Spec:** `docs/superpowers/specs/2026-04-14-ui-refresh-design.md`

---

### Task 1: CSS — Variables, Body Gradient & Glassy Surface System

**Files:**
- Modify: `public/style.css:5-37` (`:root` variables)
- Modify: `public/style.css:43-49` (body)
- Modify: `public/style.css:212-219` (game header)
- Modify: `public/style.css:235-242` (panels)
- Modify: `public/style.css:274-281` (centre column)
- Modify: `public/style.css:393-403` (spectator timer)
- Modify: `public/style.css:479-486` (question block)
- Modify: `public/style.css:578-585` (bonus block)
- Modify: `public/style.css:682-697` (modal backdrop + dialog)

- [ ] **Step 1: Update `:root` variables**

Replace buzz color variables and radius values:

```css
/* Replace these lines in :root */
  --buzz-purple: #a855f7;                  /* was --buzz-red: #ef4444 */
  --buzz-glow:   rgba(139,92,246,.35);     /* was rgba(239,68,68,.35) */

  --radius:      12px;                     /* was 14px */
  --radius-sm:   12px;                     /* was 10px */
```

- [ ] **Step 2: Update body background**

Replace flat `var(--bg)` with angled gradient:

```css
body {
  font-family: var(--font);
  background: linear-gradient(160deg, #08080f 0%, #0d0d20 50%, #100818 100%);
  color: var(--text);
  min-height: 100dvh;
  line-height: 1.55;
  -webkit-font-smoothing: antialiased;
}
```

- [ ] **Step 3: Update game header to glassy**

```css
.game-header {
  display: flex; justify-content: space-between; align-items: center;
  padding: 10px 20px;
  background: rgba(255, 255, 255, 0.03);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  flex-shrink: 0;
  z-index: 50;
}
```

- [ ] **Step 4: Update panels to glassy**

```css
.panel {
  padding: 16px;
  background: rgba(255, 255, 255, 0.03);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border-right: 1px solid rgba(255, 255, 255, 0.06);
  display: flex; flex-direction: column;
  min-height: 0;
  overflow: hidden;
}
.panel:last-child { border-right: none; border-left: 1px solid rgba(255, 255, 255, 0.06); }
```

- [ ] **Step 5: Update centre column**

Add glassy background and increase padding per spec (24px → 28px):

```css
.centre-col {
  display: flex;
  flex-direction: column;
  padding: 16px 28px;
  gap: 12px;
  min-height: 0;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.03);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
}
```

- [ ] **Step 6: Update spectator timer**

```css
.spectator-timer {
  max-width: 560px;
  margin: 0 auto;
  width: 100%;
  padding: 10px 14px;
  background: rgba(255, 255, 255, 0.03);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: var(--radius-sm);
  flex-shrink: 0;
}
```

- [ ] **Step 7: Update question block and bonus block**

```css
.question-block {
  background: rgba(255, 255, 255, 0.03);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: var(--radius);
  padding: 18px 22px;
  box-shadow: var(--shadow);
  margin: 4px 0;
}
```

```css
.bonus-block {
  background: rgba(255, 255, 255, 0.03);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: var(--radius);
  padding: 18px 22px;
  box-shadow: var(--shadow);
  margin: 4px 0;
}
```

- [ ] **Step 8: Update modal backdrop and dialog**

```css
.modal-backdrop {
  position: absolute; inset: 0;
  background: rgba(0,0,0,.7);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
}
.modal-dialog {
  position: relative;
  background: rgba(255, 255, 255, 0.03);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  width: 640px;
  max-width: 94vw;
  max-height: 88vh;
  overflow-y: auto;
}
```

- [ ] **Step 9: Commit**

```bash
git add public/style.css
git commit -m "feat(ui): glassy surface system — gradient bg, translucent panels, updated modals"
```

---

### Task 2: CSS — Purple Buzz Button + Idle Glow Pulse

**Files:**
- Modify: `public/style.css:294-324` (buzz button styles)
- Modify: `public/style.css:516-524` (buzz marker)
- Modify: `public/style.css:60-72` (button press scale)

- [ ] **Step 1: Replace buzz button styles**

Replace the entire `.buzz-btn` block and its state variants:

```css
.buzz-btn {
  width: 160px; height: 52px;
  border-radius: var(--radius);
  border: 2px solid var(--buzz-purple);
  background: linear-gradient(145deg, #7c3aed, #6d28d9);
  color: #fff;
  font-size: 1.1rem;
  font-weight: 800;
  letter-spacing: .06em;
  cursor: pointer;
  transition: box-shadow .15s, transform .1s, opacity .15s;
  box-shadow: 0 0 24px rgba(139,92,246,.35), 0 4px 20px rgba(0,0,0,.4);
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  animation: buzz-glow-pulse 2s ease-in-out infinite;
}
.buzz-btn:hover:not(:disabled) {
  box-shadow: 0 0 32px rgba(139,92,246,.5), 0 4px 24px rgba(0,0,0,.5);
  transform: scale(1.04);
}
.buzz-btn:active:not(:disabled) { transform: scale(.92); }
.buzz-btn:disabled {
  opacity: .3;
  cursor: default;
  box-shadow: none;
  animation: none;
}
.buzz-btn.already-buzzed:disabled {
  opacity: .25;
  background: linear-gradient(145deg, #374151, #1f2937);
  border-color: #4b5563;
}
```

- [ ] **Step 2: Add idle glow pulse keyframe**

Add before the responsive section (before `@media`):

```css
/* ── Animations ───────────────────────────────────────────────────────── */
@keyframes buzz-glow-pulse {
  0%, 100% { box-shadow: 0 0 24px rgba(139,92,246,.35), 0 4px 20px rgba(0,0,0,.4); }
  50%      { box-shadow: 0 0 32px rgba(139,92,246,.5), 0 4px 24px rgba(0,0,0,.5); }
}
```

- [ ] **Step 3: Update general button press scale**

Change `.btn:active` from `scale(.97)` to `scale(.95)`:

```css
.btn:active { transform: scale(.95); }
```

- [ ] **Step 4: Update buzz marker to purple**

```css
.buzz-marker {
  display: inline-block;
  width: 8px; height: 8px;
  border-radius: 50%;
  background: var(--buzz-purple);
  box-shadow: 0 0 6px var(--buzz-glow);
  vertical-align: middle;
  margin: 0 3px;
}
```

- [ ] **Step 5: Commit**

```bash
git add public/style.css
git commit -m "feat(ui): purple buzz button with idle glow pulse animation"
```

---

### Task 3: CSS — Logo Gradient, Scoreboard, Event Log, Chat & Header Polish

**Files:**
- Modify: `public/style.css:130-145` (logo)
- Modify: `public/style.css:256-270` (player item / scoreboard)
- Modify: `public/style.css:470-476` (system entry)
- Modify: `public/style.css:652-659` (chat messages / author)
- Modify: `public/style.css:220` (header icon buttons)

- [ ] **Step 1: Apply gradient to entire logo**

Replace the `.logo` and `.logo .accent` rules:

```css
.logo {
  font-size: 3rem;
  font-weight: 800;
  letter-spacing: -.03em;
  line-height: 1.1;
  background: linear-gradient(135deg, #a78bfa, #7c3aed);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}
.logo .accent {
  /* Inherits gradient from parent — no separate treatment needed */
}
```

- [ ] **Step 2: Update scoreboard highlight and add score-changed class**

Update `.player-item` transition and `.player-item.highlight`:

```css
.player-item {
  display: flex; justify-content: space-between; align-items: center;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  margin-bottom: 4px;
  transition: background 600ms ease-out;
}
.player-item.highlight {
  background: rgba(139, 92, 246, 0.08);
  border-left: 3px solid rgba(139, 92, 246, 0.4);
}
```

Add score-changed class:

```css
.player-item.score-changed {
  background: rgba(139, 92, 246, 0.12);
}
```

Increase stats font size slightly:

```css
.player-stats {
  font-size: .75rem;
  color: var(--text-3);
  margin-top: 2px;
}
```

- [ ] **Step 3: Add system entry left-border accent**

```css
.system-entry {
  color: var(--text-3);
  font-size: .82rem;
  font-style: italic;
  padding: 4px 0 4px 10px;
  border-left: 3px solid rgba(139, 92, 246, 0.25);
}
```

- [ ] **Step 4: Update chat author color and message spacing**

```css
.chat-messages {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-bottom: 8px;
}
```

```css
.chat-msg .chat-author { font-weight: 700; margin-right: 6px; color: #a78bfa; }
```

- [ ] **Step 5: Add glassy hover for header icon buttons**

```css
.hdr-right .btn-icon {
  transition: background .15s, border-color .15s;
}
.hdr-right .btn-icon:hover {
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(255, 255, 255, 0.08);
}
```

- [ ] **Step 6: Commit**

```bash
git add public/style.css
git commit -m "feat(ui): logo gradient, scoreboard highlight, event log accents, chat polish"
```

---

### Task 4: CSS — Animation Keyframes & Transition Rules

**Files:**
- Modify: `public/style.css` (add keyframes section, update answer-section, spectator-timer, modal transitions)

- [ ] **Step 1: Add slide-in and scale-pulse keyframes**

Add to the animations section (created in Task 2):

```css
@keyframes slide-in-top {
  from { opacity: 0; transform: translateY(-8px); }
  to   { opacity: 1; transform: translateY(0); }
}

@keyframes scale-pulse {
  0%   { transform: scale(1); }
  50%  { transform: scale(1.02); }
  100% { transform: scale(1); }
}
```

- [ ] **Step 2: Apply slide-in to question and bonus blocks**

Add animation to the existing `.question-block` and `.bonus-block` rules:

```css
.question-block {
  /* ...existing glassy styles from Task 1... */
  animation: slide-in-top 250ms ease-out;
}

.bonus-block {
  /* ...existing glassy styles from Task 1... */
  animation: slide-in-top 250ms ease-out;
}
```

- [ ] **Step 3: Apply scale-pulse to answer-display**

Add animation to `.answer-display`:

```css
.answer-display {
  margin-top: 10px;
  padding: 12px 16px;
  border-radius: var(--radius-sm);
  font-size: .95rem;
  line-height: 1.5;
  animation: scale-pulse 300ms ease-out;
}
```

- [ ] **Step 4: Add answer-section slide transition CSS**

Replace the `.hidden`-based approach with transition-driven visibility. Update `.answer-section`:

```css
.answer-section {
  width: 100%;
  max-width: 560px;
  margin: 0 auto;
  flex-shrink: 0;
  opacity: 0;
  transform: translateY(-10px);
  transition: opacity 200ms ease-out, transform 200ms ease-out;
  pointer-events: none;
}
.answer-section.visible {
  opacity: 1;
  transform: translateY(0);
  pointer-events: auto;
}
```

- [ ] **Step 5: Add spectator-timer slide transition CSS**

Update `.spectator-timer` with transition rules (base styles already set in Task 1):

Add to the spectator-timer rule:

```css
.spectator-timer {
  /* ...existing glassy styles from Task 1... */
  opacity: 0;
  transform: translateY(-10px);
  transition: opacity 200ms ease-out, transform 200ms ease-out;
  pointer-events: none;
}
.spectator-timer.visible {
  opacity: 1;
  transform: translateY(0);
  pointer-events: auto;
}
```

- [ ] **Step 6: Add modal entrance/exit transition CSS**

```css
.modal-backdrop {
  /* ...existing styles... */
  opacity: 0;
  transition: opacity 200ms ease-out;
}
.modal.active .modal-backdrop {
  opacity: 1;
}

.modal-dialog {
  /* ...existing styles... */
  opacity: 0;
  transform: scale(0.95);
  transition: opacity 200ms ease-out, transform 200ms ease-out;
}
.modal.active .modal-dialog {
  opacity: 1;
  transform: scale(1);
}
```

- [ ] **Step 7: Update close-button hover state for modals**

```css
.modal-header .btn-icon:hover {
  background: rgba(255, 255, 255, 0.08);
  border-color: rgba(255, 255, 255, 0.1);
}
```

- [ ] **Step 8: Commit**

```bash
git add public/style.css
git commit -m "feat(ui): animation keyframes — slide-in, scale-pulse, modal transitions"
```

---

### Task 5: JS — Animated Show/Hide, Score Highlight, Modal Transitions & Escape Key

**Files:**
- Modify: `public/client.js:1072-1106` (showAnswerUI, hideAnswerUI, showSpectatorTimer, hideSpectatorTimer)
- Modify: `public/client.js:286` (onScores / renderScores)
- Modify: `public/client.js:1144-1212` (bindEvents — modal open/close + escape key)
- Modify: `public/client.js:735-738` (game over modal show)
- Modify: `public/client.js:976-984` (saveFilter, saveSettings modal close)

- [ ] **Step 1: Add modal helper functions**

Add above the `updateBuzzBtn` function (~line 989):

```javascript
// ── Modal animation helpers ───────────────────────────────────────────────
function openModal(modal) {
  modal.classList.remove('hidden');
  // Force reflow so transition starts from initial state
  modal.offsetHeight;
  modal.classList.add('active');
}

function closeModal(modal) {
  modal.classList.remove('active');
  const dialog = modal.querySelector('.modal-dialog');
  if (!dialog) { modal.classList.add('hidden'); return; }
  dialog.addEventListener('transitionend', function handler() {
    dialog.removeEventListener('transitionend', handler);
    if (!modal.classList.contains('active')) {
      modal.classList.add('hidden');
    }
  });
}
```

- [ ] **Step 2: Rewrite showAnswerUI with slide-in transition**

```javascript
function showAnswerUI() {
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
  setTimeout(() => answerInput.focus(), 50);
}
```

- [ ] **Step 3: Rewrite hideAnswerUI with slide-out transition**

```javascript
function hideAnswerUI() {
  answerSection.classList.remove('visible');
  if (clientTimerIsAnswer) stopClientTimer();
  // After transition completes, apply display:none
  answerSection.addEventListener('transitionend', function handler() {
    answerSection.removeEventListener('transitionend', handler);
    if (!answerSection.classList.contains('visible')) {
      answerSection.classList.add('hidden');
    }
  });
}
```

- [ ] **Step 4: Rewrite showSpectatorTimer with slide-in transition**

```javascript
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
```

- [ ] **Step 5: Rewrite hideSpectatorTimer with slide-out transition**

```javascript
function hideSpectatorTimer() {
  spectatorTimer.classList.remove('visible');
  spectatorTimer.classList.remove('eoq-window');
  liveAnswerDisplay.classList.add('hidden');
  liveAnswerDisplay.textContent = '';
  if (!clientTimerIsAnswer) stopClientTimer();
  // After transition completes, apply display:none
  spectatorTimer.addEventListener('transitionend', function handler() {
    spectatorTimer.removeEventListener('transitionend', handler);
    if (!spectatorTimer.classList.contains('visible')) {
      spectatorTimer.classList.add('hidden');
    }
  });
}
```

- [ ] **Step 6: Add score-changed class toggle to onScores**

Replace `onScores`:

```javascript
function onScores(list) {
  renderScores(list);
  // Flash score-changed highlight on all player items
  document.querySelectorAll('.player-item').forEach(el => {
    el.classList.add('score-changed');
    setTimeout(() => el.classList.remove('score-changed'), 600);
  });
}
```

- [ ] **Step 7: Update all modal open calls to use openModal()**

Replace direct `.classList.remove('hidden')` calls:

In `bindEvents()`:
```javascript
// Filter modal
filterBtn.addEventListener('click', () => openModal(filterModal));
// Settings modal
settingsBtn.addEventListener('click', () => openModal(settingsModal));
```

In `onGameOver()`:
```javascript
openModal(gameOverModal);
```

- [ ] **Step 8: Update all modal close calls to use closeModal()**

In `bindEvents()`:
```javascript
// Filter modal close
closeFilterBtn.addEventListener('click', () => closeModal(filterModal));
filterModal.querySelector('.modal-backdrop').addEventListener('click', () => closeModal(filterModal));

// Settings modal close
closeSettingsBtn.addEventListener('click', () => closeModal(settingsModal));
settingsModal.querySelector('.modal-backdrop').addEventListener('click', () => closeModal(settingsModal));

// Game over modal close
continueGameBtn.addEventListener('click', () => closeModal(gameOverModal));
gameOverModal.querySelector('.modal-backdrop').addEventListener('click', () => closeModal(gameOverModal));
```

In `saveFilter()`:
```javascript
function saveFilter() {
  socket.emit('settings', { ...collectFilterValues(), ...collectSettingsValues(), _type: 'filter' });
  closeModal(filterModal);
}
```

In `saveSettings()`:
```javascript
function saveSettings() {
  socket.emit('settings', { ...collectFilterValues(), ...collectSettingsValues(), _type: 'game' });
  closeModal(settingsModal);
}
```

In `newGameBtn` handler:
```javascript
newGameBtn.addEventListener('click', () => {
  closeModal(gameOverModal);
  socket.emit('clear-stats');
  socket.emit('next');
});
```

- [ ] **Step 9: Add escape key handler**

Add inside `bindEvents()`, in the existing `document.addEventListener('keydown', ...)` handler:

```javascript
// Escape key — close topmost visible modal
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
```

- [ ] **Step 10: Commit**

```bash
git add public/client.js
git commit -m "feat(ui): animated transitions — slide-in/out, modal scale, score highlight, escape key"
```

---

### Task 6: Browser Verification & Final Commit

**Files:**
- None (verification only)

- [ ] **Step 1: Start the dev server**

```bash
node server.js
```

- [ ] **Step 2: Open browser and verify surface system**

Navigate to `http://localhost:3000`. Check:
- Body has subtle gradient background (not flat black)
- Lobby cards have glassy translucent look
- Join a room — game header, scoreboard panel, centre column, chat panel all have glassy treatment
- Modals (click filter icon, settings icon) have translucent panels with blur

- [ ] **Step 3: Verify buzz button**

- Buzz button is purple/violet with gradient
- Idle glow pulse animation cycles continuously when enabled
- Hover: glow intensifies, slight scale up
- Press: scales down to 0.92
- Disabled: no glow, no animation
- Already-buzzed: dark grey, no purple

- [ ] **Step 4: Verify animations**

- Press Next to start a question — question block slides in from top
- Press Space to buzz — answer section slides down with fade
- Submit answer — answer section slides up, answer display pulses briefly
- Score updates — player items flash purple briefly
- Open/close modals — scale + fade entrance/exit animation
- Press Escape — topmost modal closes

- [ ] **Step 5: Verify visual refinements**

- Logo has purple gradient text treatment
- Scoreboard: current player has purple left border + tint
- System entries in event log have purple left-border accent
- Chat author names are purple
- Header icon buttons have glassy hover state
- All panels, cards, modals have consistent 12px border-radius

- [ ] **Step 6: Final commit (if any fixes needed)**

```bash
git add public/style.css public/client.js
git commit -m "fix(ui): post-verification polish adjustments"
```
