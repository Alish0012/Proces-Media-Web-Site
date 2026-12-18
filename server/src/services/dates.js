// Tarih klasörleri: yüklemeler, başladıkları günün tarihini taşıyan klasöre gider ("18.12.2026").
// Gün Türkiye saatine göre belirlenir (sunucu UTC'de çalışsa da).
const ZONE = 'Europe/Istanbul';

function dayName(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('tr-TR', { timeZone: ZONE, day: '2-digit', month: '2-digit', year: 'numeric' })
      .formatToParts(new Date(date))
      .map((p) => [p.type, p.value])
  );
  return `${parts.day}.${parts.month}.${parts.year}`;
}

const DAY_RE = /^\d{2}\.\d{2}\.\d{4}$/;

// Klasör listelerinde tarih klasörleri en yeniden eskiye, sonra diğerleri ada göre.
const FOLDER_ORDER = `(name ~ '^\\d{2}\\.\\d{2}\\.\\d{4}$') DESC,
  CASE WHEN name ~ '^\\d{2}\\.\\d{2}\\.\\d{4}$' THEN to_date(name, 'DD.MM.YYYY') END DESC NULLS LAST, name`;

module.exports = { dayName, DAY_RE, FOLDER_ORDER, ZONE };
