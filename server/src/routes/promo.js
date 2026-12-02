const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { findValidPromo, computeDiscount } = require('../services/promoCodes');

const router = express.Router();

// Kullanıcı: kodu doğrular (sipariş sırasında yeniden doğrulanır, burada sayaç artmaz).
router.post('/validate', requireAuth, async (req, res, next) => {
  try {
    const { promo, error } = await findValidPromo(db, req.body.code);
    if (error) return res.status(400).json({ error });
    const subtotal = Number(req.body.subtotal) || 0;
    res.json({
      code: promo.code,
      discountType: promo.discount_type,
      discountValue: Number(promo.discount_value),
      discount: subtotal > 0 ? computeDiscount(promo, subtotal) : null,
    });
  } catch (err) {
    next(err);
  }
});

// --- Yönetici ---
const admin = requireRole('admin');

function parseBody(body) {
  const code = String(body.code || '').trim().toUpperCase();
  const discountType = body.discountType;
  const discountValue = Number(body.discountValue);
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) return { error: 'Kod 3-40 karakter, harf/rakam/-/_ olmalı.' };
  if (!['percent', 'amount'].includes(discountType)) return { error: 'İndirim türü geçersiz.' };
  if (!(discountValue > 0) || (discountType === 'percent' && discountValue > 100)) {
    return { error: 'İndirim değeri geçersiz.' };
  }
  const usageLimit = body.usageLimit ? Number(body.usageLimit) : null;
  if (usageLimit !== null && !(Number.isInteger(usageLimit) && usageLimit > 0)) {
    return { error: 'Kullanım limiti pozitif tam sayı olmalı.' };
  }
  return {
    values: [
      code,
      discountType,
      discountValue,
      usageLimit,
      body.startsAt || null,
      body.expiresAt || null,
      body.isActive !== false,
    ],
  };
}

router.get('/', admin, async (req, res, next) => {
  try {
    const { rows } = await db.query('SELECT * FROM promo_codes ORDER BY created_at DESC');
    res.json({ codes: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/', admin, async (req, res, next) => {
  try {
    const { values, error } = parseBody(req.body);
    if (error) return res.status(400).json({ error });
    const { rows } = await db.query(
      `INSERT INTO promo_codes (code, discount_type, discount_value, usage_limit, starts_at, expires_at, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      values
    );
    res.status(201).json({ code: rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Bu kod zaten var.' });
    next(err);
  }
});

router.put('/:id', admin, async (req, res, next) => {
  try {
    const { values, error } = parseBody(req.body);
    if (error) return res.status(400).json({ error });
    const { rows } = await db.query(
      `UPDATE promo_codes SET code = $1, discount_type = $2, discount_value = $3, usage_limit = $4,
         starts_at = $5, expires_at = $6, is_active = $7
       WHERE id = $8 RETURNING *`,
      [...values, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Kod bulunamadı.' });
    res.json({ code: rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Bu kod zaten var.' });
    next(err);
  }
});

router.delete('/:id', admin, async (req, res, next) => {
  try {
    await db.query('DELETE FROM promo_codes WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
