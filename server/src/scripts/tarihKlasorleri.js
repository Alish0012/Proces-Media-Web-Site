// Tek seferlik: kökteki eski müşteri yüklemelerini ve eski teslimleri tarih klasörlerine taşır.
//   node src/scripts/tarihKlasorleri.js            → yalnızca planı yazar, hiçbir şey değiştirmez
//   node src/scripts/tarihKlasorleri.js --uygula   → Drive'da taşır ve veritabanını günceller
// Tarih, dosyanın yüklendiği gündür (Türkiye saati). Dosyalar silinmez, yalnızca taşınır.
require('dotenv').config();
const db = require('../db');
const drive = require('../services/drive');
const { dayName, DAY_RE } = require('../services/dates');

const APPLY = process.argv.includes('--uygula');
const log = (...a) => console.log(APPLY ? '' : '[deneme]', ...a);

async function uploads() {
  const { rows } = await db.query(
    `SELECT f.id, f.user_id, f.name, f.drive_file_id, f.created_at, c.drive_folder_id AS root, u.email
     FROM panel_files f JOIN panel_clients c ON c.user_id = f.user_id JOIN users u ON u.id = f.user_id
     WHERE f.kind = 'upload' AND f.status = 'ready' AND f.deleted_at IS NULL AND f.folder_id IS NULL
     ORDER BY f.user_id, f.created_at`
  );
  const folders = new Map(); // `${user}|${gün}` → panel_folders.id
  for (const f of rows) {
    const day = dayName(f.created_at);
    const key = `${f.user_id}|${day}`;
    if (!folders.has(key)) {
      const { rows: ex } = await db.query(
        `SELECT id, drive_folder_id FROM panel_folders
         WHERE user_id = $1 AND parent_id IS NULL AND name = $2 AND deleted_at IS NULL LIMIT 1`,
        [f.user_id, day]
      );
      let folder = ex[0];
      if (!folder) {
        log(`${f.email}: "${day}" klasörü açılacak`);
        if (APPLY) {
          const created = await drive.createFolder(day, f.root);
          const ins = await db.query(
            `INSERT INTO panel_folders (user_id, parent_id, name, drive_folder_id, created_at)
             VALUES ($1, NULL, $2, $3, $4) RETURNING id, drive_folder_id`,
            [f.user_id, day, created.id, f.created_at]
          );
          folder = ins.rows[0];
        }
      }
      folders.set(key, folder);
    }
    const folder = folders.get(key);
    log(`  ${f.email}: ${f.name} → ${day}/`);
    if (APPLY) {
      await drive.move(f.drive_file_id, folder.drive_folder_id);
      await db.query('UPDATE panel_files SET folder_id = $1 WHERE id = $2', [folder.id, f.id]);
    }
  }
  return rows.length;
}

// Teslim Edilenler/<gün>/<alt yol> klasörünü (yoksa) aç; panel_delivery_groups'a kaydet.
async function deliveryPath(userId, base, parts, cache) {
  let parent = base;
  for (let i = 1; i <= parts.length; i++) {
    const name = parts.slice(0, i).join('/');
    const key = `${userId}|${name}`;
    if (cache.has(key)) {
      parent = cache.get(key);
      continue;
    }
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
    cache.set(key, id);
    parent = id;
  }
  return parent;
}

async function deliveries() {
  const { rows } = await db.query(
    `SELECT f.id, f.user_id, f.name, f.drive_file_id, f.created_at, f.group_name, f.sub_path,
       c.delivery_folder_id AS base, u.email
     FROM panel_files f JOIN panel_clients c ON c.user_id = f.user_id JOIN users u ON u.id = f.user_id
     WHERE f.kind = 'delivery' AND f.status = 'ready' AND f.deleted_at IS NULL
     ORDER BY f.user_id, f.created_at`
  );
  const todo = rows.filter((f) => !(f.group_name && DAY_RE.test(f.group_name)));
  const cache = new Map();
  for (const f of todo) {
    const day = dayName(f.created_at);
    // Eski sürüm iç içe klasörleri "Ana - Alt" diye tek ada çeviriyordu; alt klasöre geri çevrilir.
    const sub = [...(f.group_name ? f.group_name.split(' - ') : []), ...(f.sub_path ? f.sub_path.split('/') : [])]
      .map((p) => p.trim())
      .filter(Boolean);
    log(`  ${f.email}: teslim ${[f.group_name, f.name].filter(Boolean).join(' / ')} → ${[day, ...sub].join('/')}/`);
    if (APPLY) {
      const parent = await deliveryPath(f.user_id, f.base, [day, ...sub], cache);
      await drive.move(f.drive_file_id, parent);
      await db.query('UPDATE panel_files SET group_name = $1, sub_path = $2 WHERE id = $3', [
        day,
        sub.join('/') || null,
        f.id,
      ]);
    }
  }
  // Eski adla açılmış, artık boş kalan teslim klasörleri Drive çöpüne (30 gün geri alınabilir).
  const { rows: old } = await db.query(
    `SELECT g.user_id, g.name, g.drive_folder_id FROM panel_delivery_groups g
     WHERE g.name !~ '^\\d{2}\\.\\d{2}\\.\\d{4}(/|$)'
       AND NOT EXISTS (SELECT 1 FROM panel_files f WHERE f.user_id = g.user_id AND f.kind = 'delivery'
                         AND f.status = 'ready' AND f.deleted_at IS NULL
                         AND concat_ws('/', f.group_name, f.sub_path) = g.name)`
  );
  const legacy = APPLY
    ? old
    : (await db.query(`SELECT name FROM panel_delivery_groups WHERE name !~ '^\\d{2}\\.\\d{2}\\.\\d{4}(/|$)'`)).rows;
  for (const g of legacy) log(`  eski teslim klasörü çöpe: ${g.name}`);
  for (const g of APPLY ? old : []) {
    await drive.trash(g.drive_folder_id).catch((e) => console.error('çöpe atılamadı:', g.name, e.message));
    await db.query('DELETE FROM panel_delivery_groups WHERE user_id = $1 AND name = $2', [g.user_id, g.name]);
  }
  log(`${legacy.length} eski teslim klasörü çöpe ${APPLY ? 'atıldı' : 'atılacak'}`);
  return todo.length;
}

(async () => {
  const a = await uploads();
  const b = await deliveries();
  console.log(`${APPLY ? 'TAMAM' : 'PLAN'}: ${a} yükleme, ${b} teslim dosyası ${APPLY ? 'taşındı' : 'taşınacak'}.`);
  await db.pool.end();
})().catch(async (err) => {
  console.error('HATA:', err.message, err.detail || '');
  await db.pool.end();
  process.exit(1);
});
