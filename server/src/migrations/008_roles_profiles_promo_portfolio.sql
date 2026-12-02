-- Roller, kullanıcı profilleri, referans işaretleme, promosyon kodları, portföy
-- ve hizmet talepleri. Mevcut kayıtlara dokunmaz; yalnızca kolon/tablo ekler.

ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'member';
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS intro TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS socials JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_reference BOOLEAN NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_users_role') THEN
    ALTER TABLE users ADD CONSTRAINT chk_users_role CHECK (role IN ('member', 'influencer', 'admin'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS promo_codes (
  id SERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'amount')),
  discount_value NUMERIC(10, 2) NOT NULL CHECK (discount_value > 0),
  usage_limit INTEGER CHECK (usage_limit IS NULL OR usage_limit > 0),
  used_count INTEGER NOT NULL DEFAULT 0,
  starts_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS promo_code_id INTEGER REFERENCES promo_codes(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount NUMERIC(10, 2) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS portfolio_items (
  id SERIAL PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('video', 'tasarim', 'yayinci')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  media_type TEXT NOT NULL CHECK (media_type IN ('image', 'video')),
  media_url TEXT NOT NULL,
  thumbnail_url TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_portfolio_category ON portfolio_items (category, sort_order);

-- İletişim formu artık hizmet talebi de taşıyabiliyor.
ALTER TABLE feedback_messages ADD COLUMN IF NOT EXISTS service TEXT;
ALTER TABLE feedback_messages DROP CONSTRAINT IF EXISTS chk_feedback_category;
ALTER TABLE feedback_messages
  ADD CONSTRAINT chk_feedback_category CHECK (category IN ('oneri', 'hata', 'diger', 'hizmet'));

-- Runtime kısıtlı rolü (procesmedia_app) varsa yeni tablolara erişim ver.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'procesmedia_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON promo_codes, portfolio_items TO procesmedia_app;
    GRANT USAGE, SELECT ON SEQUENCE promo_codes_id_seq, portfolio_items_id_seq TO procesmedia_app;
  END IF;
END $$;
