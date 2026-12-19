-- Up Migration

CREATE TABLE events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title text NOT NULL,
  description text,
  city text,
  location text,
  all_day boolean NOT NULL DEFAULT false,
  repeat_weekly boolean NOT NULL DEFAULT false,
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  created_by bigint NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT events_end_after_start_check CHECK (end_at > start_at)
);

CREATE INDEX events_start_at_idx ON events (start_at) WHERE deleted_at IS NULL;
CREATE INDEX events_weekly_start_at_idx ON events (start_at) WHERE repeat_weekly AND deleted_at IS NULL;

-- Down Migration

DROP TABLE events;
