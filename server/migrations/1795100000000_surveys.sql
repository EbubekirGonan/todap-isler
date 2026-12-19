-- Up Migration

CREATE TABLE surveys (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title text NOT NULL,
  description text,
  is_anonymous boolean NOT NULL DEFAULT false,
  created_by bigint NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  closes_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX surveys_created_at_idx ON surveys (created_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE survey_questions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  survey_id bigint NOT NULL REFERENCES surveys (id) ON DELETE RESTRICT,
  prompt text NOT NULL,
  question_type text NOT NULL CHECK (question_type IN ('single_choice', 'multiple_choice', 'short_text', 'long_text', 'rating')),
  position integer NOT NULL CHECK (position >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, survey_id)
);

CREATE INDEX survey_questions_survey_position_idx ON survey_questions (survey_id, position);

CREATE TABLE survey_options (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  question_id bigint NOT NULL REFERENCES survey_questions (id) ON DELETE RESTRICT,
  label text NOT NULL,
  position integer NOT NULL CHECK (position >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, question_id)
);

CREATE INDEX survey_options_question_position_idx ON survey_options (question_id, position);

CREATE TABLE survey_responses (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  survey_id bigint NOT NULL REFERENCES surveys (id) ON DELETE RESTRICT,
  user_id bigint NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (survey_id, user_id),
  UNIQUE (id, survey_id)
);

CREATE INDEX survey_responses_survey_idx ON survey_responses (survey_id);

CREATE TABLE survey_answers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  response_id bigint NOT NULL REFERENCES survey_responses (id) ON DELETE RESTRICT,
  question_id bigint NOT NULL REFERENCES survey_questions (id) ON DELETE RESTRICT,
  text_value text,
  rating_value integer CHECK (rating_value BETWEEN 1 AND 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (response_id, question_id),
  UNIQUE (id, question_id)
);

CREATE INDEX survey_answers_question_idx ON survey_answers (question_id);

CREATE TABLE survey_answer_options (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  answer_id bigint NOT NULL,
  question_id bigint NOT NULL,
  option_id bigint NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  FOREIGN KEY (answer_id, question_id) REFERENCES survey_answers (id, question_id) ON DELETE RESTRICT,
  FOREIGN KEY (option_id, question_id) REFERENCES survey_options (id, question_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX survey_answer_options_active_key
  ON survey_answer_options (answer_id, option_id)
  WHERE ended_at IS NULL;
CREATE INDEX survey_answer_options_active_question_idx
  ON survey_answer_options (question_id, option_id)
  WHERE ended_at IS NULL;

-- Down Migration

DROP TABLE survey_answer_options;
DROP TABLE survey_answers;
DROP TABLE survey_responses;
DROP TABLE survey_options;
DROP TABLE survey_questions;
DROP TABLE surveys;
