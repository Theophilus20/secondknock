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
  created_at     timestamptz NOT NULL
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

CREATE TABLE IF NOT EXISTS signin_try (
  name      text NOT NULL,
  tried_at  timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS setting (
  key    text PRIMARY KEY,
  value  text NOT NULL
);

-- Databases made before a repair kept its own device.
ALTER TABLE repair ADD COLUMN IF NOT EXISTS device_id text REFERENCES device(id);

CREATE INDEX IF NOT EXISTS followup_fix ON followup (fix_id);
CREATE INDEX IF NOT EXISTS followup_open ON followup (due_at) WHERE answered_at IS NULL;
CREATE INDEX IF NOT EXISTS repair_fix ON repair (fix_id);
CREATE INDEX IF NOT EXISTS repair_time ON repair (logged_at);
CREATE INDEX IF NOT EXISTS trace_job ON trace (job_id);
