# Prithvi FC architecture

A reference for how the club website at `prithvifc.ca` is built: what runs where, how a request is handled, where data lives, and where to start when something needs to change. Every path, table and route named here exists in the repo.

The Cloudflare setup (why Cloudflare, Access, D1, R2, the deploy pipeline and secrets) is explained in depth in [`docs/cloudflare.md`](cloudflare.md). This page summarises those parts and links to the relevant section. Feature behaviour as players see it is described in [`README.md`](../README.md). Rules for staying on Cloudflare's free tier are in [`AGENTS.md`](../AGENTS.md).

## 1. Overview

The site has two parts:

1. **A public club homepage** at `/`: the outdoor league squad, the indoor Winter league and its three teams, time off the pitch, a thank-you to the club's sponsor, and a way in for players. It reads no club data.
2. **The member app** at `/winterleague`: matchdays, live scoring, voting, the league table, stats, team pages (squad, stats, board, chat, formations), player profiles and club administration.

Three kinds of people use it:

| Who | What they can do |
|---|---|
| Public visitor | Read the homepage. Member paths ask them to sign in. |
| Member (a player with a claimed invitation) | See club records, vote, edit their own profile, use their own team's board, chat and formations, turn on notifications. |
| Admin (up to 10, plus the owner) | Everything a member can, plus manage rosters, teams, matchdays, results, voting, media and fair-play voters. The owner alone grants admin rights, resets voting and starts a league. |

Stack:

| Layer | Technology |
|---|---|
| UI | Next.js 16 app router, React 19, Tailwind CSS 4, shadcn/ui components |
| Build | vinext (Next.js on Vite) with `@cloudflare/vite-plugin` |
| Runtime | One Cloudflare Worker, `hrsc-prithvi` |
| Database | Cloudflare D1 (SQLite); schema and migrations with Drizzle, queries as SQL |
| Media storage | Cloudflare R2 bucket `hrsc-prithvi-media`, only through `lib/r2-budget.ts` |
| Sign-in | Cloudflare Access (Zero Trust Free), one-time PIN by email |
| Notifications | Web Push with VAPID, implemented with WebCrypto in `lib/web-push.ts` |
| CI and deploy | GitHub Actions, `.github/workflows/deploy.yml` |

## 2. System diagram

```mermaid
flowchart LR
  browser([Browser or installed phone app])
  subgraph cf["Cloudflare"]
    edge["prithvifc.ca<br/>custom domain"]
    access["Access<br/>club-members group, emailed PIN<br/>adds Cf-Access-Jwt-Assertion"]
    worker["Worker hrsc-prithvi<br/>worker/index.ts + vinext<br/>verifies JWT in app/auth.ts"]
    cron["Cron Trigger<br/>17 9 * * * (daily)"]
    d1[("D1 hrsc-prithvi")]
    budget["lib/r2-budget.ts<br/>charges ledger in D1 first"]
    r2[("R2 hrsc-prithvi-media")]
  end
  push["Browser push services<br/>Google, Apple, Mozilla, Microsoft"]
  cfapi["Cloudflare API<br/>Access groups"]
  gha["GitHub Actions<br/>deploy.yml"]

  browser --> edge
  edge -->|"/, static files, manifest"| worker
  edge -->|"/winterleague, /join, /api"| access
  access --> worker
  worker --> d1
  worker --> budget
  budget -.->|"r2_usage, r2_objects"| d1
  budget --> r2
  worker -->|"chat notifications"| push
  worker -->|"Access sync on invite"| cfapi
  cron --> worker
  gha -->|"migrations apply, wrangler deploy"| d1
  gha -->|"wrangler deploy"| worker
```

Public pages never pass through Access. Member paths reach the Worker only with an Access token, and the Worker verifies that token itself. The request flow is covered in more depth in [cloudflare.md, section 2](cloudflare.md#2-how-a-request-flows-now).

## 3. Code layout

| Folder or file | Key files | What it is for |
|---|---|---|
| `app/` | `page.tsx`, `home-page.tsx`, `home.css` | Public homepage at `/`. `page.tsx` also forwards old `/?view=...` and invitation links to `/winterleague`. |
| | `winterleague/page.tsx` | Server page for the member app: reads the signed-in user and renders `ClubApp`. |
| | `club-app.tsx` | The whole member app, one client component: every page, form and admin control. Calls the `/api/*` routes. |
| | `auth.ts` | `getUser()`: verifies the Access JWT and returns the user. |
| | `join/route.ts` | `GET /join?invite=...`: stores a valid invitation in a cookie and redirects to sign-in. |
| | `api/*/route.ts` | JSON and media API (section 4). |
| | `phone-app.tsx`, `phone-app.css` | Install guidance for the home-screen app. |
| | `formation-image.ts` | Draws a formation as a PNG in the browser for Share image. |
| | `layout.tsx`, `globals.css`, `editorial.css`, `motion.css` | Root layout, manifest and icon metadata, styles. |
| `lib/` | `club.ts` | Domain types (`Club`, `Player`, `Day`, `Round`, `League`, ...) and all league calculations: table, stats, scoring, awards, leagues, loans. Shared by server and browser. |
| | `server-club.ts` | Reads and saves the club document (`readClub`, `saveClub`), `role()`, `ClubError`, `check()`, token helpers. |
| | `r2-budget.ts` | The only module that touches R2: `putObject`, `getObject`, `deleteObject`, `cleanupStorage`. |
| | `access-sync.ts` | Adds and removes invited emails in the Access club-members group. |
| | `server-invitations.ts` | Invitation cookie and token lookup. |
| | `server-board.ts`, `server-chat.ts`, `server-formations.ts` | Team board, chat and formation queries, and who may open them. |
| | `server-push.ts`, `web-push.ts` | Who gets a chat notification, and Web Push encryption and VAPID signing. |
| | `server-forms.ts`, `server-images.ts` | Size-capped body readers; image validation by file signature. |
| | `photo-compression.ts` | In-browser photo shrinking and cropping before upload; `PHOTO_LIMIT_BYTES`. |
| | `formation.ts` | Formation model and pitch geometry, shared by server, browser and tests. |
| | `routes.ts` | The member app's address (`view`, `day`, `tab`, `team`, `player`) and old-link mapping. |
| | `links.ts` | Finds links and YouTube ids in chat and board text. |
| | `utils.ts` | `cn()` class-name helper for the UI components. |
| `components/ui/` | shadcn/ui components | Generated UI building blocks (dialog, select, table, sidebar, ...). `components.json` configures them. |
| `hooks/` | `use-mobile.ts` | Mobile breakpoint hook used by `components/ui/sidebar.tsx`. |
| `worker/` | `index.ts` | Worker entry: `fetch` goes to vinext; `scheduled` runs the daily jobs (section 7.13). |
| `db/` | `schema.ts`, `index.ts` | Drizzle schema for every D1 table, used to generate migrations. `getDb()` returns a Drizzle client, but the handlers query the `DB` binding with SQL through `db()` in `lib/server-club.ts`. |
| `drizzle/` | `0000_...sql` to `0016_...sql`, `meta/` | D1 migrations, applied in order by Wrangler. |
| `build/` | `access-dev-plugin.ts` | Vite plugin that stands in for Access in `pnpm dev`. |
| `public/` | `sw.js`, `manifest.webmanifest`, `offline.html`, `icons/`, `photos/`, `fonts/` | Static files: service worker, install manifest, offline page, club photos, fonts. |
| `tests/` | four `.mjs` files | Integration and unit tests (section 10). |
| `vendor/` | `shadcn-tailwind-4.13.0.css` | Vendored shadcn Tailwind styles, imported by `app/globals.css`. |
| `docs/` | `cloudflare.md`, `cloudflare.html`, `design/` | Cloudflare explainer (two copies kept in step), design docs. |
| Root | `wrangler.jsonc`, `vite.config.ts`, `next.config.ts`, `drizzle.config.ts`, `cloudflare-env.d.ts`, `package.json` | Worker config, build config, migration config, typed Worker env, scripts. |

## 4. Request lifecycle

### 4.1 Routes

| Path | Protected by Access | Handler |
|---|---|---|
| `/` | No | `app/page.tsx` renders `app/home-page.tsx` (static content) |
| `/winterleague` | Yes | `app/winterleague/page.tsx` renders `app/club-app.tsx` |
| `/join` | Yes | `app/join/route.ts` |
| `/api/club` | Yes | `app/api/club/route.ts`: `GET` club data, `POST` every club action |
| `/api/photo` | Yes | `app/api/photo/route.ts`: upload, view, delete player and team photos |
| `/api/video` | Yes | `app/api/video/route.ts`: upload, stream (byte ranges), delete clips |
| `/api/board`, `/api/board/image` | Yes | Team board posts and their photos |
| `/api/chat`, `/api/chat/image` | Yes | Team and admin chat, and chat photos |
| `/api/formation` | Yes | Team formations |
| `/api/push` | Yes | Notification subscription |
| Static files in `public/` | No | Served as assets |

### 4.2 Public page

A request for `/` goes straight to the Worker, which renders the homepage. `app/page.tsx` checks for old query parameters (`view`, `day`, `tab`, `team`, `player`, `invite`, `invite_error`) and redirects those to `/winterleague` with the same parameters. The homepage has no `fetch` calls and receives no club data, which is why it always shows the default team names.

### 4.3 Member page

1. Cloudflare Access sees `/winterleague`, checks the visitor's Access session, and if needed asks for an emailed PIN. Only emails in the club-members group can sign in.
2. Access forwards the request with a signed JWT in `Cf-Access-Jwt-Assertion`.
3. `app/winterleague/page.tsx` calls `getUser()` and passes only the display name to `ClubApp`.
4. `ClubApp` runs in the browser and loads data from `GET /api/club`, then the other API routes as pages need them. The current page is kept in the URL through `lib/routes.ts`.

### 4.4 API route

Write handlers (every `POST` and `DELETE`) and read handlers (every `GET`) check different things. The order also differs by route, so the tables list each handler. In both, R2 is reached only through `lib/r2-budget.ts`, and only after every check listed for that handler has passed.

Terms used in the tables:

1. **Origin**: a request whose `Origin` header is not the site's own gets 403. `POST /api/club` also accepts a request with no `Origin` header; the other writes require it.
2. **Identity**: `getUser()` from `app/auth.ts`. No user means 401.
3. **Viewer**: `boardViewer()` in `lib/server-board.ts` runs identity, loads the club with `readClub()`, and requires the owner or an active player (403).
4. **Body limit**: `readForm()` or `readJson()` in `lib/server-forms.ts` check `Content-Length` and count bytes while streaming, so an understated header cannot get past them (413). Handlers marked "header" check only `Content-Length`, then parse with `req.json()` or `req.formData()`.
5. **Role**: `role(club, user.userId)` decides what the user may do (section 5).

Write handlers:

| Handler | Checks, in order |
|---|---|
| `POST /api/club` | Origin, header under 100 KB, identity, body parse, club, role and zod per action |
| `POST /api/photo` | Origin, identity, header under 2.3 MB, club, role, `readImage` (2 MB) |
| `DELETE /api/photo` | Origin, identity, club, role (admin, or own photo) |
| `POST /api/video` | Origin, identity, header under 25 MB, file (20 MB, type), club, role and field checks |
| `DELETE /api/video` | Origin, identity, club, key format, admin |
| `POST /api/board` | Origin, viewer, player profile, body limit, per-action checks |
| `POST /api/chat` | Origin, content type (415), viewer, player profile, body limit, per-action checks |
| `POST /api/formation` | Origin, viewer, player profile, body limit, per-action checks |
| `POST /api/push` | Origin, viewer, player profile, body limit, per-action checks |

Per-action checks are the zod schemas in `app/api/club/route.ts` and the checks in the `lib/server-*.ts` helpers, such as team access, authorship and `readImage`.

Read handlers have no origin check and read no request body:

| Handler | Checks, in order |
|---|---|
| `GET /api/club` | Identity (no 401), club, role; see below |
| `GET /api/photo` | Identity, club, active player (403), key format, R2 read |
| `GET /api/video` | Identity, club, active player or owner (403), key format, key in use, `Range` (416), R2 read |
| `GET /api/board/image` | Viewer, key format, photo's team from D1, team access, R2 read |
| `GET /api/chat/image` | Viewer, photo's chat from D1, chat access, R2 read |
| `GET /api/board`, `/api/chat`, `/api/formation` | Viewer, team or chat access, D1 read |
| `GET /api/push` | Viewer, player profile (403), D1 read |
| `GET /join` | Club, invitation token, redirect |

`GET /api/club` never returns 401. With no club it returns the empty club; with no user, or a user who is neither a player nor the owner, it returns the empty club plus any pending invitation. Members get the club, with fields filtered by role. `GET /join` does not call `getUser()`: Access guards the path, and the handler only sets the invitation cookie (section 4.6).

Errors: a `ClubError` carries its own message and HTTP status. In the JSON handlers anything else is returned as a generic 503, logged first without user content by every one except `DELETE /api/photo`. The `GET` handlers that serve R2 objects (photo, video, board image, chat image) return plain text with the status only, and `GET /join` returns 503 on any error.

### 4.5 How identity reaches handlers

`getUser()` in `app/auth.ts` reads the `cf-access-jwt-assertion` header through `next/headers`, so any server code in the request can call it without passing the request along. It:

1. Requires `CF_ACCESS_TEAM_URL` and `CF_ACCESS_AUD`; if either is missing it throws, so every member request fails closed.
2. Checks the RS256 signature against the team's keys from `<team URL>/cdn-cgi/access/certs`. Keys are cached for an hour; an unknown key id triggers a refetch at most once a minute.
3. Checks the issuer, audience, expiry and not-before time (60 seconds of clock skew allowed), and that `sub` and `email` are present.
4. Returns `{ userId: sub, email, displayName: email }`.

The user's `userId` (the Access `sub`) is what links an account to a player record (`Player.userId`) and the owner (`Club.adminId`). No other identity header is trusted. See [cloudflare.md, section 3](cloudflare.md#3-sign-in-cloudflare-access-instead-of-chatgpt-headers).

In local development `build/access-dev-plugin.ts` plays the Access team: it serves its own signing key at `/cdn-cgi/access/certs` and signs every loopback request in as `organiser@localhost.test`, so the same verification code runs.

### 4.6 Invitations and claiming a player

1. An admin presses Invite on a placeholder player. `POST /api/club` action `invite` creates a token (two random UUIDs) once, stores it as `inviteToken` and its SHA-256 as `inviteHash`, and returns it. The app shows `https://<site>/join?invite=<token>`. Recopying returns the same token.
2. The player opens the link. Access asks them to sign in first, because `/join` is protected.
3. `app/join/route.ts` looks the token up (`findInvitation`). If it matches an unclaimed active player, it sets the `hrsc_pending_invite` cookie (HttpOnly, SameSite=Lax, 7 days) and redirects to `/winterleague?view=profile`; otherwise it redirects with `invite_error=unavailable`.
4. `GET /api/club` tells a signed-in visitor without a player which invitation is pending (name and team only).
5. Action `claim` sets the player's `userId` to the signed-in user, deletes the token and hashes, and clears the cookie.

## 5. Roles and permissions

Roles are computed per request from the club document by `role()` in `lib/server-club.ts`:

| Role | Rule |
|---|---|
| `me` | The player whose `userId` is the signed-in user's `sub` |
| `owner` | `club.adminId === userId`: the person who set up the club with `CLUB_SETUP_KEY` |
| `admin` | The owner, or an active `me` whose id is in `club.admins` |
| Member | An active `me` (not removed) |

Enforcement:

1. **Access** decides who can reach `/winterleague`, `/join` and `/api` at all: only emails in the club-members group.
2. **`GET /api/club`** returns an empty club to a signed-in user who is neither a player nor the owner, and strips fields by role: no player ever receives `userId`, invite hashes or tokens; only admins receive `email`, `accessEmail`, `tier`, `scoringPosition`, each day's `deletion` and frozen `scoring`, the raw vote tally, the full fair-play voter list and the edit log.
3. **`POST /api/club`** groups actions by who may run them:

| Who | Actions |
|---|---|
| Anyone signed in, before the club exists | `initialize` (needs `CLUB_SETUP_KEY`) |
| Signed-in user without a player | `claim` |
| Active attending player | `vote` |
| Fair-play voter | `fairPlayVote` |
| Active player | `profile` (own name, birth year and month, height, district, position only) |
| Owner | `setAdmin`, `resetVoting`, `startLeague` |
| Admin | `addPlayer`, `editPlayer`, `transferPlayer`, `archivePlayer`, `restorePlayer`, `editTeam`, `setFairPlayVoter`, `setScoring`, `setCaptain`, `invite`, `addDays`, `setupDay`, `addAttendee`, `removeAttendee`, `editDay`, `deleteDay`, `addRound`, `editRound`, `insertRound`, `undoRound`, `requestDayDeletion`, `approveDayDeletion`, `cancelDayDeletion`, `endDay`, `resumeDay`, `openPoll`, `closePoll`, `setMatchVideo`, `setRoundVideo` |

Only the owner can archive an admin, and the owner cannot be archived or demoted. Admins are capped at 10.

4. **Team spaces** (board, chat, formations) use `boardViewer()` and `openTeamSpace()` in `lib/server-board.ts`: the user must be the owner or an active player, and a team's space opens only to players currently on that team. Admins and the owner see only their own team's space. The admin chat opens to admins only (`openChat` in `lib/server-chat.ts`).
5. **Media routes** check membership before charging R2: photo and video views need an active player (video also allows the owner); team photos, matchday clips and profile highlights need an admin; a player may change or remove only their own photo.

## 6. Data model

### 6.1 Storage shape

Most club data is one JSON document: the `Club` type in `lib/club.ts`, stored in the single row `id = 1` of the `club` table. It holds the owner, admins, fair-play voters, the three teams, every player, every matchday with its rounds and goals, the leagues and the edit log (newest first, capped at 500 entries by `LOG_LIMIT`).

Writes use optimistic concurrency: `saveClub()` runs `UPDATE club SET data=?, revision=revision+1 WHERE id=1 AND revision=?` and fails with 409 if someone else saved first. The browser sends the `revision` it loaded with each `POST /api/club`.

Data that grows quickly, must stay apart for privacy, or is written often lives in its own tables: votes, board, chat, formations, push subscriptions and the R2 ledger.

### 6.2 Tables

All tables are defined in `db/schema.ts`.

| Table | Purpose | Key columns |
|---|---|---|
| `club` | The club document | `id` (always 1), `revision`, `data` (JSON) |
| `vote_receipts` | Who has voted for player of the day, per day | `day`, `player` (primary key together) |
| `ballots` | Anonymous player-of-the-day choices | `id`, `day`, `candidate` |
| `fair_play_receipts` | Who has voted for fair play, per day | `day`, `player` (primary key together) |
| `fair_play_ballots` | Anonymous fair-play choices | `id`, `day`, `candidate` |
| `maintenance_events` | Audit rows written by the one-off data migrations `0001` and `0002`: counts only | `id`, `day_id`, `date`, `rounds_removed`, `votes_removed`, `players_before`, `completed` |
| `r2_usage` | R2 operations charged per UTC month | `month`, `class_a`, `class_b` |
| `r2_objects` | Size of every stored R2 object | `key`, `bytes`, `created_at` |
| `access_sync_lock` | One-row lease so Access group changes never overlap | `id`, `token`, `expires` |
| `board_posts` | Team board posts | `id`, `team`, `author`, `body`, `created_at` |
| `board_comments` | Comments on posts | `id`, `post_id`, `author`, `body`, `created_at` |
| `board_reactions` | Emoji reactions on posts or comments | `target_id`, `player`, `emoji` (primary key together) |
| `board_images` | R2 keys of board photos | `key`, `team`, `post_id`, `comment_id` |
| `formations` | Saved team formations | `id`, `team`, `name`, `slots` (JSON), `updated_by`, `updated_at` |
| `chat_messages` | Team and admin chat messages | `id`, `team` (a team or `admins`), `author`, `body`, `image`, `created_at` |
| `chat_state` | One row per chat, for cheap polling | `team`, `version`, `last_message_at` |
| `push_subscriptions` | One Web Push subscription per player | `player`, `endpoint`, `p256dh`, `auth`, `created_at` |

Player ids, team names and day ids in these tables refer to records inside the club document. There are no foreign keys; the handlers keep the references consistent (for example, deleting a post deletes its comments, reactions and image rows in one batch).

### 6.3 Relationships

```mermaid
erDiagram
  club ||--o{ vote_receipts : "day id, player id"
  club ||--o{ ballots : "day id, candidate id"
  club ||--o{ fair_play_receipts : "day id, player id"
  club ||--o{ fair_play_ballots : "day id, candidate id"
  club ||--o{ board_posts : "team, author id"
  board_posts ||--o{ board_comments : "post_id"
  board_posts ||--o{ board_images : "post_id"
  board_comments ||--o| board_images : "comment_id"
  board_posts ||--o{ board_reactions : "target_id"
  board_comments ||--o{ board_reactions : "target_id"
  club ||--o{ formations : "team"
  chat_state ||--o{ chat_messages : "team"
  club ||--o| push_subscriptions : "player id"
  r2_objects ||--o| board_images : "key"
  r2_objects ||--o| chat_messages : "image"
```

Receipts and ballots are deliberately not linked to each other: a receipt says who voted, a ballot says for whom, and nothing ties one to the other.

### 6.4 Migrations

1. Change `db/schema.ts`.
2. Run `pnpm db:generate` (`drizzle-kit generate`, configured by `drizzle.config.ts`) to write a new numbered SQL file and snapshot into `drizzle/`.
3. Data-only changes to the club document are hand-written SQL migrations in the same folder, using SQLite JSON functions (for example `0001_reset_first_test_matchday.sql`, `0002_remove_practice_matchdays.sql` and `0016_freeze_closed_day_scoring.sql`).
4. Apply locally with `npx wrangler d1 migrations apply DB --local`. The deploy job applies them to production with `npx wrangler d1 migrations apply DB --remote --config wrangler.jsonc` before every deploy. `wrangler.jsonc` points `migrations_dir` at `drizzle`.

Changes that only add fields to the club document need no migration; leagues were added that way.

## 7. Features

### 7.1 Club setup

The first person to sign in and send `initialize` with the correct `CLUB_SETUP_KEY` becomes the owner: the handler creates the club row with `INSERT OR IGNORE`, so only one setup can ever succeed. The key is compared by SHA-256 digest and never sent to the browser.

### 7.2 Players, teams and transfers

Files: `app/api/club/route.ts`, `lib/club.ts`, `app/club-app.tsx`.

1. There are always three team slots, `red`, `black` and `white` (`TEAMS`). `editTeam` changes a slot's name, letter, colour and motto; `setCaptain` names one active player per team.
2. Players are created as placeholders (`addPlayer`) and become members when they claim an invitation (section 4.6). The club holds up to 150 players.
3. `archivePlayer` sets `active: false`, removes admin rights and captaincy, and keeps past stats. `restorePlayer` brings them back without admin rights.
4. `transferPlayer` moves a player permanently, or on loan with `loan: { home, until }`. `returnLoans()` sends a player home once `until` has passed: on every `readClub()` and, saved, by the daily cron (`saveReturnedLoans` in `lib/server-club.ts`). The edit log records each transfer.
5. Players edit their own details with `profile`; the server only accepts the personal fields.

### 7.3 Matchdays, live scoring and results

Files: `app/api/club/route.ts`, `lib/club.ts`, `app/club-app.tsx`.

1. `addDays` schedules one day or a weekly series of up to 52 (`MAX_SERIES_DAYS`); the club holds up to 300 days. A new day has an empty roster and `poll: 'ready'`.
2. `setupDay` chooses the opening teams and the first draw exit, and marks every active player as attending. `addAttendee` and `removeAttendee` adjust attendance later and are logged.
3. Live scoring happens in the browser: the game in progress is a `GameDraft` in `localStorage` (key `hrsc-game:<day id>:<game>`), with a 10-minute clock (`GAME_MS`). Nothing reaches the server until End game.
4. `addRound` saves a game. The server works out which teams were playing from the previous rounds (`nextMatch`, winner stays, a draw sends off the team that has been on longer) and validates the lineup, keepers and goals (`playedLineup`).
5. `editRound`, `insertRound` and `undoRound` correct played games; each writes a before/after snapshot to the edit log.
6. `endDay` stops new games and opens voting if it is not open; `resumeDay` undoes the end.
7. `editDay` and `deleteDay` work only before voting opens and before any round. A played day is deleted through `requestDayDeletion` and `approveDayDeletion`: the owner's approval alone is enough, otherwise three current admins (`DELETION_APPROVALS`). Deleting removes the day's ballots, receipts and clip.
8. `setMatchVideo` and `setRoundVideo` store HTTPS YouTube, Vimeo or Google Drive links (`isVideoUrl`).

### 7.4 Voting

Files: `app/api/club/route.ts` (`castBallots`, `pollResults`), `lib/club.ts`.

1. `openPoll` and `closePoll` move a day from `ready` to `open` to `closed`.
2. `vote` takes one active attending player from each team, never the voter. `fairPlayVote` takes one attending player, from a voter on `club.fairPlayVoters`.
3. `castBallots` writes the receipt and the ballots in one D1 batch. Each ballot insert runs only if the statement before it wrote a row, and the receipt is written only if the club revision is still the one the vote was checked against. The receipt's primary key stops a second vote.
4. `pollResults` returns, per day, the count of voters, whether the caller has voted, and the tally only after the day is closed. Only admins receive the player-of-the-day tally.
5. `resetVoting` (owner only) deletes the day's votes, clears frozen scoring and sets the poll back to `ready`. The club save and the deletes run in one batch (`saveClubClearingVotes`), and the deletes take effect only if the save did.

### 7.5 Scoring, closed-matchday freezing and tier weights

Files: `lib/club.ts` (`dayScores`, `scoreLines`, `pointsFormula`, `scoringOf`), `app/api/club/route.ts`.

1. Each player has an admin-set `scoringPosition` (Goalkeeper, Defender, Midfielder, Forward) and `tier` (1 to 5). Without them, `scoringOf()` uses tier 3 and the profile position, with an all-rounder counted as a midfielder.
2. A goal or assist is worth the average of the position value and the tier value (`POSITION_POINTS`, `TIER_POINTS`). Tier 1 is the strongest group, so its goals are worth least. Each game played adds 1 point. Goalkeepers start from a base of 20 and defenders from 15, minus 2 per goal their team conceded in their games. The README has the full tables.
3. A player's combined score for the day is out of 100: 50 times their stat points over the day's highest, plus 50 times their votes over the day's most votes.
4. **Freezing:** `closePoll` stores each attending player's position and tier in `day.scoring`. `dayScores` uses those frozen values for that day, so later changes to a player's position or tier only affect days whose voting has not closed. A player added to a closed day is frozen at their values when added. Migration `0016` froze days that were already closed.
5. `GET /api/club` sends everyone each closed day's `scores` (from `scoreLines`, without tiers). Tiers and positions reach admins only.

### 7.6 League table, stats and stat points

All derived on read from the club document; nothing is stored. Functions in `lib/club.ts`:

| Function | Shows |
|---|---|
| `teamStats` | League table: 3 points a win, 1 a draw; ranked by points, goal difference, goals scored |
| `playerStats` | Per-player games, wins, goals, assists, matchdays attended and attendance |
| `teamPointsByPlayer` | Stats page: team points each player won, per league and in total |
| `playerOfTheSeason` | 3, 2 and 1 points for each closed day's top three combined scores |
| `averageStatPoints` | Stat points averaged over closed matchdays |
| `pointsByMatchday` | A player's stat points on each closed matchday, for their profile chart |
| `bestPlayers`, `awardWinners` | Player of the day and fair play award |

### 7.7 Leagues

Files: `lib/club.ts` (`leaguesOf`, `leagueOf`, `leagueDays`), `app/api/club/route.ts` (`startLeague`). Design: [`docs/design/2026-12-18-leagues.md`](design/2026-12-18-leagues.md).

1. `Club.leagues` lists leagues oldest first as `{ id, name, start, teams? }`. A club with none has one league holding every matchday.
2. A matchday belongs to the last league whose `start` is on or before its date. Nothing is stored on the day, so starting a league needs no migration.
3. `startLeague` (owner only) copies the current team names, colours, letters and mottos into the ending league, adds the new league, puts every active player on their chosen team, ends loans and clears captains. It refuses a start date that already has a set-up or played matchday on or after it.
4. Pages filter days with `leagueDays` to show one league's table and stats.

### 7.8 Homepage squad and sponsor

`app/home-page.tsx` is static: its team cards, photos (from `public/photos/`) and the sponsor thank-you section (`id="thanks"`) are written in the component. It links into the member app (for example `/winterleague?view=teams`). Changing the squad or sponsor on the homepage means editing this file.

### 7.9 Photos and video clips

Files: `app/api/photo/route.ts`, `app/api/video/route.ts`, `lib/server-images.ts`, `lib/photo-compression.ts`, `lib/r2-budget.ts`.

| Media | R2 key | Who uploads | Cap | Where the key is stored |
|---|---|---|---|---|
| Player photo | `players/<uuid>` | The player | 2 MB | `Player.photo` |
| Team photo | `teams/<uuid>` | Admin | 2 MB | `TeamInfo.photo` |
| Matchday clip | `videos/<uuid>` | Admin | 20 MB | `Day.videoKey` |
| Player highlight | `videos/<uuid>` | Admin | 20 MB, 12 per player | `Player.highlights` |
| Board photo | `board/<uuid>` | Team player | 2 MB, 4 per post, 1 per comment | `board_images` |
| Chat photo | `chat/<message id>` | Team player | 2 MB, 1 per message | `chat_messages.image` |

1. The browser shrinks large photos to JPEG and crops portraits (`lib/photo-compression.ts`) before upload.
2. The server checks the size and the real file type by signature (JPG, PNG, WebP; MP4 or WebM for video) before R2 is touched.
3. Photo and clip uploads run `putObject`, then save the reference, then delete the replaced object; if the save fails, the new object is deleted. Board uploads delete their stored photos if a later step fails. A chat photo whose message fails to save is left for the daily clean-up.
4. Views go through the Worker with `Cache-Control: private`. Video supports `Range` requests, capped at 1 MB a chunk, so each chunk is one Class B operation.

### 7.10 Team boards, chat and formations

| Feature | Files | Storage | How updates arrive |
|---|---|---|---|
| Board | `app/api/board/route.ts`, `app/api/board/image/route.ts`, `lib/server-board.ts` | `board_posts`, `board_comments`, `board_reactions`, `board_images`; photos in R2 | Pages of 20 posts (`BOARD_LIMITS`), cursor on `created_at` and id |
| Chat | `app/api/chat/route.ts`, `app/api/chat/image/route.ts`, `lib/server-chat.ts` | `chat_messages`, `chat_state`; photos in R2 | Polling; `refreshIn` asks for 3, 10 or 30 seconds |
| Formations | `app/api/formation/route.ts`, `lib/server-formations.ts`, `lib/formation.ts`, `app/formation-image.ts` | `formations`; no R2 | Loaded on open; last save wins |

1. Each chat has a `chat_state.version` that moves on every send and delete. A poll that sends the version it already has gets back only the version and pace, which costs one row read.
2. Chat messages are kept 90 days (`CHAT_RETENTION_MS`); the daily cron deletes older ones and their photos.
3. When an admin removes someone else's post, comment or message, `logRemoval` records who removed whose content from which team in the club edit log, never the text.
4. A formation holds up to 11 slots and a team up to 10 formations (`FORMATION_LIMITS`); the limit is checked inside the insert. Positions are fractions of the pitch.

### 7.11 Push notifications (VAPID)

Files: `app/api/push/route.ts`, `lib/server-push.ts`, `lib/web-push.ts`, `public/sw.js`, `app/club-app.tsx`.

1. The browser registers `public/sw.js`, subscribes with the public key from `GET /api/push`, and sends the subscription with action `subscribe`. One row per player in `push_subscriptions`, so a new device replaces the old one.
2. `sendMessage` in `lib/server-chat.ts` reports whether a message woke the chat up (no message in the previous 5 minutes). If so, `app/api/chat/route.ts` calls `notifyChat` with `waitUntil`, after the reply.
3. `notifyChat` sends to the chat's other members (the team's active players, or for the admin chat the owner and admins). The text names only the chat. Endpoints answering 404 or 410 are deleted.
4. `lib/web-push.ts` encrypts each message (aes128gcm) and signs a VAPID JWT with WebCrypto only, and accepts endpoints only on the Google, Apple, Mozilla and Microsoft push hosts.
5. Without `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`, subscribing fails with 503 and chat carries on without notifications.

### 7.12 Player invites and Access sync

Files: `app/api/club/route.ts` (`invite`, `editPlayer`, `archivePlayer`), `lib/access-sync.ts`.

When an admin invites a player who has an `email`, `saveClubWithAccess` takes the `access_sync_lock` lease, adds the email to the club-members Access group through the Cloudflare API, then saves the club; a failed save puts the group back. Changing an invited player's email swaps it, and archiving removes it unless Keep their sign-in is ticked. The group is capped at 50 emails (`ACCESS_SEAT_LIMIT`). Full behaviour and setup: [cloudflare.md, Access sync on invite](cloudflare.md#access-sync-on-invite).

### 7.13 Daily jobs

`worker/index.ts` handles the Cron Trigger `17 9 * * *` (09:17 UTC) by running three jobs:

| Job | File | What it does |
|---|---|---|
| `cleanupStorage` | `lib/r2-budget.ts` | Deletes R2 objects older than an hour that nothing references, working from `r2_objects` with no R2 list call |
| `deleteOldMessages` | `lib/server-chat.ts` | Deletes chat messages older than 90 days and their photos |
| `saveReturnedLoans` | `lib/server-club.ts` | Saves the return of every loan that has ended |

### 7.14 Phone app and offline page

`public/manifest.webmanifest` and `public/icons/` make the site installable; `app/phone-app.tsx` shows install guidance. `public/sw.js` caches only the offline page and icons, serves `/offline` when a page load fails offline, and shows chat notifications. It never caches pages, API answers or member media.

## 8. Storage and the free-tier budget

R2 is the only service in this setup that can bill past its free tier, so every R2 call goes through `lib/r2-budget.ts`, and `tests/r2-boundary.mjs` fails CI if any other file under `app/` or `lib/` mentions the `BUCKET` binding.

1. `putObject` charges one Class A operation in `r2_usage` and reserves the bytes in `r2_objects` before uploading; either over its limit refuses the upload with 503.
2. `getObject` charges one Class B operation before reading.
3. `deleteObject` removes the ledger row only after R2 confirms the delete.
4. A missing or invalid limit throws, so uploads and views fail closed.

| `wrangler.jsonc` var | Value | R2 free tier |
|---|---|---|
| `R2_STORAGE_QUOTA_BYTES` | 8,000,000,000 | 10 GB-month |
| `R2_CLASS_A_MONTHLY_LIMIT` | 500,000 | 1M a month |
| `R2_CLASS_B_MONTHLY_LIMIT` | 5,000,000 | 10M a month |

Details and the reasoning: [cloudflare.md, section 7](cloudflare.md#7-photos-and-videos-r2-and-the-free-tier-guardrail). Rules for changing this code: [`AGENTS.md`](../AGENTS.md).

## 9. Configuration

Bindings and settings in `wrangler.jsonc` (typed in `cloudflare-env.d.ts`):

| Name | Kind | Purpose |
|---|---|---|
| `DB` | D1 binding | Database `hrsc-prithvi`, migrations from `drizzle/` |
| `BUCKET` | R2 binding | Bucket `hrsc-prithvi-media`; used only by `lib/r2-budget.ts` |
| `CF_ACCESS_TEAM_URL` | var | Access team URL: token issuer and signing-key location |
| `CF_ACCESS_AUD` | var | Access application audience tag the token must carry |
| `R2_STORAGE_QUOTA_BYTES`, `R2_CLASS_A_MONTHLY_LIMIT`, `R2_CLASS_B_MONTHLY_LIMIT` | var | R2 budget limits (section 8) |
| `CF_ACCESS_GROUP_ID` | var | Club-members Access group that Access sync edits |
| `VAPID_PUBLIC_KEY` | var | Public half of the push key pair, sent to browsers |

Worker secrets, set with `npx wrangler secret put <name>` and never stored in the repo:

| Secret | Purpose |
|---|---|
| `CLUB_SETUP_KEY` | One-use key for the first organiser to set up the club |
| `CF_ACCOUNT_ID` | Cloudflare account for the Access groups API |
| `CF_API_TOKEN` | API token limited to editing Access groups |
| `VAPID_PRIVATE_KEY` | Signs push messages |

GitHub repository secrets used by the deploy job: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

Other Worker settings in `wrangler.jsonc`: the custom domain route `prithvifc.ca`, `workers_dev: false`, the daily cron, `nodejs_compat` and observability. Locally, `.dev.vars` holds `CLUB_SETUP_KEY` (see `.env.example`), and `vite.config.ts` points the Access vars at the dev plugin. Which values are secret and why: [cloudflare.md, section 10](cloudflare.md#10-whats-secret-and-what-isnt).

## 10. Testing

| File | Covers | Run |
|---|---|---|
| `tests/club-integration.mjs` | The built Worker in Miniflare with its own D1, R2 and a stand-in Access team. Covers token verification, every club action and permission, scheduling, scoring and freezing, voting, leagues, stats, media uploads and budgets, the daily cron, board, chat, push, formations, routing and Access sync against a fake Cloudflare API. Never touches production. | `pnpm build`, then `node tests/club-integration.mjs` |
| `tests/r2-boundary.mjs` | No file under `app/` or `lib/` other than `lib/r2-budget.ts` mentions `BUCKET` | `node --test tests/r2-boundary.mjs` |
| `tests/photo-compression.mjs` | Photo shrinking, re-encoding and cropping in `lib/photo-compression.ts` | `node --test tests/photo-compression.mjs` |
| `tests/links.mjs` | Link and YouTube id detection in `lib/links.ts` | `node --test tests/links.mjs` |

Typecheck with `node node_modules/typescript/bin/tsc --noEmit`, and lint with `pnpm lint`. CI runs the typecheck, the three `node --test` files, the build and the integration test on every pull request and every push to `main`.

## 11. Build and deploy

Local development:

```sh
pnpm install --frozen-lockfile
npx wrangler d1 migrations apply DB --local
echo 'CLUB_SETUP_KEY=local-setup-key' > .dev.vars
pnpm dev
```

| Script | Command | Use |
|---|---|---|
| `pnpm dev` | `vinext dev --port 5173` | Dev server at http://localhost:5173, signed in as the local organiser |
| `pnpm build` | `vinext build` | Builds the Worker into `dist/` |
| `pnpm start` | `wrangler dev` on the built Worker | Runs the production build locally with local state in `.wrangler/state` |
| `pnpm lint` | `eslint .` | Lint |
| `pnpm db:generate` | `drizzle-kit generate` | New migration from `db/schema.ts` |

Deploy (`.github/workflows/deploy.yml`):

1. **verify** runs on every pull request, every push to `main` and every manual run: install, typecheck, the unit tests, build, integration test.
2. **deploy** runs only when the workflow is started by hand from `main`, after verify passes: apply D1 migrations remotely, build, `npx wrangler deploy`.

Deploys go from the `ojdh/HRSC-Prithvi` fork. Details: [cloudflare.md, section 8](cloudflare.md#8-deploying-github-actions).

## 12. Where to change things

| To change | Start in |
|---|---|
| Homepage text, photos, squad cards or sponsor | `app/home-page.tsx`, `app/home.css`, `public/photos/` |
| A member app screen or label | `app/club-app.tsx` |
| Colours, fonts, layout, animation | `app/globals.css`, `app/editorial.css`, `app/motion.css` |
| League table, stats, scoring weights, awards | `lib/club.ts` |
| A club action or its permission check | `app/api/club/route.ts` |
| Who counts as owner, admin or member | `role()` in `lib/server-club.ts` |
| Sign-in token checks | `app/auth.ts` |
| Invitation links | `app/join/route.ts`, `lib/server-invitations.ts`, `invite` in `app/api/club/route.ts` |
| Access group sync | `lib/access-sync.ts` |
| Photo or video upload rules | `app/api/photo/route.ts`, `app/api/video/route.ts`, `lib/server-images.ts` |
| R2 limits or the ledger | `wrangler.jsonc` vars, `lib/r2-budget.ts` (read `AGENTS.md` first) |
| Team board | `app/api/board/route.ts`, `lib/server-board.ts` |
| Chat or its polling pace | `app/api/chat/route.ts`, `lib/server-chat.ts` |
| Formations | `app/api/formation/route.ts`, `lib/server-formations.ts`, `lib/formation.ts` |
| Notifications | `lib/server-push.ts`, `lib/web-push.ts`, `public/sw.js` |
| Daily jobs | `worker/index.ts` |
| A D1 table | `db/schema.ts`, then `pnpm db:generate` |
| App addresses and old-link redirects | `lib/routes.ts`, `app/page.tsx` |
| Offline page or install manifest | `public/offline.html`, `public/manifest.webmanifest`, `public/sw.js` |
| CI or deploy steps | `.github/workflows/deploy.yml` |
| Worker settings, domain or cron | `wrangler.jsonc` (update `docs/cloudflare.md` and `docs/cloudflare.html` with it) |
