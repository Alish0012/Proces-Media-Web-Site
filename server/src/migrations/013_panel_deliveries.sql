-- Müşteri Paneli: yöneticinin müşteriye teslim ettiği dosyalar (teslim videosu vb.).
-- Müşterinin yüklediklerinden ayrı tutulur ve müşterinin kotasından düşmez.
ALTER TABLE panel_files ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'upload';
ALTER TABLE panel_files DROP CONSTRAINT IF EXISTS panel_files_kind_check;
ALTER TABLE panel_files ADD CONSTRAINT panel_files_kind_check CHECK (kind IN ('upload', 'delivery'));
ALTER TABLE panel_files ADD COLUMN IF NOT EXISTS uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE panel_clients ADD COLUMN IF NOT EXISTS delivery_folder_id TEXT;
CREATE INDEX IF NOT EXISTS panel_files_kind_idx ON panel_files(user_id, kind, created_at);
