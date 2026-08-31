# Quizz

Test app vibecoded for quizz.

No-backend multiplayer quiz. Vue.js app, shared game state lives in Supabase (Realtime), static hosting on Vercel. Up to 10 players per game, one game at a time. No authentication anywhere, including `/admin` — anyone with the link can control the game.

## 1. Supabase setup

1. Create a free project at https://supabase.com.
2. Open the SQL editor and run `supabase/schema.sql` from this repo.
3. In Project Settings → API, copy the **Project URL** and **anon public key**.

## 2. Local development

```bash
npm install
cp .env.example .env   # fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm run dev
```

Open `/` to join as a player, and `/admin` to control the game.

## 3. Questions

Edit `public/questions.csv`. Semicolon-separated, columns: `question;answer1;answer2;answer3;answer4;response;details`, where `response` is the 1-4 index of the correct answer and `details` is optional context shown only to the admin (next to the "Answer" reveal on `/admin`), never to players.

## 4. Deploy to Vercel

1. Push this repo, import it in Vercel.
2. Framework preset: Vite.
3. Add the `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` environment variables in the Vercel project settings.
4. Deploy. Share `/` with players and `/admin` for yourself.

## Resetting a game

Click "Reset Game" on `/admin` — this deletes all players/scores and puts the game back in the lobby.
