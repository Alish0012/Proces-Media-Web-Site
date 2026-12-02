const express = require('express');
const db = require('../db');
const config = require('../config');
const { requireAuth } = require('../middleware/auth');
const { sendFeedbackNotification } = require('../services/mailer');

const router = express.Router();
const VALID_CATEGORIES = ['oneri', 'hata', 'diger', 'hizmet'];
const VALID_SERVICES = ['tasarim', 'yayinci', 'video', 'reklam', 'sosyal-medya', 'icerik'];

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const { name, email, category, message, service } = req.body;

    if (!name || !email || !message) {
      return res.status(400).json({ error: 'Ad, e-posta ve mesaj zorunludur.' });
    }
    const safeCategory = VALID_CATEGORIES.includes(category) ? category : 'oneri';
    const safeService = safeCategory === 'hizmet' && VALID_SERVICES.includes(service) ? service : null;

    await db.query(
      `INSERT INTO feedback_messages (user_id, name, email, category, message, service)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [req.user.id, name, email, safeCategory, message, safeService]
    );

    if (config.ownerEmail) {
      sendFeedbackNotification(config.ownerEmail, { name, email, category: safeService ? `hizmet: ${safeService}` : safeCategory, message }).catch(
        (err) => console.error('Geri bildirim e-postası gönderilemedi:', err)
      );
    }

    res.status(201).json({ message: 'Mesajınız için teşekkürler, en kısa sürede döneceğiz.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
