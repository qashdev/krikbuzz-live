CREATE TABLE IF NOT EXISTS users (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- game + next_idx is the simulator's position. It lives here, not in memory,
-- so a restart carries on from the next ball.
CREATE TABLE IF NOT EXISTS matches (
  id       TEXT PRIMARY KEY,
  title    TEXT NOT NULL,
  team_a   TEXT NOT NULL,
  team_b   TEXT NOT NULL,
  status   TEXT NOT NULL DEFAULT 'live',
  last_seq INTEGER NOT NULL DEFAULT 0,
  game     INTEGER NOT NULL DEFAULT 1,
  next_idx INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS balls (
  match_id      TEXT NOT NULL REFERENCES matches(id),
  seq           INTEGER NOT NULL,   -- never resets, even when the demo loops
  game          INTEGER NOT NULL,   -- which loop of the demo match
  idx           INTEGER NOT NULL,   -- position inside that game
  innings       SMALLINT NOT NULL,
  over_no       SMALLINT NOT NULL,  -- 1 = first over
  ball_no       SMALLINT NOT NULL,  -- legal balls bowled in this over so far
  batting_team  TEXT NOT NULL,
  batter        TEXT NOT NULL,
  non_striker   TEXT NOT NULL,
  bowler        TEXT NOT NULL,
  bat_runs      SMALLINT NOT NULL,
  extras        SMALLINT NOT NULL,
  extra_type    TEXT CHECK (extra_type IN ('wide', 'noball', 'bye', 'legbye')),
  wicket_type   TEXT,
  innings_runs  SMALLINT NOT NULL,  -- score after this ball
  innings_wkts  SMALLINT NOT NULL,
  legal_balls   SMALLINT NOT NULL,
  target        SMALLINT,
  innings_over  BOOLEAN NOT NULL,
  match_over    BOOLEAN NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, seq),
  UNIQUE (match_id, game, idx)
);

-- The primary key is what enforces "one prediction per fan per over".
CREATE TABLE IF NOT EXISTS predictions (
  match_id    TEXT NOT NULL REFERENCES matches(id),
  game        INTEGER NOT NULL,
  innings     SMALLINT NOT NULL,
  over_no     SMALLINT NOT NULL,
  user_id     BIGINT NOT NULL REFERENCES users(id),
  bucket      TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  actual_runs SMALLINT,             -- stays empty if the over was never bowled
  points      SMALLINT,             -- empty until scored
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, game, innings, over_no, user_id)
);
CREATE INDEX IF NOT EXISTS predictions_user ON predictions (match_id, user_id);

CREATE TABLE IF NOT EXISTS chat_messages (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id   TEXT NOT NULL REFERENCES matches(id),
  user_id    BIGINT NOT NULL REFERENCES users(id),
  text       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_by_match ON chat_messages (match_id, id DESC);

-- fact_key is a hash of the ball's facts and its place in the innings, so a
-- line is only reused when the demo loops back to that same ball.
CREATE TABLE IF NOT EXISTS commentary (
  fact_key TEXT PRIMARY KEY,
  text     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS innings_summaries (
  match_id   TEXT NOT NULL REFERENCES matches(id),
  game       INTEGER NOT NULL,
  innings    SMALLINT NOT NULL,
  headline   TEXT NOT NULL,
  highlights JSONB NOT NULL,
  source     TEXT NOT NULL CHECK (source IN ('ai', 'template')),
  PRIMARY KEY (match_id, game, innings)
);
