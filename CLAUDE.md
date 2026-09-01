# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

No-backend multiplayer quiz app. Vue 3 SPA, shared game state lives entirely in Supabase (Postgres + Realtime), static hosting on Vercel. Up to 10 players per game, one game running at a time, globally (single `game_state` row with `id = 1`). This was vibecoded as a quick test app; expect it to grow into a more fully-featured app over time, so keep the code approachable rather than over-engineered for the current scope.

There is **no access control on the player side** — anyone with the link can join and answer. `/admin` is gated by an Auth0 login + the `quizz:admin` permission (see below), but that gate is client-side only: the Supabase anon key can still perform every write the app makes (see the RLS note below), so this is not a hard security boundary, just a UI-level deterrent.

Players can optionally sign in with Auth0 (`@auth0/auth0-vue`, configured in `src/main.js`) as a convenience to skip typing a name — their Auth0 profile name is used to join automatically. This is identity-only for players; authenticated and guest players are inserted into `players` identically. Requires `VITE_AUTH0_DOMAIN` / `VITE_AUTH0_CLIENT_ID` in `.env` (see `.env.example`); the Auth0 SPA application's callback/logout/web-origin URLs must include the dev, preview, and production origins. `VITE_AUTH0_AUDIENCE` is optional — set it to an Auth0 API identifier to get a JWT (rather than opaque) access token; unset, the app still works, it just has nothing to pass as an `audience`.

`/admin` (`AdminView.vue`) requires the same Auth0 login, plus a `quizz:admin` permission in the access token's `permissions` claim (checked client-side via `decodeJwt` from `src/utils/jwt.js`). For that claim to be present, in the Auth0 dashboard: enable RBAC + "Add Permissions in the Access Token" on the API identified by `VITE_AUTH0_AUDIENCE`, define the `quizz:admin` permission on it, and assign that permission (directly or via a role) to admin users. Without that setup, every logged-in user is shown "doesn't have admin access" — fails closed.

Guest joins (the "type a name" path) also request an [Anonymous Session](https://auth0.com/docs/manage-users/sessions/anonymous-sessions) (`POST https://{VITE_AUTH0_DOMAIN}/anonymous/token`, see `createAnonymousSession` in `PlayerView.vue`), giving guests a `session_token`/`access_token` pair too — mirrored in the same token-debug panel as the Auth0-login path. This is an Auth0 **Beta** feature requiring tenant/application/API/client-grant configuration via the Management API (`sessions.anonymous`, `anonymous_sessions.active`, `allow_anonymous_access`, a client grant with `subject_type: "anonymous_user"`) — the fetch call fails silently (guest join still works) if that isn't set up. Requires `VITE_AUTH0_SCOPE` in `.env`. The `/anonymous/token` fetch uses `credentials: 'include'` so the browser keeps the anonymous session cookie Auth0 sets in the response — that cookie is what carries the session into `/authorize` for the profile-save flow below.

Guests with an active anonymous session see a "Save my profile" button (`saveProfile` in `PlayerView.vue`) that calls `loginWithRedirect({ authorizationParams: { screen_hint: 'signup' } })`. Because the anonymous session cookie is already set, Auth0 picks it up on the `/authorize` request and, per the [transfer anonymous session data to user's metadata](https://auth0.com/docs/manage-users/sessions/anonymous-sessions#transfer-anonymous-sessions-data-to-user%E2%80%99s-metadata) flow, exposes it as `event.anonymous_session` inside a `pre-user-registration`/`post-login` Action on the tenant — that Action (not present in this repo; must be authored in the Auth0 dashboard) is what actually copies data onto the new/existing account, e.g. into `user.app_metadata`. Without that Action configured, login/signup still succeeds but no data is transferred. Once `isAuthenticated` flips true with a stale anonymous session still around, a `watchEffect` in `PlayerView.vue` calls `/anonymous/logout` and clears it — anonymous sessions aren't invalidated automatically. The existing player row/localStorage id are left as-is (no re-join), so the guest keeps their score under the same `players` row, now backed by a real account.

## Commands

```bash
npm install
cp .env.example .env   # fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm run dev             # start Vite dev server
npm run build            # production build to dist/
npm run preview          # preview the production build locally
```

No test suite or linter is configured.

### Supabase setup

1. Create a free project at supabase.com.
2. Run `supabase/schema.sql` in the SQL editor (idempotent — safe to re-run, includes migrations for older table shapes via `alter table ... add column if not exists`).
3. Copy the Project URL and anon public key into `.env`.

Row Level Security is **enabled** on both tables, but the policies are permissive — they mirror exactly what the anon key already does today (select/insert/update/delete on `players`, select/update on `game_state`). This is a hygiene baseline, not a real restriction: it doesn't distinguish admin from player requests, since both use the same anon key. Tightening this further would require wiring Supabase's Third-Party Auth to Auth0 so policies can check the caller's actual `quizz:admin` permission — not done here.

## Architecture

- **Routing**: `src/router.js` defines exactly two routes — `/` (`PlayerView`) and `/admin` (`AdminView`). No route guards.
- **Shared game state — `src/composables/useGame.js`**: module-level singleton (`reactive`/`ref` declared outside the exported function, guarded by an `initialized` flag), so every component calling `useGame()` shares the same `gameState`/`players` state and the same Supabase Realtime subscription. This is the core of the sync mechanism: `init()` fetches the current `game_state` row and `players` list once, then subscribes to Postgres changes on both tables and merges incoming payloads into the reactive state. Both `AdminView` and `PlayerView` are driven purely by this shared state plus the `questions` array — there is no other client-side game logic.
- **Game state machine**: `game_state.status` is `'lobby' | 'active' | 'finished'`. `current_index` points into `question_order`, a shuffled array of question indexes generated once in `startGame()` so all players see questions in the same (randomized) order. Advancing (`nextQuestion`) either increments `current_index` or flips status to `'finished'` if the question deck is exhausted.
- **Player identity**: a joining player is inserted into `players` and their `id`/`name` are cached in `localStorage` (`quiz_player`). Reconnecting/refreshing re-resolves the same player via that stored id. `resetGame()` clears both the DB rows and this localStorage entry. `PlayerView` offers two equivalent join paths: typing a name (guest), or Auth0 login (`loginWithRedirect()` from `useAuth0()`) — on redirect back, a `watchEffect` auto-joins using `user.name` once. Both paths call the same `join()` in `useGame.js` and store the same `localStorage` entry; there's no server-side distinction between guest and authenticated players.
- **Answer flow**: `submitAnswer` in `useGame.js` guards against double-answering per question via `last_answered_index`, applies an optimistic local update to `players.value` (so the answering player gets instant feedback), then writes to Supabase — the Realtime echo later confirms/overwrites with the server copy.
- **Questions — `src/questions.js`**: loaded from `public/questions.csv` (fetched at runtime, not bundled) via PapaParse with `;` delimiter. Columns: `question;answer1;answer2;answer3;answer4;response;details` — `response` is a 1-4 index of the correct answer, converted to a 0-based `correctIndex`. `details` is optional and shown only on `/admin` next to the answer reveal, never to players. Parsed rows are cached in-module after first load and invalid rows (missing question or out-of-range `correctIndex`) are filtered out.
- **Deployment**: `vercel.json` rewrites all paths to `index.html` for client-side routing. Vite build output goes to `dist/`.

## Editing questions

Edit `public/questions.csv` directly — semicolon-separated, one row per question, `details` column is optional and admin-only.
