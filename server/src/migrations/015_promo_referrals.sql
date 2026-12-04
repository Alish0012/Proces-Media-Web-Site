-- Promosyon kodları: kimin kodu olduğu (ör. influencer) ve kodu hangi kullanıcıların girdiği.
-- İndirimsiz "sadece takip" kodları için discount_type = 'none'.
ALTER TABLE promo_codes ADD COLUMN IF NOT EXISTS owner_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE promo_codes DROP CONSTRAINT IF EXISTS promo_codes_discount_type_check;
ALTER TABLE promo_codes ADD CONSTRAINT promo_codes_discount_type_check CHECK (discount_type IN ('percent', 'amount', 'none'));
ALTER TABLE promo_codes DROP CONSTRAINT IF EXISTS promo_codes_discount_value_check;
ALTER TABLE promo_codes ADD CONSTRAINT promo_codes_discount_value_check CHECK (discount_value >= 0);

ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_promo_id INTEGER REFERENCES promo_codes(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS users_referred_promo_idx ON users(referred_promo_id);
