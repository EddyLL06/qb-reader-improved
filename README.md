# QuizBowl Live

Real-time multiplayer quiz bowl in the browser, powered by the [QBReader](https://www.qbreader.org) question database.

## Features

- **Real-time multiplayer** — any number of players share a room, zero server setup per game
- **Live question reading** — words revealed one at a time at configurable speed
- **Buzz-in system** — first buzz locks others out; 10-second answer window with decimal countdown
- **End-of-question window** — 10-second bonus buzz window after full reveal (no neg, no power)
- **Bonuses** — optional 3-part bonus questions awarded after a correct tossup
- **Scoring** — powers (+15), tens (+10), negs (−5); per-player stats tracked live (P/TU/N, PPB)
- **Target score** — optional win condition triggers a game-over leaderboard
- **Expandable category filter** — granular category / subcategory / alternate selection (QBReader-style)
- **Live answer preview** — spectators see the answering player's keystrokes in real time
- **Configurable settings** — reading speed, year range, negs, rebuzz, powermark-only, standard sets

## Tech Stack

| Layer | Technology |
|---|---|
| Server | Node.js + Express |
| Real-time | Socket.io |
| Client | Vanilla JS / HTML / CSS — no framework, no build step |
| Questions | [QBReader REST API](https://www.qbreader.org/tools/api-docs/) |

## Prerequisites

- Node.js 18 or later
- npm

## Quick Start

```bash
git clone https://github.com/EddyLL06/qb-reader-improved.git
cd qb-reader-improved
npm install
npm start
```

Open **http://localhost:3000** in your browser. Open a second tab to test multiplayer.

Run `npm test` to check filters, question selection, API handling and session recovery.

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | HTTP listening port |
| `NODE_ENV` | _(unset)_ | Set to `production` for JSON log output |
| `LOG_LEVEL` | `info` (prod) / `debug` (dev) | Logging verbosity: `error` · `warn` · `info` · `debug` |

## Deployment (Railway)

1. Push the repo to GitHub
2. Go to [railway.app](https://railway.app) → **New Project** → **Deploy from GitHub repo**
3. Select the repository — Railway auto-detects Node.js and runs `npm start`
4. Railway sets `NODE_ENV=production` automatically, switching logs to structured JSON

No environment variables are required for basic operation.

## How to Play

1. Enter a **name** and **room name**, then click **Join Room** (the room is created if it doesn't exist)
2. Open **Filters** to change the defaults (all categories, levels 4 and 5). Expand **Topics** to narrow a category, then choose **Apply to room**.
3. Click **Next** (or press `N`) to fetch and start reading a question
4. Press **Space** (or click **BUZZ**) to interrupt reading and answer
5. Type your answer and press **Enter** or click **Submit** — you have 10 seconds
6. After the question is fully read, a **10-second end-of-question window** opens:
   - Any player who hasn't buzzed yet may attempt an answer
   - No neg penalty; no power bonus
7. If a target score is set, the first player to reach it triggers the game-over screen

## Practice and recovery

- **Random** is the default. Each question type has one shared queue. Only **Balanced** builds category queues. It shuffles the selected top-level categories each round and avoids repeating a category at the boundary when possible. Unavailable categories can sit out for 60 seconds. Filters remain in force. Switching modes discards the queues.
- A room remembers the last 10,000 presented QBReader IDs per question type, including skips. Identical text with different IDs is eligible. Prefetching, changing filters and clearing scores do not consume or reset this history. If repeated sampling finds only duplicates, **Allow repeats** clears the corresponding room history after confirmation.
- In **Filters**, select a built-in preset or choose **Save as**. Update, rename or delete personal presets in this browser. Loading edits the draft. Only **Apply to room** shares the filters. Scores and game rules are separate.
- **Appearance** in the lobby or game settings follows the system by default. Light and Dark override it. Preferences and personal presets use localStorage and do not sync across devices.
- Reload the same tab or reconnect within five minutes to recover your player, points and current question. Timers continue while you are away. **Leave** ends your session immediately. A private token lives in sessionStorage. Clearing browser storage can prevent recovery.
- Run a single server process. Sessions, rooms and question histories live in memory and expire when the room empties or the process restarts. No database or extra Railway variables are required.
- Requests to QBReader have timeouts and bounded retries for transient failures. If judging fails, the player gets a prompt to resubmit.

## Settings Reference

### Filter modal (funnel icon)

| Setting | Description |
|---|---|
| Distribution | Random or Balanced |
| Year range | 2005 through Latest by default. Latest resolves to the current year on each fetch. |
| Question options | Powermark-only tossups and standard tournament sets only, both off by default |
| Difficulties | 0 (Pop Culture) through 10 (Open) |
| Categories | Literature, History, Science, Fine Arts, Religion, Mythology, Philosophy, Social Science, Current Events, Geography, Other Academic, Pop Culture |
| Subcategories | Fine-grained selection within each category |
| Alternate subcategories | Additional sub-groupings for Literature, Science, Fine Arts, Social Science |

Select at least one category and one difficulty.

### Game Settings modal (gear icon)

| Setting | Default | Description |
|---|---|---|
| Reading Speed | 50 | 0 = slowest (~350 ms/word), 100 = fastest (~50 ms/word) |
| Target Score | 0 (off) | First player to reach this score wins the game |
| Bonuses | Off | Award a 3-part bonus after each correct tossup |
| Negs | On | Wrong buzz before end of question costs −5 points |
| Allow Rebuzz | Off | Allow the same player to buzz more than once per question |

## Logging

The server uses a structured logger (`logger.js`) with four levels:

| Level | When used |
|---|---|
| `error` | API failures, unexpected exceptions |
| `warn` | Empty fetch results, blocked actions (no categories selected) |
| `info` | Game events — tossup start, buzz, answer result, game over, join/leave |
| `debug` | Cache fills, individual socket events |

- **Local dev** — colourised, human-readable text
- **Production** (`NODE_ENV=production`) — newline-delimited JSON, compatible with Railway's log viewer and external aggregators

Override the level at any time:
```bash
LOG_LEVEL=debug npm start
```

### Log privacy and retention

Depending on the configured log level, server logs may include socket identifiers, room names, player-provided names, submitted answers, answer results, winners, and settings changes. Room names, player names, gameplay data, and submitted answers are user-provided and should be treated as potentially identifying information.

Operators should restrict log access, avoid `debug` logging in production unless actively troubleshooting, configure an appropriate retention and deletion policy with their hosting provider, and never publish raw production logs without reviewing and redacting them. The application does not persist gameplay to a database by default, but hosting platforms and external log aggregators may retain their own copies according to their configured policies.

## Project Structure

```
qb-reader-improved/
├── server.js      # Express + Socket.io entry point; socket event routing
├── game.js        # Room state, scoring and timers
├── question-pool.js # ID history, queues and category scheduling
├── api.js         # Thin QBReader REST API wrapper
├── logger.js      # Zero-dependency structured logger (colourised dev / JSON prod)
├── package.json
└── public/
    ├── index.html # Single-page app shell
    ├── client.js  # Vanilla JS client — socket event handlers, UI, client-side timer
    ├── presets.js # Built-in and personal question filters
    ├── theme.js   # System, light and dark appearance
    └── style.css  # Responsive game layout and themes
```

## Credits

Questions provided by [QBReader](https://www.qbreader.org) — an open, community-maintained quiz bowl question database.
