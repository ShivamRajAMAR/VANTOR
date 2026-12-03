# VANTOR

**Calculate. Analyse. Dominate.**

VANTOR is a chess analysis workspace built with Next.js, TypeScript, `chess.js`, and Stockfish.js. The first implementation is local-first: legal move validation, PGN/FEN handling, PGN import/export, saved positions, and Stockfish analysis run in the browser. No game data is sent to a server by the current application.

## What works today

- Interactive chessboard with legal moves, click-to-move, drag-and-drop, orientation toggle, last-move highlighting, undo, and reset.
- FEN loading and copying.
- PGN paste/file import, game replay on the board, local game library, and PGN export.
- Stockfish 19 lite single-threaded WebAssembly in a Web Worker, with configurable search depth and MultiPV lines.
- Dark and light themes, saved positions, and imported games persisted in browser local storage.
- Responsive layout for desktop and mobile.

Ratings, activity, and performance metrics are intentionally not fabricated. Accounts, remote persistence, Chess.com/Lichess synchronization, AI coaching, lessons, puzzles, and professional game collections are not connected in this initial slice.

## Run locally

Requirements: Node.js 20.9 or newer and npm.

```powershell
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Other useful commands:

```powershell
npm run lint
npx tsc --noEmit
npm run build
```

## Architecture

- **UI:** Next.js App Router, React, TypeScript, Tailwind CSS 4 plus a small application stylesheet.
- **Chess rules and notation:** `chess.js` validates moves and parses/exports FEN and PGN.
- **Engine:** Stockfish.js 19 lite single-threaded WASM, served from `public/engine` and hosted in a Web Worker. It is not downloaded from a third-party CDN at runtime.
- **Current persistence:** browser `localStorage` for theme, saved positions, and imported PGNs. This is per-browser storage, not account sync or a backup.
- **Planned backend:** Supabase Auth + PostgreSQL. The initial schema and row-level security policies are in `supabase/migrations/20261203000000_vantor_initial_schema.sql`. The frontend does not yet connect to Supabase.

### Data model

The migration establishes `profiles`, `connected_accounts`, `games`, `game_moves`, `analyses`, `puzzles`, `puzzle_attempts`, `lessons`, `openings`, `repertoire`, `streaks`, `achievements`, `progress`, and `user_preferences`. User-owned data is scoped by `user_id` and RLS; only explicitly public lesson/opening/puzzle rows are readable without ownership. External account tokens are deliberately not stored in this initial schema. Any future OAuth integration must keep secrets server-side and use an encrypted secret store.

## Stockfish licensing and attribution

The bundled `stockfish-19-lite-single.js`, matching WASM file, and `Copying.txt` are from [`stockfish` npm package 19.0.1](https://www.npmjs.com/package/stockfish/v/19.0.1). Stockfish.js is distributed under GPL-3.0; see `public/engine/Copying.txt`, `public/engine/NOTICE.txt`, and the matching [upstream 19.0.1 source](https://github.com/nmrugg/stockfish.js/tree/v19.0.1). The WASM engine is the lite network build and is single-threaded; its displayed depth is the actual UCI search depth. It runs locally and does not require an API key.

## Database setup

1. Create a Supabase project.
2. Apply the migration using the Supabase CLI:

   ```powershell
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push
   ```

3. Configure Auth providers in the Supabase dashboard when authentication is implemented.

No Supabase client or environment secrets are required to run the current local-first features. Never put a Supabase service-role key or AI provider key in a `NEXT_PUBLIC_*` variable.

## Product phases

1. **Foundation (current):** design system, responsive app shell, legal interactive board, local Stockfish, FEN/PGN support, local import/export, and initial RLS schema.
2. **Game review:** persistent game/move analysis, centipawn-loss classification with documented thresholds, and review reports.
3. **Account sync:** official Chess.com Published Data API and Lichess APIs, archive pagination, deduplication, and sync status.
4. **Coaching:** server-side AI provider integration grounded in engine output and actual positions.
5. **Learning and repertoire:** licensed lesson/opening content, interactive exercises, and spaced repetition.
6. **Puzzles and progress:** licensed puzzle sources, validation, ratings, goals, streaks, and achievements.
7. **Game library:** rights-checked professional game sources and annotated replay.
8. **Hardening:** authentication, backend validation and rate limits, privacy review, automated workflow tests, and deployment.

Each phase needs its corresponding real source data and tests; no phase should display placeholder analysis as live engine or account data.

## External integrations

The current application makes no external API calls and requires no API keys. Planned account imports will use official APIs only. Chess.com and Lichess availability, API limits, OAuth requirements, puzzle/lesson licenses, and engine attribution must be respected before those integrations are enabled. AI provider credentials must be held by a server-side route or secret store, never exposed in browser code.

## Deployment

Build with `npm run build`, then deploy as a standard Next.js application. Ensure the static Stockfish `.js` and `.wasm` assets under `public/engine` are included. The single-threaded engine does not require cross-origin isolation headers. Configure Supabase and any AI provider only after implementing their server-side integrations.
