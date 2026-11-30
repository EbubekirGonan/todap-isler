-- Up Migration
-- Tüm mevcut üyeleri pasif yap
UPDATE users SET active = false WHERE active = true;

-- Down Migration
-- Geri döndürülemez (veri kaybı olmadığı için migration başarılı; manuel müdahale gerekebilir)
