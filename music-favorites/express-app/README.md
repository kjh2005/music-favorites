# Music Favorites — Express and Supabase

This version uses the server-based approach from HW3: the browser sends requests
to Express, and Express communicates with Supabase. It keeps the existing HTML,
CSS, JavaScript design; it does not convert the frontend to React. Python is no
longer needed to run this version.

## Start here on your Mac

1. Unzip this download. Keep your previous working demo as a backup.
2. Open Terminal. Type cd followed by a space, drag the extracted
   music-favorites-express folder into Terminal, and press Return.
3. Run:

       npm install
       cp .env.example .env

   Node 22 or newer is required. Check with node -v. You previously installed
   Node for HW3; npm install installs this project's dependencies.
4. Open the extracted folder in VS Code. Open .env and replace the placeholders:

       SUPABASE_URL=https://your-project.supabase.co
       SUPABASE_SERVICE_ROLE_KEY=your_service_role_or_secret_key
       PORT=5001
       APP_ORIGIN=http://localhost:5001

   One server-only service-role/secret key is used for both jobs, through
   separate Supabase clients. Each password request gets its own auth client;
   a separate client handles database operations. No anon key is required.
   The URL and key stay on the server. The browser receives no Supabase key.
   Use the replacement secret key if the previous secret was exposed in browser
   config.js. Do not reuse the exposed key. Never upload .env to GitHub.
5. In the SAME Supabase project, run supabase-setup.sql in SQL Editor if you
   have not already run the file from the earlier upgrade. It uses the same
   music_favorites table and does not delete existing favorites or HW3 tables.
6. In Supabase Authentication > URL Configuration, add http://localhost:5001 to
   Redirect URLs. Keep existing HW3 URLs if sharing the HW3 project. Ensure the
   Email provider is enabled. Supabase handles confirmation emails; this app
   does not require school-domain email addresses unless you add that rule.
7. Run:

       npm start

   Open http://localhost:5001. Keep Terminal running. Use localhost consistently,
   not 127.0.0.1, because cookie/origin settings must match the configured URL.
8. Click Log in or Create account. If confirmation is enabled, check your inbox
   and junk folder, confirm the email, then return to the app and log in.

If port 5001 is occupied, stop this server with Control+C, change PORT to 5002
and APP_ORIGIN to http://localhost:5002 in .env, add that redirect URL in Supabase,
and run npm start again. Do not run demo.py or serve public/index.html directly.

## What changed from the previous download

- Express server.js replaces Python demo.py as the running backend.
- Only public/ is exposed to the browser. .env is outside it.
- public/index.html calls Express endpoints rather than connecting to Supabase.
- Express verifies the session with Supabase getUser before any favorites query.
- The verified user's ID is supplied by Express on insert, select and delete.
  A user_id sent in the browser's request body is never used for ownership.
- The secret client is separate from per-request login clients. Login cannot
  accidentally change the identity used by the elevated database client.
- Supabase passwords and access/refresh tokens stay on the server. The browser
  gets a random session ID in an HttpOnly cookie.
- The 15-song starter collection, iTunes catalog search, genre filters, and
  visual style are retained. New favorites are in Supabase, not SQLite.
- Old config.js and its Supabase browser-library script are not used here.

## Routes to show in class

| User action | Request | Server action |
|---|---|---|
| Register | POST /api/auth/signup | Supabase signUp; returns confirmation status |
| Log in | POST /api/auth/login | Supabase signInWithPassword; creates server session |
| Open/reload app | GET /api/auth/session | Checks session and verifies user with getUser |
| Browse starter songs | GET /api/songs | Returns starter metadata |
| Search live catalog | GET /api/search?q=SWV | Calls iTunes API, returns up to 50 results |
| Open My Favorites | GET /api/favorites | Verifies user, selects only their rows |
| Tap an empty heart | POST /api/favorites | Verifies user; inserts with their user_id |
| Tap a filled heart | DELETE /api/favorites/:id | Verifies user; deletes their matching row |
| Log out | POST /api/auth/logout | Deletes server session and clears cookie |

Track IDs are stable identifiers such as itunes:123. The same recording may
have multiple catalog entries. The starter collection uses separate demo IDs.
Song cards include an Apple Music embedded preview player. Press Preview on a live search result, then press play in the player. Preview availability varies. The starter collection has Find preview buttons that search the live catalog. No full audio playback or album artwork download is implemented. Closing the preview removes the iframe to stop playback. The app does not store audio files.

## Test before the final update

1. Log in as account A and save a song. Refresh and check My Favorites.
2. Search SWV, save a live result, refresh, and confirm it remains saved.
3. Remove it and check that it stays removed after refreshing.
4. Log out. My Favorites should hide A's data and ask for login.
5. Log in as account B. Its favorites should be separate.
6. Return to account A. Its remaining favorites should still be there.
7. Confirm the matching user_id rows in Supabase Table Editor.
8. Try a wrong password; a clear error should appear.

## GitHub

Do NOT replace your repository blindly. After testing, add this version in an
express-app folder in your existing repo. Commit source files, public/,
package.json, package-lock.json, .env.example, supabase-setup.sql, README.md, and
test/. Leave out .env and node_modules/. The included .gitignore handles them.
Your previous browser-demo can stay as a backup. A feature/supabase-login branch
and PR would document this change for your professor.

## Verification and limits

npm test passed automated route tests with mocked Supabase clients. The tests
check user isolation, rejection of forged sessions, ignores of browser-supplied
ownership, duplicate prevention, delete isolation, logout, cross-origin request
rejection, and that private files cannot be downloaded. Catalog mapping/cache
checks also passed. Supabase login and email delivery against YOUR project still
need the real .env configuration and the manual tests above. No end-to-end
browser visual test was performed in this environment.

Sessions are stored in server memory for this local class demo. Restarting
Express logs users out, but their favorites remain in Supabase. This session
store is not suitable for multiple server instances; use a persistent session
store before scaling deployment. For HTTPS hosting set NODE_ENV=production and
APP_ORIGIN to the deployed HTTPS URL so the session cookie is Secure.

## References

https://supabase.com/docs/reference/javascript/auth-getuser
https://supabase.com/docs/reference/javascript/auth-signinwithpassword
https://supabase.com/docs/reference/javascript/auth-signup
https://supabase.com/docs/guides/getting-started/api-keys
https://expressjs.com/en/starter/static-files/
https://performance-partners.apple.com/search-api


## Deploy this project on Render for the second update

1. Test locally, commit the updated source, and push feature/supabase-login.
   Create the PR if it is not already open, then merge it into main after testing.
2. In Render, choose New > Web Service, connect your music-favorites GitHub repo,
   and select main. This is a Node web service, not a Static Site.
3. Use Root Directory: music-favorites/express-app if that is the folder shown in
   your GitHub repo. It must be the directory containing package.json/server.js.
   Build Command: npm ci. Start Command: npm start. Health Check Path: /api/health.
4. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Render's Environment settings.
   Use the same project as the SQL setup. Set NODE_ENV=production. No anon key is
   required. Do not put .env into GitHub. Let Render provide PORT.
5. For APP_ORIGIN, use the exact HTTPS URL assigned to THIS new Render service.
   You can omit APP_ORIGIN on Render: the server then uses RENDER_EXTERNAL_URL.
   Do not keep http://localhost:5001 as the deployed APP_ORIGIN.
6. Add the deployed HTTPS origin in Supabase Authentication > URL Configuration
   > Redirect URLs. Set Site URL to it for this project's default confirmation
   destination if appropriate; preserve HW3 settings when sharing a project.
7. Deploy, then open the public onrender.com URL. Test sign-in, song search,
   save/remove, reload persistence, log out, and a second account. Your laptop
   server can be stopped: the deployed website must work independently.
8. Test a song preview on the deployed site. Apple supplies the embedded player;
   playback can depend on track availability, network restrictions, browser
   settings, and region. Do not promise full songs or automatic playback.
9. Open the URL a few minutes before class in case the hosting service needs to
   wake up. Server restarts log users out; Supabase keeps their favorites.

Demo sequence (3-4 minutes): open deployed URL, log in, search SWV, save Weak,
show My Favorites and refresh. Optionally show the Apple Music preview. Explain
POST /api/favorites -> requireUser/getUser -> insert verified user_id + track_id
into Supabase -> GET /api/favorites filters by the verified user. Explain how
this differs from the original Tkinter/SQLite plan. End with remaining polish
and session-store improvements. Do not claim deployment until the URL works.

Apple preview documentation:
https://artists.apple.com/support/1117-apple-music-marketing-tools
Render deployment:
https://render.com/docs/deploy-node-express-app
