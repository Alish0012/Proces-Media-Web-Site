-- 009: Super Admin rolü + yetki değişikliği kayıtları. Tekrar çalıştırılabilir.
-- Mevcut kullanıcılar ve roller korunur; hiçbir hesaba otomatik super_admin verilmez.

ALTER TABLE users DROP CONSTRAINT IF EXISTS chk_users_role;
ALTER TABLE users ADD CONSTRAINT chk_users_role
  CHECK (role IN ('member', 'influencer', 'admin', 'super_admin'));

CREATE TABLE IF NOT EXISTS admin_role_changes (
  id          SERIAL PRIMARY KEY,
  target_user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  old_role    TEXT NOT NULL,
  new_role    TEXT NOT NULL,
  changed_by  INTEGER REFERENCES users(id) ON DELETE SET NULL, -- NULL = sunucu kurulum betiği
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Son Super Admin'in rolü değiştirilemez / hesabı silinemez (API'den bağımsız, DB seviyesinde).
CREATE OR REPLACE FUNCTION protect_last_super_admin() RETURNS trigger AS $$
BEGIN
  IF OLD.role = 'super_admin'
     AND (TG_OP = 'DELETE' OR NEW.role <> 'super_admin')
     AND (SELECT count(*) FROM users WHERE role = 'super_admin' AND id <> OLD.id) = 0 THEN
    RAISE EXCEPTION 'Sistemdeki son Super Admin kaldırılamaz.' USING ERRCODE = 'P0001';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_protect_last_super_admin ON users;
CREATE TRIGGER trg_protect_last_super_admin
  BEFORE UPDATE OF role OR DELETE ON users
  FOR EACH ROW EXECUTE FUNCTION protect_last_super_admin();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'procesmedia_app') THEN
    GRANT SELECT, INSERT ON admin_role_changes TO procesmedia_app;
    GRANT USAGE, SELECT ON SEQUENCE admin_role_changes_id_seq TO procesmedia_app;
  END IF;
END $$;
