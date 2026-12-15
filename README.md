# Movie Time

Movie Time is a full-stack movie discovery, social watchlist, and synchronized watch-party web app built with **React**, **TypeScript**, **Vite**, **Express**, **Socket.IO**, **WebRTC**, and **SQLite**.

> New to the project? Read the **[Newcomer Walkthrough](WALKTHROUGH.md)** in this folder for a guided tour for both first-time users and new contributors, or see [START HERE.txt](START%20HERE.txt) for the one-click Windows launcher.

---

## Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Quick Start](#quick-start)
- [How to Use](#how-to-use)
- [Environment Variables](#environment-variables)
- [Project Structure](#project-structure)
- [Available Scripts & Verification](#available-scripts--verification)
- [Deployment Notes](#deployment-notes)
- [Media & Privacy Notes](#media--privacy-notes)

---

## Features

### Discovery & Streaming Lookup
- **Cinema Home & Spotlight (`/`)**: Interactive featured-film hero carousel (keyboard arrow keys and touch swipe), `Trending Now`, `Your Watchlist`, `Pick of the day`, `Most wanted` rankings, and `Free to Watch` shelves.
- **Global Quick Search (`Ctrl+K` / `⌘+K`)**: Instant modal search across the bundled sample catalog by title, genre, or year, with a direct jump to online results in Explore.
- **Explore (`/explore`)**: Filter and sort the bundled 20-film sample catalog, favorite films, add them to your watchlist, or vote for watch intent.
- **Free to Watch (`?free=1` or the Watch button)**: Fetches public regional free and ad-supported streaming offers via JustWatch (`IN`, `US`, `GB`, `CA`, `AU`) with a 15-minute server cache — **no API key required**.
- **Live Movies & Anime Catalog**: Expand **Browse live movies and anime** in Explore to search and filter TMDB movies and Japanese anime, and inspect regional provider availability (`Subscription`, `Free`, `With ads`, `Rent`, `Buy`) when `TMDB_API_KEY` is configured.
- **Open Cinema (`/watch-online`)**: Watch 10 official open-licensed or creator-uploaded films (Blender Foundation shorts, Shingo Tamagawa's *PUPARIA*, and Kuman Pictures' full-length feature *Pendatang*) via credited Wikimedia Commons WebM streams or `youtube-nocookie.com` embeds. External players load only after an explicit click.

### AI-Free Movie Assistant
- **MoviePal (`/moviepal`)**: Conversational movie discovery assistant powered by local catalog recommendations (using your saved genres, favorites, and watchlist) and live **Wikipedia** lookups — **no paid OpenAI/LLM key required**. Chat history stays in your browser's `localStorage`.

### Watch Parties, Rooms & Live Calls
- **Public & Private Rooms (`/rooms`, `/rooms/:id`)**: Create public rooms or invite-only private rooms with configurable member limits (2–500). Private invite codes are validated server-side.
- **Real-Time Room Chat & Suggestions**: Socket.IO-powered live text chat, room movie recommendations, and member voting on room suggestions.
- **Synchronized Screening ("Watch together")**: Room hosts can pick an Open Cinema film and control shared play, pause, and seek timestamps over Socket.IO; late joiners automatically sync to the current playback snapshot, and members can send **live emoji reactions**.
- **1-on-1 Video & Audio Calls**: Opt-in WebRTC peer-to-peer calls inside rooms (with incoming call accept/decline, mute, camera toggle, and hang-up controls).
- **Watch Together Schedule (`/watch-together`)**: Plan and share upcoming watch sessions linked to your joined rooms.

### Communities, Leaderboards & Social
- **Genre Communities (`/communities`, `/communities/:name`)**: Explore 9 genre hubs (*Sci-Fi Universe*, *Horror After Dark*, *Action Station*, *Romance & Roses*, *The Comedy Club*, *Animation Nation*, *Thriller Society*, *Cinema Paradiso*, *Classic Film Club*) with sample discussions and community picks.
- **Leaderboards & Genre Trending (`/leaderboards`)**: Daily, weekly, and monthly watch-intent voting (deduplicated to one vote per user per movie per period) alongside a **Trending by genre** board combining recent votes, public room picks, and optional TMDB ratings.
- **Accounts, Friends & Watchlist Sharing (`/social`, `/profile`)**:
  - Starts instantly with a persistent browser **guest session** (HttpOnly cookie + SQLite).
  - Upgrade seamlessly to a registered account (username + salted & hashed password) while keeping your existing guest watchlist, favorites, profile, and rooms.
  - Find people by `@username`, follow users, send/accept friend requests, publish posts (`Friends`, `Followers`, `All signed-in members`, or `Only me`), selectively share or revoke watchlist access, and block users.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React, TypeScript, Vite, React Router, Motion, Lucide Icons, Socket.IO Client |
| **Backend** | Node.js (22+ recommended), Express 5, Socket.IO, Zod, Helmet, CORS, Express Rate Limit |
| **Database** | SQLite via `sql.js` (persisted to disk) |
| **Real-Time & Media** | Socket.IO (chat, screening sync, reactions, WebRTC signaling), WebRTC (`RTCPeerConnection`), YouTube IFrame API / HTML5 `<video>` |
| **External Data** | Wikipedia API (MoviePal lookups), JustWatch public listings (Free to Watch), TMDB API (optional live catalog & providers) |

---

## Quick Start

### Prerequisites
- **Node.js 22 LTS or newer** and `npm`

### Option A: Development Mode (Recommended for Contributors)

```bash
git clone <your-repo-url>
cd "Movie Time"
npm install
npm run dev
```

Open **http://127.0.0.1:5173** in your browser.
- Vite runs the frontend on port `5173` and proxies `/api` and `/socket.io` to the Express/Socket.IO backend on port `4000`.
- SQLite writes to `data/movie-time.sqlite` by default (configurable via `DATA_DIR`).

### Option B: Windows One-Click Launcher

On Windows, double-click **`Start Movie Time.cmd`** (and leave the terminal window open while using the app):
- Installs dependencies via `npm ci` if missing, builds `dist/` if needed, and starts a self-contained local server at **http://127.0.0.1:5185**.
- Stores its own database separately in `%LOCALAPPDATA%\Movie Time\data` so it doesn't collide with your development database.
- Press `Ctrl+C` in the launcher window to stop the server.

> **Note:** If you edit frontend files and want the changes reflected in `Start Movie Time.cmd`, run `npm run build` first.

---

## How to Use

1. **Browse & Save Films**:
   - Use the **Home** spotlight arrows (or swipe) to browse featured films, click `+` to add to your watchlist, or press `Ctrl+K` (`⌘+K`) anywhere to search.
   - Open any movie card to read its summary, favorite it, vote *"I want to watch this"*, recommend it to a joined room, or click **Watch** to check free streaming options.
2. **Watch Open Films**:
   - Visit **Explore → Watch full films in Open Cinema** (or `/watch-online`) to stream official open-licensed shorts and features directly in the browser.
3. **Ask MoviePal**:
   - Open **MoviePal** in the top navigation bar and ask for recommendations by mood, genre, or similar film (e.g., *"Recommend a thoughtful sci-fi movie"*), or ask it to look up plot/cast facts on Wikipedia.
4. **Host a Watch Party**:
   - Click **Create room** in the top bar, choose **Public** or **Private**, and optionally pick a movie.
   - Inside a joined room (`/rooms/:id`), you can chat in real time, vote on movie suggestions, copy an invite link (**Invite**), start an Open Cinema **Watch together** screening (host controls Play/Pause/Seek), send live emoji reactions, or start an opt-in **1-on-1 video call** with another member.
5. **Create an Account & Connect with Friends**:
   - Open the profile menu (top right) → **Friends & account** (`/social`) to register a username (`3–24` lowercase letters, digits, or underscores starting with a letter) and a password (`12–128` characters).
   - Registering automatically transfers your current guest rooms, favorites, watchlist, and MoviePal browser thread to your new account.

---

## Environment Variables

Copy `.env.example` to `.env` if you want to customize settings:

```bash
cp .env.example .env
```

| Variable | Default | Description |
| --- | --- | --- |
| `TMDB_API_KEY` | *(empty)* | Optional TMDB Read Access Token (Bearer token). Enables **Browse live movies and anime** and regional watch providers in Explore, plus TMDB ratings in Genre Trending. |
| `PORT` | `4000` | Port for the Express + Socket.IO API server (`Start Movie Time.cmd` uses `5185`). |
| `CORS_ORIGIN` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed browser origins for API requests and Socket.IO. |
| `DATA_DIR` | `./data` | Directory where `movie-time.sqlite` is stored. |
| `VITE_API_BASE_URL` | *(empty)* | Build-time frontend API origin. Leave empty for same-origin/proxy setups; set only for cross-origin deployments. |
| `VITE_STUN_URL` | *(empty)* | Optional STUN server URL for WebRTC peer connections in room calls. |

> Keep `.env` and API tokens out of version control and synced folders.

---

## Project Structure

```text
Movie Time/
├── backend/
│   ├── index.ts                     # Express + Socket.IO server entry point
│   ├── integrations/                # External APIs (TMDB, Wikipedia, JustWatch/freeFilms, homeFilms)
│   ├── persistence/store.ts         # SQLite schema & queries (sql.js)
│   ├── realtime/                    # Socket.IO handlers (screening sync, reactions, WebRTC signaling)
│   ├── routes/                      # REST routes (accounts, social, catalog, moviepal, trending, voice notes)
│   └── services/                    # Password hashing, social profiles, genre momentum, watchlist sharing
├── frontend/
│   └── src/
│       ├── App.tsx                  # Main router, pages (Home, Explore, MoviePal, Rooms, Leaderboards, Profile)
│       ├── main.tsx                 # React root & /watch-online route split
│       └── features/
│           ├── calls/               # 1-on-1 WebRTC RoomCallPanel
│           ├── catalog/             # Live TMDB catalog & regional providers
│           ├── cinema/              # Navigation, Spotlight, Discovery, MovieShelf, Watch modal
│           ├── leaderboards/        # GenreTrending widget
│           ├── moviepal/            # MoviePal API client
│           ├── playback/            # Open Cinema page, RoomScreening sync player, RoomReactions
│           └── social/              # Accounts, friends, followers, posts & watchlist sharing UI
├── shared/                          # Shared types, sample catalog, Open Cinema list, sync & context helpers
├── scripts/                         # Desktop launcher & verification test suite (verify-*.mjs)
├── docs/                            # Implementation notes, artwork & cinema QA references
├── server/index.ts                  # Compatibility entry for legacy local dev setup (put new work in backend/)
├── START HERE.txt                   # Quick-start note for the Windows launcher
├── Start Movie Time.cmd             # One-click Windows desktop launcher
├── WALKTHROUGH.md                   # Guided walkthrough for first-time users & new contributors
├── render.yaml                      # Render deployment blueprint (API + persistent disk)
└── vercel.json                      # Vercel SPA rewrite configuration
```

---

## Available Scripts & Verification

| Command | Purpose |
| --- | --- |
| `npm run dev` | Runs Vite frontend (`5173`) and `tsx watch backend/index.ts` (`4000`) concurrently. |
| `npm run api` | Runs only the backend API server in watch mode. |
| `npm run start` | Starts the backend server without watch mode (used in production). |
| `npm run build` | Type-checks frontend (`tsc -b`) and builds production bundle into `dist/`. |
| `npm run typecheck:api` | Type-checks the backend (`tsconfig.server.json`). |
| `node scripts/verify-local.mjs` | Runs frontend & backend TypeScript checks plus all local `scripts/verify-*.mjs` fixture/API/realtime tests without touching your application database. |

---

## Deployment Notes

`render.yaml` (backend API with a persistent `/var/data` disk) and `vercel.json` (frontend SPA rewrites) are included as starting templates; nothing is deployed automatically by this repository.

- **Same-site proxy recommended**: Serve the frontend and `/api` + `/socket.io` under the same site when possible so browsers accept HttpOnly session cookies reliably.
- **Cross-origin setup**: If hosting frontend and API on separate origins, set `VITE_API_BASE_URL` at Vite build time and set `CORS_ORIGIN` to the exact frontend origin over **HTTPS**.
- **WebRTC calls**: Cross-network 1-on-1 video calls require a configured STUN/TURN relay (`VITE_STUN_URL` / production TURN credentials); local LAN/same-machine calls work directly.
- **Passwords**: Account passwords are salted and hashed locally; there is currently no email/password-recovery flow.

---

## Media & Privacy Notes

- Movie Time **does not host commercial films**. Catalog items link to authorized external streaming providers or trailers; Open Cinema titles play via official creator YouTube embeds or credited Creative Commons copies on Wikimedia Commons.
- Visible MoviePal chat history is stored locally in the browser (`localStorage`). Wikipedia lookups send only selected search terms, never your conversation history.
- Genre Trending uses recent unique-member votes and explicit public room picks — private room chats are never analyzed.
