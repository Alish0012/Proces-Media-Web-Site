const jwt = require('jsonwebtoken');
const config = require('../config');

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Oturum gerekli.' });
  }

  try {
    const payload = jwt.verify(token, config.jwtSecret);
    req.user = { id: payload.sub, email: payload.email };
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Oturum geçersiz veya süresi dolmuş.' });
  }
}

module.exports = { requireAuth };

// Rol kontrolü her istekte DB'den yapılır — JWT'de rol taşınmadığı için rol
// değişikliği (ör. admin yetkisinin geri alınması) anında etkili olur.
function requireRole(...roles) {
  return [
    requireAuth,
    async (req, res, next) => {
      try {
        const db = require('../db');
        const { rows } = await db.query('SELECT role FROM users WHERE id = $1', [req.user.id]);
        // super_admin, admin yetkisi gereken tüm işlemleri de yapabilir.
        const allowed = roles.includes('admin') ? [...roles, 'super_admin'] : roles;
        if (!rows[0] || !allowed.includes(rows[0].role)) {
          return res.status(403).json({ error: 'Bu işlem için yetkiniz yok.' });
        }
        req.user.role = rows[0].role;
        next();
      } catch (err) {
        next(err);
      }
    },
  ];
}

module.exports.requireRole = requireRole;
