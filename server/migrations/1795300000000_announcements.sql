-- Up Migration

CREATE TABLE announcements (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 10000),
  created_by bigint NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  ends_on date,
  is_pinned boolean NOT NULL DEFAULT false,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX announcements_created_at_idx
  ON announcements (created_at DESC, id DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX announcements_active_pinned_idx
  ON announcements (is_pinned DESC, created_at DESC, id DESC)
  WHERE deleted_at IS NULL AND archived_at IS NULL;

CREATE TABLE announcement_comments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  announcement_id bigint NOT NULL REFERENCES announcements (id) ON DELETE RESTRICT,
  user_id bigint NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX announcement_comments_announcement_created_idx
  ON announcement_comments (announcement_id, created_at, id)
  WHERE deleted_at IS NULL;

-- Down Migration

DROP TABLE announcement_comments;
DROP TABLE announcements;
