# QuizBowl Live — UI Refresh Design Spec

**Date:** 2026-04-14
**Approach:** Glassy Depth + Subtle Polish animations
**Scope:** CSS overhaul + minor JS class-toggle additions. No HTML structural changes. No new dependencies.

---

## 1. Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Primary problem | App feels static/lifeless | State changes happen instantly with no visual feedback |
| Buzz button color | Purple/violet (replaces red) | Unique identity; doesn't clash with success/error semantics |
| Animation philosophy | Subtle polish | Responsive micro-interactions, no theatrics. No fade on word-by-word reading |
| Surface treatment | Glassmorphism (translucent panels, backdrop blur, gradient bg) | Premium game feel; panels float with depth |
| Scope | Animation + visual refresh | Keep dark theme, 3-column layout, all existing HTML structure |

---

## 2. Surface System

### 2.1 Body Background

Replace flat `#08080f` with a subtle angled gradient:

```css
background: linear-gradient(160deg, #08080f 0%, #0d0d20 50%, #100818 100%);
```

This gives translucent panels something to float above.

### 2.2 Panel Treatment

All panels (scoreboard, centre column, chat, question blocks, bonus blocks, answer section, spectator timer) switch from opaque backgrounds + hard borders to:

```css
background: rgba(255, 255, 255, 0.03);
backdrop-filter: blur(12px);
-webkit-backdrop-filter: blur(12px);
border: 1px solid rgba(255, 255, 255, 0.06);
```

Specific elements affected:
- `.panel` (scoreboard, chat)
- `.centre-col`
- `.question-block`
- `.bonus-block`
- `.answer-section`
- `.spectator-timer`
- Modal dialogs (`.modal-dialog`)

### 2.3 Buzz Button

Replace all red buzz variables and styles:

```css
/* Old */
--buzz-red: #ef4444;
--buzz-glow: rgba(239, 68, 68, .25);
background: linear-gradient(145deg, #dc2626, #b91c1c);
border: 2px solid var(--buzz-red);

/* New */
--buzz-purple: #a855f7;
--buzz-glow: rgba(139, 92, 246, .35);
background: linear-gradient(145deg, #7c3aed, #6d28d9);
border: 2px solid var(--buzz-purple);
box-shadow: 0 0 24px rgba(139, 92, 246, .35), 0 4px 20px rgba(0, 0, 0, .4);
```

Already-buzzed state updated to match (greyed-out dark, no purple glow).

### 2.4 Logo

Gradient text treatment:

```css
background: linear-gradient(135deg, #a78bfa, #7c3aed);
-webkit-background-clip: text;
-webkit-text-fill-color: transparent;
background-clip: text;
```

### 2.5 Accent Color

Primary accent stays indigo `#6366f1`. The purple buzz (`#7c3aed` / `#a855f7`) is a dedicated, separate color — not the primary.

---

## 3. Animation Catalog

All animations are CSS-only (keyframes + transitions). No JS animation libraries.

### 3.1 Always Active

| Element | Animation | Details |
|---|---|---|
| Buzz button (enabled) | Idle glow pulse | `box-shadow` keyframe, 2s infinite ease-in-out. Stops when `disabled`. |

### 3.2 On Interaction

| Trigger | Element | Animation | Details |
|---|---|---|---|
| `:active` | All buttons | Press scale | `transform: scale(0.95)`, spring back |
| `:active` | Buzz button | Press scale | `transform: scale(0.92)` (bigger feel) |
| `:hover` | Buzz button | Glow intensify | Box-shadow increases, `scale(1.04)` |
| `:hover` | Icon buttons (filter, settings) | Glassy highlight | Translucent bg + border appears |

### 3.3 Game State Transitions

| Trigger | Element | Animation | Details |
|---|---|---|---|
| Player buzzes | `.answer-section` | Slide down + fade in | CSS class toggle: `opacity: 0 → 1`, `translateY(-10px) → 0`, ~200ms ease-out. Use `.visible` class instead of `.hidden` to drive transition. |
| Answer resolved | `.answer-section` | Slide up + fade out | Reverse: `opacity → 0`, `translateY → -10px`, ~150ms. After transition ends, apply `display: none`. |
| EOQ / someone buzzes | `.spectator-timer` | Slide down + fade in | Same class-toggle pattern as answer section |
| Timer dismissed | `.spectator-timer` | Slide up + fade out | Reverse |
| New tossup | `.question-block` | Slide in from top | `translateY(-8px) → 0`, `opacity: 0 → 1`, ~250ms |
| Bonus starts | `.bonus-block` | Slide in from top | Same as question block |
| Answer appended | `.answer-display` | Scale pulse | `1.0 → 1.02 → 1.0`, 300ms |

### 3.4 Score Changes

When a player's score changes, toggle a `.score-changed` class on their `.player-item`:

```css
.player-item.score-changed {
  background: rgba(139, 92, 246, 0.12);
  transition: background 600ms ease-out;
}
```

JS: add class on `onScores()`, remove after 600ms timeout.

### 3.5 Modals

| Trigger | Element | Animation | Details |
|---|---|---|---|
| Modal opens | `.modal-backdrop` | Fade in | `opacity: 0 → 1`, 200ms |
| Modal opens | `.modal-dialog` | Scale + fade in | `scale(0.95) → 1`, `opacity: 0 → 1`, ~200ms ease-out |
| Modal closes | Both | Reverse | ~150ms |
| Escape key | All modals | Close | New behavior — close the topmost visible modal |

### 3.6 Not Animated

- **Word-by-word reading** — words appear instantly (no fade, no slide per word). The reading cadence itself is the animation.

---

## 4. Visual Refinements

### 4.1 Spacing & Radius

- Standardize `border-radius: 12px` on all panels, cards, question blocks, bonus blocks, modals
- Centre column padding: `24px → 28px`
- Consistent `12px` radius on chips, category buttons, and input fields

### 4.2 Scoreboard

- Current player (`.player-item.highlight`) gets:
  - `3px` solid left border: `rgba(139, 92, 246, 0.4)`
  - Translucent purple background tint: `rgba(139, 92, 246, 0.08)`
- Stats line font-size slightly increased for readability

### 4.3 Modals

- Backdrop: `rgba(0, 0, 0, 0.7)` with `backdrop-filter: blur(12px)` (up from `0.5` / `4px`)
- Dialog: same glassy panel treatment (translucent bg, subtle border glow)
- Close button (X): hover highlight state

### 4.4 Event Log Entries

- System entries (`.system-entry`): subtle left-border accent in muted purple (`3px solid rgba(139, 92, 246, 0.25)`)
- Result entries: keep existing green/red coloring

### 4.5 Chat Panel

- Author name uses purple accent color (`#a78bfa`)
- Slightly more line spacing between messages

### 4.6 Header Icon Buttons

- Hover state: translucent background + subtle border (matching glassy treatment)

---

## 5. Implementation Constraints

- **CSS-only animations** — no animation libraries (GSAP, Framer Motion, etc.)
- **No HTML structure changes** — all changes are in `style.css` and minor JS class toggles in `client.js`
- **No new dependencies** — zero additions to `package.json`
- **Preserve all existing functionality** — this is a visual-only pass; game logic, socket events, timer system unchanged
- **Browser support** — `backdrop-filter` has broad support (Chrome 76+, Firefox 103+, Safari 9+). No polyfill needed.
- **Performance** — `backdrop-filter: blur()` is GPU-accelerated. Limit to panel-level elements (not individual list items) to avoid compositing overhead.

---

## 6. Files Modified

| File | Changes |
|---|---|
| `public/style.css` | Surface system, animations, visual refinements (bulk of the work) |
| `public/client.js` | Score-changed class toggle, modal escape key handler, animation class management for slide-in/out |

---

## 7. Out of Scope

- Layout/structural changes (3-column grid stays as-is)
- Responsive/mobile improvements (separate effort)
- New features or game logic changes
- Loading skeletons, toast notifications, error handling UI
- Light mode / theme switching
