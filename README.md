# Memoo

Have fun and live before you die. A lightweight team social app (PWA) built with React, TypeScript, Vite and Firebase.

**Features**

- Google sign-in with a team invite code; profiles with photo, preferred name and unique @nickname; animated splash; sign-out confirmation.
- Feed with post types (Info, Event, Dress code, Urgent for team leads), up to 10 photos, voice notes, songs on photos, Spotify / YouTube links, reactions, comments.
- Automatic **Seen by**: a post counts as seen after 2 seconds on screen; authors and leads see who has not seen it yet.
- Private and group chats: sent, delivered, seen, typing, online status, photos of any format (HEIC included), voice notes.
- Stories (photo + song, 24 hours, viewers list) and **humeur** (mood, clears after 24 hours).
- Event albums: anyone creates one, everyone adds photos.
- Ideas per field (Events, Work, Office, Fun) with up / down votes, closing date, status and comments.
- Music: team artists upload their own songs (rights checkbox); admins add royalty-free library tracks (for example from Pixabay); famous songs through official Spotify / YouTube players.
- Live games: chess (legal moves, 10-minute clocks, draw offers), loto (90 numbers, Quine and Carton plein), morpion. Anyone can watch, and players and watchers share a room chat. Invitations by notification and monthly fun points.
- Personal calendar, About page, team admin, installable PWA with push notifications (Android and iPhone).

## 1. Firebase project (one time)

1. Create a Firebase project on the **Blaze** plan (push notifications use Cloud Functions; the free quota still applies).
2. Pick **europe-west1** for everything:
   - Build › Authentication › Sign-in method › **Google** › Enable.
   - Build › Firestore Database › Create (location `europe-west1`).
   - Build › Realtime Database › Create (location `europe-west1`).
   - Build › Storage › Get started (same location).
3. Project settings › Your apps › add a **Web app**. Copy its config.
4. Project settings › Cloud Messaging › Web Push certificates › **Generate key pair**. Copy the key.
5. Authentication › Settings › **Authorized domains**: add your Cloudflare domain (e.g. `memoo.pages.dev` and any custom domain).
6. Firestore › Data: create collection `config`, document `app`, field `inviteCode` (string) with your team code.

## 2. Deploy rules, indexes and functions

```bash
npm install -g firebase-tools
firebase login
firebase use --add            # choose your project
cd functions && npm install && cd ..
firebase deploy --only firestore:rules,firestore:indexes,database,storage,functions
```

If your Firestore location is not `europe-west1`, change the region in `functions/src/index.ts` first. The `cleanupStories` function runs every hour with Cloud Scheduler (included in the Blaze plan's free quota).

## 3. Cloudflare Pages

Workers & Pages › Create › Pages › Connect to Git › choose this repo.

| Setting | Value |
| --- | --- |
| Framework preset | None |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Environment variable `NODE_VERSION` | `22` |

Add these environment variables (Production and Preview) from your Firebase web config:

```
VITE_FIREBASE_API_KEY
VITE_FIREBASE_AUTH_DOMAIN
VITE_FIREBASE_DATABASE_URL
VITE_FIREBASE_PROJECT_ID
VITE_FIREBASE_STORAGE_BUCKET
VITE_FIREBASE_MESSAGING_SENDER_ID
VITE_FIREBASE_APP_ID
VITE_FIREBASE_VAPID_KEY
```

`public/_redirects` sends every route to the app, and `public/_headers` keeps the service worker fresh.

## 4. First admin

1. Open the site, sign in with Google, enter the invite code and create your profile.
2. In Firestore › `users` › your document, set `role` to `admin`.
3. You now see **Team admin** in your profile: change the invite code, make people team leads (they can post **Urgent**), or remove someone.

## Local development

```bash
cp .env.example .env    # fill in the values
npm install
npm run dev
```

Checks: `npm run typecheck`, `npm test`, `npm run build`, and `npm --prefix functions run build`.

`smoke/index.html` (open it with `npm run dev`, then `/smoke/index.html?s=feed`) renders each main screen with a fake signed-in member, to check layouts without Firebase.

## Privacy

Messages, photos and voice notes stay in this Firebase project. Only members can read posts; only the people in a chat can read its messages and media. Nothing is shared with any other app.
