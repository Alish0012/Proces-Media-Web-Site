-- Portföy: Instagram gönderisi (kaydırmalı post / reels) ve çoklu görsel (galeri) desteği.
ALTER TABLE portfolio_items ADD COLUMN IF NOT EXISTS gallery JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE portfolio_items DROP CONSTRAINT IF EXISTS portfolio_items_media_type_check;
ALTER TABLE portfolio_items
  ADD CONSTRAINT portfolio_items_media_type_check CHECK (media_type IN ('image', 'video', 'instagram', 'gallery'));
