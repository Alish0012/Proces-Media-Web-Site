-- 010: Müşteri Dosya Paneli. Dosyalar sahibin Google Drive'ına yüklenir; burada
-- yalnızca erişim durumu, klasör/dosya kayıtları ve olay geçmişi tutulur.
-- Mevcut tablolara dokunmaz, tekrar çalıştırılabilir.

-- Paneli kullanan müşterinin erişim durumu (kayıt olan herkes burada değildir;
-- satır, ilk "Yükleme izni iste" ile açılır).
CREATE TABLE IF NOT EXISTS panel_clients (
  user_id         INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'approved', 'rejected', 'frozen')),
  upload_enabled  BOOLEAN NOT NULL DEFAULT false,
  quota_bytes     BIGINT NOT NULL DEFAULT 0,
  drive_folder_id TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS panel_requests (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note        TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  decided_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_panel_requests_status ON panel_requests (status, created_at);

CREATE TABLE IF NOT EXISTS panel_folders (
  id              SERIAL PRIMARY KEY,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id       INTEGER REFERENCES panel_folders(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  drive_folder_id TEXT NOT NULL,
  deleted_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_panel_folders_owner ON panel_folders (user_id, parent_id);

-- status: 'uploading' = Drive oturumu açıldı, yükleme sürüyor (kotaya rezerve sayılır);
-- 'ready' = Drive'da doğrulandı.
CREATE TABLE IF NOT EXISTS panel_files (
  id             SERIAL PRIMARY KEY,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  folder_id      INTEGER REFERENCES panel_folders(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  size_bytes     BIGINT NOT NULL,
  mime_type      TEXT NOT NULL DEFAULT 'application/octet-stream',
  drive_file_id  TEXT UNIQUE,
  status         TEXT NOT NULL DEFAULT 'uploading' CHECK (status IN ('uploading', 'ready')),
  deleted_at     TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_panel_files_owner ON panel_files (user_id, folder_id);

-- Yükleme/silme/istek bildirimleri (admin panelindeki akış).
CREATE TABLE IF NOT EXISTS panel_events (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  detail     TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_panel_events_created ON panel_events (created_at DESC);

-- Tekil ayarlar: Drive refresh token (şifreli), ana klasör ID'si, bağlı hesap e-postası.
CREATE TABLE IF NOT EXISTS panel_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'procesmedia_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE
      ON panel_clients, panel_requests, panel_folders, panel_files, panel_events, panel_settings
      TO procesmedia_app;
    GRANT USAGE, SELECT
      ON SEQUENCE panel_requests_id_seq, panel_folders_id_seq, panel_files_id_seq, panel_events_id_seq
      TO procesmedia_app;
  END IF;
END $$;
