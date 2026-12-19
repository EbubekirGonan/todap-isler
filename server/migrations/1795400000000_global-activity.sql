-- Up Migration

ALTER TABLE activity_log DROP CONSTRAINT activity_log_entity_type_check;
ALTER TABLE activity_log ADD CONSTRAINT activity_log_entity_type_check
  CHECK (entity_type IN (
    'project',
    'team',
    'association_tile',
    'event',
    'survey',
    'forum_topic',
    'forum_entry',
    'announcement',
    'announcement_comment'
  ));

-- Down Migration

ALTER TABLE activity_log DROP CONSTRAINT activity_log_entity_type_check;
ALTER TABLE activity_log ADD CONSTRAINT activity_log_entity_type_check
  CHECK (entity_type IN ('project', 'team'));
