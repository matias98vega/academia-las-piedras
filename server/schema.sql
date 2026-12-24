-- Base del servidor de licencias (Cloudflare D1, SQLite).
-- Se aplica con: npx wrangler d1 execute licencias --remote --file=schema.sql

CREATE TABLE IF NOT EXISTS academies (
  id TEXT PRIMARY KEY,                 -- uuid
  name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',      -- lo pide Mercado Pago para la suscripción
  phone TEXT NOT NULL DEFAULT '',      -- celular de contacto (solo dígitos); sirve para notar si ya tuvo la prueba
  rut TEXT NOT NULL DEFAULT '',        -- opcional (solo dígitos)
  plan TEXT NOT NULL DEFAULT 'Abono mensual',
  code TEXT NOT NULL UNIQUE,           -- código de activación, ABCD-EFGH-JKMN
  max_devices INTEGER NOT NULL,        -- computadoras que puede activar a la vez (1 por ahora: la base es local)
  billing TEXT NOT NULL DEFAULT 'mercadopago', -- mercadopago | manual (transferencia) | free (sin cargo)
  price REAL NOT NULL DEFAULT 0,       -- monto del abono mensual sin descuento (en CURRENCY)
  streak_enabled INTEGER NOT NULL DEFAULT 1, -- 1 = con racha de suscripción; 0 = precio fijo (siempre price)
  paid_until TEXT,                     -- YYYY-MM-DD: hasta qué día está pago
  suspended INTEGER NOT NULL DEFAULT 0, -- suspensión a mano (pisa todo lo demás)
  mp_preapproval_id TEXT,              -- suscripción de Mercado Pago
  mp_status TEXT,                      -- pending | authorized | paused | cancelled
  mp_amount REAL,                      -- último monto que se le puso a la suscripción (cambia con la racha)
  streak_from TEXT,                    -- ISO: la racha cuenta los cobros registrados desde acá (se reinicia al suspender a mano)
  terms_version TEXT,                  -- versión de los términos y la privacidad que aceptó (TERMS_VERSION de src/shared/legal.ts)
  terms_accepted_at TEXT,              -- ISO: cuándo los aceptó (la prueba de la aceptación)
  modules TEXT,                        -- JSON { "accounting": false }: módulos que no tiene habilitados (null = todos)
  updates_paused INTEGER NOT NULL DEFAULT 0, -- 1 = la app no busca versiones nuevas
  update_channel TEXT NOT NULL DEFAULT 'stable', -- stable | beta (también las versiones de prueba)
  notes TEXT NOT NULL DEFAULT '',      -- notas internas del panel (la academia no las ve)
  is_test INTEGER NOT NULL DEFAULT 0,  -- 1 = academia de prueba: no cuenta en el resumen, los pagos ni la actividad del panel
  archived_at TEXT,                    -- ISO: dada de baja (sale de la lista y queda suspendida; no se borra nada)
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Si la base ya estaba creada antes de la racha, agregar las columnas una vez:
--   npx wrangler d1 execute licencias --remote --command="ALTER TABLE academies ADD COLUMN mp_amount REAL"
--   npx wrangler d1 execute licencias --remote --command="ALTER TABLE academies ADD COLUMN streak_from TEXT"
--   npx wrangler d1 execute licencias --remote --command="ALTER TABLE academies ADD COLUMN streak_enabled INTEGER NOT NULL DEFAULT 1"
-- Y antes de los términos y condiciones:
--   npx wrangler d1 execute licencias --remote --command="ALTER TABLE academies ADD COLUMN terms_version TEXT"
--   npx wrangler d1 execute licencias --remote --command="ALTER TABLE academies ADD COLUMN terms_accepted_at TEXT"

-- Y antes del panel de administración: migrations/2026-12-panel.sql y migrations/2026-12-pruebas.sql

CREATE TABLE IF NOT EXISTS devices (
  academy_id TEXT NOT NULL REFERENCES academies(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  device_name TEXT NOT NULL DEFAULT '',
  app_version TEXT NOT NULL DEFAULT '',
  activated_at TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  PRIMARY KEY (academy_id, device_id)
);

-- Cobros registrados (Mercado Pago o a mano). El id evita contar dos veces el mismo cobro si
-- Mercado Pago avisa más de una vez.
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,                 -- mp-<id del cobro> o manual-<uuid>
  academy_id TEXT NOT NULL REFERENCES academies(id) ON DELETE CASCADE,
  source TEXT NOT NULL,                -- mercadopago | manual
  months INTEGER NOT NULL,
  payment_date TEXT NOT NULL,          -- YYYY-MM-DD
  paid_until_after TEXT NOT NULL,      -- cómo quedó paid_until después de este cobro
  paid_until_before TEXT,              -- cómo estaba antes (para poder anularlo)
  amount REAL,                         -- lo cobrado, en CURRENCY (null = no se sabe: cobros de antes de guardar el monto)
  note TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL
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
CREATE INDEX IF NOT EXISTS payments_date ON payments (payment_date);
