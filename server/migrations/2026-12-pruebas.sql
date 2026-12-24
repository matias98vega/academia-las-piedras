-- Academias de prueba. Correr UNA sola vez, después de 2026-12-panel.sql y ANTES de `npx wrangler deploy`:
--   npx wrangler d1 execute licencias --remote --file=migrations/2026-12-pruebas.sql

ALTER TABLE academies ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0;
