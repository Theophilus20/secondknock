-- Secondknock outcome tables. They live in the Meko datapack's Postgres and decide
-- which memories are trusted. Kept to plain Postgres so it runs on YugabyteDB YSQL.

CREATE TABLE IF NOT EXISTS technician (
  id          text PRIMARY KEY,
  name        text NOT NULL,
  code_hash   text NOT NULL,
  is_sample   boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS device (
  id        text PRIMARY KEY,
  brand     text NOT NULL,
  model     text NOT NULL,
  category  text NOT NULL,
  UNIQUE (brand, model, category)
);

CREATE TABLE IF NOT EXISTS fix (
  id             text PRIMARY KEY,
  ref            text NOT NULL UNIQUE,
  device_id      text NOT NULL REFERENCES device(id),
  symptom        text NOT NULL,
  cause          text NOT NULL,
  steps          text NOT NULL,
  parts          text NOT NULL DEFAULT '',
  cost           numeric(10,2),
  memory_id      text,
  shared         boolean NOT NULL DEFAULT false,
  state          text NOT NULL DEFAULT 'unproven'
                 CHECK (state IN ('unproven','proven','failed','retired')),
  logged_by      text NOT NULL REFERENCES technician(id),
  retired_into   text,
  is_sample      boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL,
  -- The language it was logged in, and its text in others: {"es": {"symptom", "cause", "steps", "parts"}}.
  lang           text NOT NULL DEFAULT 'en',
  translations   text NOT NULL DEFAULT '{}'
);

-- Private. Nothing in this table is ever sent to memory.
CREATE TABLE IF NOT EXISTS customer (
  id     text PRIMARY KEY,
  name   text NOT NULL DEFAULT '',
  phone  text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS job (
  id               text PRIMARY KEY,
  technician_id    text NOT NULL REFERENCES technician(id),
  conversation_id  text NOT NULL,
  category         text,
  model            text NOT NULL DEFAULT '',
  complaint        text NOT NULL,
  questions_asked  integer NOT NULL DEFAULT 0,
  status           text NOT NULL DEFAULT 'open',
  transcript       text NOT NULL DEFAULT '[]',
  opened_at        timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS repair (
  id             text PRIMARY KEY,
  fix_id         text NOT NULL REFERENCES fix(id),
  technician_id  text NOT NULL REFERENCES technician(id),
  job_id         text REFERENCES job(id),
  customer_id    text REFERENCES customer(id),
  -- The device on the bench. The same fix is used on many models, so it can differ from the fix's own.
  device_id      text REFERENCES device(id),
  cost           numeric(10,2),
  -- Set when this repair described a known fix's fault in new words. Memory keeps each wording.
  wording        text NOT NULL DEFAULT '',
  memory_id      text,
  is_sample      boolean NOT NULL DEFAULT false,
  logged_at      timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS followup (
  id           text PRIMARY KEY,
  fix_id       text NOT NULL REFERENCES fix(id),
  repair_id    text NOT NULL UNIQUE REFERENCES repair(id),
  due_at       timestamptz NOT NULL,
  ready_at     timestamptz,
  answered_at  timestamptz,
  held         boolean,
  answered_by  text CHECK (answered_by IN ('customer','technician')),
  note         text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS approval (
  id          text PRIMARY KEY,
  fix_id      text NOT NULL REFERENCES fix(id),
  approver    text NOT NULL REFERENCES technician(id),
  decision    text NOT NULL CHECK (decision IN ('approve','reject')),
  note        text NOT NULL DEFAULT '',
  decided_at  timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS trace (
  id          text PRIMARY KEY,
  job_id      text NOT NULL REFERENCES job(id),
  payload     text NOT NULL,
  created_at  timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS model_usage (
  id             text PRIMARY KEY,
  job_id         text NOT NULL REFERENCES job(id),
  model          text NOT NULL,
  input_tokens   integer NOT NULL,
  output_tokens  integer NOT NULL,
  steps          integer NOT NULL,
  ms             integer NOT NULL,
  used_memory    boolean NOT NULL,
  created_at     timestamptz NOT NULL
);

-- A technician's own Meko key, sealed with SESSION_SECRET.
CREATE TABLE IF NOT EXISTS meko_key (
  technician_id  text PRIMARY KEY REFERENCES technician(id),
  sealed         text NOT NULL,
  added_at       timestamptz NOT NULL
);

-- Manuals added by technicians. Their text is in Meko; a passage from a manual that isn't listed here is not shown.
CREATE TABLE IF NOT EXISTS manual (
  id          text PRIMARY KEY,
  ref         text NOT NULL UNIQUE,
  title       text NOT NULL,
  maker       text NOT NULL DEFAULT '',
  category    text NOT NULL,
  url         text NOT NULL DEFAULT '',
  pages       integer NOT NULL,
  added_by    text NOT NULL REFERENCES technician(id),
  created_at  timestamptz NOT NULL
);

-- Photos of real devices. They never go to Meko. Others see one only after a second person approved it.
CREATE TABLE IF NOT EXISTS photo (
  id          text PRIMARY KEY,
  repair_id   text NOT NULL UNIQUE REFERENCES repair(id),
  bytes       bytea NOT NULL,
  width       integer NOT NULL,
  height      integer NOT NULL,
  -- Where the fault was, in percent of the picture. Null when nobody pointed at it.
  x           real,
  y           real,
  shared      boolean NOT NULL DEFAULT false,
  decided     boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL
);

-- Corrected wording for the interface. A second person has to agree before anyone sees it.
CREATE TABLE IF NOT EXISTS wording (
  id          text PRIMARY KEY,
  lang        text NOT NULL,
  key         text NOT NULL,
  body        text NOT NULL,
  said_by     text NOT NULL REFERENCES technician(id),
  agreed_by   text REFERENCES technician(id),
  dropped     boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS signin_try (
  name      text NOT NULL,
  tried_at  timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS setting (
  key    text PRIMARY KEY,
  value  text NOT NULL
);

-- The public demo only. How often it asked Meko each day, and visitors' notes to take back out at night.
CREATE TABLE IF NOT EXISTS demo_ask (
  day  text PRIMARY KEY,
  n    int NOT NULL
);
CREATE TABLE IF NOT EXISTS demo_note (
  id               text PRIMARY KEY,
  local_id         text NOT NULL,
  conversation_id  text NOT NULL
);

-- Databases made before a repair kept its own device, and a fix its language and translations.
ALTER TABLE repair ADD COLUMN IF NOT EXISTS device_id text REFERENCES device(id);
ALTER TABLE fix ADD COLUMN IF NOT EXISTS lang text NOT NULL DEFAULT 'en';
ALTER TABLE fix ADD COLUMN IF NOT EXISTS translations text NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS followup_fix ON followup (fix_id);
CREATE INDEX IF NOT EXISTS followup_open ON followup (due_at) WHERE answered_at IS NULL;
CREATE INDEX IF NOT EXISTS repair_fix ON repair (fix_id);
CREATE INDEX IF NOT EXISTS repair_time ON repair (logged_at);
CREATE INDEX IF NOT EXISTS trace_job ON trace (job_id);
CREATE INDEX IF NOT EXISTS wording_lang ON wording (lang, key);
