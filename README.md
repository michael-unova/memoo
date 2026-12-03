# Memoo

Your team, your posts, your memories. A lightweight team social app (PWA) built with React, TypeScript, Vite and Firebase.

**Step 1 (this version):** Google sign-in with a team invite code, profiles (photo, preferred name, unique @nickname), feed with post types (Info, Event, Dress code, Urgent for team leads), photos and voice notes, automatic **Seen by** (a post counts as seen after 2 seconds on screen), reactions and comments, private and group chats with sent / delivered / seen / typing, photos of any format (HEIC included) and voice notes in chats, online status, humeur (mood, clears after 24 h), personal calendar, About page, team admin, installable app with push notifications (Android and iPhone).

**Next:** stories, event albums, ideas and votes, music on photos (step 2); real-time games with room chat (step 3).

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

If your Firestore location is not `europe-west1`, change the region in `functions/src/index.ts` first.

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

## Privacy

Messages, photos and voice notes stay in this Firebase project. Only members can read posts; only the people in a chat can read its messages and media. Nothing is shared with any other app.
