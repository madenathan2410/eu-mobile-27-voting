'use strict';

require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const NODE_ENV = process.env.NODE_ENV || 'development';
const IP_HASH_SECRET = process.env.IP_HASH_SECRET || (NODE_ENV === 'development' ? 'local-development-secret-change-before-deploy-2026' : '');

if (NODE_ENV === 'production' && IP_HASH_SECRET.length < 32) {
  throw new Error('IP_HASH_SECRET wajib diisi dengan rahasia acak minimal 32 karakter di production.');
}

// Trust only the proxy hops configured by the hosting provider.
const trustProxy = process.env.TRUST_PROXY;
if (!trustProxy || trustProxy === 'false') {
  app.set('trust proxy', false);
} else if (trustProxy === 'true') {
  app.set('trust proxy', true);
} else if (/^\d+$/.test(trustProxy)) {
  app.set('trust proxy', Number(trustProxy));
} else {
  app.set('trust proxy', trustProxy);
}

app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'none'"]
    }
  }
}));
app.use(express.json({ limit: '16kb' }));

const dataDir = path.join(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(path.join(dataDir, 'voting.sqlite'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ip_hash TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE TABLE IF NOT EXISTS category_votes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
    category TEXT NOT NULL CHECK(category IN ('indonesia','international')),
    creator_name TEXT NOT NULL,
    creator_key TEXT NOT NULL,
    position TEXT NOT NULL,
    country TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE(submission_id, category)
  );
  CREATE INDEX IF NOT EXISTS idx_category_votes_category_key ON category_votes(category, creator_key);
`);

const POSITIONS = ['ST', 'LW', 'RW', 'CAM', 'CM', 'CDM', 'LM', 'RM', 'LB', 'RB', 'CB', 'GK', 'CF'];
const CREATORS = JSON.parse(fs.readFileSync(path.join(__dirname, 'roster.json'), 'utf8'));
const CREATOR_BY_ID = new Map(CREATORS.map((creator) => [creator.id, creator]));
const voteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Terlalu banyak percobaan. Silakan coba lagi 15 menit kemudian.' }
});

function normalizedIp(ip) {
  if (!ip) return 'unknown';
  let value = String(ip).trim().toLowerCase();
  if (value.startsWith('::ffff:')) value = value.slice(7);
  return value;
}

function hashIp(ip) {
  return crypto.createHmac('sha256', IP_HASH_SECRET).update(normalizedIp(ip)).digest('hex');
}

function cleanText(value, max = 60) {
  if (typeof value !== 'string') return '';
  return value.normalize('NFKC').replace(/[<>\u0000-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function candidateKey(name) {
  return name.normalize('NFKC').toLocaleLowerCase('id').replace(/\s+/g, ' ').trim();
}

app.get('/api/status', (req, res) => {
  const record = db.prepare('SELECT 1 AS voted FROM submissions WHERE ip_hash = ?').get(hashIp(req.ip));
  res.set('Cache-Control', 'no-store');
  res.json({ hasVoted: Boolean(record) });
});

app.get('/api/creators', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    indonesia: CREATORS.filter((creator) => creator.category === 'indonesia'),
    international: CREATORS.filter((creator) => creator.category === 'international')
  });
});

app.get('/api/results', (req, res) => {
  const rows = db.prepare(`
    SELECT category, creator_key, COUNT(*) AS votes
    FROM category_votes
    GROUP BY category, creator_key
  `).all();

  const counts = { indonesia: new Map(), international: new Map() };
  const totals = { indonesia: 0, international: 0 };
  for (const row of rows) {
    const votes = Number(row.votes);
    counts[row.category].set(row.creator_key, votes);
    totals[row.category] += votes;
  }

  const results = { indonesia: [], international: [] };
  for (const creator of CREATORS) {
    const category = creator.category;
    const votes = counts[category].get(candidateKey(creator.name)) || 0;
    results[category].push({
      id: creator.id,
      name: creator.name,
      positions: creator.position,
      country: creator.country,
      votes,
      percentage: totals[category] ? Number(((votes / totals[category]) * 100).toFixed(1)) : 0
    });
  }
  for (const category of ['indonesia', 'international']) {
    results[category].sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name));
  }

  res.set('Cache-Control', 'no-store');
  res.json({ totals, results, updatedAt: new Date().toISOString() });
});

app.post('/api/vote', voteLimiter, (req, res) => {
  const body = req.body || {};
  const indonesia = body.indonesia || {};
  const international = body.international || {};
  const idCreator = CREATOR_BY_ID.get(String(indonesia.creatorId || ''));
  const intlCreator = CREATOR_BY_ID.get(String(international.creatorId || ''));

  if (!idCreator || idCreator.category !== 'indonesia' || !intlCreator || intlCreator.category !== 'international') {
    return res.status(400).json({ error: 'Pilih satu kreator yang tersedia pada masing-masing kategori.' });
  }
  const idName = idCreator.name;
  const idPosition = idCreator.position;
  const intlName = intlCreator.name;
  const intlPosition = intlCreator.position;
  const intlCountry = intlCreator.country;

  const ipHash = hashIp(req.ip);
  try {
    db.exec('BEGIN IMMEDIATE');
    const insertSubmission = db.prepare('INSERT INTO submissions (ip_hash) VALUES (?)');
    const submission = insertSubmission.run(ipHash);
    const submissionId = Number(submission.lastInsertRowid);
    const insertVote = db.prepare(`
      INSERT INTO category_votes (submission_id, category, creator_name, creator_key, position, country)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertVote.run(submissionId, 'indonesia', idName, candidateKey(idName), idPosition, 'Indonesia');
    insertVote.run(submissionId, 'international', intlName, candidateKey(intlName), intlPosition, intlCountry);
    db.exec('COMMIT');
    res.status(201).json({ success: true, message: 'Vote berhasil direkam. Terima kasih sudah berpartisipasi!' });
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch (_) {}
    if (String(error.message || '').includes('UNIQUE constraint failed: submissions.ip_hash')) {
      return res.status(409).json({ error: 'IP address ini sudah pernah melakukan voting. Setiap IP mendapat 2 suara saja: 1 Indonesia dan 1 International.' });
    }
    console.error('Vote error:', error);
    return res.status(500).json({ error: 'Terjadi kesalahan pada server. Silakan coba lagi.' });
  }
});

app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.get('/{*splat}', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.listen(PORT, () => {
  console.log(`EU Mobile 27 Voting berjalan di http://localhost:${PORT}`);
  if (NODE_ENV !== 'production') console.warn('Mode development: ganti IP_HASH_SECRET sebelum website dipublikasikan.');
});
