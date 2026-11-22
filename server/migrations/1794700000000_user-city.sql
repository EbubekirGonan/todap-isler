-- Up Migration

-- Üyenin bulunduğu il; 81 il listesinden seçilir, boş olabilir.
ALTER TABLE users ADD COLUMN city text;

-- Down Migration

ALTER TABLE users DROP COLUMN city;
