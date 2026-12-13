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
   - Or, instead of a disk: `DATABASE_URL` pointing at a Postgres database (see below)
   - Optional: `ANTHROPIC_API_KEY` and/or `GEMINI_API_KEY`. You can also enter keys in the console under Settings.
5. Open the service URL. Players use `/`, facilitators use `/admin`.

A running game lives in `DATA_DIR/rooms/<ROOM>.json` (one file per room).

## Run it without paying for hosting

All three options keep every record. Pick one.

**Option 1. Laptop in the training room (no internet needed, nothing to pay).**
Run `npm start` on the facilitator laptop. Find the laptop's Wi-Fi address (`ipconfig` on Windows, look for IPv4 Address, for example `192.168.1.23`). Players on the same Wi-Fi open `http://192.168.1.23:3000`. Allow Node through the Windows firewall when asked. Every record stays in the `data` folder on the laptop. Some hotel and office Wi-Fi networks block devices from reaching each other; if phones can't open the address, use a phone hotspot or a small travel router instead. Keep the laptop plugged in and stop it from sleeping during the session.

**Option 2. Render free tier plus a free Postgres database (players can join from anywhere).**
Render's free web services have no persistent disk: files are lost on every restart, redeploy and spin-down, and the service spins down after 15 minutes without traffic (about one minute to wake up). So keep the game state in a database instead:
1. Create a free Postgres database (Neon works well; Render's own free Postgres expires after 30 days, so avoid it for this).
2. Copy its connection string, for example `postgresql://user:pass@host/dbname?sslmode=require`.
3. On the Render service, set `DATABASE_URL` to that string, plus `ADMIN_PASSWORD`. No disk is needed.
4. Deploy. The console's Settings tab then says records are saved in the database.
The app creates its one table (`boundless_state`) by itself. Every change is written within a fraction of a second, and pending writes are saved when Render stops the service. Players' pages refresh every 5 seconds, so the service stays awake while a session is running. Open the site a couple of minutes before the session starts so the first player doesn't wait for it to wake.

**Option 3. Any host plus backups.**
Settings & export has **Download full backup** (every room, team, decision, report and rating; API keys left out) and **Restore from a backup**. Even on a host that wipes its disk, downloading a backup after each round means nothing is lost.

## Two or more rooms on one server

One server can run several rooms at the same time. Each room is a separate game: its own passkeys, round control, timer, event schedule, reports, ratings, leaderboard and exports. Scores never mix.

1. In the facilitator console, click **+ New room** in the top bar and give it a name (for example "Room B – Hall 2"). AI settings are copied from the room you were in.
2. Pick the room you are running from the **Room** menu in the top bar. Every tab then shows that room only.
3. Generate passkeys inside each room. Passkeys are unique across the whole server, so players simply enter their passkey and land in the right room. Their top bar shows the room name.
4. Two facilitators can run two rooms at once from two laptops with the same admin password; each laptop remembers its own room.
5. Reset, CSV export and audit export work on the current room only. **Download full backup** covers all rooms.

Data from the earlier single-game version (`DATA_DIR/game.json`) is imported automatically as a room called "Main room" on first start; the old file is left in place.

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
node test/rooms.js   # two rooms side by side, restart, backup and restore
# with Postgres: DATABASE_URL=postgresql://... node test/rooms.js
```
