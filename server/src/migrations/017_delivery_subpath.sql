-- Teslim klasörünün içindeki alt klasör yolu (ör. group_name "Düğün", sub_path "Drone/Gün 1").
-- Klasör tek parça gösterilir/indirilir; alt yapı önizlemede ve ZIP içinde korunur.
ALTER TABLE panel_files ADD COLUMN IF NOT EXISTS sub_path TEXT;
