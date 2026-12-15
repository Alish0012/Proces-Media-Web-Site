const dns = require('dns');
// Railway'in konteyner ağı SMTP gibi dış servisler için AAAA (IPv6) kaydına
// yönlendirilen bağlantıları kabul etmiyor (ENETUNREACH) — Node'un varsayılan
// "happy eyeballs" sıralamasını IPv4 öncelikli yaparak bunu önlüyoruz.
dns.setDefaultResultOrder('ipv4first');

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const config = require('./config');
const { errorHandler } = require('./middleware/errorHandler');
const { apiLimiter, authLimiter, panelLimiter } = require('./middleware/rateLimit');

const authRoutes = require('./routes/auth');
const productRoutes = require('./routes/products');
const orderRoutes = require('./routes/orders');
const iyzicoRoutes = require('./routes/iyzico');
const shopierRoutes = require('./routes/shopier');
const downloadRoutes = require('./routes/downloads');
const licenseRoutes = require('./routes/license');
const feedbackRoutes = require('./routes/feedback');
const promoRoutes = require('./routes/promo');
const portfolioRoutes = require('./routes/portfolio');
const profileRoutes = require('./routes/profiles');
const panelRoutes = require('./routes/panel');
const panelAdminRoutes = require('./routes/panelAdmin');
const imageRoutes = require('./routes/images');
const panelFileRoutes = require('./routes/panelFiles');

// SMTP/DB gibi dış servislerle konuşan kütüphaneler bazen promise reddi dışında,
// bağlantı temizliği sırasında gecikmeli bir 'error' event'i de yayınlayabiliyor.
// Bu tür yakalanmamış hatalar dinleyicisiz kalırsa Node tüm süreci çökertir —
// tek bir SMTP/DB hatası yüzünden sitenin tamamen düşmesini istemiyoruz.
process.on('unhandledRejection', (err) => {
  console.error('Yakalanmamış promise reddi:', err);
});
process.on('uncaughtException', (err) => {
  console.error('Yakalanmamış istisna:', err);
});

const app = express();

// Railway (ve benzeri PaaS'lar) trafiği her zaman kendi reverse proxy'sinden
// geçirir; bu ilk hop'a güvenmezsek Express gerçek istemci IP'sini göremez ve
// express-rate-limit tüm ziyaretçileri tek bir IP gibi sayar (bkz.
// ERR_ERL_UNEXPECTED_X_FORWARDED_FOR) — bu da ilgisiz kullanıcıların birbirinin
// rate limit'ine tıkanmasına yol açar.
app.set('trust proxy', 1);

// API, ayrı bir origin'deki web frontend'i tarafından çağrılıyor (procesmedia.com.tr ↔
// api.procesmedia.com.tr) — Helmet'in varsayılan Cross-Origin-Resource-Policy: same-origin
// header'ı, CORS izinleri doğru olsa bile tarayıcıların yanıtı okumasını engelliyordu.
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

// Chrome adres çubuğunda "www." önekini gizlediği için kullanıcılar www.<domain>
// üzerinde olduklarını fark etmeyebiliyor — WEB_URL'in hem apex hem www halini kabul
// ediyoruz, yoksa sadece biri ziyaret edildiğinde CORS reddi ile karşılaşılıyor.
const webOrigins = [config.webUrl, config.webUrl.replace('https://', 'https://www.')];
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || webOrigins.includes(origin)) return callback(null, true);
      callback(new Error('CORS: izin verilmeyen origin'));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '100kb' }));
// Görseller sayfalarda çok sayıda gösterildiği için genel API limitinin dışında tutulur.
app.get('/api/images/:id', imageRoutes.serve);
// Video önizleme çok sayıda Range isteği atar; yetki imzalı token ile sağlanır.
app.use('/api/panel-files', panelFileRoutes);
app.use('/api', apiLimiter);

app.get('/health', (req, res) => res.json({ ok: true }));

app.use('/api/auth/register', authLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/forgot-password', authLimiter);

app.use('/api/auth', authRoutes);
// Satış kapalıyken ürün listesi ve yeni sipariş/ödeme başlatma devre dışı.
// Ödeme sağlayıcı geri dönüşleri (callback), indirmeler ve mevcut sipariş listesi çalışmaya devam eder.
const salesClosed = (req, res, next) =>
  config.salesEnabled ? next() : res.status(503).json({ error: 'Ürün satışı şu anda kapalı.' });
app.use('/api/products', salesClosed);
app.post('/api/orders', salesClosed);
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);
// İkisi de mount edilir; sadece config.paymentProvider ile seçilen aktif sağlayıcı
// yeni sipariş oluşturur, diğerinin callback'i trafik almaz ama kod hazır kalır.
app.use('/api/iyzico', iyzicoRoutes);
app.use('/api/shopier', shopierRoutes);
app.use('/api/downloads', downloadRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/promo/validate', authLimiter);
app.use('/api/promo', promoRoutes);
app.use('/api/portfolio', portfolioRoutes);
app.use('/api/profiles', profileRoutes);
app.use('/api/panel', panelLimiter, panelRoutes);
app.use('/api/panel-admin', panelLimiter, panelAdminRoutes);
app.use('/api/images', imageRoutes);

// Kurulu eklenti (Premiere Pro CEP paneli) bu uca file:// kökeninden erişir —
// üstteki genel CORS politikası (sadece WEB_URL) burada geçerli olamaz. Bu uç
// zaten oturum/çerez kullanmıyor, tek başına bilinmesi gereken bir license_key
// ile korunuyor, bu yüzden kökeni serbest bırakmak güvenli.
app.use('/api/license', cors({ origin: true }), licenseRoutes);

app.use((req, res) => res.status(404).json({ error: 'Bulunamadı.' }));
app.use(errorHandler);

app.listen(config.port, () => {
  console.log(`Proces Media API http://localhost:${config.port} adresinde çalışıyor`);
});
