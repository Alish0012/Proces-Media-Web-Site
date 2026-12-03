-- Siteye bilgisayardan yüklenen küçük görseller (profil fotoğrafı, portfolyo kapağı vb.).
-- Railway diski kalıcı olmadığı için veritabanında saklanır; tarayıcı yüklemeden önce
-- küçültür, sunucu 5 MB üstünü kabul etmez.
CREATE TABLE IF NOT EXISTS images (
  id         UUID PRIMARY KEY,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  mime_type  TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  data       BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS images_user_idx ON images(user_id, created_at);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'procesmedia_app') THEN
    GRANT SELECT, INSERT, DELETE ON images TO procesmedia_app;
  END IF;
END $$;
