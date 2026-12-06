# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**Luxury Intelligence** (`luxury-intel.com`) — a Next.js 16 / React 19 weekly digest site for luxury, e-commerce, and retail-tech news. It ingests RSS feeds and web pages, classifies articles with source + keyword rules (a hint), triages and ranks them with OpenAI (selection funnel v2), builds JSON digest files, renders them as a PWA with Tailwind CSS v4, and distributes content via email (Resend) and a podcast (OpenAI `gpt-realtime-2.1-mini`; ElevenLabs only if `PODCAST_TTS_PROVIDER=elevenlabs`). Subscribers and payments are managed through a Neon Postgres DB (Drizzle ORM) and Stripe.

## Documentation rules

The repo is the only memory shared between agents and sessions. **Read
[`docs/README.md`](docs/README.md) once**: it says where each kind of knowledge
belongs and maps every doc with its status. The short version:

- Update docs **in the same commit** as the code change they describe (new
  script, env var, route, pipeline step, workflow → this file).
- Dated state and numbers go in `docs/<area>-status.md`, never here. Reasons go
  in `docs/<area>-decisions.md`. Deploy/CI facts go in `docs/operations.md`.
- Use absolute dates. Replace stale text, don't append to it. Mark backlog items
  `[DONE]`/`[DROPPED]` with the PR number or merge commit hash (branch hashes change on rebase).
- A fact about the code or infra must never live only in an agent's private
  memory. If you find one there, move it into the repo.
- No new diagnostic `.md` files at the repo root. Finished reports go to `docs/archive/`.
- Before committing, ask: would the next agent hit what I just hit? If yes, write it down.
- **Enforced:** a `commit-msg` hook and CI run `npm run docs:check`. If your
  commit touches an area with a home doc and not the doc, it is rejected unless
  the message has a `Docs-Skip: <reason>` trailer. Never use `--no-verify`.
  Details: `docs/README.md` §6.

## Parallel work rules (multiple agents run on this repo at once)

1. Isolation
   - Work only in your own git worktree on a branch named `agent/<short-task>`.
     Never work directly on `main`.
   - Before starting: `git fetch && git rebase origin/main`.
   - A new worktree has no `node_modules` or `.env.local`: run `npm ci` in it.
     Never junction `node_modules` in from the main checkout
     (`git worktree remove --force` deletes through the junction).
   - Don't commit someone else's uncommitted files you find in the main checkout.

2. Scope
   - Touch only the files/directories named in your task. If you need to change
     something outside that scope, stop and ask. Do not "fix it while you're there".
   - If your task doesn't name the paths you own, state the files/directories you
     intend to change and wait for confirmation before editing anything.
   - Exception: the doc updates the docs check requires for your change
     (see Documentation rules) are in scope.
   - Shared hot files. Do not edit these unless the task explicitly says so;
     if you need a change there, list it in the PR description instead:
     - Dependencies: `package.json`, `package-lock.json`, `video-short/package.json`, `video-short/package-lock.json`
     - Build/deploy config: `vercel.json`, `scripts/vercel-ignore-build.sh`, `next.config.ts`, `middleware.ts`, `tsconfig.json`, `tsconfig.seo.json`, `eslint.config.mjs`, `postcss.config.mjs`, `.gitignore`, `.gitattributes`
     - Env and site URL: `.env*`, `lib/env.ts`, `lib/utils/siteUrl.ts`
     - DB: `lib/db/schema.ts`, `drizzle/`, `drizzle.config.ts`
     - Global UI: `app/globals.css`, `app/layout.tsx`, `lib/i18n/messages.ts`, `public/manifest.webmanifest`
     - CI and cron: `.github/workflows/`, `.githooks/`, `scripts/checkDocs.mjs`
     - Pipeline orchestration and sources: `pipeline/runWeeklyPipeline.ts`, `scripts/runWeeklyPipeline.ts`, `ingestion/sources.ts`, `ingestion/runIngestion.ts`, `scripts/mergeIngestBuffer.ts`
     - Feeds and crawl surface: `app/podcast/feed.xml/route.ts`, `lib/seo/urlInventory.ts`, `app/sitemap.ts`, `app/robots.ts`
     - SEO agent guardrails: `seo/authority.ts`, `seo/repair/policy.ts`
     - Pipeline output that CI commits to `main`: everything under `data/` that CI writes (`data/articles.json`, `data/digests/`, `data/weeks/`, `data/markets/`, `data/seo/`, `data/cache/`, the other `data/*.json` stats files), plus `public/podcast/`, `public/weekly-images/`, `public/video/shorts/`. Source of truth: the `git add` lines in `.github/workflows/`.

3. Deployment
   - Never run `vercel --prod`, never push to `main`, never merge your own PR.
   - Push your branch and use the Vercel preview URL to verify.
     Every branch push builds a preview, and each deployment stores a full copy of
     `public/` media against a 10 GB account limit (`docs/operations.md` § Storage),
     so push when the work is ready for review, not after every commit.

4. Before opening a PR
   - `git fetch && git rebase origin/main` again, then run build + tests/lint
     (the exact commands are in `.claude/agents/reviewer.md`; `npm run lint` already
     fails on `main`, so lint only the files you changed).
   - If the rebase conflicts: keep the intent of both sides, rebuild, re-test.
     If you can't tell what the other change intended, stop and report. Don't guess.
   - Run the `reviewer` subagent on the diff and fix what it flags.
   - Force-push only your own branch, and only with `--force-with-lease`.

5. PR hygiene
   - One concern per PR, small diffs. In the description, state which files you
     touched and whether any shared hot file needs changing.

## Delegation

Subagent definitions live in `.claude/agents/`.

- Broad codebase searches ("where is X defined/used", "what touches Y") → `explorer` subagent.
- Before opening a PR → `reviewer` subagent on the diff.
- Do not delegate code edits to Haiku. Implement in the main session.
- Don't spawn subagents for small lookups you can do with one or two Grep/Read calls.

## Commands

```bash
# Development
npm run dev          # Next.js dev server (PWA disabled in dev)
npm run build        # Production build (next build --webpack, required for next-pwa)
npm run lint         # ESLint

# Tests
npm test             # node:test runner on __tests__/**/*.test.ts

# Weekly content pipeline (run in order or all-at-once)
npm run digest:preflight          # Check env vars before running
npm run digest:weekly             # Full pipeline: ingest → discover → classify → build digest → podcast → cover → email
  # Options: --week=YYYY-Www --skipRss --skipPodcast --skipCover --skipEmail --forceRebuild

# Individual pipeline steps
npm run ingest        # RSS + page ingestion
npm run discover      # Discovery (find new candidate articles)
npm run cover         # Regenerate cover image
npm run digest:mock / cover:mock     # Build a fake digest / cover without API calls
npm run selection:snapshot / selection:diff   # Compare article selection before/after a ranking change
npm run print-yield / validate:feeds / pool:health / debug:discovery-dates   # Source and discovery diagnostics
npm run competitor:analyze   # Legacy Competitor Watch, unused since 2026-10-04
npm run podcast       # Build weekly podcast audio
npm run media:compress # Shrink public/ MP3s + cover PNGs (re-runnable; see docs/operations.md § Storage)
npm run email:weekly  # Send weekly email digest (NOT idempotent: re-running double-sends)
npm run markets:build # /markets pages data (also pipeline step 9)
npm run social:build  # Week's LinkedIn + X posts -> data/weeks/<week>/social.json (writes, never posts)
npm run social:publish # Send today's posts to Buffer (--dry-run, --draft, --date=YYYY-MM-DD, --week=)
npm run analytics:insights # Weekly agent for the /analytics 'Historical insights' tiles (--dry-run, --print-pack, --seed <file>; writes analytics_insights, never commits)

# DB migrations (Drizzle)
npx drizzle-kit generate   # Generate migration from schema changes
npx drizzle-kit migrate    # Apply migrations

# Weekly 60s short (separate package, see video-short/README.md; $2/week cap)
npx tsx video-short/src/run.ts --week=YYYY-Www [--formats=vertical]
npx tsx video-short/src/upload.ts --week=YYYY-Www   # YouTube upload + data/weeks/<week>/video.json (--sync, --private, --force)
npx tsx video-short/explainer/run.ts   # one-off ~2 min "how it works" explainer (same README)

# Older video pipeline (scripts/ + video/)
npm run video:plan && npm run video:render && npm run video:wait && npm run video:captions && npm run video:final && npm run video:compose
```

## Architecture

### Data Flow

```
RSS/web sources → ingestion/ → data/articles.json
                                    ↓
                  discovery/ (OpenAI ranking/filtering)
                                    ↓
                  classification/ (topic tagging)
                                    ↓
                  digest/ → data/digests/YYYY-Www.json
                                    ↓
              email/  podcast/  cover  markets/  social/  app/ (Next.js pages)
```

Orchestrated by `pipeline/runWeeklyPipeline.ts` (entry: `scripts/runWeeklyPipeline.ts`).
Module-level detail, artifacts and caches: `docs/pipeline.md`.

Digest timestamps (`startISO`, `endISO`, `builtAtISO`) are stored in UTC for a
Copenhagen Mon–Sun week. Format them only through `lib/utils/formatDate.ts`
(`digestDate()` parses in `Europe/Copenhagen`). A bare `DateTime.fromISO()`
runs in the server's zone (UTC on Vercel) and prints the Sunday before the week.
Covered by `__tests__/digest.displayFacts.test.ts`.

### Key Directories

| Path | Purpose |
|------|---------|
| `app/` | Next.js App Router pages and API routes |
| `app/(en)/analytics/` | Private `/analytics` dashboard (`sections/`, shared `ui.tsx`) and `/analytics/replay`, the password-gated proxy that feeds the session-replay player (see Privacy, visit counter and /analytics) |
| `app/api/` | API routes: `api/subscribe`, `api/stripe` (webhook), `api/push`, `api/build-digest`, `api/unsubscribe`, `api/og`, `api/hit` (visit counter), `api/ratings` (digest star ratings), `api/search` (article search over `data/articles.json`), `api/resend` (bounce/complaint webhook) |
| `app/(en)/health/` | `/health`: latest digest's per-topic counts, a quick manual sanity page |
| `app/(en)/` | Route group for every English page (own root layout, `lang="en"`); `app/[es|da]/` are the Spanish and Danish roots |
| `app/(en)/digest/[slug]/` | Digest page, prerendered per issue via `generateStaticParams` (slug = `month-yyyy-week-n`) |
| `pipeline/` | `runWeeklyPipeline.ts` orchestrates all weekly steps; `checks/` = content-quality gates. `competitorAnalyze.ts` is unused since 2026-10-04 (delete after a few weeks) |
| `ingestion/` | RSS (`fetchRss.ts`) and page (`fetchPages.ts`) scrapers |
| `discovery/` | Article candidate scoring/discovery logic |
| `classification/` | Rule-based topic classification, no LLM: source overrides, then keywords; no match = dropped (since 2026-09-16) |
| `digest/` | Digest builder — ranks, selects, and writes JSON |
| `email/` | Resend email rendering + delivery |
| `podcast/` | Podcast script + TTS (OpenAI `gpt-realtime-2.1-mini` over the Realtime API via `lib/llm/speech.ts`, `gpt-4o-mini-tts` fallback until 2027-01-06; ElevenLabs opt-in); feed at `/podcast/feed.xml` |
| `markets/` | Engine for `/markets/luxury` + `/markets/jewellery` |
| `social/` | Weekly LinkedIn page + X posts: written from the digest (`build.ts`), checked with no human review (`checks.ts`), sent through Buffer (`buffer.ts`, the only file that knows Buffer). See `docs/distribution.md` |
| `seo/` | SEO audit / monitor / repair / recovery system (see below) |
| `video/` | Older FFmpeg-based video clip composer |
| `video-short/` | Weekly 60s short; its own package, isolated from the root build |
| `scoring/` | Article relevance scoring utilities |
| `selection/` | Selection funnel v2 (top 7 per category): hard filters, story clusters, LLM triage, shortlist, full text, quality judge, editor pick. Design: `docs/superpowers/specs/2026-11-10-selection-funnel-design.md` |
| `config/` | Static config (`jewelleryCompanies.ts`) |
| `drizzle/` | Generated SQL migrations + snapshots (`npx drizzle-kit generate`); don't hand-edit |
| `assets/` | Source audio for the podcast (see `assets/audio/README.md`) |
| `tools/` | Bundled FFmpeg notes (`tools/ffmpeg/README.md`) |
| `__tests__/` | `node:test` suites (see Testing) |
| `docs/` | All docs; start at `docs/README.md` |
| `lib/` | Shared utilities: `db/`, `llm/`, `i18n/`, `stripe/`, `analytics/`, `seo/`, `markets/`, `utils/`, `env.ts` |
| `data/` | Runtime JSON store: `articles.json`, `digests/`, `weeks/`, `markets/`, `seo/`, caches |
| `scripts/` | Entry points and maintenance scripts (run with `tsx`) |
| `hooks/` | React hooks (`useCountUp`, `useReveal`), not git hooks |
| `.claude/` | `agents/`: Claude Code subagents (`explorer`, `reviewer`; see Delegation) |
| `.githooks/` | Git hooks (`commit-msg` runs the docs check). Enabled by `npm install` |
| `.github/workflows/` | Weekly digest (build → Short render + YouTube upload → subscriber email + social plan), weekday social publish, daily RSS ingestion (cache buffer, never commits), SEO weekly + daily monitor, subscriber sweep, weekly analytics insights (Sundays 09:00 UTC; see `docs/operations.md`) |

### Database

Neon Postgres via Drizzle ORM. Schema at `lib/db/schema.ts`, six tables (`analytics_insights`: tiles of the /analytics Historical insights section, written only by `analytics:insights`, see `lib/analytics/insights/`):
`subscribers` (`plan_type` enum `none | free | supporter_monthly | patron_monthly`, plus Stripe fields),
`page_hits` (cookieless visit counter), `analytics_salts` (daily salt for the visitor hash, deleted after a day) and `visit_history` (daily visit totals imported once from Amplitude for the days before the counter, via `scripts/backfillVisitHistory.ts` / the `backfill-visit-history` workflow) and `article_clicks` (anonymous per-day, per-article click counts from `/api/click`, plus imported Amplitude history). Run `loadEnv()` from `lib/env.ts` before accessing `DATABASE_URL` in scripts (handles Windows UTF-16 `.env.local` encoding).

### Routing & i18n

- Default locale: English at `/`
- Spanish at `/es/`, Danish at `/da/`: the locale pages are copies of the English pages (`app/es/*`, `app/da/*`), not thin wrappers, and have drifted (no Short, Spotlight or rating; an older feedback page). A fix to an English page does not reach them; merging them is Stage 6 of `IMPROVEMENTS.md` Area 5. Since 2026-09-18 they are `noindex`, out of the sitemap, with no hreflang (roadmap F2.3). robots.txt is untouched on purpose.
- `lib/i18n/messages.ts` holds all UI string dictionaries
- **No middleware.ts and no app/layout.tsx** (since 2026-11-09, Vercel Fluid CPU budget; see `docs/operations.md` § Rendering). Public pages are prerendered. Each language has its own root layout (`app/(en)/layout.tsx`, `app/es/layout.tsx`, `app/da/layout.tsx`) that passes a literal `lang` to `app/components/RootShell.tsx`. English routes live in the `app/(en)/` route group (URLs unchanged). Don't call `headers()`, `cookies()` or read `searchParams` in a layout or public page: it makes the page render per request again. `/index.html` → `/` is in `next.config.ts` redirects, trailing-slash 308 is Next's default, www → apex is a Vercel domain redirect, gclid/fbclid are no longer stripped (canonical tags have no query string). `/analytics` stays `force-dynamic`
- `/week/YYYY-Www` → `/digest/slug` permanent redirects built at compile time in `next.config.ts`

### Environment Variables

Scripts must call `loadEnv()` from `lib/env.ts` at startup. Key variables:

| Variable | Used for |
|----------|---------|
| `DATABASE_URL` | Neon Postgres |
| `OPENAI_API_KEY` | Story selection, summaries, themes, The Week in Context (`editorialTake`), cover, podcast script + voice. Many `*_MODEL` vars override per-step models; defaults and reasons in `docs/pipeline-decisions.md` |
| `TAVILY_API_KEY` | Web discovery |
| `ANTHROPIC_API_KEY` | SEO repair agent (CI), video-short, `analytics:insights` |
| `INSIGHTS_MODEL` | Optional: model for `analytics:insights` (default `claude-opus-5-5`); GitHub repo variable |
| `NEXT_PUBLIC_SITE_URL` | Site URL (`localhost` in dev, so don't use it for anything that acts on production) |
| `NEXT_PUBLIC_AMPLITUDE_API_KEY`, `AMPLITUDE_SECRET_KEY` | Analytics. The public key starts the browser SDK; the secret key is server-side REST access (SEO weekly Visitors section, the `/analytics` Amplitude sections and `analytics:insights`) and is set in Vercel and GitHub |
| `AMPLITUDE_ORG` | Optional, Vercel: the org's URL name in Amplitude (the word after `/analytics/` in its URL). Enables the "Open in Amplitude" replay links on `/analytics`; unset = no link is shown |
| `RESEND_WEBHOOK_SECRET` | Resend bounce/complaint webhook |
| `SEO_AGENT_AUTHORITY` | SEO agent level (see below) |
| `RESEND_API_KEY` | Transactional + digest emails |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Payments |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web push |
| `PUSH_ADMIN_SECRET` | Push notification admin endpoint |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Vercel KV (push subscription storage) |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID` | Podcast TTS, only when `PODCAST_TTS_PROVIDER=elevenlabs` (the local `.env.local` value is a key ID, not a key) |
| `UNSUBSCRIBE_SECRET` | Email unsubscribe token signing |
| `STRIPE_PRICE_SUPPORTER_MONTHLY`, `STRIPE_PRICE_PATRON_MONTHLY` | Stripe price IDs for the paid tiers |
| `ANALYTICS_PASSWORD` | Gate for the private `/analytics` dashboard |
| `INDEXNOW_KEY` | IndexNow pings after publishing |
| `NEXT_PUBLIC_FEEDBACK_FORM_ACTION` | Form endpoint for `/feedback` |
| `BUFFER_API_KEY` | Buffer API: posts to the LinkedIn page and X (`social/buffer.ts`). GitHub secret + `.env.local`. Keys expire after 30 days |
| `BUFFER_KEY_EXPIRES` | GitHub repo variable, `YYYY-MM-DD`: when the Buffer key expires. `social:publish` emails the owner 7, 3 and 1 days before. Update it with every new key |
| `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REFRESH_TOKEN` | Upload of the weekly Short to @luxury-intel (OAuth "uploader" Desktop client in GCP project `wired-height-456014-u8`). Token from `npx tsx scripts/youtubeAuth.ts`, which also sets the GitHub secrets. See `video-short/README.md` |

Optional tuning knobs (model overrides, selection limits, debug flags) are listed in `docs/operations.md`.

### PWA

`next-pwa` wraps the Next.js config. Disabled in `development`. PWA uses webpack (not Turbopack) for `next-pwa` compatibility. `public/sw.js` and `workbox-*.js` are gitignored build output. Media is kept out of the precache.

Web push: the backend (`app/api/push/`, `public/push-sw.js`, Vercel KV) still exists, but the subscribe UI was removed on 2026-09-18 (roadmap F2.4). `app/components/EnableNotificationsButton.tsx` is not rendered anywhere.

### Deploy & CI

Push to `main` = production deploy on Vercel. Agents never push to `main`: the
owner merges PRs (see Parallel work rules); only the CI workflows commit to it.
**Read `docs/operations.md`
before touching build config, workflows, or re-running a week.** The traps:
the git→Vercel trigger sometimes drops a push (the owner retriggers it),
never `vercel deploy` from the working tree, functions max 250 MB, and the
weekly email is not idempotent (re-run with `send_email=false`).

### SEO system

An automated SEO audit / monitor / repair system lives in `seo/` and `lib/seo/`.
**Read `docs/seo-system.md` before touching anything SEO-related** — it covers
the architecture, the authority model, and a list of mistakes already made once.

```bash
npm run seo:audit       # static + live checks → data/seo/report-{week}.md
npm run seo:monitor     # is anything broken? (runs daily in CI)
npm run seo:indexing    # what Google reports per page + sitemap health
npm run seo:optimize    # best-practice opportunities
npm run seo:repair      # agent fixes a defect, six gates verify it
npm run seo:recover     # detect an outage, roll production back
npm run seo:weekly      # full Sunday pass; always emails a summary (--no-email locally)
npm run typecheck:seo   # tsc over the SEO system — root tsc skips scripts/
```

Email: the weekly summary sends **every** Sunday; the daily monitor emails
**only** when a problem appears or clears. Both use `seo/shared/email.ts` —
don't call Resend directly (it resolves with `{ error }` instead of throwing).

Four rules that are easy to break by accident:

- **Never use `getSiteUrl()` for anything that acts on production.** It resolves
  `NEXT_PUBLIC_SITE_URL`, which is `localhost:3000` in dev. The monitor and
  recovery use a hardcoded `CANONICAL_URL` and refuse local URLs — same pattern
  as `lib/email/transactional.ts`.
- **`lib/seo/urlInventory.ts` is the single source of indexable URLs.**
  `app/sitemap.ts` is a thin wrapper over it. Edit the inventory, not the sitemap.
- **When you change what a page emits, change the check that asserts it.** This
  has silently broken twice — see the "Things that will bite you" section of
  `docs/seo-system.md`.
- **Agent authority is `SEO_AGENT_AUTHORITY`** (`observe`/`propose`/`recover`/
  `autonomy`). Guardrails in `seo/authority.ts` are separate, hold at every
  level, and throw if weakened. Don't route around them.

Structured data is built in `lib/seo/jsonLd.ts` as one `@id`-anchored entity
graph — don't re-declare `Organization` or `Person` in a page.

SEO docs, by purpose:

| Doc | For |
|---|---|
| `docs/seo-system.md` | architecture — read first |
| `docs/seo-status.md` | **resuming work**: baseline numbers (13 Sep 2026), what is live vs. only built, open decisions, a decision guide |
| `docs/seo-decisions.md` | why each design choice was made and what was rejected — check before undoing something odd |
| `docs/seo-backlog.md` | unscheduled ideas and the remaining work to make repair/recovery act unattended |

When resuming SEO work, start with the checklist in `docs/seo-status.md`. As of
2026-10-04 detection, email, **rollback** and **repair** can all act in CI.
Repair opens pull requests for review, never merges. Neither has been
triggered by a real incident yet, and repair hasn't had an end-to-end
rehearsal. The weekly pass records search traffic. After any rollback, Vercel
stops deploying pushes until someone undoes it — see `docs/seo-system.md`.

### Markets pages

`/markets/luxury` and `/markets/jewellery` replaced Competitor Watch on
2026-10-04 (old URLs redirect). Data is built by `markets/` into
`data/markets/{market}.json`, weekly by `.github/workflows/weekly-markets.yml`
as the last job of the weekly run (after the digest, the Short and the email).
`npm run markets:build` runs it locally. Pipeline step 9 still exists for local
`digest:weekly` runs; CI skips it with `--skipMarkets`.
Design and the reasons behind it: `docs/superpowers/specs/2026-10-04-markets-pages-design.md`.
Brand patterns and their known false positives live in `markets/brands.ts`,
pinned by `__tests__/markets.brands.test.ts`. Move classifications are cached
in `data/markets/classified.json`; bump `PROMPT_VERSION` to redo them.
Since v2 (2026-10-09) the pages lead with signals counted from the whole
article stream (`markets/signals.ts`: share-of-articles themes, explicit
thresholds, panels from `categoryHint` in `ingestion/sources.ts`) and
coverage vs share price (`markets/attention.ts`).
Since 2026-11-09 the Signals section (`app/(en)/markets/_components/ThemeTable.tsx`)
lists every theme and names the closest call when nothing qualifies.

### Planning docs

What to work on next comes from the owner's roadmap `luxury-intel-roadmap-2026-09.md`
(repo root, **untracked on purpose**, so it may not exist in your clone). Other
backlogs: `IMPROVEMENTS.md` (product ideas + engineering plan, including the staged design-review plan in Area 5) and `docs/seo-backlog.md`. Product truth for design work (users, success metric, "fully automated, no human review") is in `PRODUCT.md`.
See `docs/README.md` §4 for how they relate. Outside channels (Spotify, Apple Podcasts, LinkedIn, X) and their account links: `docs/distribution.md`.

### Privacy, visit counter and /analytics

- Amplitude (analytics + session replay) starts **only after consent**
  (`app/components/AmplitudeInit.tsx`, `lib/analytics/consent.ts`). Don't add
  anything that loads a third-party tracker or writes browser storage before
  `getAnalyticsConsent()` is true. Privacy notice: `/about#privacy`. Terms: `/terms`
  (2026-10-12; both carry the YouTube sections the YouTube API audit requires, so
  keep them if you edit either).
- Outbound article clicks are counted without cookies too: `countArticleClick` (`lib/analytics/beacon.ts`) →
  `/api/click` → `article_clicks` (day + article only, nothing about the reader).
- Every visit is counted without cookies by `VisitCounter` → `/api/hit` →
  `page_hits` (`lib/analytics/visits.ts`). No IPs stored; the visitor hash
  uses a daily salt that is deleted after a day.
- `/analytics` is a private dashboard behind `ANALYTICS_PASSWORD` (Vercel env):
  visitors (counter + `visit_history`), Google search (live, needs the three
  `GSC_*` vars in Vercel) and subscribers. Article clicks are still recorded but
  not shown (removed 2026-10-09, too little data). Keep it out of the
  sitemap/menus; it is disallowed in robots. Since 2026-10-17 it also reads
  Amplitude (`lib/analytics/amplitude.ts`), for visitors who accepted cookies
  only, from `CONSENT_START` (2026-10-06):
  - returning readers, engagement and session replays come from the Session
    Replay list plus per-person user activity, so they reach back 30 days at most;
  - social posts and tagged links come from the landing URL (`[Amplitude] Page
    Location` on `page_view`);
  - web vitals come from `autocapture.webVitals` in `AmplitudeInit.tsx`;
  - "Historical insights" tiles live in `analytics_insights` and are kept by the
    weekly agent (`analytics:insights`). They carry traffic facts, so they must
    never be committed.
  - `/analytics/replay` (`app/(en)/analytics/replay/route.ts`) is a password-gated
    proxy: it fetches a replay's files from Amplitude for the in-page player and
    stores nothing.
  Design and data findings: `docs/superpowers/specs/2026-10-16-analytics-amplitude-design.md`.
- **Never attribute visits with the `utm_*` / `acq_*` event properties.**
  `lib/analytics/attribution.ts` keeps the last UTM a visitor ever clicked in
  `localStorage`, with no expiry, and stamps it on every later event, so old
  campaigns follow people who came direct. Use the landing URL. Known bug,
  unfixed; the owner decides (spec §1).

### Testing

Node.js built-in `node:test`. `npm test` runs `__tests__/**/*.test.ts` —
the pipeline smoke test plus the SEO suite (`seo.*.test.ts`, ~100 tests,
including a `tsc` run over the SEO scripts that the root tsconfig excludes).
Run a single file: `node --test --import tsx __tests__/pipeline.smoke.test.ts`.

The SEO safety tests (`seo.repairPolicy.test.ts`, `seo.authority.test.ts`) are
the most important in the repo — they assert that an autonomous agent cannot
reach credentials, payments, the database, CI, or its own policy file. Treat a
failure there as a stop-everything signal, not a flaky test.
