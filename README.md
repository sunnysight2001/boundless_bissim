# BOUNDLESS v2 – Grow Your Town

A visual sales simulation for first-line managers, for the Cacao Nation BOUNDLESS workshop (21–23 December 2026).
Teams of 5–6 each run one town for four quarters. Each quarter they make five decisions: a target, the customers to
focus on, the product mix, 100 Cocoa Coins across six activities, and one big idea. News, rival copying, rule changes
and wear-out keep the market moving. Every town shares one hidden blueprint, and teams are scored against their town's par.

**Bold moves pay.** A bigger target earns a bigger Cocoa Coin budget (up to +14% → 100 coins, +15% → 115, +20% → 130,
+25% → 145, +30% or more → 160), but a missed target costs target points. **The 2X challenge:** end Q4 selling twice what
the town sold before the game. Bold, well-played teams get there; a cautious plan reaches about 1.3–1.65X.

## Run it

```
npm install
npm start                    # http://localhost:3000 – players at /, facilitator at /admin.html
node scripts/demo.js 2       # rehearsal on :3100 with 4 teams and quarters 1–2 already played (admin password: demo-admin)
npm test                     # bot calibration (fairness, sandbagging, overreach) + full end-to-end game
npm run test:rooms           # two rooms on one server, restart, reset, backup and restore
```

## Settings (Render → Environment)

| Variable | What it does |
|---|---|
| `ADMIN_PASSWORD` | Facilitator password. If missing, one is generated and printed in the log. |
| `DATA_DIR` | Where the games and audio clips are saved, e.g. `/var/data` on a Render disk. |
| `DATABASE_URL` | Optional Postgres connection string (for example a free Neon database). When set, every room and voice clip is saved there instead, so nothing is lost on a host whose disk is wiped. |
| `ANTHROPIC_API_KEY` | Claude: judges big ideas and writes report narration. Without it, template text is used. |
| `SARVAM_API_KEY` | Sarvam voice for reports and films. Without it, reports play with captions only. |

Keys can also be typed into the console's Settings tab. Never paste them into chat or commit them.

## Run it without paying for hosting

Every room, player, decision, report, film and voice clip must survive restarts. Three ways to do that for free:

1. **Laptop in the room.** Run `npm start` on the facilitator's laptop and let players join over the venue Wi-Fi or a phone
   hotspot at `http://<laptop-ip>:3000`. Everything is saved in `data/`. Nothing to pay; the laptop must stay awake.
2. **Render free plan + free Neon Postgres.** Render's free web service sleeps after 15 minutes without visitors (about a
   minute to wake) and wipes its disk on every restart, deploy or sleep, so files alone are not safe there. Create a free
   Neon database, copy its connection string, and add it in Render → Environment as `DATABASE_URL` (type it there, never in
   chat). Also set `ADMIN_PASSWORD` there. All rooms and voice clips are then kept in Neon (free plan: 1 GB per project
   when checked in Dec 2026, plenty for several workshops). Open the site a few minutes before the session so it is awake.
3. **Any host plus backups.** In Settings → *Backup & restore*, download a backup after each session. It holds every room
   (not your API keys) and can be restored on any server.

The first start against an empty database copies any games already in `DATA_DIR` into it.

## Two or more rooms on one server

Use the room menu at the top of the facilitator console. **+ Room** creates a new, empty room; each room has its own players,
passkeys, quarters, reports, films and race, and the rooms move at their own pace. Passkeys are unique across the server,
so a player's passkey takes them straight to their room. Each facilitator picks their room in their own browser. Settings →
*Rooms* renames or deletes a room (only rooms that have not started can be deleted); *Reset this room* clears only the room
you are in. A new room copies the Claude and Sarvam settings of the room you were in.

## How a quarter runs (facilitator)

1. **Start quarter** (optionally with a timer). Teams read the news and decide; any member locks.
   Play the **Regional Manager**: challenge a locked team to a bigger target (per team, or "+5 points" for everyone).
   Accepting unlocks their plan with the bigger budget; pushing back needs a one-line reason you can read in the console.
2. **Q2–Q4: open the mid-quarter pulse.** Teams see a flash news card and their month-1 pace, and may move up to 20 coins or swap one customer.
3. **Resolve.** The engine calculates every number; Claude writes each team's five-scene script and the room's patterns.
   Check or override big-idea judgements, edit any script.
4. **Publish.** Sarvam makes the voice clips; teams press *Play my quarter* (a 7-scene video plus a chart-led report card
   with what went right, what to fix and tips). Play the whole-room report and **the race** (leaderboard, score by
   quarter, Road to 2X) on the main screen. Tick *Show to teams* to give teams the race on their Leaderboard tab.
5. After Q4: **Year & films** – draft, edit, voice and publish each team's year-in-review film and Leader Profile,
   play the whole-room film, and record any film to a video file (Chrome/Edge: share this tab with tab audio).

## Code map

- `src/config.js` – towns, customers, products, activities, news cards, rivals
- `src/engine.js` – deterministic engine, par, scoring, profile dimensions
- `src/ai.js` / `src/voice.js` – Claude and Sarvam (both optional)
- `src/reports.js` – report facts and template scripts
- `server.js` – APIs; `public/` – player, console, report player, profile
- `legacy/` – the v1 brand-management simulation, kept for reference
