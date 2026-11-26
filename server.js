'use strict';
require('dotenv').config();

const express = require('express');
const path = require('path');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const SEED = require('./seed');
const { createTelegram } = require('./telegram');

// ---------------------------------------------------------------- Sozlamalar
const PORT = process.env.PORT || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 16) {
  JWT_SECRET = crypto.randomBytes(32).toString('hex');
  console.warn('[OGOHLANTIRISH] JWT_SECRET .env faylida yo\'q — vaqtinchalik kalit yaratildi (server qayta ishga tushsa, hamma qayta kiradi).');
}

const CATEGORIES = ["O'zbek adabiyoti", 'Jahon adabiyoti', 'Biznes va rivojlanish', 'Psixologiya', 'Bolalar adabiyoti'];
const THEMES = ['emerald', 'burgundy', 'navy', 'amber', 'plum', 'charcoal', 'teal', 'ochre', 'slate', 'crimson', 'indigo', 'sage'];
const PATTERNS = ['ornament', 'waves', 'rays', 'sun', 'minimal', 'frame'];
const PAYMENTS = ['Karta', 'Naqd pul'];
const PAY_STATUSES = ['kutilmoqda', 'tolandi'];
const STATUSES = ['yangi', 'tasdiqlandi', 'yetkazilmoqda', 'yetkazildi', 'bekor'];
const FREE_DELIVERY_THRESHOLD = 150000;
const DELIVERY_FEE = 20000;
const PROMO_CODE = 'KITOB10';
const PROMO_PERCENT = 10;

// ---------------------------------------------------------------------- Baza
const db = new Database(path.join(__dirname, 'mutolaa.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS books (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  category TEXT NOT NULL,
  price INTEGER NOT NULL,
  old_price INTEGER,
  rating REAL NOT NULL DEFAULT 5,
  reviews INTEGER NOT NULL DEFAULT 0,
  pages INTEGER NOT NULL DEFAULT 250,
  publisher TEXT,
  cover_type TEXT,
  badge TEXT,
  is_bestseller INTEGER NOT NULL DEFAULT 0,
  theme TEXT NOT NULL DEFAULT 'emerald',
  pattern TEXT NOT NULL DEFAULT 'ornament',
  description TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  region TEXT NOT NULL,
  address TEXT NOT NULL,
  payment TEXT NOT NULL,
  items TEXT NOT NULL,
  subtotal INTEGER NOT NULL,
  discount INTEGER NOT NULL,
  delivery INTEGER NOT NULL,
  total INTEGER NOT NULL,
  promo TEXT,
  status TEXT NOT NULL DEFAULT 'yangi',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS payment_cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number TEXT NOT NULL,
  holder TEXT NOT NULL,
  bank TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
`);

const now = () => new Date().toISOString();

// Eski bazalar uchun: yangi ustunlarni qo'shish
(function migrate() {
  const cols = db.prepare('PRAGMA table_info(orders)').all().map(c => c.name);
  if (!cols.includes('payment_status')) db.exec("ALTER TABLE orders ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'kutilmoqda'");
  if (!cols.includes('card_info')) db.exec('ALTER TABLE orders ADD COLUMN card_info TEXT');
  if (!cols.includes('payer_note')) db.exec('ALTER TABLE orders ADD COLUMN payer_note TEXT');
})();

function normalizePhone(input) {
  const digits = String(input || '').replace(/\D/g, '');
  if (digits.length === 9) return '+998' + digits;
  if (digits.length === 12 && digits.startsWith('998')) return '+' + digits;
  return null;
}

// Boshlang'ich kitoblar
if (db.prepare('SELECT COUNT(*) AS c FROM books').get().c === 0) {
  const ins = db.prepare(`INSERT INTO books (title,author,category,price,old_price,rating,reviews,pages,publisher,cover_type,badge,is_bestseller,theme,pattern,description,created_at)
    VALUES (@title,@author,@category,@price,@oldPrice,@rating,@reviews,@pages,@publisher,@coverType,@badge,@isBestseller,@theme,@pattern,@description,@created_at)`);
  db.transaction(() => SEED.forEach(s => ins.run({ ...s, created_at: now() })))();
  console.log('[BAZA] Boshlang\'ich kitoblar qo\'shildi.');
}

// Admin yaratish (faqat .env orqali, ro'yxatdan o'tish sahifasidan admin bo'lib bo'lmaydi)
(function ensureAdmin() {
  const phone = normalizePhone(process.env.ADMIN_PHONE);
  const password = process.env.ADMIN_PASSWORD;
  if (!phone || !password) {
    if (!db.prepare("SELECT 1 FROM users WHERE role='admin'").get()) {
      console.warn('[OGOHLANTIRISH] Admin yo\'q! .env faylida ADMIN_PHONE va ADMIN_PASSWORD ni belgilang.');
    }
    return;
  }
  const existing = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone);
  if (!existing) {
    db.prepare('INSERT INTO users (name,phone,password_hash,role,created_at) VALUES (?,?,?,?,?)')
      .run(process.env.ADMIN_NAME || 'Administrator', phone, bcrypt.hashSync(password, 12), 'admin', now());
    console.log('[BAZA] Admin yaratildi:', phone);
  } else if (existing.role !== 'admin') {
    db.prepare("UPDATE users SET role='admin' WHERE id=?").run(existing.id);
    console.log('[BAZA] Foydalanuvchi admin qilindi:', phone);
  }
})();

// ------------------------------------------------------------------ Yordamchi
const rowToBook = r => ({
  id: r.id, title: r.title, author: r.author, category: r.category, price: r.price, oldPrice: r.old_price,
  rating: r.rating, reviews: r.reviews, pages: r.pages, publisher: r.publisher, coverType: r.cover_type,
  badge: r.badge, isBestseller: !!r.is_bestseller, theme: r.theme, pattern: r.pattern, description: r.description,
});

const rowToOrder = r => ({
  id: r.id, number: r.number, userId: r.user_id, name: r.name, phone: r.phone, region: r.region, address: r.address,
  payment: r.payment, items: JSON.parse(r.items), subtotal: r.subtotal, discount: r.discount, delivery: r.delivery,
  total: r.total, promo: r.promo, status: r.status, createdAt: r.created_at,
  paymentStatus: r.payment_status, cardInfo: r.card_info, payerNote: r.payer_note,
});

const publicUser = u => ({ id: u.id, name: u.name, phone: u.phone, role: u.role });

function getToken(req) {
  const h = req.headers.cookie || '';
  for (const part of h.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === 'token') return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

function setAuthCookie(res, userId) {
  const token = jwt.sign({ uid: userId }, JWT_SECRET, { expiresIn: '7d' });
  res.setHeader('Set-Cookie', `token=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${7 * 86400}${IS_PROD ? '; Secure' : ''}`);
}

const attempts = new Map();
function allow(key, max, windowMs) {
  const t = Date.now();
  const list = (attempts.get(key) || []).filter(x => t - x < windowMs);
  if (list.length >= max) return false;
  list.push(t);
  attempts.set(key, list);
  return true;
}
setInterval(() => attempts.clear(), 60 * 60 * 1000).unref();

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + " so'm";
const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const fmtCard = n => String(n).replace(/(\d{4})(?=\d)/g, '$1 ');

// ------------------------------------------------------------ Telegram xabar
// Xabarlar bazadagi navbatga yoziladi va muvaffaqiyatli yetguncha qayta uriniladi (telegram.js)
const tg = createTelegram(db);
const sendTelegramText = text => tg.enqueue(text);

function notifyAdminTelegram(order) {
  const lines = order.items.map(i => `• ${esc(i.title)} × ${i.qty} = ${fmt(i.price * i.qty)}`).join('\n');
  const payNote = order.payment === 'Karta'
    ? ` (kartaga o'tkazma — to'lovni tekshirib tasdiqlang)${order.payerNote ? '\n✍️ Izoh: ' + esc(order.payerNote) : ''}`
    : ' (yetkazilganda naqd)';
  const text =
    `🛒 <b>Yangi buyurtma ${esc(order.number)}</b>\n\n` +
    `👤 ${esc(order.name)}\n📞 ${esc(order.phone)}\n📍 ${esc(order.region)}, ${esc(order.address)}\n💳 ${esc(order.payment)}${payNote}\n\n` +
    `${lines}\n\n` +
    (order.discount ? `🏷 Chegirma: -${fmt(order.discount)}\n` : '') +
    `🚚 Yetkazish: ${order.delivery ? fmt(order.delivery) : 'Bepul'}\n💰 <b>Jami: ${fmt(order.total)}</b>`;
  tg.enqueue(text);
}

// ------------------------------------------------------------------- Express
const app = express();
if (IS_PROD) app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.json({ limit: '50kb' }));

// Foydalanuvchini aniqlash
app.use('/api', (req, res, next) => {
  req.user = null;
  const token = getToken(req);
  if (token) {
    try {
      const { uid } = jwt.verify(token, JWT_SECRET);
      req.user = db.prepare('SELECT id,name,phone,role FROM users WHERE id=?').get(uid) || null;
    } catch (_) { /* yaroqsiz token */ }
  }
  next();
});

const requireAuth = (req, res, next) => (req.user ? next() : res.status(401).json({ error: 'Avval tizimga kiring' }));
const requireAdmin = (req, res, next) =>
  !req.user ? res.status(401).json({ error: 'Avval tizimga kiring' })
  : req.user.role !== 'admin' ? res.status(403).json({ error: 'Bu amal faqat admin uchun' })
  : next();

// ---------------------------------------------------------------------- Auth
app.post('/api/auth/register', (req, res) => {
  if (!allow('reg:' + req.ip, 10, 15 * 60 * 1000)) return res.status(429).json({ error: 'Juda ko\'p urinish. Keyinroq qayta urinib ko\'ring' });
  const name = clean(req.body.name, 60);
  const phone = normalizePhone(req.body.phone);
  const password = String(req.body.password || '');
  if (name.length < 2) return res.status(400).json({ error: 'Ism kamida 2 ta belgidan iborat bo\'lsin' });
  if (!phone) return res.status(400).json({ error: 'Telefon raqami noto\'g\'ri (masalan: +998 90 123 45 67)' });
  if (password.length < 6 || password.length > 72) return res.status(400).json({ error: 'Parol kamida 6 ta belgidan iborat bo\'lsin' });
  if (db.prepare('SELECT 1 FROM users WHERE phone=?').get(phone)) return res.status(409).json({ error: 'Bu raqam allaqachon ro\'yxatdan o\'tgan' });

  // Rol har doim "user" — admin faqat .env orqali yaratiladi
  const info = db.prepare('INSERT INTO users (name,phone,password_hash,role,created_at) VALUES (?,?,?,?,?)')
    .run(name, phone, bcrypt.hashSync(password, 12), 'user', now());
  setAuthCookie(res, info.lastInsertRowid);
  res.status(201).json({ user: publicUser({ id: info.lastInsertRowid, name, phone, role: 'user' }) });
});

app.post('/api/auth/login', (req, res) => {
  if (!allow('login:' + req.ip, 10, 15 * 60 * 1000)) return res.status(429).json({ error: 'Juda ko\'p urinish. 15 daqiqadan so\'ng qayta urinib ko\'ring' });
  const phone = normalizePhone(req.body.phone);
  const password = String(req.body.password || '');
  const u = phone && db.prepare('SELECT * FROM users WHERE phone=?').get(phone);
  if (!u || !bcrypt.compareSync(password, u.password_hash)) return res.status(401).json({ error: 'Telefon raqami yoki parol noto\'g\'ri' });
  setAuthCookie(res, u.id);
  res.json({ user: publicUser(u) });
});

app.post('/api/auth/logout', (req, res) => {
  res.setHeader('Set-Cookie', `token=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${IS_PROD ? '; Secure' : ''}`);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => res.json({ user: req.user ? publicUser(req.user) : null }));

// --------------------------------------------------------------------- Kitoblar
function validateBook(body) {
  const title = clean(body.title, 150);
  const author = clean(body.author, 100);
  const description = clean(body.description, 2000);
  const category = CATEGORIES.includes(body.category) ? body.category : null;
  const price = parseInt(body.price, 10);
  const oldPrice = body.oldPrice ? parseInt(body.oldPrice, 10) : null;
  const pages = parseInt(body.pages, 10);
  if (!title || !author || !description) return { error: 'Nom, muallif va tavsif majburiy' };
  if (!category) return { error: 'Kategoriya noto\'g\'ri' };
  if (!Number.isInteger(price) || price < 1000 || price > 100000000) return { error: 'Narx noto\'g\'ri' };
  if (oldPrice !== null && (!Number.isInteger(oldPrice) || oldPrice <= price)) return { error: 'Eski narx yangi narxdan katta bo\'lishi kerak' };
  if (!Number.isInteger(pages) || pages < 1 || pages > 10000) return { error: 'Sahifalar soni noto\'g\'ri' };
  return {
    value: {
      title, author, category, price, oldPrice, pages, description,
      publisher: clean(body.publisher, 100) || 'Mutolaa Nashr',
      coverType: body.coverType === 'Yumshoq muqova' ? 'Yumshoq muqova' : 'Qattiq muqova',
      badge: clean(body.badge, 30) || 'Yangi',
      isBestseller: body.isBestseller ? 1 : 0,
      theme: THEMES.includes(body.theme) ? body.theme : 'emerald',
      pattern: PATTERNS.includes(body.pattern) ? body.pattern : PATTERNS[Math.floor(Math.random() * PATTERNS.length)],
    },
  };
}

app.get('/api/books', (req, res) => {
  res.json({ books: db.prepare('SELECT * FROM books ORDER BY id DESC').all().map(rowToBook) });
});

app.post('/api/books', requireAdmin, (req, res) => {
  const v = validateBook(req.body);
  if (v.error) return res.status(400).json({ error: v.error });
  const info = db.prepare(`INSERT INTO books (title,author,category,price,old_price,rating,reviews,pages,publisher,cover_type,badge,is_bestseller,theme,pattern,description,created_at)
    VALUES (@title,@author,@category,@price,@oldPrice,5,0,@pages,@publisher,@coverType,@badge,@isBestseller,@theme,@pattern,@description,@created_at)`)
    .run({ ...v.value, created_at: now() });
  res.status(201).json({ book: rowToBook(db.prepare('SELECT * FROM books WHERE id=?').get(info.lastInsertRowid)) });
});

app.put('/api/books/:id', requireAdmin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!db.prepare('SELECT 1 FROM books WHERE id=?').get(id)) return res.status(404).json({ error: 'Kitob topilmadi' });
  const v = validateBook(req.body);
  if (v.error) return res.status(400).json({ error: v.error });
  db.prepare(`UPDATE books SET title=@title,author=@author,category=@category,price=@price,old_price=@oldPrice,pages=@pages,publisher=@publisher,
    cover_type=@coverType,badge=@badge,is_bestseller=@isBestseller,theme=@theme,pattern=@pattern,description=@description WHERE id=@id`)
    .run({ ...v.value, id });
  res.json({ book: rowToBook(db.prepare('SELECT * FROM books WHERE id=?').get(id)) });
});

app.delete('/api/books/:id', requireAdmin, (req, res) => {
  const info = db.prepare('DELETE FROM books WHERE id=?').run(parseInt(req.params.id, 10));
  if (!info.changes) return res.status(404).json({ error: 'Kitob topilmadi' });
  res.json({ ok: true });
});

// -------------------------------------------------------------------- Buyurtmalar
function nextOrderNumber() {
  for (let i = 0; i < 20; i++) {
    const n = 'MT-' + (1000 + crypto.randomInt(9000));
    if (!db.prepare('SELECT 1 FROM orders WHERE number=?').get(n)) return n;
  }
  return 'MT-' + Date.now();
}

app.post('/api/orders', requireAuth, (req, res) => {
  if (!allow('order:' + req.user.id, 10, 60 * 60 * 1000)) return res.status(429).json({ error: 'Juda ko\'p buyurtma. Keyinroq urinib ko\'ring' });

  const name = clean(req.body.name, 60);
  const phone = normalizePhone(req.body.phone);
  const region = clean(req.body.region, 40);
  const address = clean(req.body.address, 250);
  const payment = req.body.payment;
  const payerNote = clean(req.body.payerNote, 100);
  const rawItems = Array.isArray(req.body.items) ? req.body.items.slice(0, 50) : [];

  if (name.length < 2 || !phone) return res.status(400).json({ error: 'Ism va telefon raqamini to\'g\'ri kiriting' });
  if (!region || address.length < 5) return res.status(400).json({ error: 'Manzilni to\'liq kiriting' });
  if (!PAYMENTS.includes(payment)) return res.status(400).json({ error: 'To\'lov turi noto\'g\'ri' });
  if (!rawItems.length) return res.status(400).json({ error: 'Savat bo\'sh' });

  // Karta orqali to'lov: faqat admin qo'shgan faol kartalardan biri
  let cardInfo = null;
  if (payment === 'Karta') {
    const wanted = parseInt(req.body.cardId, 10);
    const card = (wanted && db.prepare('SELECT * FROM payment_cards WHERE id=? AND active=1').get(wanted))
      || db.prepare('SELECT * FROM payment_cards WHERE active=1 ORDER BY id LIMIT 1').get();
    if (!card) return res.status(400).json({ error: 'Hozircha karta orqali to\'lov mavjud emas. Naqd pulni tanlang' });
    cardInfo = `${fmtCard(card.number)} — ${card.holder}${card.bank ? ' (' + card.bank + ')' : ''}`;
  }

  // Narxlar faqat bazadan olinadi (mijoz yuborgan narxga ishonilmaydi)
  const getBook = db.prepare('SELECT id,title,author,price FROM books WHERE id=?');
  const items = [];
  let subtotal = 0;
  for (const it of rawItems) {
    const qty = parseInt(it.qty, 10);
    const book = getBook.get(parseInt(it.bookId, 10));
    if (!book || !Number.isInteger(qty) || qty < 1 || qty > 50) return res.status(400).json({ error: 'Savatdagi ma\'lumotlar yaroqsiz. Sahifani yangilang' });
    items.push({ bookId: book.id, title: book.title, author: book.author, price: book.price, qty });
    subtotal += book.price * qty;
  }

  const promoOk = String(req.body.promo || '').trim().toUpperCase() === PROMO_CODE;
  const discount = promoOk ? Math.round(subtotal * PROMO_PERCENT / 100) : 0;
  const after = subtotal - discount;
  const delivery = after >= FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE;
  const total = after + delivery;
  const number = nextOrderNumber();

  const info = db.prepare(`INSERT INTO orders (number,user_id,name,phone,region,address,payment,items,subtotal,discount,delivery,total,promo,status,created_at,payment_status,card_info,payer_note)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(number, req.user.id, name, phone, region, address, payment, JSON.stringify(items), subtotal, discount, delivery, total, promoOk ? PROMO_CODE : null, 'yangi', now(), 'kutilmoqda', cardInfo, payerNote || null);

  const order = rowToOrder(db.prepare('SELECT * FROM orders WHERE id=?').get(info.lastInsertRowid));
  notifyAdminTelegram(order); // kutmasdan, fonda yuboriladi
  res.status(201).json({ order });
});

app.get('/api/orders/my', requireAuth, (req, res) => {
  res.json({ orders: db.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY id DESC').all(req.user.id).map(rowToOrder) });
});

app.get('/api/orders', requireAdmin, (req, res) => {
  const status = STATUSES.includes(req.query.status) ? req.query.status : null;
  const rows = status
    ? db.prepare('SELECT * FROM orders WHERE status=? ORDER BY id DESC LIMIT 500').all(status)
    : db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 500').all();
  res.json({ orders: rows.map(rowToOrder) });
});

app.patch('/api/orders/:id/status', requireAdmin, (req, res) => {
  if (!STATUSES.includes(req.body.status)) return res.status(400).json({ error: 'Holat noto\'g\'ri' });
  const info = db.prepare('UPDATE orders SET status=? WHERE id=?').run(req.body.status, parseInt(req.params.id, 10));
  if (!info.changes) return res.status(404).json({ error: 'Buyurtma topilmadi' });
  res.json({ ok: true });
});

// ---------------------------------------------------------- To'lov kartalari
// Pul tushadigan kartani FAQAT admin qo'sha oladi. Har bir o'zgarish uchun admin
// parolini qayta kiritadi va Telegramga ogohlantirish yuboriladi.
const cardOut = c => ({ id: c.id, number: fmtCard(c.number), holder: c.holder, bank: c.bank || '', active: !!c.active });

function luhnOk(num) {
  let sum = 0, alt = false;
  for (let i = num.length - 1; i >= 0; i--) {
    let d = Number(num[i]);
    if (alt) { d *= 2; if (d > 9) d -= 9; }
    sum += d; alt = !alt;
  }
  return sum % 10 === 0;
}

function confirmAdminPassword(req, res, next) {
  if (!allow('cardpw:' + req.user.id, 10, 15 * 60 * 1000)) return res.status(429).json({ error: 'Juda ko\'p urinish. Keyinroq urinib ko\'ring' });
  const u = db.prepare('SELECT password_hash FROM users WHERE id=?').get(req.user.id);
  if (!u || !bcrypt.compareSync(String(req.body.password || ''), u.password_hash)) {
    return res.status(403).json({ error: 'Parol noto\'g\'ri. Tasdiqlash uchun joriy parolingizni kiriting' });
  }
  next();
}

const cardAlert = (req, action, number) =>
  sendTelegramText(`⚠️ <b>To'lov kartasi o'zgartirildi</b>\n${esc(action)}: •••• ${esc(String(number).slice(-4))}\n👤 ${esc(req.user.name)} (${esc(req.user.phone)})\nAgar bu siz bo'lmasangiz, darhol parolni almashtiring!`);

function validateCard(b) {
  const number = String(b.number || '').replace(/\D/g, '');
  const holder = clean(b.holder, 60);
  const bank = clean(b.bank, 40);
  if (number.length !== 16) return { error: 'Karta raqami 16 ta raqamdan iborat bo\'lishi kerak' };
  if (!luhnOk(number)) return { error: 'Karta raqami noto\'g\'ri (xato raqam kiritilgan bo\'lishi mumkin)' };
  if (holder.length < 3) return { error: 'Karta egasining ism-familiyasini kiriting' };
  return { value: { number, holder, bank } };
}

// Mijoz checkoutda faqat FAOL kartalarni ko'radi (kirgan bo'lishi shart)
app.get('/api/payment-cards', requireAuth, (req, res) => {
  res.json({ cards: db.prepare('SELECT * FROM payment_cards WHERE active=1 ORDER BY id').all().map(cardOut) });
});

app.get('/api/admin/payment-cards', requireAdmin, (req, res) => {
  res.json({ cards: db.prepare('SELECT * FROM payment_cards ORDER BY id DESC').all().map(cardOut) });
});

app.post('/api/admin/payment-cards', requireAdmin, confirmAdminPassword, (req, res) => {
  const v = validateCard(req.body);
  if (v.error) return res.status(400).json({ error: v.error });
  if (db.prepare('SELECT 1 FROM payment_cards WHERE number=?').get(v.value.number)) return res.status(409).json({ error: 'Bu karta allaqachon qo\'shilgan' });
  const info = db.prepare('INSERT INTO payment_cards (number,holder,bank,active,created_at) VALUES (?,?,?,1,?)')
    .run(v.value.number, v.value.holder, v.value.bank || null, now());
  cardAlert(req, 'Karta qo\'shildi', v.value.number);
  res.status(201).json({ card: cardOut(db.prepare('SELECT * FROM payment_cards WHERE id=?').get(info.lastInsertRowid)) });
});

app.put('/api/admin/payment-cards/:id', requireAdmin, confirmAdminPassword, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const c = db.prepare('SELECT * FROM payment_cards WHERE id=?').get(id);
  if (!c) return res.status(404).json({ error: 'Karta topilmadi' });
  const active = req.body.active ? 1 : 0;
  db.prepare('UPDATE payment_cards SET active=? WHERE id=?').run(active, id);
  cardAlert(req, active ? 'Karta faollashtirildi' : 'Karta o\'chirib qo\'yildi (nofaol)', c.number);
  res.json({ ok: true });
});

app.delete('/api/admin/payment-cards/:id', requireAdmin, confirmAdminPassword, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const c = db.prepare('SELECT * FROM payment_cards WHERE id=?').get(id);
  if (!c) return res.status(404).json({ error: 'Karta topilmadi' });
  db.prepare('DELETE FROM payment_cards WHERE id=?').run(id);
  cardAlert(req, 'Karta o\'chirildi', c.number);
  res.json({ ok: true });
});

// Admin to'lov tushganini tasdiqlaydi
app.patch('/api/orders/:id/payment', requireAdmin, (req, res) => {
  if (!PAY_STATUSES.includes(req.body.paymentStatus)) return res.status(400).json({ error: 'To\'lov holati noto\'g\'ri' });
  const info = db.prepare('UPDATE orders SET payment_status=? WHERE id=?').run(req.body.paymentStatus, parseInt(req.params.id, 10));
  if (!info.changes) return res.status(404).json({ error: 'Buyurtma topilmadi' });
  res.json({ ok: true });
});

// ------------------------------------------------------------- Telegram boshqaruvi
app.get('/api/admin/telegram', requireAdmin, async (req, res) => {
  res.json(await tg.getStatus(true));
});
app.post('/api/admin/telegram/test', requireAdmin, async (req, res) => {
  if (!allow('tgtest:' + req.user.id, 10, 10 * 60 * 1000)) return res.status(429).json({ error: 'Juda ko\'p urinish. Birozdan so\'ng qayta urinib ko\'ring' });
  res.json(await tg.test());
});

app.get('/api/admin/stats', requireAdmin, (req, res) => {
  const one = sql => db.prepare(sql).get();
  res.json({
    newOrders: one("SELECT COUNT(*) c FROM orders WHERE status='yangi'").c,
    totalOrders: one('SELECT COUNT(*) c FROM orders').c,
    revenue: one("SELECT COALESCE(SUM(total),0) c FROM orders WHERE status!='bekor' AND payment_status='tolandi'").c,
    users: one("SELECT COUNT(*) c FROM users WHERE role='user'").c,
    books: one('SELECT COUNT(*) c FROM books').c,
    latestOrderId: one('SELECT COALESCE(MAX(id),0) c FROM orders').c,
  });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Topilmadi' }));

// --------------------------------------------------------------- Frontend fayllar
app.use(express.static(path.join(__dirname, 'public'), { maxAge: IS_PROD ? '1h' : 0 }));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'So\'rov formati noto\'g\'ri' });
  console.error(err);
  res.status(500).json({ error: 'Serverda xatolik yuz berdi' });
});

app.listen(PORT, () => {
  console.log(`Mutolaa ishga tushdi: http://localhost:${PORT}`);
  tg.start();
});
