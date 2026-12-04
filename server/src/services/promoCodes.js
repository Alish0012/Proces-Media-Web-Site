// Promosyon kodu doğrulama ve indirim hesabı — tamamen sunucu tarafında.
async function findValidPromo(client, rawCode, { forUpdate = false } = {}) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) return { error: 'Kod boş olamaz.' };
  const { rows } = await client.query(
    `SELECT * FROM promo_codes WHERE code = $1${forUpdate ? ' FOR UPDATE' : ''}`,
    [code]
  );
  const promo = rows[0];
  if (!promo || !promo.is_active) return { error: 'Geçersiz kod.' };
  const now = new Date();
  if (promo.starts_at && new Date(promo.starts_at) > now) return { error: 'Bu kod henüz geçerli değil.' };
  if (promo.expires_at && new Date(promo.expires_at) < now) return { error: 'Bu kodun süresi dolmuş.' };
  if (promo.usage_limit !== null && promo.used_count >= promo.usage_limit) {
    return { error: 'Bu kodun kullanım limiti dolmuş.' };
  }
  return { promo };
}

// Ödeme sağlayıcıları 0 TL ödeme kabul etmediği için toplam en az 1 TL kalır.
function computeDiscount(promo, subtotal) {
  if (promo.discount_type === 'none') return 0;
  const raw =
    promo.discount_type === 'percent'
      ? (subtotal * Math.min(Number(promo.discount_value), 100)) / 100
      : Number(promo.discount_value);
  const max = Math.max(subtotal - 1, 0);
  return Math.round(Math.min(raw, max) * 100) / 100;
}

module.exports = { findValidPromo, computeDiscount };
