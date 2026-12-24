-- Columnas del panel de administración. Correr UNA sola vez, ANTES de `npx wrangler deploy`
-- (el servidor anterior sigue funcionando igual con estas columnas):
--   npx wrangler d1 execute licencias --remote --file=migrations/2026-12-panel.sql
-- Una base nueva no la necesita: schema.sql ya las trae.

ALTER TABLE academies ADD COLUMN modules TEXT;
ALTER TABLE academies ADD COLUMN updates_paused INTEGER NOT NULL DEFAULT 0;
ALTER TABLE academies ADD COLUMN update_channel TEXT NOT NULL DEFAULT 'stable';
ALTER TABLE academies ADD COLUMN notes TEXT NOT NULL DEFAULT '';
ALTER TABLE academies ADD COLUMN archived_at TEXT;
ALTER TABLE payments ADD COLUMN paid_until_before TEXT;
ALTER TABLE payments ADD COLUMN amount REAL;
CREATE INDEX IF NOT EXISTS payments_date ON payments (payment_date);
