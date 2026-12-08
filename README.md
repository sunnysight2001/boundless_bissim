# BOUNDLESS – The Chocolate Brand Challenge

A browser-based, multi-team business simulation for the BOUNDLESS programme. Teams run **Cacao Nation** in their own territory against fictional competitors across five connected rounds. A facilitator controls the rounds and releases reports, which they write themselves or have AI draft.

## Run it locally

Needs Node.js 20 or later.

```
npm install
npm start
```

- Players: `http://localhost:3000`
- Facilitator console: `http://localhost:3000/admin`

The admin password comes from the `ADMIN_PASSWORD` environment variable. If that variable isn't set, a password is generated on first start, printed to the console and saved in `data/admin-password.txt`.

## Put it on the internet (for the workshop)

Any Node host with a **persistent disk** will do. Render.com is one example:

1. Push this folder to a private GitHub repository.
2. On Render, create a **Web Service** from that repository. Use build command `npm install` and start command `npm start`.
3. Add a **Disk** (1 GB is plenty) mounted at `/var/data`.
4. Set these environment variables:
   - `ADMIN_PASSWORD`: a strong password for facilitators
   - `DATA_DIR=/var/data`: where the game state is kept
   - Optional: `ANTHROPIC_API_KEY` and/or `GEMINI_API_KEY`. You can also enter keys in the console under Settings.
5. Open the service URL. Players use `/`, facilitators use `/admin`.

Avoid free tiers that sleep or wipe the disk. A running game lives in `DATA_DIR/game.json`.

## Running a session (facilitator)

1. **Teams & passkeys**: generate passkeys (2 by default, more on demand), name the teams and check territories A–F. Print the passkey cards or share them.
2. Each member opens the site and enters the **team passkey plus their own name**. Every action is recorded under passkey and name.
3. **Game control**: check the event schedule, then click **Open round**. This reveals the event to every team, and you can set a timer.
4. Each member submits their own proposal. The team compares them under **Team decision**, and any member locks one. Only the facilitator can unlock.
5. **Close decisions**, then **Resolve**. If a team didn't lock, its latest valid proposal is used. If it has no valid proposal at all, its status-quo plan is used.
6. **Reports & ratings**: each team gets a template draft automatically. You can edit it or draft it with Claude or Gemini. You can also rate BOUNDLESS Leadership (1–5 on six dimensions) and add a note, then **Publish**. A team sees its report only after you publish it.
7. Repeat for rounds 2–5. **Leaderboard** shows Business Performance (normalised to each team's own baseline) and Leadership as separate awards.
8. **Settings & export**: AI provider and keys, whether players see the leaderboard, CSV/JSON export and reset.

## Design notes

- The engine (`src/engine.js`) is deterministic. The same inputs always give the same outputs. Every coefficient lives in `src/config.js`.
- AI writes the narrative only (`src/ai.js`, `src/reports.js`). It is given the recorded numbers and told not to invent or change any.
- Competitors respond only after they observe visible results, with an archetype-based lag, and are limited by their response budgets.
- Territory F (Digital-First Frontier) was added so that six teams can play.
- One-off costs (innovation, research, creative refresh, capacity) scale with territory size, so a small territory isn't priced out.
- Each round equals roughly half a year of the stated annual category growth (`COEF.growthPerRound`).

## Tests

```
npm test             # engine acceptance tests (design doc section 17.2)
node test/e2e.js     # full API run: 2 teams, several members, 5 rounds
```
