/**
 * SMART ANALİTİK – Dijital Teknik Servis Raporu (F060 - 0002) + Memnuniyet Anketi (F060-0010)
 * Google Apps Script ARKA UÇ (API). Form ve anket sayfaları GitHub Pages'te durur,
 * bu kod onlardan gelen istekleri işler (kayıt, PDF, e-posta, anket).
 *
 * Akış: Personel formu telefondan doldurur -> imzalar alınır -> "Gönder"
 *   1) Otomatik Sıra No verilir (YYAAGGSSDD, örn. 2611152005)
 *   2) Kayıt Google E-Tablo'ya yazılır (Raporlar + Cihazlar sayfaları)
 *   3) PDF rapor oluşturulur ve Drive'daki "Servis Raporları" klasörüne kaydedilir
 *   4) PDF, info@smartanalitik.com üzerinden müşteriye e-postayla gönderilir
 *      (şirkete gizli kopya düşer)
 */

// ======================= AYARLAR – BURAYI DÜZENLEYİN =======================
const CONFIG = {
  // Servis personeli (formdaki "Servis Sorumlusu" listesi)
  STAFF: ['Soner Boydaş', 'Metin Baran'],

  // Şirket e-postası: yanıtlar buraya gelir, her raporun gizli kopyası buraya düşer
  COMPANY_EMAIL: 'info@smartanalitik.com',
  BCC_COMPANY: true,

  // Script info@ hesabıyla kuruluysa BOŞ bırakın.
  // Başka bir Gmail hesabıyla kuruluysa ve info@ o hesapta "Farklı gönder" (alias)
  // olarak ekliyse buraya 'info@smartanalitik.com' yazın.
  SEND_FROM_ALIAS: '',

  SENDER_NAME: 'Smart Analitik Teknik Servis',

  // Logo: Drive'a yüklediğiniz PNG/JPG logonun dosya ID'si (boşsa yazı logo kullanılır)
  LOGO_FILE_ID: '1tLsuBrQ9on-JkvwnaByffHhGqzh5vFOC',

  // Link herkese açıksa yetkisiz kullanımı engellemek için PIN (örn. '4821'). Boş = PIN yok
  ACCESS_PIN: '0825',

  // Müşteri imzası zorunlu olsun mu?
  REQUIRE_CUSTOMER_SIGNATURE: false,

  PDF_FOLDER_NAME: 'Servis Raporları',
  COMPANY_NAME: 'Smart Analitik Kimya Müh. Ve Servis Hizmetleri San. Tic. Ltd. Şti.',
  COMPANY_ADDRESS: 'Mimar Sinan Mah. Üsküdar Sok. Yedpa İş Merkezi A Cad. No:63 Ataşehir / İSTANBUL',
  COMPANY_CONTACT: 'www.smartanalitik.com / 0216 755 08 25',
  FORM_CODE: 'F060 - 0002',

  // PDF'in sağ altında ISO 9001:2015 ve ISO 10002:2018 belge logoları gösterilsin mi?
  SHOW_CERT_BADGES: true,

  // PDF üst bilgi tablosu (doküman kontrol bilgileri)
  DOC_NO: 'F060-0002',
  PUBLISH_DATE: '01.02.2026',
  REV_NO: '01',
  REV_DATE: '15.11.2026',

  // ---- Memnuniyet anketi ----
  SURVEY_ENABLED: true,
  SURVEY_DELAY_HOURS: 2,          // rapor gönderildikten kaç saat sonra anket gitsin
  SURVEY_DEFAULT_CHECKED: true,   // formdaki "anket gönder" kutusu varsayılan işaretli mi
  SURVEY_ALERT_BELOW: 3,          // genel puan bunun altındaysa info@'ya uyarı e-postası gider (1-5)
  // Form sitenizin adresi (GitHub Pages), örn. 'https://smartanalitik.github.io/servis/'
  // Boş bırakılırsa ilk rapor gönderildiğinde otomatik öğrenilir.
  SITE_URL: '',

  // Anket formu doküman bilgileri (F060-0010)
  SURVEY_DOC_NO: 'F060-0010',
  SURVEY_PUBLISH_DATE: '01.02.2026',
  SURVEY_REV_NO: '-',
  SURVEY_REV_DATE: '-',
  SURVEY_FOOTER_NAME: 'SMART ANALİTİK KİMYA MÜHENDİSLİK VE SERVİS HİZMETLERİ SANAYİ TİCARET LİMİTED ŞİRKETİ',
  SURVEY_FOOTER_ADDRESS: 'Mimar Sinan Mah. Üsküdar Sok. Yedpa İş Merkezi A Cad. No:63 Ataşehir / İSTANBUL',
  SURVEY_FOOTER_CONTACT: '0216 755 08 25  -  www.smartanalitik.com  -  info@smartanalitik.com',
};
// ===========================================================================

const SHEET_REPORTS = 'Raporlar';
const SHEET_DEVICES = 'Cihazlar';
const TZ = 'Europe/Istanbul';
const COL = { NO: 1, PDF: 12, STATUS: 13, SURVEY: 14, TOKEN: 15, DUE: 16 };
const SHEET_SURVEYS = 'Anketler';
const SURVEY_Q = [
  'Servis personelinin yardımseverliği ve teknik yeterliliğini nasıl değerlendirirsiniz?',
  'Bir sorun yaşadığınızda, servis personelinin çözüm üretme hızını ve doğruluğunu nasıl değerlendirirsiniz?',
  'Servis hizmeti süresini ve işlemlerin zamanında tamamlanma düzeyini nasıl değerlendirirsiniz?',
  'Memnuniyetsizliğiniz olduğunda servis personelinin yaklaşımını ve geri dönüş süresini nasıl değerlendirirsiniz?',
  'Servis hizmet kapsamının ihtiyaçlarınızı karşılama düzeyini nasıl değerlendirirsiniz?',
  'Kalibrasyon sertifikasında yer alan bilgilerin açıklığını ve yeterliliğini nasıl değerlendirirsiniz?',
  'Servis personelinin teknik destek hizmetlerini nasıl değerlendirirsiniz?',
  "Smart Analitik'in diğer Servis/Kalibrasyon firmalarına kıyasla genel performansını nasıl değerlendirirsiniz?",
  'Servis/Kalibrasyon hizmetimizin güvenilirliğini nasıl değerlendirirsiniz?',
  'Genel olarak Servis/Kalibrasyon hizmetimizden ne kadar memnunsunuz?',
];
const SURVEY_SCALE = [[5, 'Çok İyi'], [4, 'İyi'], [3, 'Orta'], [2, 'Zayıf'], [1, 'Çok Zayıf']];

// ================================ API ================================
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    if (p.action === 'init') return json_({ ok: true, result: getInitData(p.pin) });
    if (p.action === 'survey') return json_({ ok: true, result: surveyInfo_(String(p.t || '')) });
    return HtmlService.createHtmlOutput('<p style="font-family:Arial">Smart Analitik servis sistemi çalışıyor.</p>');
  } catch (err) {
    return json_({ ok: false, error: err.message });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.action === 'submit') return json_({ ok: true, result: submitReport(body.data) });
    if (body.action === 'surveySubmit') return json_({ ok: true, result: submitSurvey(body.token, body.answers) });
    if (body.action === 'surveyOnly') return json_({ ok: true, result: sendSurveyOnly(body.data) });
    return json_({ ok: false, error: 'Geçersiz istek.' });
  } catch (err) {
    return json_({ ok: false, error: err.message });
  }
}

/** Bir kez çalıştırın: sayfaları, klasörü ve numaratörü hazırlar, izinleri ister. */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheet_(ss, SHEET_REPORTS, ['Sıra No', 'Tarih', 'Firma Adı', 'Adres', 'Firma Yetkilisi', 'E-mail',
    'Telefon', 'Servis Sorumlusu', 'Cihaz Sayısı', 'Cihazlar', 'Açıklama', 'PDF', 'Durum']);
  ensureSheet_(ss, SHEET_DEVICES, ['Sıra No', 'Tarih', 'Firma Adı', 'Cihaz Modeli', 'Cihaz Seri No']);
  ensureSheet_(ss, SHEET_SURVEYS, ['Rapor No', 'Anket Tarihi', 'Firma Adı', 'Adı Soyadı', 'Görevi', 'Nasıl Ulaştı',
    'Servis Sorumlusu', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10', 'Ortalama',
    'İyileştirme Önerileri', 'Kapsam Önerileri', 'PDF']);
  // Raporlar sayfasına anket sütunları (eski kurulumlarda da eklenir)
  const rs = ss.getSheetByName(SHEET_REPORTS);
  rs.getRange(1, COL.SURVEY, 1, 3).setValues([['Anket', 'Anket Kodu', 'Anket Zamanı']])
    .setFontWeight('bold').setBackground('#2b2d3a').setFontColor('#ffffff');
  getFolder_();
  // Anketleri gönderen zamanlayıcı (10 dakikada bir kontrol eder)
  if (!ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'processSurveys'; })) {
    ScriptApp.newTrigger('processSurveys').timeBased().everyMinutes(10).create();
  }
  Logger.log('Site adresi: ' + (siteBase_() || '(henüz yok – ilk rapordan sonra otomatik öğrenilir)'));
  Logger.log('Kurulum tamam. Bu hesabın gönderebildiği adresler: ' +
    [Session.getEffectiveUser().getEmail()].concat(GmailApp.getAliases()).join(', '));
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Servis Raporu')
    .addItem('Seçili satırdaki raporu tekrar gönder', 'resendSelected')
    .addToUi();
}

// ------------------------------- Form verisi -------------------------------

function getInitData(pin) {
  const pinOk = !CONFIG.ACCESS_PIN || String(pin || '') === String(CONFIG.ACCESS_PIN);
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_REPORTS);
  const map = {};
  if (pinOk && sh && sh.getLastRow() > 1) {
    sh.getRange(2, 3, sh.getLastRow() - 1, 5).getValues().forEach(function (r) {
      const firma = String(r[0]).trim();
      if (!firma) return;
      map[firma.toLocaleLowerCase('tr')] = {
        firma: firma, adres: String(r[1]), yetkili: String(r[2]), email: String(r[3]), telefon: String(r[4]),
      };
    });
  }
  return {
    staff: CONFIG.STAFF,
    logo: logoDataUri_(),
    pinRequired: !!CONFIG.ACCESS_PIN,
    pinOk: pinOk,
    requireCustomerSignature: CONFIG.REQUIRE_CUSTOMER_SIGNATURE,
    surveyEnabled: !!CONFIG.SURVEY_ENABLED,
    surveyDefault: !!CONFIG.SURVEY_DEFAULT_CHECKED,
    surveyDelay: CONFIG.SURVEY_DELAY_HOURS,
    customers: Object.keys(map).map(function (k) { return map[k]; }),
  };
}

function submitReport(d) {
  d = d || {};
  if (CONFIG.ACCESS_PIN && String(d.pin || '') !== String(CONFIG.ACCESS_PIN)) {
    throw new Error('Erişim PIN kodu hatalı.');
  }
  if (typeof d.siteUrl === 'string' && /^https:\/\/[\w.-]+(\/[\w./-]*)?$/.test(d.siteUrl)) {
    PropertiesService.getScriptProperties().setProperty('SITE_URL', d.siteUrl);
  }
  const t = function (s) { return String(s == null ? '' : s).trim(); };
  const r = {
    firma: t(d.firma), adres: t(d.adres), yetkili: t(d.yetkili),
    email: t(d.email).replace(/\s+/g, ''), telefon: t(d.telefon),
    personel: t(d.personel), aciklama: t(d.aciklama), imzaYetkiliAd: t(d.imzaYetkiliAd),
  };
  if (!r.firma) throw new Error('Firma adı zorunlu.');
  const emails = r.email.split(/[;,]/).filter(Boolean);
  if (!emails.length || !emails.every(function (e) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e); })) {
    throw new Error('Geçerli bir müşteri e-posta adresi girin.');
  }
  if (CONFIG.STAFF.indexOf(r.personel) < 0) throw new Error('Servis sorumlusunu seçin.');

  const devices = (Array.isArray(d.devices) ? d.devices : [])
    .map(function (x) { return { model: t(x && x.model), seri: t(x && x.seri) }; })
    .filter(function (x) { return x.model || x.seri; })
    .slice(0, 100);
  if (!devices.length && !r.aciklama) throw new Error('En az bir cihaz veya açıklama girin.');

  const sig = function (s) {
    return (typeof s === 'string' && s.length < 1500000 && /^data:image\/png;base64,[A-Za-z0-9+\/=]+$/.test(s)) ? s : '';
  };
  r.imzaServis = sig(d.imzaServis);
  r.imzaYetkili = sig(d.imzaYetkili);
  if (CONFIG.REQUIRE_CUSTOMER_SIGNATURE && !r.imzaYetkili) throw new Error('Firma yetkilisi imzası gerekli.');

  // Çevrimdışı doldurulan raporlarda servisin yapıldığı an (telefondan gelir) kullanılır.
  const serverNow = new Date();
  let now = serverNow, offline = false;
  const ct = Number(d.clientTime);
  if (ct && ct <= serverNow.getTime() + 5 * 60000 && ct >= serverNow.getTime() - 30 * 86400000 &&
      serverNow.getTime() - ct > 2 * 60000) { now = new Date(ct); offline = true; }
  r.tarih = Utilities.formatDate(now, TZ, 'dd.MM.yyyy');
  r.saat = Utilities.formatDate(now, TZ, 'HH:mm');

  // 1) Numara + kayıt (kilit altında, aynı anda gönderimde çakışma olmasın)
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(SHEET_REPORTS);
  if (!sh) throw new Error('Kurulum yapılmamış: Apps Script içinde setup fonksiyonunu çalıştırın.');
  let row;
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    r.no = nextNo_(now, sh);
    sh.appendRow([
      "'" + r.no, now, cell_(r.firma), cell_(r.adres), cell_(r.yetkili), cell_(r.email),
      "'" + r.telefon, r.personel, devices.length,
      cell_(devices.map(function (x) { return x.model + (x.seri ? ' (' + x.seri + ')' : ''); }).join('; ')),
      cell_(r.aciklama), '', 'PDF hazırlanıyor',
    ]);
    row = sh.getLastRow();
    if (devices.length) {
      const dsh = ss.getSheetByName(SHEET_DEVICES);
      dsh.getRange(dsh.getLastRow() + 1, 1, devices.length, 5).setValues(devices.map(function (x) {
        return ["'" + r.no, now, cell_(r.firma), cell_(x.model), "'" + x.seri];
      }));
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }

  // 2) PDF
  const pdf = Utilities.newBlob(buildPdfHtml_(r, devices), MimeType.HTML, 'rapor.html')
    .getAs(MimeType.PDF)
    .setName('Servis_Raporu_' + r.no + '_' + r.firma.replace(/[^\wçğıöşüÇĞİÖŞÜ]+/g, '_').slice(0, 40) + '.pdf');
  const file = getFolder_().createFile(pdf);
  sh.getRange(row, COL.PDF).setValue(file.getUrl());

  // 3) E-posta
  let mailError = '';
  try {
    sendMail_(r, emails, pdf);
  } catch (e) {
    mailError = e.message;
  }
  // 4) Anket planla
  if (CONFIG.SURVEY_ENABLED && d.anket && !mailError) {
    const due = new Date(serverNow.getTime() + CONFIG.SURVEY_DELAY_HOURS * 3600000);
    sh.getRange(row, COL.SURVEY, 1, 3).setValues([['Bekliyor', Utilities.getUuid(), due]]);
  } else {
    sh.getRange(row, COL.SURVEY).setValue('—');
  }
  const sent = Utilities.formatDate(serverNow, TZ, offline ? 'dd.MM.yyyy HH:mm' : 'HH:mm');
  sh.getRange(row, COL.STATUS).setValue(mailError ? 'E-POSTA HATASI: ' + mailError :
    'Gönderildi ' + sent + (offline ? ' (çevrimdışı doldurulmuştu)' : ''));
  return { no: r.no, pdfUrl: file.getUrl(), mailSent: !mailError, mailError: mailError };
}

// -------------------------------- Yardımcılar --------------------------------

/**
 * Rapor no = YYAAGGSSDD (yıl, ay, gün, saat, dakika). Örn. 15.11.2026 20:05 -> 2611152005
 * Aynı dakikada ikinci rapor gelirse -2, -3 … eki alır.
 */
function nextNo_(now, sh) {
  const base = Utilities.formatDate(now, TZ, 'yyMMddHHmm');
  // Aynı dakikaya ait kayıtlı rapor sayısına bakılır (geç gönderilen çevrimdışı raporlarda da çakışma olmaz)
  const used = sh.getLastRow() > 1
    ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).createTextFinder(base).findAll().length : 0;
  return used === 0 ? base : base + '-' + (used + 1);
}

function ensureSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.appendRow(headers);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#2b2d3a').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}

function getFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* silinmişse yeniden oluştur */ } }
  const f = DriveApp.createFolder(CONFIG.PDF_FOLDER_NAME);
  props.setProperty('FOLDER_ID', f.getId());
  return f;
}

/** Tabloya formül enjeksiyonunu engeller. */
function cell_(s) {
  s = String(s == null ? '' : s);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function esc_(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function sendMail_(r, emails, pdf) {
  const subject = 'Teknik Servis Raporu No: ' + r.no + ' – ' + r.firma;
  const hitap = r.yetkili ? 'Sayın ' + r.yetkili : 'Sayın Yetkili';
  const plain = hitap + ',\n\n' + r.tarih + ' tarihinde firmanızda gerçekleştirilen teknik servis çalışmasına ait ' +
    r.no + ' numaralı servis raporu ektedir.\n\nSorularınız için bu e-postayı yanıtlayabilirsiniz.\n\nSaygılarımızla,\nSmart Analitik';
  const html =
    '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1f2230;line-height:1.5">' +
    '<p>' + esc_(hitap) + ',</p>' +
    '<p>' + esc_(r.tarih) + ' tarihinde firmanızda gerçekleştirilen teknik servis çalışmasına ait <b>' + esc_(r.no) +
    '</b> numaralı servis raporu ektedir.</p>' +
    '<p>Sorularınız için bu e-postayı yanıtlayabilirsiniz.</p>' +
    '<p>Saygılarımızla,<br><b>Smart Analitik</b></p></div>';

  const opts = { htmlBody: html, attachments: [pdf], name: CONFIG.SENDER_NAME, replyTo: CONFIG.COMPANY_EMAIL };
  if (CONFIG.BCC_COMPANY) opts.bcc = CONFIG.COMPANY_EMAIL;
  if (CONFIG.SEND_FROM_ALIAS) opts.from = CONFIG.SEND_FROM_ALIAS;
  GmailApp.sendEmail(emails.join(','), subject, plain, opts);
}

/** E-Tablo menüsü: seçili satırdaki raporu müşteriye tekrar gönderir. */
function resendSelected() {
  const ui = SpreadsheetApp.getUi();
  const sh = SpreadsheetApp.getActiveSheet();
  if (sh.getName() !== SHEET_REPORTS) return ui.alert('"' + SHEET_REPORTS + '" sayfasında bir satır seçin.');
  const row = sh.getActiveRange().getRow();
  if (row < 2) return ui.alert('Bir rapor satırı seçin.');
  const v = sh.getRange(row, 1, 1, 13).getValues()[0];
  const m = String(v[COL.PDF - 1]).match(/\/d\/([\w-]+)/);
  if (!m) return ui.alert('Bu satırda PDF bağlantısı yok.');
  const pdf = DriveApp.getFileById(m[1]).getBlob();
  const r = {
    no: String(v[0]), firma: String(v[2]), yetkili: String(v[4]), personel: String(v[7]),
    tarih: Utilities.formatDate(new Date(v[1]), TZ, 'dd.MM.yyyy'),
  };
  sendMail_(r, String(v[5]).split(/[;,]/).filter(Boolean), pdf);
  sh.getRange(row, COL.STATUS).setValue('Tekrar gönderildi ' + Utilities.formatDate(new Date(), TZ, 'dd.MM.yyyy HH:mm'));
  ui.alert('Rapor ' + r.no + ' tekrar gönderildi.');
}

/** Drive'daki logo dosyasını base64 olarak döndürür (6 saat önbellekte tutulur). */
function logoDataUri_() {
  if (!CONFIG.LOGO_FILE_ID) return '';
  const cache = CacheService.getScriptCache();
  const key = 'logo_' + CONFIG.LOGO_FILE_ID;
  const hit = cache.get(key);
  if (hit) return hit;
  try {
    const b = DriveApp.getFileById(CONFIG.LOGO_FILE_ID).getBlob();
    const uri = 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes());
    if (uri.length < 95000) cache.put(key, uri, 21600);
    return uri;
  } catch (e) {
    Logger.log('Logo okunamadı: ' + e.message);
    return '';
  }
}

/** Logo ayarını kontrol etmek için editörden çalıştırın. */
function testLogo() {
  const uri = logoDataUri_();
  Logger.log(uri ? 'Logo bulundu (' + Math.round(uri.length / 1024) + ' KB).' : 'Logo bulunamadı: LOGO_FILE_ID ayarını kontrol edin.');
}

function logoHtml_() {
  const uri = logoDataUri_();
  if (uri) return '<img src="' + uri + '" style="height:56px">';
  return '<table style="border-collapse:collapse"><tr>' +
    '<td style="font-size:34px;color:#1e88e5;padding-right:6px;vertical-align:middle">&#9654;</td>' +
    '<td style="vertical-align:middle"><div style="font-size:26px;font-weight:900;color:#1f2230;letter-spacing:1px">SMART</div>' +
    '<div style="font-size:9px;font-weight:bold;letter-spacing:5px;color:#1f2230;text-align:right">ANALİTİK</div></td></tr></table>';
}

function buildPdfHtml_(r, devices) {
  const n = Math.max(devices.length, 5);
  // Sayfa düzeni: 5 cihaza kadar açıklama kutusu tam boy; 6-10 cihazda kutu kısalır (tek sayfa);
  // 10'dan fazla cihazda açıklama + imzalar bütün halinde 2. sayfaya geçer (kutu bölünmez).
  // Çok cihazda: tablo sayfalara taşar; açıklama, son tablo sayfasında yer varsa oraya, yoksa yeni sayfaya geçer.
  const cnt = devices.length;
  let pageBreak = false, descH = Math.max(70, 200 - Math.max(0, cnt - 5) * 27);
  if (cnt > 10 && cnt <= 23) { pageBreak = true; descH = 260; }
  else if (cnt > 23) {
    const onLast = ((cnt - 23 - 1) % 37) + 1;   // son sayfadaki cihaz satırı
    pageBreak = onLast > 17; descH = pageBreak ? 260 : 200;
  }
  let devRows = '';
  for (let i = 0; i < n; i++) {
    const x = devices[i];
    devRows += '<tr><td style="text-align:center;width:9%">' + (x ? i + 1 : '&nbsp;') + '</td><td>' +
      (x ? esc_(x.model) : '') + '</td><td>' + (x ? esc_(x.seri) : '') + '</td></tr>';
  }
  const img = function (s) { return s ? '<img src="' + s + '" style="height:60px;max-width:210px">' : ''; };
  const aciklama = esc_(r.aciklama || '').replace(/\n/g, '<br>') || '&nbsp;';
  // Bölüm başlığı: koyu zemin üzerinde kalın beyaz yazı (PDF dönüştürücüde güvenilir olsun diye tablo + <b>)
  const sec = function (title) {
    return '<table style="border-collapse:collapse;margin-top:10px;width:24%"><tr>' +
      '<td style="background:#2b2d3a;color:#ffffff;padding:5px 12px;font-size:13px"><b>' + title + '</b></td></tr></table>';
  };
  const docRow = function (label, val, line) {
    const b = line ? 'border-bottom:1px solid #6b6f7a;' : '';
    return '<tr><td style="' + b + 'border-right:1px solid #6b6f7a;text-align:right;padding:2px 6px;width:55%">' + label +
      '</td><td style="' + b + 'padding:2px 6px">' + esc_(val || '-') + '</td></tr>';
  };
  const info = function (label, val) {
    return '<tr><td style="width:24%">' + label + '</td><td>' + esc_(val) + '</td></tr>';
  };

  return '<html><head><meta charset="utf-8"><style>' +
    'body{font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#1f2230;margin:22px 26px}' +
    'table.g{width:100%;border-collapse:collapse}table.g tr{page-break-inside:avoid}table.g td,table.g th{border:1px solid #2b2d3a;padding:6px 8px;font-size:12px}' +
    'table.g th{background:#a9b1ba;font-weight:bold;text-align:center}' +
    '</style></head><body>' +

    // Üst bilgi: logo | başlık | doküman bilgileri
    '<table style="width:100%;border-collapse:collapse;border:1px solid #6b6f7a"><tr>' +
    '<td style="width:30%;border-right:1px solid #6b6f7a;padding:6px 10px;vertical-align:middle">' + logoHtml_() + '</td>' +
    '<td style="width:38%;border-right:1px solid #6b6f7a;text-align:center;vertical-align:middle;' +
    'font-size:20px;color:#7d8ea3;line-height:1.25"><b>TEKNİK SERVİS<br>RAPORU</b></td>' +
    '<td style="width:32%;padding:0;vertical-align:middle">' +
    '<table style="width:100%;border-collapse:collapse;font-size:10px;color:#4a4f5c">' +
    docRow('Doküman No:', CONFIG.DOC_NO, true) + docRow('Yayın Tarihi:', CONFIG.PUBLISH_DATE, true) +
    docRow('Revizyon No:', CONFIG.REV_NO, true) + docRow('Revizyon Tarihi:', CONFIG.REV_DATE, false) +
    '</table></td></tr></table>' +

    // Rapor numarası ve tarih
    '<table style="width:100%;border-collapse:collapse;margin-top:8px"><tr>' +
    '<td style="text-align:right;font-size:12px">Rapor No: <span style="color:#c62828;font-size:15px"><b>' + esc_(r.no) +
    '</b></span></td></tr></table>' +

    sec('Müşteri Bilgileri') + '<table class="g">' +
    info('Firma Adı', r.firma) + info('Adres', r.adres) + info('Firma Yetkilisi', r.yetkili) +
    info('e-mail', r.email) + info('Telefon', r.telefon) + '</table>' +

    sec('Cihaz Bilgileri') + '<table class="g">' +
    '<thead style="display:table-header-group"><tr><th>Sıra No</th><th>Cihaz Modeli</th><th>Cihaz Seri No</th></tr></thead><tbody>' + devRows + '</tbody></table>' +

    (pageBreak ? '<div style="page-break-before:always"></div>' +
      '<table style="width:100%;border-collapse:collapse"><tr><td style="text-align:right;font-size:12px">Rapor No: ' +
      '<span style="color:#c62828"><b>' + esc_(r.no) + '</b></span></td></tr></table>' : '') +
    sec('Açıklama') +
    '<table class="g"><tr><td style="height:' + descH + 'px;vertical-align:top;line-height:1.6">' + aciklama + '</td></tr></table>' +

    // İmzalar: Servis Sorumlusu solda, Firma Yetkilisi ortada, Tarih sağda
    '<table style="width:100%;margin-top:14px;border-collapse:collapse"><tr>' +
    '<td style="width:30%;height:64px;vertical-align:bottom;text-align:left"><table align="left" style="width:70%;border-collapse:collapse"><tr><td style="text-align:center">' + img(r.imzaServis) + '</td></tr></table></td><td style="width:5%"></td>' +
    '<td style="width:30%;vertical-align:bottom;text-align:center">' + img(r.imzaYetkili) + '</td><td style="width:5%"></td>' +
    '<td style="width:30%;vertical-align:bottom;text-align:right"><table align="right" style="width:70%;border-collapse:collapse"><tr><td style="text-align:center;font-size:12px;padding-bottom:2px">' + esc_(r.tarih) + '</td></tr></table></td></tr><tr>' +
    '<td style="font-size:11px;text-align:left"><table align="left" style="width:70%;border-collapse:collapse"><tr><td style="border-top:1px solid #1f2230;padding-top:4px;font-size:11px;text-align:center">Servis Sorumlusu<br><b>' + esc_(r.personel) + '</b></td></tr></table></td><td></td>' +
    '<td style="border-top:1px solid #1f2230;padding-top:4px;font-size:11px;text-align:center">Firma Yetkilisi<br><b>' + esc_(r.imzaYetkiliAd || r.yetkili) + '</b></td><td></td>' +
    '<td style="font-size:11px;text-align:right"><table align="right" style="width:70%;border-collapse:collapse"><tr><td style="border-top:1px solid #1f2230;padding-top:4px;font-size:11px;text-align:center">Tarih<br>&nbsp;</td></tr></table></td></tr></table>' +

    // Alt bilgi: solda şirket bilgileri, sağ altta ISO 9001 / ISO 10002 belge logoları
    '<table style="width:100%;margin-top:36px;border-collapse:collapse"><tr>' +
    '<td style="vertical-align:bottom;font-size:11px;line-height:1.5">' + esc_(CONFIG.COMPANY_NAME) + '<br>' +
    esc_(CONFIG.COMPANY_ADDRESS) + '<br>' + esc_(CONFIG.COMPANY_CONTACT) +
    '<div style="margin-top:6px;font-size:9px">Servis Rapor Formu Smart Analitik servis koşullarına bağlı olarak hazırlanmıştır.</div></td>' +
    (CONFIG.SHOW_CERT_BADGES ? '<td style="width:150px;vertical-align:bottom;text-align:right">' +
      '<img src="data:image/png;base64,' + CERT_BADGES_PNG + '" style="width:148px;height:auto" alt="ISO 9001:2015 – ISO 10002:2018"></td>' : '') +
    '</tr></table>' +
    '</body></html>';
}

// ============================ MEMNUNİYET ANKETİ ============================

function siteBase_() {
  let b = CONFIG.SITE_URL || PropertiesService.getScriptProperties().getProperty('SITE_URL') || '';
  b = b.replace(/[?#].*$/, '').replace(/index\.html$/, '');
  if (b && !/\/$/.test(b)) b += '/';
  return b;
}

function findByToken_(token) {
  if (!/^[\w-]{20,}$/.test(token)) return null;
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_REPORTS);
  if (!sh || sh.getLastRow() < 2) return null;
  const hit = sh.getRange(2, COL.TOKEN, sh.getLastRow() - 1, 1).createTextFinder(token).matchEntireCell(true).findNext();
  if (!hit) return null;
  const row = hit.getRow();
  const v = sh.getRange(row, 1, 1, COL.DUE).getValues()[0];
  return { sh: sh, row: row, no: String(v[0]).replace(/^'/, ''), tarih: v[1], firma: String(v[2]), yetkili: String(v[4]),
    email: String(v[5]), personel: String(v[7]), status: String(v[COL.SURVEY - 1]) };
}

/** Zamanlayıcı: vakti gelen anketleri gönderir. */
function processSurveys() {
  if (!CONFIG.SURVEY_ENABLED) return;
  const base = siteBase_();
  if (!base) { Logger.log('Site adresi bilinmiyor (SITE_URL), anket gönderilemiyor.'); return; }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_REPORTS);
    if (!sh || sh.getLastRow() < 2) return;
    const vals = sh.getRange(2, 1, sh.getLastRow() - 1, COL.DUE).getValues();
    const now = new Date();
    let sentCount = 0;
    for (let i = 0; i < vals.length && sentCount < 20; i++) {
      const v = vals[i];
      if (v[COL.SURVEY - 1] !== 'Bekliyor' || !(v[COL.DUE - 1] instanceof Date) || v[COL.DUE - 1] > now) continue;
      const row = i + 2;
      try {
        sendSurveyMail_({ no: String(v[0]), firma: String(v[2]), yetkili: String(v[4]), tarih: v[1] },
          String(v[5]).split(/[;,]/).filter(Boolean), base + 'anket.html?t=' + encodeURIComponent(v[COL.TOKEN - 1]));
        sh.getRange(row, COL.SURVEY).setValue('Gönderildi ' + Utilities.formatDate(now, TZ, 'dd.MM HH:mm'));
        sentCount++;
      } catch (e) {
        sh.getRange(row, COL.SURVEY).setValue('Anket hatası: ' + e.message);
      }
    }
  } finally {
    lock.releaseLock();
  }
}

function sendSurveyMail_(r, emails, link) {
  const hitap = r.yetkili ? 'Sayın ' + r.yetkili : 'Sayın Yetkili';
  const tarih = r.tarih instanceof Date ? Utilities.formatDate(r.tarih, TZ, 'dd.MM.yyyy') : '';
  const only = /^A/.test(String(r.no));   // servis raporu olmadan gönderilen anket
  const giris = only ? 'Smart Analitik olarak sunduğumuz servis/kalibrasyon hizmetlerimizi değerlendirmeniz bizim için çok değerli. '
    : tarih + ' tarihli ' + r.no + ' numaralı servis hizmetimizi değerlendirmeniz bizim için çok değerli. ';
  const subject = only ? 'Hizmetimizi değerlendirir misiniz? – Smart Analitik'
    : 'Servis hizmetimizi değerlendirir misiniz? – Rapor No: ' + r.no;
  const plain = hitap + ',\n\n' + giris +
    'Yaklaşık 1 dakika sürecek kısa anketimize aşağıdaki bağlantıdan ulaşabilirsiniz:\n\n' + link + '\n\nSaygılarımızla,\nSmart Analitik';
  const html = '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1f2230;line-height:1.5">' +
    '<p>' + esc_(hitap) + ',</p>' +
    '<p>' + (only ? esc_(giris) : esc_(tarih) + ' tarihli <b>' + esc_(r.no) + '</b> numaralı servis hizmetimizi değerlendirmeniz bizim için çok değerli. ') +
    'Anket yaklaşık 1 dakika sürer.</p>' +
    '<p style="margin:24px 0"><a href="' + esc_(link) + '" style="background:#1e88e5;color:#fff;text-decoration:none;' +
    'padding:12px 22px;border-radius:8px;font-weight:bold;display:inline-block">Anketi Doldur</a></p>' +
    '<p>Saygılarımızla,<br><b>Smart Analitik</b></p></div>';
  const opts = { htmlBody: html, name: CONFIG.SENDER_NAME, replyTo: CONFIG.COMPANY_EMAIL };
  if (CONFIG.SEND_FROM_ALIAS) opts.from = CONFIG.SEND_FROM_ALIAS;
  GmailApp.sendEmail(emails.join(','), subject, plain, opts);
}

function surveyInfo_(token) {
  const rec = findByToken_(token);
  return {
    state: !rec ? 'invalid' : (/^Yanıtlandı/.test(rec.status) ? 'done' : 'open'),
    no: rec ? rec.no : '', firma: rec ? rec.firma : '', yetkili: rec ? rec.yetkili : '',
    bugun: Utilities.formatDate(new Date(), TZ, 'dd.MM.yyyy'),
    logo: logoDataUri_(), questions: SURVEY_Q, scale: SURVEY_SCALE,
    doc: { no: CONFIG.SURVEY_DOC_NO, publish: CONFIG.SURVEY_PUBLISH_DATE, rev: CONFIG.SURVEY_REV_NO, revDate: CONFIG.SURVEY_REV_DATE },
    footer: { name: CONFIG.SURVEY_FOOTER_NAME, address: CONFIG.SURVEY_FOOTER_ADDRESS, contact: CONFIG.SURVEY_FOOTER_CONTACT },
  };
}

/** Anket sayfasından çağrılır. */
function submitSurvey(token, a) {
  a = a || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const rec = findByToken_(String(token || ''));
    if (!rec) throw new Error('Anket bağlantısı geçersiz.');
    if (/^Yanıtlandı/.test(rec.status)) return { already: true };
    const t = function (x, n) { return String(x == null ? '' : x).trim().slice(0, n || 300); };
    const scores = SURVEY_Q.map(function (_, i) {
      const v = Number((a.scores || [])[i]);
      return v >= 1 && v <= 5 ? Math.round(v) : 0;
    });
    if (scores.some(function (v) { return !v; })) throw new Error('Lütfen tüm soruları puanlayın.');
    const s = {
      no: rec.no, personel: rec.personel, tarih: Utilities.formatDate(new Date(), TZ, 'dd.MM.yyyy'),
      firma: t(a.firma) || rec.firma, adSoyad: t(a.adSoyad), gorev: t(a.gorev), ulasim: t(a.ulasim),
      oneri: t(a.oneri, 2000), kapsam: t(a.kapsam, 2000), scores: scores,
    };
    if (!s.adSoyad) throw new Error('Lütfen adınızı ve soyadınızı yazın.');
    const avg = Math.round(scores.reduce(function (x, y) { return x + y; }, 0) / scores.length * 100) / 100;

    // Formun aynısı PDF olarak Drive'a (Servis Raporları/Anketler) kaydedilir
    const pdf = Utilities.newBlob(buildSurveyPdfHtml_(s), MimeType.HTML, 'anket.html').getAs(MimeType.PDF)
      .setName('Anket_' + s.no + '_' + s.firma.replace(/[^\wçğıöşüÇĞİÖŞÜ]+/g, '_').slice(0, 40) + '.pdf');
    const parent = getFolder_();
    const it = parent.getFoldersByName('Anketler');
    const folder = it.hasNext() ? it.next() : parent.createFolder('Anketler');
    const file = folder.createFile(pdf);

    SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_SURVEYS).appendRow(
      ["'" + s.no, s.tarih, cell_(s.firma), cell_(s.adSoyad), cell_(s.gorev), cell_(s.ulasim), s.personel]
        .concat(scores, [avg, cell_(s.oneri), cell_(s.kapsam), file.getUrl()]));
    rec.sh.getRange(rec.row, COL.SURVEY).setValue('Yanıtlandı – Ort. ' + avg + ' / Genel ' + scores[9]);

    if (scores[9] < CONFIG.SURVEY_ALERT_BELOW || avg < CONFIG.SURVEY_ALERT_BELOW) {
      try {
        GmailApp.sendEmail(CONFIG.COMPANY_EMAIL,
          '⚠️ Düşük memnuniyet: ' + s.firma + ' (Genel ' + scores[9] + '/5, Ort. ' + avg + ') – Rapor ' + s.no,
          'Firma: ' + s.firma + '\nDolduran: ' + s.adSoyad + ' (' + s.gorev + ')\nRapor No: ' + s.no +
          '\nServis Sorumlusu: ' + s.personel + '\nOrtalama: ' + avg + '\n\n' +
          SURVEY_Q.map(function (q, i) { return (i + 1) + ') ' + scores[i] + '/5 – ' + q; }).join('\n') +
          '\n\nÖneriler: ' + s.oneri + '\nKapsam: ' + s.kapsam,
          { name: CONFIG.SENDER_NAME, attachments: [pdf] });
      } catch (e) { /* uyarı gitmese de yanıt kaydedildi */ }
    }
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function buildSurveyPdfHtml_(s) {
  const B = '1px solid #1f2230', D = '1px solid #555';
  const docRow = function (l, v, last) {
    const b = last ? '' : 'border-bottom:' + B + ';';
    return '<tr><td style="' + b + 'border-right:' + B + ';padding:3px 6px;font-weight:bold">' + l + '</td>' +
      '<td style="' + b + 'padding:3px 6px">' + esc_(v) + '</td></tr>';
  };
  const field = function (l, v) {
    return '<tr><td style="width:22%;border:' + D + ';padding:6px;font-weight:bold">' + l + '</td>' +
      '<td style="border:' + D + ';padding:6px">' + esc_(v) + '</td></tr>';
  };
  let rows = '';
  SURVEY_Q.forEach(function (q, i) {
    rows += '<tr><td style="border:' + D + ';padding:6px;width:5%;font-weight:bold;text-align:center">' + (i + 1) + ')</td>' +
      '<td style="border:' + D + ';padding:6px">' + esc_(q) + '</td>' +
      SURVEY_SCALE.map(function (sc) {
        return '<td style="border:' + D + ';width:8%;text-align:center;font-size:14px;font-weight:bold">' +
          (s.scores[i] === sc[0] ? 'X' : '') + '</td>';
      }).join('') + '</tr>';
  });
  return '<html><head><meta charset="utf-8"><style>body{font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#1f2230;margin:20px 24px}' +
    'td{font-size:11px}</style></head><body>' +
    '<table style="width:100%;border-collapse:collapse;border:' + B + '"><tr>' +
    '<td style="width:24%;border-right:' + B + ';padding:6px 8px">' + logoHtml_() + '</td>' +
    '<td style="text-align:center;font-size:17px;border-right:' + B + '"><b>MÜŞTERİ MEMNUNİYETİ ANKETİ</b></td>' +
    '<td style="width:28%;padding:0"><table style="width:100%;border-collapse:collapse;font-size:10px">' +
    docRow('Doküman No:', CONFIG.SURVEY_DOC_NO) + docRow('Yayın Tarihi:', CONFIG.SURVEY_PUBLISH_DATE) +
    docRow('Revizyon No:', CONFIG.SURVEY_REV_NO) + docRow('Revizyon Tarihi:', CONFIG.SURVEY_REV_DATE, true) +
    '</table></td></tr></table>' +
    '<table style="width:100%;border-collapse:collapse;margin-top:10px">' +
    field('Firma Adı', s.firma) + field('Adı Soyadı', s.adSoyad) + field('Görevi', s.gorev) +
    field('Anket Tarihi', s.tarih) + field("Smart Analitik'e Nasıl Ulaştınız?", s.ulasim) + '</table>' +
    '<p style="margin:12px 0 4px">Sayın Yetkili;</p>' +
    '<p style="margin:0 0 10px">Sizlere daha iyi hizmet sunmak ve ihtiyaçlarınıza daha doğru çözümler hazırlamak amacıyla görüşleriniz ' +
    'bizim için çok önemlidir. Bu sebeple aşağıdaki soruları cevaplamanızı, düşüncelerinizi yazmanızı arz ederiz.</p>' +
    '<p style="text-align:center;margin:0 0 8px"><b>Smart Analitik Kimya Müh. ve Servis Hiz. San Tic. Ltd. Şti.</b>\' nin size vermiş olduğu ' +
    '<i><u>Servis/Kalibrasyon</u></i> hizmetini düşündüğünüzde aşağıdaki unsurları <b>"Çok İyi (5)"</b>den <b>"Çok Kötü (1)"</b>e göre ' +
    'değerlendirmenizi arz ederiz.</p>' +
    '<table style="width:100%;border-collapse:collapse"><tr><td colspan="2" style="border:' + D + ';padding:6px;text-align:center"><b>Anket Soruları</b></td>' +
    SURVEY_SCALE.map(function (sc) { return '<td style="border:' + D + ';text-align:center;padding:6px 2px"><b>' + sc[1] + '</b></td>'; }).join('') +
    '</tr>' + rows +
    '<tr><td style="border:' + D + ';text-align:center"><b>*</b></td><td colspan="6" style="border:' + D + ';padding:6px;height:46px;vertical-align:top">' +
    '<i>Sizlere vermekte olduğumuz hizmetlerimizi iyileştirmeye yönelik önerileriniz:</i><br>' + esc_(s.oneri).replace(/\n/g, '<br>') + '</td></tr>' +
    '<tr><td style="border:' + D + ';text-align:center"><b>**</b></td><td colspan="6" style="border:' + D + ';padding:6px;height:40px;vertical-align:top">' +
    '<i>Kapsam ile ilgili önerileriniz:</i><br>' + esc_(s.kapsam).replace(/\n/g, '<br>') + '</td></tr></table>' +
    '<div style="text-align:center;margin-top:24px;font-size:10px;line-height:1.7"><b>' + esc_(CONFIG.SURVEY_FOOTER_NAME) + '</b><br>' +
    esc_(CONFIG.SURVEY_FOOTER_ADDRESS) + '<br>' + esc_(CONFIG.SURVEY_FOOTER_CONTACT) + '</div>' +
    '<div style="text-align:right;font-size:9px;color:#777;margin-top:8px">' + (/^A/.test(s.no) ? 'Referans No: ' : 'Servis Rapor No: ') + esc_(s.no) + '</div>' +
    '</body></html>';
}

/** Test: en son raporun anketini hemen gönderir (beklemeden). Editörden çalıştırın. */
function testSurveyNow() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_REPORTS);
  const row = sh.getLastRow();
  if (row < 2) return Logger.log('Hiç rapor yok.');
  if (!sh.getRange(row, COL.TOKEN).getValue()) {
    sh.getRange(row, COL.SURVEY, 1, 3).setValues([['Bekliyor', Utilities.getUuid(), new Date()]]);
  } else {
    sh.getRange(row, COL.SURVEY, 1, 3).setValues([['Bekliyor', sh.getRange(row, COL.TOKEN).getValue(), new Date()]]);
  }
  processSurveys();
  Logger.log('Son rapor (' + sh.getRange(row, 1).getValue() + ') için anket durumu: ' + sh.getRange(row, COL.SURVEY).getValue());
}

// ===================== SADECE ANKET (servis raporu olmadan) =====================
/**
 * Siteden "Sadece Anket Gönder" sayfası çağırır. Raporlar sayfasına "A" ile başlayan
 * bir referans satırı açar (Durum: Sadece anket) ve anketi seçilen zamanda gönderir.
 * zaman: 'now' | '2h' | 'morning' (ertesi gün 09:00)
 */
function sendSurveyOnly(d) {
  d = d || {};
  if (CONFIG.ACCESS_PIN && String(d.pin || '') !== String(CONFIG.ACCESS_PIN)) throw new Error('Erişim PIN kodu hatalı.');
  if (typeof d.siteUrl === 'string' && /^https:\/\/[\w.-]+(\/[\w./-]*)?$/.test(d.siteUrl)) {
    PropertiesService.getScriptProperties().setProperty('SITE_URL', d.siteUrl);
  }
  const t = function (x) { return String(x == null ? '' : x).trim(); };
  const firma = t(d.firma), yetkili = t(d.yetkili), email = t(d.email).replace(/\s+/g, ''), personel = t(d.personel);
  if (!firma) throw new Error('Firma adı zorunlu.');
  const emails = email.split(/[;,]/).filter(Boolean);
  if (!emails.length || !emails.every(function (e) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e); })) {
    throw new Error('Geçerli bir müşteri e-posta adresi girin.');
  }
  if (personel && CONFIG.STAFF.indexOf(personel) < 0) throw new Error('Servis sorumlusu listede yok.');
  const base = siteBase_();
  if (!base) throw new Error('Site adresi bilinmiyor. Sayfayı siteden açtığınızdan emin olun.');

  const now = new Date();
  let due = now;
  if (d.zaman === '2h') due = new Date(now.getTime() + 2 * 3600000);
  if (d.zaman === 'morning') {
    const tomorrow = Utilities.formatDate(new Date(now.getTime() + 86400000), TZ, 'yyyy-MM-dd');
    due = new Date(tomorrow + 'T09:00:00+03:00');
  }
  const token = Utilities.getUuid();

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(SHEET_REPORTS);
  let row, no;
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const b = 'A' + Utilities.formatDate(now, TZ, 'yyMMddHHmm');
    const used = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).createTextFinder(b).findAll().length : 0;
    no = used === 0 ? b : b + '-' + (used + 1);
    sh.appendRow(["'" + no, now, cell_(firma), '', cell_(yetkili), cell_(email), '', personel, 0, '', '', '', 'Sadece anket',
      'Bekliyor', token, due]);
    row = sh.getLastRow();
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }

  if (d.zaman === '2h' || d.zaman === 'morning') {
    return { no: no, sent: false, due: Utilities.formatDate(due, TZ, 'dd.MM.yyyy HH:mm') };
  }
  try {
    sendSurveyMail_({ no: no, firma: firma, yetkili: yetkili, tarih: now }, emails, base + 'anket.html?t=' + encodeURIComponent(token));
    sh.getRange(row, COL.SURVEY).setValue('Gönderildi ' + Utilities.formatDate(new Date(), TZ, 'dd.MM HH:mm'));
  } catch (e) {
    sh.getRange(row, COL.SURVEY).setValue('Anket hatası: ' + e.message);
    throw new Error('Anket e-postası gönderilemedi: ' + e.message);
  }
  return { no: no, sent: true };
}

// ISO 9001:2015 ve ISO 10002:2018 belge logoları (PNG, base64). Değiştirmeyin.
const CERT_BADGES_PNG = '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';
