// Müşteri Paneli — yönetici tarafı: Drive bağlantısı, istek onayı, müşteri yönetimi.
const express = require('express');
const jwt = require('jsonwebtoken');
const db = require('../db');
const config = require('../config');
const { requireRole } = require('../middleware/auth');
const drive = require('../services/drive');
const mailer = require('../services/mailer');
const links = require('../services/panelLinks');
const { dayName } = require('../services/dates');

const router = express.Router();
const admin = requireRole('admin');
const GB = 1024 ** 3;

const logEvent = (userId, kind, detail) =>
  db.query('INSERT INTO panel_events (user_id, kind, detail) VALUES ($1, $2, $3)', [userId, kind, detail]);

// --- Google Drive bağlantısı ---
router.get('/drive', admin, async (req, res, next) => {
  try {
    res.json(await drive.status());
  } catch (err) {
    next(err);
  }
});

// Google izin sayfasının adresini döner. state, bu yöneticiye ait kısa ömürlü imzalı bir token'dır
// (callback'te başka birinin hesabının bağlanmasını / CSRF'yi önler).
router.post('/drive/connect', admin, (req, res) => {
  if (!drive.isConfigured()) {
    return res.status(400).json({ error: 'GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET sunucuda tanımlı değil.' });
  }
  const state = jwt.sign({ sub: req.user.id, purpose: 'drive-connect' }, config.jwtSecret, { expiresIn: '10m' });
  res.json({ url: drive.authUrl(state) });
});

// Google buraya yönlendirir (tarayıcı, oturum başlığı olmadan) — kimlik state ile doğrulanır.
router.get('/drive/callback', async (req, res) => {
  const back = (q) => res.redirect(`${config.webUrl}/yonetim?tab=panel&drive=${q}`);
  try {
    const payload = jwt.verify(String(req.query.state || ''), config.jwtSecret);
    if (payload.purpose !== 'drive-connect') return back('error');
    const { rows } = await db.query('SELECT role FROM users WHERE id = $1', [payload.sub]);
    if (!rows[0] || !['admin', 'super_admin'].includes(rows[0].role)) return back('error');
    if (req.query.error || !req.query.code) return back('cancelled');
    await drive.connect(String(req.query.code));
    back('ok');
  } catch (err) {
    console.error('Drive bağlantısı başarısız:', err.message, err.detail || '');
    back('error');
  }
});

// --- İstekler ---
router.get('/requests', admin, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT r.id, r.note, r.created_at, u.id AS user_id, u.name, u.email
       FROM panel_requests r JOIN users u ON u.id = r.user_id
       WHERE r.status = 'pending' ORDER BY r.created_at`
    );
    res.json({ requests: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/requests/:id/approve', admin, async (req, res, next) => {
  try {
    const quotaGb = Number(req.body.quotaGb);
    if (!(quotaGb > 0 && quotaGb <= 2048)) return res.status(400).json({ error: 'Kota 1-2048 GB arası olmalı.' });
    const { rows } = await db.query(
      `SELECT r.user_id, u.name, u.email, c.drive_folder_id FROM panel_requests r
       JOIN users u ON u.id = r.user_id LEFT JOIN panel_clients c ON c.user_id = r.user_id
       WHERE r.id = $1 AND r.status = 'pending'`,
      [Number(req.params.id)]
    );
    const r = rows[0];
    if (!r) return res.status(404).json({ error: 'İstek bulunamadı.' });

    // Müşterinin Drive klasörü ilk onayda açılır, sonraki onaylarda korunur.
    let folderId = r.drive_folder_id;
    if (!folderId) {
      const created = await drive.createFolder(`${r.name} (${r.email})`, await drive.rootFolderId());
      folderId = created.id;
    }
    await db.query(
      `UPDATE panel_clients SET status = 'approved', upload_enabled = true, quota_bytes = $1,
         drive_folder_id = $2, updated_at = now() WHERE user_id = $3`,
      [Math.round(quotaGb * GB), folderId, r.user_id]
    );
    await db.query(
      `UPDATE panel_requests SET status = 'approved', decided_by = $1, decided_at = now() WHERE id = $2`,
      [req.user.id, Number(req.params.id)]
    );
    await logEvent(r.user_id, 'approved', `${quotaGb} GB`);
    mailer
      .sendPanelDecisionEmail(r.email, { approved: true, quotaGb })
      .catch((e) => console.error('Onay e-postası gönderilemedi:', e.message));
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/requests/:id/reject', admin, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `UPDATE panel_requests SET status = 'rejected', decided_by = $1, decided_at = now()
       WHERE id = $2 AND status = 'pending' RETURNING user_id`,
      [req.user.id, Number(req.params.id)]
    );
    if (!rows[0]) return res.status(404).json({ error: 'İstek bulunamadı.' });
    const userId = rows[0].user_id;
    // Daha önce onaylanmış (klasörü olan) bir müşteri tekrar istek attıysa durumu reddedilir;
    // dosyaları silinmez.
    await db.query(`UPDATE panel_clients SET status = 'rejected', updated_at = now() WHERE user_id = $1`, [userId]);
    await logEvent(userId, 'rejected', '');
    const u = await db.query('SELECT email FROM users WHERE id = $1', [userId]);
    mailer
      .sendPanelDecisionEmail(u.rows[0].email, { approved: false })
      .catch((e) => console.error('Ret e-postası gönderilemedi:', e.message));
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- Müşteriler ---
router.get('/clients', admin, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT c.user_id, c.status, c.upload_enabled, c.quota_bytes, c.created_at, u.name, u.email,
         COALESCE(SUM(f.size_bytes) FILTER (WHERE f.deleted_at IS NULL AND f.status = 'ready' AND f.kind = 'upload'), 0)::bigint AS used_bytes,
         COUNT(f.id) FILTER (WHERE f.deleted_at IS NULL AND f.status = 'ready' AND f.kind = 'upload') AS file_count,
         COUNT(DISTINCT COALESCE('g:' || f.group_name, f.id::text)) FILTER (WHERE f.deleted_at IS NULL AND f.status = 'ready' AND f.kind = 'delivery') AS delivery_count
       FROM panel_clients c JOIN users u ON u.id = c.user_id
       LEFT JOIN panel_files f ON f.user_id = c.user_id
       WHERE c.status <> 'pending' OR c.drive_folder_id IS NOT NULL
       GROUP BY c.user_id, u.id ORDER BY u.name`
    );
    res.json({
      clients: rows.map((c) => ({
        ...c,
        quota_bytes: Number(c.quota_bytes),
        used_bytes: Number(c.used_bytes),
        file_count: Number(c.file_count),
        delivery_count: Number(c.delivery_count),
      })),
    });
  } catch (err) {
    next(err);
  }
});

// Durum (approved/frozen), yükleme izni ve kota güncellemesi.
router.put('/clients/:userId', admin, async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    const { rows } = await db.query('SELECT * FROM panel_clients WHERE user_id = $1', [userId]);
    const c = rows[0];
    if (!c) return res.status(404).json({ error: 'Müşteri bulunamadı.' });
    const status = req.body.status ?? c.status;
    if (!['approved', 'frozen'].includes(status) && status !== c.status) {
      return res.status(400).json({ error: 'Durum geçersiz.' });
    }
    if (status === 'approved' && !c.drive_folder_id) {
      return res.status(400).json({ error: 'Önce isteği onaylayın.' });
    }
    const uploadEnabled = req.body.uploadEnabled ?? c.upload_enabled;
    let quota = Number(c.quota_bytes);
    if (req.body.quotaGb !== undefined) {
      const gb = Number(req.body.quotaGb);
      if (!(gb > 0 && gb <= 2048)) return res.status(400).json({ error: 'Kota 1-2048 GB arası olmalı.' });
      quota = Math.round(gb * GB);
    }
    await db.query(
      `UPDATE panel_clients SET status = $1, upload_enabled = $2, quota_bytes = $3, updated_at = now()
       WHERE user_id = $4`,
      [status, Boolean(uploadEnabled), quota, userId]
    );
    if (status !== c.status) await logEvent(userId, status === 'frozen' ? 'frozen' : 'unfrozen', '');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Bir müşterinin tüm klasör ve dosyaları (düz liste; arayüz ağaç kurar).
router.get('/clients/:userId/items', admin, async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    const [folders, files] = await Promise.all([
      db.query(
        `SELECT id, parent_id, name, drive_folder_id FROM panel_folders WHERE user_id = $1 AND deleted_at IS NULL ORDER BY name`,
        [userId]
      ),
      db.query(
        `SELECT id, folder_id, kind, name, size_bytes, mime_type, created_at, review_status, review_note, reviewed_at, group_name, sub_path FROM panel_files
         WHERE user_id = $1 AND deleted_at IS NULL AND status = 'ready' ORDER BY created_at DESC`,
        [userId]
      ),
    ]);
    const all = files.rows.map(links.withLinks);
    res.json({
      folders: folders.rows.map(({ drive_folder_id, ...f }) => ({
        ...f,
        zip_url: links.zipUrl({ uid: userId, kind: 'folder', folderId: f.id }),
        drive_url: `https://drive.google.com/drive/folders/${drive_folder_id}`,
      })),
      groups: links.groupLinks(userId, files.rows),
      files: all.filter((f) => f.kind === 'upload'),
      deliveries: all.filter((f) => f.kind === 'delivery'),
    });
  } catch (err) {
    next(err);
  }
});

// --- Teslim dosyaları: yönetici yükler, müşterinin "Teslim edilenler" bölümünde görünür ---
const cleanName = (v) => String(v || '').replace(/[\u0000-\u001f\u007f/\\]/g, ' ').trim().slice(0, 200);

async function deliveryFolder(userId) {
  const { rows } = await db.query(
    'SELECT drive_folder_id, delivery_folder_id FROM panel_clients WHERE user_id = $1',
    [userId]
  );
  const c = rows[0];
  if (!c || !c.drive_folder_id) throw drive.httpError(400, 'Bu müşterinin klasörü yok (önce onaylanmalı).');
  if (c.delivery_folder_id) {
    const f = await drive.getFile(c.delivery_folder_id).catch(() => null);
    if (f && !f.trashed) return c.delivery_folder_id;
  }
  const created = await drive.createFolder('Teslim Edilenler', c.drive_folder_id);
  await db.query('UPDATE panel_clients SET delivery_folder_id = $1 WHERE user_id = $2', [created.id, userId]);
  return created.id;
}

// Aynı anda gelen yüklemeler aynı klasörü iki kez açmasın diye müşteri başına sıraya sokulur;
// doğrulanan klasörler kısa süre hatırlanır (dosya başına Drive'a tekrar sorulmaz).
const folderLocks = new Map();
const folderCache = new Map(); // `${userId}|${yol}` → { id, until }
const CACHE_MS = 5 * 60 * 1000;

function withFolderLock(userId, fn) {
  const run = (folderLocks.get(userId) || Promise.resolve()).then(fn, fn);
  const tail = run.catch(() => {});
  folderLocks.set(userId, tail);
  tail.then(() => folderLocks.get(userId) === tail && folderLocks.delete(userId));
  return run;
}

function forgetFolders(userId) {
  for (const key of folderCache.keys()) if (key.startsWith(`${userId}|`)) folderCache.delete(key);
}

// Teslim klasörü: Drive'da "Teslim Edilenler/<klasör>/<alt klasör>" yolu bir kez açılır.
function deliveryPathFolder(userId, parts) {
  return withFolderLock(userId, async () => {
    const full = `${userId}|${parts.join('/')}`;
    const hit = folderCache.get(full);
    if (hit && hit.until > Date.now()) return hit.id;

    let parent = await deliveryFolder(userId);
    for (let i = 1; i <= parts.length; i++) {
      const name = parts.slice(0, i).join('/');
      const { rows } = await db.query(
        'SELECT drive_folder_id FROM panel_delivery_groups WHERE user_id = $1 AND name = $2',
        [userId, name]
      );
      let id = rows[0]?.drive_folder_id;
      const f = id ? await drive.getFile(id).catch(() => null) : null;
      if (!f || f.trashed || !(f.parents || []).includes(parent)) {
        id = (await drive.createFolder(parts[i - 1], parent)).id;
        await db.query(
          `INSERT INTO panel_delivery_groups (user_id, name, drive_folder_id) VALUES ($1, $2, $3)
           ON CONFLICT (user_id, name) DO UPDATE SET drive_folder_id = EXCLUDED.drive_folder_id`,
          [userId, name, id]
        );
      }
      parent = id;
    }
    folderCache.set(full, { id: parent, until: Date.now() + CACHE_MS });
    return parent;
  });
}

router.post('/clients/:userId/deliveries', admin, async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    const name = cleanName(req.body.name);
    const size = Number(req.body.size);
    const mimeType = String(req.body.mimeType || 'application/octet-stream').slice(0, 150);
    if (!name || !Number.isSafeInteger(size) || size <= 0) {
      return res.status(400).json({ error: 'Dosya bilgisi geçersiz.' });
    }
    // Teslimler günün tarihli klasörüne gider; seçilen klasör onun içinde alt klasör olur.
    // dirs: ["Düğün", "Drone"] → "18.12.2026/Düğün/Drone"
    const dirs = (Array.isArray(req.body.dirs) ? req.body.dirs : []).map(cleanName).filter(Boolean).slice(0, 20);
    const parts = [dayName(), ...dirs];
    const groupName = parts[0];
    const subPath = dirs.join('/') || null;
    const parentId = await deliveryPathFolder(userId, parts);
    const origin = config.webUrl.replace(/\/$/, '');
    const reqOrigin = req.get('origin');
    const uploadUrl = await drive.createResumableSession({
      name,
      parentId,
      size,
      mimeType,
      origin: reqOrigin && reqOrigin.replace('://www.', '://') === origin ? reqOrigin : origin,
    });
    const { rows } = await db.query(
      `INSERT INTO panel_files (user_id, folder_id, name, size_bytes, mime_type, kind, uploaded_by, review_status, group_name, sub_path)
       VALUES ($1, NULL, $2, $3, $4, 'delivery', $5, 'pending', $6, $7) RETURNING id`,
      [userId, name, size, mimeType, req.user.id, groupName, subPath]
    );
    res.status(201).json({ uploadId: rows[0].id, uploadUrl });
  } catch (err) {
    next(err);
  }
});

router.post('/deliveries/:id/complete', admin, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT f.*, COALESCE(g.drive_folder_id, c.delivery_folder_id) AS delivery_folder_id, u.email, u.name AS user_name
       FROM panel_files f
       JOIN panel_clients c ON c.user_id = f.user_id JOIN users u ON u.id = f.user_id
       LEFT JOIN panel_delivery_groups g ON g.user_id = f.user_id AND g.name = concat_ws('/', f.group_name, f.sub_path)
       WHERE f.id = $1 AND f.kind = 'delivery' AND f.status = 'uploading' AND f.deleted_at IS NULL`,
      [Number(req.params.id)]
    );
    const row = rows[0];
    if (!row) return res.status(404).json({ error: 'Yükleme bulunamadı.' });
    const driveFileId = String(req.body.driveFileId || '');
    const file = driveFileId ? await drive.getFile(driveFileId).catch(() => null) : null;
    if (
      !file ||
      file.trashed ||
      !(file.parents || []).includes(row.delivery_folder_id) ||
      Number(file.size) !== Number(row.size_bytes)
    ) {
      return res.status(400).json({ error: 'Yüklenen dosya doğrulanamadı.' });
    }
    await db.query(`UPDATE panel_files SET status = 'ready', drive_file_id = $1, mime_type = $2 WHERE id = $3`, [
      file.id,
      file.mimeType || row.mime_type,
      row.id,
    ]);
    // Klasör yüklemede dosya başına olay/e-posta üretilmez; hepsi bitince /notify tek kez haber verir.
    if (!req.body.silent) {
      await logEvent(row.user_id, 'delivery', row.name);
      // Peş peşe tek tek dosya yüklenirse 10 dakikada en fazla bir e-posta.
      const recent = await db.query(
        `SELECT 1 FROM panel_files WHERE user_id = $1 AND kind = 'delivery' AND status = 'ready'
           AND id <> $2 AND created_at > now() - interval '10 minutes' LIMIT 1`,
        [row.user_id, row.id]
      );
      if (!recent.rows[0]) {
        mailer
          .sendPanelDeliveryEmail(row.email, { fileName: row.name })
          .catch((e) => console.error('Teslim e-postası gönderilemedi:', e.message));
      }
    }
    res.json({ ok: true });
  } catch (err) {
    if (err.code === '23505') return res.status(400).json({ error: 'Bu dosya zaten kayıtlı.' });
    next(err);
  }
});

// Klasör teslimi tamamlandı: müşteriye tek e-posta, tek hareket kaydı.
router.post('/clients/:userId/deliveries/notify', admin, async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    const name = cleanName(req.body.name);
    const count = Math.max(1, Number(req.body.count) || 1);
    const { rows } = await db.query('SELECT email FROM users WHERE id = $1', [userId]);
    if (!rows[0]) return res.status(404).json({ error: 'Müşteri bulunamadı.' });
    const title = `${name} (${count} dosya)`;
    await logEvent(userId, 'delivery', `${dayName()} / ${title}`);
    mailer
      .sendPanelDeliveryEmail(rows[0].email, { fileName: title })
      .catch((e) => console.error('Teslim e-postası gönderilemedi:', e.message));
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Teslim klasörünü içindekilerle birlikte kaldır (Drive çöpüne, 30 gün geri alınabilir).
router.delete('/clients/:userId/deliveries/group', admin, async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    const group = String(req.query.name || '');
    const { rows: files } = await db.query(
      `SELECT id, drive_file_id FROM panel_files
       WHERE user_id = $1 AND kind = 'delivery' AND group_name = $2 AND status = 'ready' AND deleted_at IS NULL`,
      [userId, group]
    );
    if (!files.length) return res.status(404).json({ error: 'Klasör bulunamadı.' });
    const { rows: g } = await db.query(
      'SELECT drive_folder_id FROM panel_delivery_groups WHERE user_id = $1 AND name = $2',
      [userId, group]
    );
    if (g[0]) await drive.trash(g[0].drive_folder_id);
    else for (const f of files) await drive.trash(f.drive_file_id);
    await db.query('UPDATE panel_files SET deleted_at = now() WHERE id = ANY($1)', [files.map((f) => f.id)]);
    await db.query(
      `DELETE FROM panel_delivery_groups WHERE user_id = $1 AND (name = $2 OR left(name, length($2) + 1) = $2 || '/')`,
      [userId, group]
    );
    forgetFolders(userId);
    await logEvent(userId, 'delete_delivery', `${group} (${files.length} dosya)`);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Yarım kalan teslim yüklemesini iptal et ya da teslim edilmiş dosyayı kaldır (Drive çöpüne).
router.delete('/deliveries/:id', admin, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT id, user_id, name, status, drive_file_id FROM panel_files
       WHERE id = $1 AND kind = 'delivery' AND deleted_at IS NULL`,
      [Number(req.params.id)]
    );
    const row = rows[0];
    if (!row) return res.json({ ok: true });
    if (row.status === 'uploading') {
      await db.query('DELETE FROM panel_files WHERE id = $1', [row.id]);
      return res.json({ ok: true });
    }
    if (row.drive_file_id) await drive.trash(row.drive_file_id);
    await db.query('UPDATE panel_files SET deleted_at = now() WHERE id = $1', [row.id]);
    await logEvent(row.user_id, 'delete_delivery', row.name);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Sağ alttaki bildirimler: bekleyen istekler + son 14 günün teslim onay/düzeltme yanıtları.
router.get('/notifications', admin, async (req, res, next) => {
  try {
    const [requests, reviews] = await Promise.all([
      db.query(
        `SELECT r.id, r.note, r.created_at, u.id AS user_id, u.name, u.email FROM panel_requests r
         JOIN users u ON u.id = r.user_id WHERE r.status = 'pending' ORDER BY r.created_at`
      ),
      db.query(
        // Klasör toplu yanıtlandığında dosya başına değil klasör başına tek bildirim.
        `SELECT min(f.id) AS id, f.review_status, f.review_note, f.reviewed_at, u.id AS user_id, u.name, u.email,
           CASE WHEN count(*) > 1 THEN f.group_name || ' (' || count(*) || ' dosya)' ELSE min(f.name) END AS file_name
         FROM panel_files f JOIN users u ON u.id = f.user_id
         WHERE f.kind = 'delivery' AND f.deleted_at IS NULL AND f.review_status IN ('approved', 'revision')
           AND f.reviewed_at > now() - interval '14 days'
         GROUP BY u.id, f.group_name, f.review_status, f.review_note, f.reviewed_at,
           CASE WHEN f.group_name IS NULL THEN f.id END
         ORDER BY f.reviewed_at`
      ),
    ]);
    res.json({ requests: requests.rows, reviews: reviews.rows });
  } catch (err) {
    next(err);
  }
});

router.get('/events', admin, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT e.id, e.kind, e.detail, e.created_at, u.name FROM panel_events e
       LEFT JOIN users u ON u.id = e.user_id ORDER BY e.created_at DESC LIMIT 100`
    );
    res.json({ events: rows });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
