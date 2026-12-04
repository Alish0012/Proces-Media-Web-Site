const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
const PLATFORMS = ['instagram', 'youtube', 'twitch', 'kick', 'tiktok', 'x', 'website'];
const PUBLIC_FIELDS = 'id, name, avatar_url, bio, intro, socials';

function cleanSocials(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  for (const key of PLATFORMS) {
    const v = input[key];
    if (typeof v === 'string' && /^https?:\/\//i.test(v.trim())) out[key] = v.trim().slice(0, 300);
  }
  return out;
}

// Herkese açık: yalnızca referans olarak işaretlenmiş profiller.
router.get('/references', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT ${PUBLIC_FIELDS} FROM users WHERE is_reference = true ORDER BY name`
    );
    res.json({ profiles: rows });
  } catch (err) {
    next(err);
  }
});

router.get('/references/:id', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT ${PUBLIC_FIELDS} FROM users WHERE id = $1 AND is_reference = true`,
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Profil bulunamadı.' });
    res.json({ profile: rows[0] });
  } catch (err) {
    next(err);
  }
});

// Kullanıcı yalnızca kendi profilini (token'daki id) okur/düzenler.
router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT ${PUBLIC_FIELDS}, role, is_reference FROM users WHERE id = $1`,
      [req.user.id]
    );
    res.json({ profile: rows[0] });
  } catch (err) {
    next(err);
  }
});

router.put('/me', requireAuth, async (req, res, next) => {
  try {
    const { name, avatarUrl, bio, intro, socials } = req.body;
    if (!name || !String(name).trim()) return res.status(400).json({ error: 'Ad zorunlu.' });
    if (avatarUrl && !/^https?:\/\//i.test(avatarUrl)) {
      return res.status(400).json({ error: 'Profil fotoğrafı bağlantısı http(s) ile başlamalı.' });
    }
    const { rows } = await db.query(
      `UPDATE users SET name = $1, avatar_url = $2, bio = $3, intro = $4, socials = $5
       WHERE id = $6 RETURNING ${PUBLIC_FIELDS}, role, is_reference`,
      [
        String(name).trim().slice(0, 100),
        avatarUrl || null,
        String(bio || '').slice(0, 2000),
        String(intro || '').slice(0, 300),
        JSON.stringify(cleanSocials(socials)),
        req.user.id,
      ]
    );
    res.json({ profile: rows[0] });
  } catch (err) {
    next(err);
  }
});

// --- Yönetici: kullanıcı rolü / referans işaretleme ---
const admin = requireRole('admin');

router.get('/admin/users', admin, async (req, res, next) => {
  try {
    const q = `%${String(req.query.q || '').toLowerCase()}%`;
    const { rows } = await db.query(
      `SELECT u.id, u.name, u.email, u.role, u.is_reference, p.code AS referred_code, o.name AS referred_by
       FROM users u LEFT JOIN promo_codes p ON p.id = u.referred_promo_id LEFT JOIN users o ON o.id = p.owner_user_id
       WHERE lower(u.email) LIKE $1 OR lower(u.name) LIKE $1 OR lower(p.code) LIKE $1
       ORDER BY u.created_at DESC LIMIT 50`,
      [q]
    );
    res.json({ users: rows });
  } catch (err) {
    next(err);
  }
});

// Yönetici bir kullanıcının profilini (referans olmasa da) görür.
router.get('/admin/users/:id', admin, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT u.id, u.name, u.avatar_url, u.bio, u.intro, u.socials, u.email, u.role, u.is_reference, u.created_at,
         p.code AS referred_code, o.name AS referred_by, u.referred_at
       FROM users u LEFT JOIN promo_codes p ON p.id = u.referred_promo_id LEFT JOIN users o ON o.id = p.owner_user_id
       WHERE u.id = $1`,
      [Number(req.params.id)]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    res.json({ profile: rows[0] });
  } catch (err) {
    next(err);
  }
});

router.put('/admin/users/:id', admin, async (req, res, next) => {
  try {
    const { role, isReference } = req.body;
    // Bu uçtan yalnızca üye/influencer rolü verilir; yönetici hesaplarının rolü
    // burada değişmez — yönetici atama/kaldırma yalnızca Super Admin uçlarıyla yapılır.
    if (!['member', 'influencer'].includes(role)) {
      return res.status(400).json({ error: 'Rol geçersiz.' });
    }
    const { rows } = await db.query(
      `UPDATE users SET role = CASE WHEN role IN ('admin', 'super_admin') THEN role ELSE $1 END,
              is_reference = $2
       WHERE id = $3
       RETURNING id, name, email, role, is_reference`,
      [role, !!isReference, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    res.json({ user: rows[0] });
  } catch (err) {
    next(err);
  }
});

// --- Super Admin: yönetici yönetimi ---
const superAdmin = requireRole('super_admin');

router.get('/admin/admins', superAdmin, async (req, res, next) => {
  try {
    const admins = await db.query(
      `SELECT id, name, email, role FROM users WHERE role IN ('admin', 'super_admin')
       ORDER BY role DESC, email`
    );
    const log = await db.query(
      `SELECT c.created_at, c.old_role, c.new_role, t.email AS target_email, b.email AS by_email
       FROM admin_role_changes c
       JOIN users t ON t.id = c.target_user
       LEFT JOIN users b ON b.id = c.changed_by
       ORDER BY c.created_at DESC LIMIT 50`
    );
    res.json({ admins: admins.rows, log: log.rows });
  } catch (err) {
    next(err);
  }
});

// body: { email, role: 'admin' | 'super_admin' | 'member' }  ('member' = yetkiyi kaldır)
router.put('/admin/admins', superAdmin, async (req, res, next) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const { role } = req.body;
  if (!email || !['admin', 'super_admin', 'member'].includes(role)) {
    return res.status(400).json({ error: 'E-posta veya rol geçersiz.' });
  }
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      'SELECT id, role FROM users WHERE lower(email) = $1 FOR UPDATE',
      [email]
    );
    const target = rows[0];
    if (!target) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Bu e-posta ile kayıtlı kullanıcı yok. Kullanıcı önce kayıt olmalı.' });
    }
    if (Number(target.id) === Number(req.user.id)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Kendi yetkinizi değiştiremezsiniz.' });
    }
    // Yetki kaldırma yalnızca yöneticiler için; normal kullanıcının rolü bu uçla değişmez.
    if (role === 'member' && !['admin', 'super_admin'].includes(target.role)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Bu kullanıcı yönetici değil.' });
    }
    if (target.role !== role) {
      await client.query('UPDATE users SET role = $1 WHERE id = $2', [role, target.id]);
      await client.query(
        'INSERT INTO admin_role_changes (target_user, old_role, new_role, changed_by) VALUES ($1, $2, $3, $4)',
        [target.id, target.role, role, req.user.id]
      );
    }
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === 'P0001') return res.status(400).json({ error: err.message });
    next(err);
  } finally {
    client.release();
  }
});

module.exports = router;
