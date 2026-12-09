-- Teslim dosyalarını klasör halinde yükleyebilmek için: dosyanın ait olduğu teslim klasörü
-- (group_name) ve Drive'daki karşılığı ("Teslim Edilenler/<klasör>").
ALTER TABLE panel_files ADD COLUMN IF NOT EXISTS group_name TEXT;
CREATE TABLE IF NOT EXISTS panel_delivery_groups (
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  drive_folder_id TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, name)
);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'procesmedia_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON panel_delivery_groups TO procesmedia_app;
  END IF;
END $$;
