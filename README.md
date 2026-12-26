# Krikbuzz Live

A live cricket match centre: a scoreboard that updates on every ball, commentary, over predictions with a leaderboard, fan chat, and "Ask the match".

- Live link: https://15-252-255-235.sslip.io
- Design and trade-offs: [ARCHITECTURE.md](ARCHITECTURE.md)

## Run it

Needs Node 20 or newer and Postgres.

```
cd server
npm install
cp .env.example .env      # then fill it in
npm start

cd ../web
npm install
npm run build             # the server now serves the app on http://localhost:4000
```

For work on the web app, run `npm run dev` in `web` while the server runs.

## Deploy it

On a new Ubuntu 24.04 server with ports 80 and 443 open, run [deploy/setup-aws.sh](deploy/setup-aws.sh). Run it again to update. `vercel.json` hosts the web app on Vercel and points it at that server.

## Test it

```
cd server
npm test                                   # uses TEST_DATABASE_URL and wipes it
npm run load -- https://your-live-link     # 50 fans, every ball within 1 s, then a replay
```

## Test logins

- Fan: create one in the app
- Admin, for this contest only: `judge@example.com` / `wh6x3q5g4b7okpjv`

The admin can bowl extra balls with `POST /api/matches/demo/simulate`. On your own server, set `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

## Feature status

| Item | Status |
|---|---|
| M1 Auth and roles | Done |
| M2 Live feed and scorecard | Done |
| M3 Realtime and replay | Done |
| M4 Predictions and leaderboard | Done |
| M5 Fan chat, rate limit, moderation | Done |
| M6 AI commentary and Ask the match | Done |
| M7 Product quality | Done |
| G1 Two instances with Redis | Done, off unless `REDIS_URL` is set |
| G2 Innings summary | Done |
| Bonus: offline scorecard (PWA) | Done |
| Bonus: voice Ask the match | Done, in browsers with speech recognition |
| Bonus: push notifications | Not built |

## AI usage log

| Date | Tool | Used for |
|---|---|---|
| 23 Dec | Claude | First version of the server, web app, tests and docs, from the brief |
| 23 Dec | Claude | AWS setup script, and fixes after testing with real Gemini: slow moderation, comparing players |
| 24 Dec | Claude | Label on the last match's summary, study notes for the walkthrough |
| 26 Dec | Claude | Pre-submission check, stricter chat limit and word list, and separate usage-limit pauses for commentary and live requests |

At run time the app uses Gemini for commentary, chat moderation, picking lookups for questions, and innings summaries.
