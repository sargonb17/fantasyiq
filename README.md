# FantasyIQ

An AI-powered companion for Yahoo Fantasy Basketball head-to-head category leagues. It analyzes your roster, evaluates trades by category impact, finds trade partners, scouts the waiver wire, simulates your weekly matchup and answers questions with an AI advisor that only uses your league's data.

Defaults are an 8-team, H2H 9-category Yahoo league that prioritizes PTS and REB, then AST and STL, and is open to trading anyone. Everything is configurable in **League Settings**, and a Yahoo import replaces the defaults with your league's real settings.

> FantasyIQ is an independent tool. It is not affiliated with Yahoo or the NBA.

## Quick start

```bash
npm install
cp .env.example .env.local   # optional: fill in only the integrations you have
npm run dev                  # http://localhost:3000
```

With no credentials at all, you can:

- **Load the sample league** (Dashboard or Data & Imports). Every player, stat and schedule in it is fictional and clearly labeled *Sample data* throughout the app.
- **Import CSV** files for rosters and stats, game logs and the NBA schedule. Templates are on the Data page.
- **Enter players manually**.

Your data is stored in this browser (localStorage). Use **Export backup** on the Data page to move it or keep it safe.

## Pages

| Page | What it does |
|---|---|
| Dashboard | Daily briefing, weekly matchup, category profile, roster, standings, recent performances, upcoming games, injuries, waiver targets and trade ideas |
| Roster Analyzer | Season / L7 / L14 / L30 / blended stats, category strengths and weaknesses, redundancy, and Protect / Core / Expendable tags |
| Matchup | Current totals, games played and remaining, projected category outcomes, categories to target or concede, and what-if moves (bench, stream, override games) |
| Trade Analyzer | 1-for-1 through 3-for-2 and custom trades. Category impact, production, games, roster balance, positions and a verdict |
| Trade Finder | Scans every team for packages that help you and, on paper, the other side. Supports untouchables |
| Waiver Scout | Free agents ranked by recent and season value, minutes trends, games and team fit, with category filters and specialist lists |
| Players | Search, profiles with actual stats kept apart from projections, trend chart, schedule and game log |
| League | Teams, rosters, category ranks and standings |
| AI Advisor | Chat grounded in your league data. *Data sent* shows exactly what the model receives |

## How the analysis works

- **Values** are z-scores against a pool of rotation players. FG% and FT% are volume-weighted (makes minus league rate × attempts) and turnovers count negatively. Your priority categories get more weight (primary ×1.5, secondary ×1.25).
- **Team strength** is projected weekly production (per-game × about 3.5 games × availability) for each category. A normal approximation then gives the win odds against every other team. The headline number is **expected categories won per week** against the league.
- **Trades** are judged by the change in expected category wins, not by total points. Open roster spots are filled with replacement-level free agents, and players below replacement are treated as streamable, so 2-for-1 deals are fair.
- **Projections** (matchup, next 7 days) are always labeled as estimates and kept separate from actual stats.

## Integrations

All credentials stay on the server in environment variables. Nothing is exposed to the browser.

### AI advisor (Anthropic)

Set `ANTHROPIC_API_KEY`. The advisor uses `claude-opus-5-5` by default (override with `FANTASYIQ_AI_MODEL`) and streams responses. Each request carries a compact JSON snapshot of your app data. The system prompt tells the model to use only that data, never invent stats, injuries or projections, say when data is missing, label estimates, and never claim to know other managers' preferences. Without a key, the dashboard shows a deterministic summary instead.

### Yahoo Fantasy Sports

1. Create an app at <https://developer.yahoo.com/apps/> with **Fantasy Sports: Read** permission.
2. Register an HTTPS redirect URI ending in `/api/yahoo/callback`. For local development, use a tunnel such as ngrok, because Yahoo requires HTTPS.
3. Set `YAHOO_CLIENT_ID`, `YAHOO_CLIENT_SECRET`, `YAHOO_REDIRECT_URI` and `SESSION_SECRET` (32+ random characters).
4. On **Data & Imports**, connect, pick your league and import.

The import pulls league settings (categories and roster slots), teams and rosters, standings, the current scoreboard, the top available players, and season / last-week / last-month stats. OAuth tokens are encrypted (AES-256-GCM) into an httpOnly cookie. It uses only the official, authenticated API, with no scraping.

### NBA stats (balldontlie.io)

Set `BALLDONTLIE_API_KEY`. The free tier covers the schedule. Game logs (and so L7/L14/L30 windows) and injuries need the ALL-STAR tier or higher. Data provided by [balldontlie.io](https://www.balldontlie.io). Sync from **Data & Imports**.

## Development

```bash
npm run lint     # ESLint
npm test         # Vitest unit tests (analytics, CSV, Yahoo/balldontlie parsers)
npm run build    # production build
# End-to-end smoke test against a running server (needs a Chrome/Chromium binary):
BASE_URL=http://localhost:3000 CHROME_PATH=/path/to/chrome npm run smoke
```

### Architecture

```
src/
  app/                 Next.js App Router pages and API route handlers
    api/ai/            Advisor status + streaming chat (Anthropic SDK)
    api/yahoo/         OAuth login/callback/logout, leagues, import
    api/stats/         balldontlie schedule, player resolve, game logs, injuries
  components/          UI kit, layout shell, player tables, charts, data panels
  lib/
    domain/            Types, defaults (9-cat, roster slots), sample league generator
    analytics/         Pure TS engine: valuation, H2H odds, roster, trade, finder,
                       waivers, matchup, positions, schedule
    store/             Zustand store persisted to localStorage, hooks
    import/            CSV parsing and merge
    ai/                Context builder, server prompt/rules, client streaming
    integrations/      Yahoo client and parsers, balldontlie adapter, session crypto
tests/                 Vitest suites
scripts/smoke.mjs      Playwright end-to-end smoke test
```

The analytics engine is framework-free and fully unit tested, so it can move to a server or worker later. Storage is local-first. A PostgreSQL or Supabase sync layer can be added behind the store without changing the pages.

### Known limits

- The Yahoo and balldontlie integrations follow their documented response formats and are covered by fixture tests, but they haven't been run against live accounts yet.
- The balldontlie injuries endpoint path (`/player_injuries`) should be confirmed against your plan's docs.
- Data is per browser until a database sync layer is added.
