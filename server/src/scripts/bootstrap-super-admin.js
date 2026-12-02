// İlk Super Admin kurulumu — yalnızca sunucuda, DB yönetici bağlantısıyla çalışır.
// Kullanım: node src/scripts/bootstrap-super-admin.js <kullanici_id> <eposta>
// Hesap mevcut olmalı; id ve e-posta aynı hesaba ait olmalı. Zaten bir Super Admin
// varsa hiçbir şey yapmaz (sonraki atamalar paneldeki Super Admin tarafından yapılır).
require('dotenv').config();
const { Pool } = require('pg');

async function main() {
  const [id, email] = process.argv.slice(2);
  if (!/^\d+$/.test(id || '') || !email) throw new Error('Kullanım: bootstrap-super-admin.js <kullanici_id> <eposta>');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL tanımlı değil.');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE admin_role_changes IN EXCLUSIVE MODE');
    const existing = await client.query("SELECT 1 FROM users WHERE role = 'super_admin' LIMIT 1");
    if (existing.rows[0]) throw new Error('Zaten bir Super Admin var; kurulum betiği yalnızca ilk atama içindir.');
    const { rows } = await client.query(
      'SELECT id, role FROM users WHERE id = $1 AND lower(email) = lower($2) FOR UPDATE',
      [id, email.trim()]
    );
    if (!rows[0]) throw new Error('Bu id ve e-postaya sahip kayıtlı hesap bulunamadı.');
    await client.query("UPDATE users SET role = 'super_admin' WHERE id = $1", [id]);
    await client.query(
      "INSERT INTO admin_role_changes (target_user, old_role, new_role, changed_by) VALUES ($1, $2, 'super_admin', NULL)",
      [id, rows[0].role]
    );
    await client.query('COMMIT');
    console.log(`Kullanıcı #${id} Super Admin yapıldı.`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
