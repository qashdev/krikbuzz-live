# Architecture

```mermaid
flowchart LR
  Fan[Web app] -- HTTP /api --> API
  Fan -- WebSocket /ws --> Hub
  Timer[Simulator, every 2.5 s] --> Bowl
  API -- admin simulate --> Bowl
  Bowl[Save ball + score over] --> DB[(Postgres)]
  Bowl --> Bus{Bus}
  API -- chat --> Bus
  Bus -- one instance --> Hub
  Bus -- many instances --> Redis[(Redis)] --> Hub
  Hub -- replay --> DB
  API --> DB
  AI[Gemini] -. background .-> DB
```

One Node process serves the web app, the API and the WebSocket.

## Data model

| Table | Key | Notes |
|---|---|---|
| users | id | Role is `fan` or `admin`. Signup always makes a fan |
| matches | id | `last_seq`, and the simulator's place (`game`, `next_idx`) |
| balls | match, seq | Everything about the ball and the score after it |
| predictions | match, game, innings, over, user | The key itself stops a second prediction |
| chat_messages | id | |
| commentary | hash of the ball's facts | AI lines, reused when the demo loops |
| innings_summaries | match, game, innings | |

The demo loops through 4 different matches. `game` counts loops. `seq` never resets.

## How a reconnecting fan gets missed balls

1. The app keeps the `seq` of the last ball it showed and connects with `since=<seq>`.
2. The server puts the fan in the room first and holds new balls in a waiting list.
3. It reads every ball after `since` from Postgres and sends them in order.
4. It sends the held balls, skipping any that step 3 already sent.

Reading first and joining second would lose a ball bowled in between. If Redis drops a message, the hub sees the jump in `seq` and fills it from Postgres.

## How the AI is stopped from inventing stats

- **Ask the match:** the AI never writes an answer. It picks from a fixed list of lookups. Code counts the stored balls and writes the sentence. If no lookup fits, the app refuses.
- **Commentary:** the AI gets only the bowler, batter and result. A line is dropped if it has any digit, another player's name, or a result that does not match the ball. A plain template line is shown instead.
- **Summary:** every number must be in the facts the AI was given. Limit: this check would not catch a true number used in the wrong place.

The AI never holds up a ball. Lines are written about 75 seconds before they are needed, and with no AI at all the app still works. If commentary hits Gemini's usage limit, only commentary pauses. Questions and moderation keep going.

## Predictions

Placing a prediction takes a shared lock on the match row and bowling takes an exclusive one, so an over cannot start between the check and the save. Points are given in the same transaction as the over's last ball. "The next one" is read as the bucket on either side.

## Trade-offs

- **Old balls are deleted.** The last 6 loops are kept (about an hour or more). Without this the table would pass a million rows by 31 January. A fan away longer starts from the current match.
- **The demo is scripted.** The same 4 matches repeat, which keeps AI use small. A private seed stops anyone reading the results from this repo.
- **Moderation fails open.** A slow Gemini call gets a backup request after 1.5 s. If neither answers within about 5 s, a word list decides alone, so subtle abuse can pass.
- **Chat, question and login limits are in memory.** With several instances they would need to move to Redis.

## What breaks first at 100,000 fans

1. **Fan-out from one process.** One ball becomes 100,000 sends on one CPU core, and memory and open-file limits are close behind. Fix: more instances behind a load balancer, using the Redis bus that is already here.
2. **Everyone reconnecting at once.** Each one reads from Postgres. The app already waits a random time. Next step: keep the current match's balls in memory and replay from there.
3. **Chat.** Every message goes to everyone. It would need smaller rooms or sampling.
