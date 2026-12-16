# Portfolio Analyzer — instructions for Claude

Read `docs/SPEC.md` for the big picture before starting work. See `AGENTS.md` too:
this Next.js version differs from older ones — check `node_modules/next/dist/docs/` before writing Next code.

## What this is
A web app that analyzes an investment portfolio (dark, dense, Bloomberg-style terminal look). Each visitor's portfolio is
saved in their OWN browser (no logins, no server database), so the app can be shared as a link; the server only holds the API keys.
It is both a real tool for Daniel and a portfolio showpiece, so quality and visuals matter more than feature count.

## Working with Daniel
- Daniel is a finance graduate and cannot read code. Explain in plain English and easy to understand language, keep steps small, say exactly how to run and check things.
- Do NOT add features he hasn't listed. Leave clean room for future tabs, build nothing for them.
- Build in checkpoints: finish, run the app, fix errors, `git commit`, explain how to view it, then STOP for feedback.
- Push to origin/main only when Daniel says so, and tag each pushed version (v0.x). Never push on your own.

## Stack
Next.js (App Router) + TypeScript · Tailwind CSS v4 + shadcn/ui (base-ui) · Recharts · browser `localStorage` for data ·
SheetJS `xlsx` (Excel) · Anthropic SDK (screenshot/PDF import, optional review) · Vitest · npm.

## Commands
- `npm install` — installs packages
- `npm run dev` — run at http://localhost:3000
- `npm test` — unit tests · `npm run typecheck` · `npm run lint` · `npm run build`

## Folder map
- `src/app/` — routes (Home `/`, Dashboard `/dashboard`, Holdings `/holdings`, Risk Analysis `/risk`, Income `/income`, Portfolio Health `/health`, Ask AI `/ask`) and layout shell
- Home page: `src/components/views/home-view.tsx` (intro and two options only: "Choose a demo portfolio" -> `/demos` (`demos-view.tsx`, the three cards in `components/home/demo-card.tsx`, with the replace warning) and "Upload your own portfolio" -> `/upload` (`upload-view.tsx`: CSV or Excel / Screenshot / PDF, then the Import preview opens with that file via `ImportFlowDialog`'s `initial`; `OPEN_PATHS` in `portfolio-gate.tsx` lists the pages open to a first-time visitor); the demos are `src/config/demo-portfolios.ts` (names, what each shows) + `demo-data.ts` (holdings and fund weights, captured once from market data; plain data) and become a saved portfolio through `demoDoc` in `ledger.ts` / `startDemoPortfolio` in `browser.ts`. A first-time visitor has NO portfolio until they choose (`chosen` on the store state); `src/components/providers/portfolio-gate.tsx` sends inner pages to `/` until then
- `src/components/layout/` top bar with horizontal tabs · `shared/` Panel, Num, PageHeader · `ui/` shadcn primitives
- `src/lib/portfolio/` — ALL portfolio math as pure, tested functions (value, cost, gain/loss, weights; `exposure.ts` = `lookThroughExposure`, the ONE function for sector/country exposure of stocks and funds); `ledger.ts` = every rule for changing a saved portfolio (add/edit/remove/import/prices/fund library); `document.ts` = reading the saved portfolio and the backup file safely
- `src/lib/market/` — market data: `fmp.ts` is SERVER ONLY (reads the key); `profile.ts` (parse + sector), `breakdown.ts` (parse a fund's sector/country weights from FMP), `refresh-plan.ts` (incl. which funds are due for a weekly lookup) are pure and tested
- `src/lib/storage/` — the browser store (`portfolio-store.ts`, saves to localStorage, works with `useSyncExternalStore`), the screens' change functions (`browser.ts`, BROWSER ONLY), price refresh and ticker lookup logic
- `src/components/providers/` — `usePortfolio()` hook (null until the browser data is read) and `StorageGuard` (tab sync, notices); `src/components/views/` — Dashboard/Holdings/Risk screens
- `src/lib/holdings/` — validation (zod) shared by the form, the import and the backup
- `src/lib/import/` — CSV/Excel parsing, flexible column matching, row cleanup + warnings; `enrich.ts` = what the import preview fills in when the file left it blank, plus every holding's latest market price (replaces the file's price) (sector/country from market data, then Claude via `src/lib/ai/sector.ts`; maturity/type via the fund library + Claude), before anything is saved
- `src/lib/ai/` — Claude calls: `claude.ts` is SERVER ONLY (reads the API key); `to-rows.ts` feeds AI output into the same importer; `client.ts` is the browser-side fetch helper
- `src/app/api/import/` — route handlers `extract` (screenshot/PDF) and `review` (double-check)
- `src/config/countries.ts` — ISO country codes, numeric ids (for the map) and names; `src/lib/map/` — `world.ts` turns the Natural Earth 110m data (`world-atlas`, lazy-loaded) into SVG paths with d3-geo, `shade.ts` is the amber scale; `src/lib/portfolio/country-exposure.ts` (the map card's numbers, plus the holdings behind each country for the click-to-open window `components/dashboard/country-holdings-dialog.tsx`) and `country-label.ts` (what the Country column shows); `src/components/dashboard/country-exposure-card.tsx` is the map card
- **Ask AI tab** (`/ask`, `components/views/ask-view.tsx` + `components/ask/`): the browser builds a snapshot with `buildPortfolioSnapshot` in `src/lib/ai/snapshot.ts` (only calls the shared functions) and sends it with the last few messages to `src/app/api/chat/route.ts` (server only: key, rules in `CHAT_SYSTEM` in `prompts.ts`, rate limit `rate-limit.ts`, limits and model `CHAT_MODEL` / `CHAT_LIMITS` in `src/config/ai.ts`). **Rule: any new analytic added to the app (a new card, score, exposure, income or risk figure) must also be added to the AI snapshot and its test (`snapshot.test.ts`), so the assistant can talk about it.** Web search in the chat is capped by `CHAT_LIMITS.webSearchMaxUses` / `webQuestionsPerHour` and `WEB_COST_CAP_USD` (check `CHAT_PRICES` when changing `CHAT_MODEL`); stream markers are in `stream-mark.ts`.
- `src/config/ai.ts` — the Claude model and upload limits (change the model here)
- `src/config/subtypes.ts` — allowed Maturity (Fixed Income) / Type (Alternatives) values; `src/config/fund-library.ts` — the starting fund library (verified bond figures); `src/lib/funds/` — pure library logic (`splitKnown`, `resolveSubtypes`: the visitor's browser library first, then Claude, then save in the browser); `src/lib/ai/classify.ts` looks unknown funds up with Claude + web search (route `src/app/api/holdings/classify`)
- `src/components/holdings/` — tables, add/edit/remove dialogs, cash card, import dialog, backup dialog
- `src/lib/format.ts` — the only place numbers are formatted (currency, percent, dates)
- `src/config/` — nav items and editable settings (price refresh interval and sector name map in `market.ts`, built-in fallback S&P 500 sector weights + as-of date (`sp500-sectors.ts`; the live benchmark is SPY's weights, `lib/market/benchmark.ts` + `api/benchmark` + `components/providers/use-benchmark.ts`, refreshed weekly), risk scores (by sector, bond duration band, alternative type, cash), duration bands and labels in `risk.ts`)
- **Portfolio Health tab** (`/health`, `components/views/health-view.tsx` + `components/health/`): four scored metrics (Diversification, Equity Beta, Income Dependence, Expense Ratio) plus the overall score, and a rule-based summary. ALL its numbers live in `src/config/health.ts` (anchors, weights, thresholds, coverage minimums) and ALL its math is pure, tested functions in `src/lib/health/` (`scoring.ts` interpolation/weighted average, one file per metric, `overall.ts` = `healthReport`, the ONE function the tab and the Ask AI snapshot both use; `settings.ts` = the visitor's own thresholds). Rules: a score is 0-100 by straight-line interpolation between anchor points; status colours come only from the score (tokens `--status-*`); missing data is never 0 or 100 (the metric is left out, weights re-normalised, coverage shown); funds are not penalised for being funds; no AI in any score. The visitor's edits ("Edit thresholds") and looked-up data (`betas`, `expenseRatios`, `expenseOverrides`, `healthSettings`) are optional fields of the saved portfolio. Beta and expense ratios come from FMP on the weekly price refresh (`EXPENSE_REFRESH_DAYS` in `market.ts`).
- `src/components/risk/` — Risk Analysis cards (Risk Profile meter, sector weights vs the S&P 500, over/underweight summary, Fixed Income Duration, Duration Contributors); score math is `portfolioRisk` in `src/lib/portfolio/risk.ts` (built on `lookThroughExposure`; holdings with missing data are left out and listed), duration type and `topContributors` (the Duration Contributors table) are in `duration.ts` (bands in `src/config/risk.ts`); `src/lib/funds/duration.ts` = which duration each bond fund has and which still need a Claude lookup, `src/lib/funds/gaps.ts` (what is missing) + `src/lib/storage/data-fill.ts` + `components/shared/data-auto-fill.tsx` quietly ask Claude for a stock's missing sector (`sectorTries`), an equity ETF's sector weights the market data lacks (`source: "claude"` on its breakdown, route `api/holdings/breakdown`) and a bond fund's duration (`durations`), each tried again only after a week

## Conventions
- Data lives in the visitor's browser: UI → `src/lib/storage/browser.ts` → pure rules in `src/lib/portfolio/ledger.ts` → browser store. The server has NO database and stores nothing about anyone's portfolio; server actions/routes are stateless (they receive tickers or files, call the market data / Claude API with the server's keys, and return answers).
- **Exposure rule (look-through):** ANY feature that shows exposure (sector, country, bond duration, and future ones) MUST use `lookThroughExposure` in `src/lib/portfolio/exposure.ts`, so it covers stocks, ETFs, bond funds and alternatives, never equities only. Do not write a second place that sums sectors or countries. A fund's value is split by its saved weights (`etfBreakdowns`: FMP's sector and country weights, saved in the visitor's browser per ticker, refreshed about weekly); what the weights don't cover is "Unclassified". Each view has its own scope (today: sectors count Equities only; countries count Equities + Fixed Income + Alternatives (sectors: Equities only)); change the scope through the function's options, not by filtering elsewhere. If FMP hits a limit or a plan restriction, keep the saved weights and show a quiet note. If you improve how FMP's sector or country names are translated (`FMP_SECTOR_MAP`, `countryByName`), add 1 to `BREAKDOWN_MAPPING_VERSION` in `src/config/market.ts` so saved copies made with the old translation are looked up again.
- **Country column:** individual stocks show their headquarters country (from market data, stored hidden on the holding); equity ETFs/funds show "Diversified" (`countryLabel` in `src/lib/portfolio/country-label.ts`). Daniel's rule for when ETFs get country data: they still say "Diversified" unless the fund obviously tracks ONE country (e.g. EWZ shows Brazil), in which case the country is stored and shown.
- **Saving never drops unknown fields:** `portfolio-store.ts` carries over any saved top-level field this version does not know, so an older open tab cannot wipe fields a newer version saved (it cannot protect tabs still running code from before this rule).
- **Never break saved portfolios.** The app is live and every visitor's portfolio is stored in their browser in a versioned format
  (`DOC_VERSION` in `src/lib/portfolio/ledger.ts`, read by `parseStoredDoc` in `document.ts`; the backup file has its own version in
  the same file). If a change alters what is saved (renamed, removed or newly required fields, a different shape), STOP and tell Daniel
  first, then: add an upgrade step that converts the old saved data to the new shape (and the same for old backup files), bump the
  version, and add tests that load a real sample of the OLD format. Adding an optional field with a default (like `noLivePrice`) is
  safe. Today an unreadable or unknown-version document is replaced by an empty portfolio (the unreadable copy is kept under
  `portfolio-analyzer:v1:unreadable`), which for a real visitor means losing their portfolio from view; treat that as a bug, not a plan.
- Pushing to `main` deploys the live site automatically (Vercel). Run tests, typecheck, lint and build before Daniel is asked to push.
- Keep files small. Math lives only in `src/lib/portfolio`, with tests beside it (`*.test.ts`).
- Design tokens live in `src/app/globals.css` — change colours there only. Amber = accent.
  Green/red ONLY for gains/losses (`text-gain` / `text-loss`, or `<Num tone="auto">`).
- Numbers: use `<Num>` / `.num` (monospace, tabular, right-aligned) and `format.ts`.
- Charts use `--chart-1..9` (no green/red) and always have hover tooltips.
- Prices come from Financial Modeling Prep (`src/lib/market/`, refreshed every 2 minutes while the app is open and via the Holdings Refresh button; the interval is `PRICE_REFRESH_MINUTES` in `src/config/market.ts`). A ticker with no price keeps its manual price and is flagged quietly. Fund weights (`BREAKDOWN_REFRESH_DAYS`, `BREAKDOWN_MAX_PER_REFRESH` in the same file) cost 2 calls per equity ETF and 1 per bond fund or alternative, once a week per fund. No daily change figures. Daniel's plan is FMP Starter (300 calls a minute); the free plan (about 250 a day) cannot sustain this interval, so raise `PRICE_REFRESH_MINUTES` if the plan is ever downgraded.
- Market data: `FINANCIAL_MODELING_API_KEY` stays server-side too (only `src/lib/market/fmp.ts` reads it; never `NEXT_PUBLIC_`, never logged or returned).
- AI: `ANTHROPIC_API_KEY` stays server-side (never `NEXT_PUBLIC_`, never in the browser). Claude output goes through the
  same importer checks and preview as CSV/Excel; the user always confirms before anything is saved.
- Secrets go in `.env.local` (git-ignored); keep `.env.example` current.
