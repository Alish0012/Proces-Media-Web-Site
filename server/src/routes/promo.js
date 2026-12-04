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

// Kullanıcı kodu hesabına ekler: kodun kimden (ör. hangi influencer'dan) geldiği kaydedilir.
// Her hesap tek bir kod kullanabilir; ilk girilen kod kalıcıdır.
router.post('/redeem', requireAuth, async (req, res, next) => {
  try {
    const current = await db.query(
      `SELECT p.code FROM users u JOIN promo_codes p ON p.id = u.referred_promo_id WHERE u.id = $1`,
      [req.user.id]
    );
    const wanted = String(req.body.code || '').trim().toUpperCase();
    if (current.rows[0]) {
      if (current.rows[0].code === wanted) return res.json({ code: wanted, already: true });
      return res.status(409).json({ error: `Hesabınızda zaten "${current.rows[0].code}" kodu kayıtlı.` });
    }
    const { promo, error } = await findValidPromo(db, wanted);
    if (error) return res.status(400).json({ error });
    const upd = await db.query(
      `UPDATE users SET referred_promo_id = $1, referred_at = now() WHERE id = $2 AND referred_promo_id IS NULL RETURNING id`,
      [promo.id, req.user.id]
    );
    if (upd.rows[0]) await db.query('UPDATE promo_codes SET used_count = used_count + 1 WHERE id = $1', [promo.id]);
    res.json({ code: promo.code });
  } catch (err) {
    next(err);
  }
});

router.get('/mine', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT p.code, u.referred_at FROM users u JOIN promo_codes p ON p.id = u.referred_promo_id WHERE u.id = $1`,
      [req.user.id]
    );
    res.json({ code: rows[0]?.code || null, redeemedAt: rows[0]?.referred_at || null });
  } catch (err) {
    next(err);
  }
});

// --- Yönetici ---
const admin = requireRole('admin');

function parseBody(body) {
  const code = String(body.code || '').trim().toUpperCase();
  const discountType = body.discountType || 'none';
  const discountValue = discountType === 'none' ? 0 : Number(body.discountValue);
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) return { error: 'Kod 3-40 karakter, harf/rakam/-/_ olmalı.' };
  if (!['percent', 'amount', 'none'].includes(discountType)) return { error: 'İndirim türü geçersiz.' };
  if (discountType !== 'none' && (!(discountValue > 0) || (discountType === 'percent' && discountValue > 100))) {
    return { error: 'İndirim değeri geçersiz.' };
  }
  const usageLimit = body.usageLimit ? Number(body.usageLimit) : null;
  if (usageLimit !== null && !(Number.isInteger(usageLimit) && usageLimit > 0)) {
    return { error: 'Kullanım limiti pozitif tam sayı olmalı.' };
  }
  const ownerUserId = body.ownerUserId ? Number(body.ownerUserId) : null;
  return {
    values: [
      code,
      discountType,
      discountValue,
      usageLimit,
      body.startsAt || null,
      body.expiresAt || null,
      body.isActive !== false,
      ownerUserId,
    ],
  };
}

router.get('/', admin, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT p.*, o.name AS owner_name, o.email AS owner_email,
         (SELECT count(*)::int FROM users u WHERE u.referred_promo_id = p.id) AS referred_count
       FROM promo_codes p LEFT JOIN users o ON o.id = p.owner_user_id
       ORDER BY p.created_at DESC`
    );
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
      `INSERT INTO promo_codes (code, discount_type, discount_value, usage_limit, starts_at, expires_at, is_active, owner_user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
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
         starts_at = $5, expires_at = $6, is_active = $7, owner_user_id = $8
       WHERE id = $9 RETURNING *`,
      [...values, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Kod bulunamadı.' });
    res.json({ code: rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Bu kod zaten var.' });
    next(err);
  }
});

// Kod sahibi seçimi için kullanıcılar (önce influencerlar).
router.get('/owners', admin, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT id, name, email, role FROM users
       ORDER BY (role = 'influencer') DESC, name LIMIT 500`
    );
    res.json({ users: rows });
  } catch (err) {
    next(err);
  }
});

// Bu kodu girerek gelen kullanıcılar.
router.get('/:id/users', admin, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT id, name, email, referred_at FROM users WHERE referred_promo_id = $1 ORDER BY referred_at DESC`,
      [Number(req.params.id)]
    );
    res.json({ users: rows });
  } catch (err) {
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
