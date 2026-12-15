# Movie Time — Newcomer Walkthrough

Welcome to **Movie Time**! Whether you are opening the app for the first time or jumping into the codebase as a new contributor, this walkthrough will guide you step by step.

---

## Part 1: First-Time User Walkthrough

### 1. Start the App
Choose the option that fits how you want to run Movie Time:

- **Quickest on Windows:** Double-click **[Start Movie Time.cmd](Start%20Movie%20Time.cmd)** and keep the terminal window open. Your browser will open **http://127.0.0.1:5185/** automatically.
  - Its database lives in `%LOCALAPPDATA%\Movie Time\data` so it stays separate from development data.
- **Developer mode (Windows/macOS/Linux):** Run `npm install` followed by `npm run dev`, then open **http://127.0.0.1:5173/**.

When you first load the page, Movie Time automatically gives you a **guest session** backed by a browser cookie — no sign-up is required to start exploring.

---

### 2. Explore the Home Screen & Quick Search
- **Featured Spotlight (`/`):** Use the left/right arrows (or swipe on touch devices) to cycle through featured films. Click **`+`** to save a film to your watchlist, or click **Watch** to check free viewing options.
- **Global Quick Search (`Ctrl+K` or `⌘+K`):** Press `Ctrl+K` (Mac: `⌘+K`) from anywhere to search the bundled catalog by title, genre, or year.
- **Movie Details Modal:** Click any film card to view its description, rating, and runtime. From here you can:
  - **Watch** (checks Open Cinema or regional free listings)
  - **Find trailer** (opens the trailer on YouTube)
  - **Favorite** or add to **Watchlist**
  - **I want to watch this** (adds your watch-intent vote)
  - **Recommend** the film directly to a room you've joined

---

### 3. Discover Free & Open Films
Head to **Explore** (`/explore`) to browse the 20-film sample catalog, or try three extra discovery tools:
1. **Free to Watch (`/explore?free=1`):** Shows free and ad-supported offers from JustWatch for your selected region (`IN`, `US`, `GB`, `CA`, `AU`). No API key needed.
2. **Open Cinema (`/watch-online`):** Click **Watch full films in Open Cinema** to stream 10 open-licensed / creator-uploaded films (including Blender Foundation shorts, *PUPARIA*, and the full feature *Pendatang*). Nothing loads externally until you click **Load official player**.
3. **Browse live movies and anime:** Expand this panel in Explore to search TMDB's live catalog and check regional streaming providers (requires `TMDB_API_KEY` on the server).

---

### 4. Chat with MoviePal (`/moviepal`)
Click **MoviePal** in the top navigation bar:
- Ask for recommendations based on mood, genre, or a movie you already like (e.g., *"I loved Parasite. What should I watch next?"*).
- Ask factual questions (e.g., *"Look up the story behind Dune"*) to fetch sourced **Wikipedia** summaries.
- MoviePal works without a paid AI key, and your conversation history is saved locally in your browser.

---

### 5. Join or Host a Watch Party (`/rooms` & `/watch-together`)
1. Click **Create room** in the top bar (or open **Rooms** to join an existing public room).
2. Choose **Public** (visible to everyone) or **Private** (requires the unique **Invite** link).
3. Inside a joined room (`/rooms/:id`), you can:
   - **Chat live** with room members via Socket.IO.
   - **Vote on Movie Suggestions** sent from Explore or movie modals.
   - **Watch together (Open Cinema Sync):** As the room host, pick an Open Cinema film and control Play, Pause, and Seek (`Jump`) for everyone in the room. Guests click **Enable synchronized player** to join in sync, and anyone can send **Live reactions**.
   - **1-on-1 Video Call:** Send an opt-in call request to another room member. Camera/mic only activate if they accept and both users grant browser permissions.
4. Visit **Watch Together** (`/watch-together`) to schedule upcoming watch sessions on the calendar for your joined rooms.

---

### 6. Vote, Connect & Save Your Account (`/leaderboards`, `/social`, `/profile`)
- **Leaderboards (`/leaderboards`):** Vote for what you want to watch **Today**, **This week**, or **This month** (1 vote per user per movie per period), and check the **Trending by genre** board below.
- **Profile (`/profile`):** View and edit your display name, country, bio, favorite genres, Favorites, Watchlist, Communities, and Created rooms.
- **Friends & account (`/social`):** Open the profile menu in the top-right corner and click **Friends & account**.
  - Register a username (3–24 characters, starting with a letter, lowercase letters/digits/underscores) and password (12–128 characters).
  - Your existing guest rooms, favorites, watchlist, and MoviePal chat automatically carry over to your new account!
  - Search other users by `@username`, send friend requests, follow creators, post updates with audience controls (`Friends`, `Followers`, `All signed-in members`, `Only me`), and selectively share your watchlist.

---

## Part 2: New Developer / Contributor Walkthrough

### 1. Mental Model: How the App Fits Together
Movie Time is a single-repo TypeScript project with a React SPA frontend and an Express + Socket.IO + SQLite backend:

- **Development (`npm run dev`):**
  - **Vite** (`vite.config.ts`) serves `frontend/` on `http://127.0.0.1:5173` and proxies `/api/*` and `/socket.io/*` to `http://127.0.0.1:4000`.
  - **Backend** (`tsx watch backend/index.ts`) runs Express 5 + Socket.IO on port `4000` and persists state to `data/movie-time.sqlite` via `sql.js`.
- **Desktop Launcher (`Start Movie Time.cmd` -> `scripts/desktop.mjs`):**
  - Runs `backend/index.ts` with `MOVIE_TIME_DESKTOP=1` on `http://127.0.0.1:5185`, serving the built `dist/` folder directly from Express and storing SQLite in `%LOCALAPPDATA%\Movie Time\data`.

---

### 2. Tour of the Codebase

| Folder / File | What Happens Here |
| --- | --- |
| [frontend/src/main.tsx](frontend/src/main.tsx) | React mount point. Splits `/watch-online` (`LicensedFilmPage`) from the main `<App />`. |
| [frontend/src/App.tsx](frontend/src/App.tsx) | Main application shell: global state hydration (`/api/state`), Socket.IO room/leaderboard listeners, and routes (`/`, `/explore`, `/moviepal`, `/communities`, `/rooms`, `/leaderboards`, `/watch-together`, `/social`, `/profile`). |
| [frontend/src/features/cinema/](frontend/src/features/cinema/) | Top `Navigation`, `Spotlight` carousel, `MovieShelf`, `Watch` modal & `FreeFilms` grid, `Discovery` helpers. |
| [frontend/src/features/playback/](frontend/src/features/playback/) | `LicensedFilmPage` (`/watch-online`), `RoomScreening` (synchronized YouTube/HTML5 playback), `RoomReactions`. |
| [frontend/src/features/calls/RoomCallPanel.tsx](frontend/src/features/calls/RoomCallPanel.tsx) | 1-on-1 WebRTC peer connection UI & signaling client. |
| [frontend/src/features/catalog/](frontend/src/features/catalog/) | `LiveCatalog` component for TMDB search/filter + regional providers. |
| [frontend/src/features/social/](frontend/src/features/social/) | Account sign-in/register, friends, followers, posts, and watchlist sharing UI. |
| [backend/index.ts](backend/index.ts) | Express server setup, cookie-based session identification (`mt_sid` / `mt_desktop_sid`), rate limiting, core REST routes, and Socket.IO setup. |
| [backend/persistence/store.ts](backend/persistence/store.ts) | `sql.js` SQLite initialization, schema, and persistence methods for users, accounts, rooms, votes, sessions, social graph, and voice notes. |
| [backend/routes/](backend/routes/) | Modular Express routers: `accounts.ts`, `social.ts`, `catalog.ts`, `moviepal.ts`, `trending.ts`, `roomVoiceNotes.ts`. |
| [backend/realtime/](backend/realtime/) | Socket.IO modules: `roomScreening.ts`, `roomReactions.ts`, `roomCallSignaling.ts`. |
| [backend/integrations/](backend/integrations/) | External adapters: `tmdbCatalog.ts`, `wikipedia.ts`, `freeFilms.ts`, `homeFilms.ts`. |
| [shared/](shared/) | Code shared cleanly between frontend & backend: `sampleCatalog.ts`, `licensedFilms.ts`, `moviepalContext.ts`, `watchTimeline.ts`, `roomReactions.ts`, `voiceNotes.ts`. |
| [scripts/verify-local.mjs](scripts/verify-local.mjs) | Master local verification script (typechecks + all `verify-*.mjs` tests). |

---

### 3. Essential Commands for Contributors

```bash
# 1. Install dependencies
npm install

# 2. Run frontend + backend together in watch mode
npm run dev

# 3. Run typechecks and all local automated checks (safe: does not touch your app DB)
node scripts/verify-local.mjs

# 4. Build the frontend bundle (required before using Start Movie Time.cmd after UI edits)
npm run build

# 5. Typecheck only the backend
npm run typecheck:api
```

---

### 4. Helpful Things to Know Before Coding

1. **Always put new backend code in `backend/`, not `server/`:** `server/index.ts` is kept only as a compatibility entry for legacy local setups.
2. **Keep API keys server-side:** Never expose `TMDB_API_KEY` or secrets in `VITE_*` variables. Frontend calls `/api/catalog/*` and the backend adds the bearer token.
3. **Sessions & CSRF protection:** Mutations from the frontend send an `X-Movie-Time-User` header matching the active cookie session (`backend/index.ts`), and account/social routes enforce `application/json` and rate limits.
4. **Watchlist / room sync uses Socket.IO + `/api/state`:** When adding new room features, inspect how `RoomScreening.tsx` and `backend/realtime/roomScreening.ts` authenticate sockets via the session cookie and validate `canChat(userId, roomId)`.
5. **More technical design context:** Read [docs/MOVIE-TIME-IMPLEMENTATION-NOTES.md](docs/MOVIE-TIME-IMPLEMENTATION-NOTES.md) for architectural guidelines on sync playback, WebRTC calls, and genre trending.
