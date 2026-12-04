-- Teslim dosyaları için müşteri onayı / düzeltme talebi.
ALTER TABLE panel_files ADD COLUMN IF NOT EXISTS review_status TEXT;
ALTER TABLE panel_files DROP CONSTRAINT IF EXISTS panel_files_review_status_check;
ALTER TABLE panel_files
  ADD CONSTRAINT panel_files_review_status_check CHECK (review_status IS NULL OR review_status IN ('pending', 'approved', 'revision'));
ALTER TABLE panel_files ADD COLUMN IF NOT EXISTS review_note TEXT;
ALTER TABLE panel_files ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
UPDATE panel_files SET review_status = 'pending' WHERE kind = 'delivery' AND review_status IS NULL;
