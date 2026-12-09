-- Base del servidor de licencias (Cloudflare D1, SQLite).
-- Se aplica con: npx wrangler d1 execute licencias --remote --file=schema.sql

CREATE TABLE IF NOT EXISTS academies (
  id TEXT PRIMARY KEY,                 -- uuid
  name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',      -- lo pide Mercado Pago para la suscripción
  plan TEXT NOT NULL DEFAULT 'Abono mensual',
  code TEXT NOT NULL UNIQUE,           -- código de activación, ABCD-EFGH-JKMN
  max_devices INTEGER NOT NULL,        -- computadoras que puede activar a la vez
  billing TEXT NOT NULL DEFAULT 'mercadopago', -- mercadopago | manual (transferencia) | free (sin cargo)
  price REAL NOT NULL DEFAULT 0,       -- monto del abono mensual (en CURRENCY)
  paid_until TEXT,                     -- YYYY-MM-DD: hasta qué día está pago
  suspended INTEGER NOT NULL DEFAULT 0, -- suspensión a mano (pisa todo lo demás)
  mp_preapproval_id TEXT,              -- suscripción de Mercado Pago
  mp_status TEXT,                      -- pending | authorized | paused | cancelled
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS devices (
  academy_id TEXT NOT NULL REFERENCES academies(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  device_name TEXT NOT NULL DEFAULT '',
  app_version TEXT NOT NULL DEFAULT '',
  activated_at TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  PRIMARY KEY (academy_id, device_id)
);

-- Historial para entender qué pasó con una academia (activaciones, cobros, cambios a mano).
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  academy_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_academy ON events (academy_id, at);
