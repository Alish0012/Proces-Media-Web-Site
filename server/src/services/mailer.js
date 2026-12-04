const config = require('../config');

// SMTP yerine Resend'in HTTP API'si (port 443) kullanılıyor — Railway'in konteyner
// ağından smtp.gmail.com'a giden bağlantılar (587 ve 465'in ikisinde de) sürekli
// ETIMEDOUT veriyordu (bulut sağlayıcıların outbound SMTP'yi engellemesi/erişilememesi
// yaygın bir kısıtlama). HTTP API bu kısıtlamadan etkilenmiyor.
async function send({ to, subject, html }) {
  if (!config.resendApiKey) {
    throw new Error('RESEND_API_KEY tanımlı değil, e-posta gönderilemedi.');
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: config.mailFrom, to, subject, html }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Resend API hatası (${res.status}): ${body}`);
  }

  return res.json();
}

async function sendPasswordResetEmail(toEmail, resetUrl) {
  await send({
    to: toEmail,
    subject: 'Proces Media - Şifre Sıfırlama',
    html: `
      <p>Merhaba,</p>
      <p>Şifreni sıfırlamak için aşağıdaki bağlantıya tıkla. Bu bağlantı 30 dakika içinde geçerliliğini yitirecek.</p>
      <p><a href="${resetUrl}">${resetUrl}</a></p>
      <p>Bu isteği sen yapmadıysan bu e-postayı görmezden gelebilirsin.</p>
    `,
  });
}

function formatItem(item) {
  const planLabel =
    item.billing_period === 'monthly' ? 'Aylık' : item.billing_period === 'yearly' ? 'Yıllık' : null;
  const expiry = item.expires_at
    ? ` — bitiş: ${new Date(item.expires_at).toLocaleDateString('tr-TR')}`
    : '';
  const license = item.license_key ? ` — lisans anahtarı: <strong>${item.license_key}</strong>` : '';
  return `<li>${item.name}${planLabel ? ` (${planLabel}${expiry})` : ''}${license}</li>`;
}

async function sendPurchaseConfirmationEmail(toEmail, { orderId, total, items }) {
  const itemList = items.map(formatItem).join('');
  const downloadUrl = `${config.webUrl}/hesabim/urunlerim`;

  await send({
    to: toEmail,
    subject: `Proces Media - Siparişiniz Alındı (#${orderId})`,
    html: `
      <p>Merhaba,</p>
      <p><strong>#${orderId}</strong> numaralı siparişiniz onaylandı. Toplam: <strong>${total} TL</strong></p>
      <ul>${itemList}</ul>
      <p>Ürünlerini indirmek için <a href="${downloadUrl}">hesabım sayfasına</a> giriş yapabilirsin.</p>
    `,
  });
}

async function sendNewSaleNotification(ownerEmail, { buyerEmail, buyerName, orderId, total, items }) {
  const itemList = items.map(formatItem).join('');

  await send({
    to: ownerEmail,
    subject: `Yeni satış! Sipariş #${orderId}`,
    html: `
      <p>Yeni bir satış gerçekleşti.</p>
      <p>Alıcı: ${buyerName || buyerEmail} (${buyerEmail})</p>
      <p>Toplam: <strong>${total} TL</strong></p>
      <ul>${itemList}</ul>
    `,
  });
}

const CATEGORY_LABELS = { oneri: 'Öneri', hata: 'Hata Bildirimi', diger: 'Diğer' };

async function sendFeedbackNotification(ownerEmail, { name, email, category, message }) {
  await send({
    to: ownerEmail,
    subject: `Yeni ${CATEGORY_LABELS[category] || category} - Dilek ve Öneri`,
    html: `
      <p><strong>Gönderen:</strong> ${name} (${email})</p>
      <p><strong>Konu:</strong> ${CATEGORY_LABELS[category] || category}</p>
      <p><strong>Mesaj:</strong></p>
      <p>${message.replace(/\n/g, '<br>')}</p>
    `,
  });
}

const esc = (s) =>
  String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

async function sendPanelRequestNotification(ownerEmail, { name, email, note }) {
  await send({
    to: ownerEmail,
    subject: `Yeni yükleme izni isteği: ${name}`,
    html: `
      <p><strong>${esc(name)}</strong> (${esc(email)}) Müşteri Paneli için yükleme izni istedi.</p>
      ${note ? `<p><strong>Not:</strong> ${esc(note).replace(/\n/g, '<br>')}</p>` : ''}
      <p><a href="${config.webUrl}/yonetim">Yönetim panelinden onayla veya reddet</a></p>
    `,
  });
}

async function sendPanelDecisionEmail(toEmail, { approved, quotaGb }) {
  await send({
    to: toEmail,
    subject: approved ? 'Proces Media - Yükleme izniniz onaylandı' : 'Proces Media - Yükleme izni isteğiniz',
    html: approved
      ? `
      <p>Merhaba,</p>
      <p>Müşteri Paneli yükleme izniniz onaylandı. ${quotaGb} GB alanınız hazır.</p>
      <p><a href="${config.webUrl}/panel">Panele girip dosyalarınızı yükleyebilirsiniz.</a></p>
    `
      : `
      <p>Merhaba,</p>
      <p>Müşteri Paneli yükleme izni isteğiniz şu an için onaylanmadı. Sorunuz varsa bizimle iletişime geçebilirsiniz.</p>
    `,
  });
}

async function sendPanelDeliveryEmail(toEmail, { fileName }) {
  await send({
    to: toEmail,
    subject: 'Proces Media - Teslim dosyanız hazır',
    html: `
      <p>Merhaba,</p>
      <p>Projeniz için yeni bir teslim dosyası yüklendi: <strong>${esc(fileName)}</strong></p>
      <p><a href="${config.webUrl}/panel?tab=teslim">Müşteri Paneli'nde "Teslim edilenler" bölümünden izleyebilir ve indirebilirsiniz.</a></p>
    `,
  });
}

async function sendPanelReviewNotification(ownerEmail, { name, email, fileName, approved, note }) {
  await send({
    to: ownerEmail,
    subject: approved ? `Teslim onaylandı: ${name}` : `Düzeltme talebi: ${name}`,
    html: `
      <p><strong>${esc(name)}</strong> (${esc(email)}) teslim dosyasını ${approved ? '<strong>onayladı</strong>' : '<strong>düzeltme istedi</strong>'}:</p>
      <p>${esc(fileName)}</p>
      ${!approved && note ? `<p><strong>İstenen düzeltme:</strong><br>${esc(note).replace(/\n/g, '<br>')}</p>` : ''}
      <p><a href="${config.webUrl}/panel">Müşteri Paneli'ni aç</a></p>
    `,
  });
}

module.exports = {
  sendPanelReviewNotification,
  sendPanelDeliveryEmail,
  sendPasswordResetEmail,
  sendPurchaseConfirmationEmail,
  sendNewSaleNotification,
  sendFeedbackNotification,
  sendPanelRequestNotification,
  sendPanelDecisionEmail,
};
