-- Up Migration

CREATE TABLE forum_topics (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title text NOT NULL,
  created_by bigint NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX forum_topics_updated_at_idx ON forum_topics (updated_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE forum_entries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  topic_id bigint NOT NULL REFERENCES forum_topics (id) ON DELETE RESTRICT,
  user_id bigint NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX forum_entries_topic_created_idx
  ON forum_entries (topic_id, created_at DESC, id DESC)
  WHERE deleted_at IS NULL;

CREATE TABLE forum_entry_stars (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entry_id bigint NOT NULL REFERENCES forum_entries (id) ON DELETE RESTRICT,
  user_id bigint NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);

CREATE UNIQUE INDEX forum_entry_stars_active_member_key
  ON forum_entry_stars (entry_id, user_id)
  WHERE ended_at IS NULL;
CREATE INDEX forum_entry_stars_active_entry_idx
  ON forum_entry_stars (entry_id)
  WHERE ended_at IS NULL;
CREATE INDEX forum_entry_stars_active_user_idx
  ON forum_entry_stars (user_id, started_at DESC)
  WHERE ended_at IS NULL;

-- Down Migration

DROP TABLE forum_entry_stars;
DROP TABLE forum_entries;
DROP TABLE forum_topics;
