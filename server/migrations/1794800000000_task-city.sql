-- Up Migration

ALTER TABLE tasks ADD COLUMN city text;

-- Down Migration

ALTER TABLE tasks DROP COLUMN city;
