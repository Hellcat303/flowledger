const path = require('path');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { readDb, writeDb, getEmptyUserData } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'flowledger-dev-secret-change-in-production';

app.use(cors());
app.use(express.json({ limit: '2mb' }));

// Serve sorted frontend files
app.use(express.static(path.join(__dirname, '..', 'frontend')));

function authMiddleware(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

app.post('/api/auth/register', async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!name || !email || password.length < 6) {
      return res.status(400).json({ error: 'Name, valid email, and password (min 6 chars) are required.' });
    }

    const db = readDb();
    if (db.users.some((u) => u.email === email)) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = {
      id: 'u_' + Date.now(),
      name,
      email,
      passwordHash,
      createdAt: new Date().toISOString()
    };

    db.users.push(user);
    db.userData[user.id] = getEmptyUserData();
    writeDb(db);

    const token = jwt.sign({ id: user.id, email: user.email, name: user.name }, JWT_SECRET, { expiresIn: '30d' });
    res.status(201).json({
      token,
      user: { id: user.id, name: user.name, email: user.email }
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error during registration.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    const db = readDb();
    const user = db.users.find((u) => u.email === email);
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = jwt.sign({ id: user.id, email: user.email, name: user.name }, JWT_SECRET, { expiresIn: '30d' });
    res.json({
      token,
      user: { id: user.id, name: user.name, email: user.email }
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error during login.' });
  }
});

app.get('/api/auth/me', authMiddleware, (req, res) => {
  res.json({ user: { id: req.user.id, name: req.user.name, email: req.user.email } });
});

app.get('/api/data', authMiddleware, (req, res) => {
  const db = readDb();
  const data = db.userData[req.user.id] || getEmptyUserData();
  res.json(data);
});

app.put('/api/data', authMiddleware, (req, res) => {
  const db = readDb();
  const incoming = req.body || {};
  db.userData[req.user.id] = {
    currency: incoming.currency || 'IDR',
    theme: incoming.theme || 'light',
    showTutorial: Boolean(incoming.showTutorial),
    monthlyIncomeTarget: Number(incoming.monthlyIncomeTarget) || 0,
    allocationRule: incoming.allocationRule || '50-30-20',
    tasks: Array.isArray(incoming.tasks) ? incoming.tasks : [],
    transactions: Array.isArray(incoming.transactions) ? incoming.transactions : [],
    goals: Array.isArray(incoming.goals) ? incoming.goals : [],
    recurring: Array.isArray(incoming.recurring) ? incoming.recurring : [],
    budgets: incoming.budgets && typeof incoming.budgets === 'object' ? incoming.budgets : {}
  };
  writeDb(db);
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`FlowLedger running at http://localhost:${PORT}`);
});
