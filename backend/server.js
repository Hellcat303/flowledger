const path = require('path');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { readDb, writeDb, getEmptyUserData } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'flowledger-dev-secret-change-in-production';
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';

app.use(cors());
app.use(express.json({ limit: '2mb' }));

// Serve sorted frontend files
app.use(express.static(path.join(__dirname, '..', 'frontend')));

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    hasPassword: Boolean(user.passwordHash),
    googleLinked: Boolean(user.googleSub),
    googleEmail: user.googleEmail || (user.googleSub ? user.email : null)
  };
}

function signUserToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, name: user.name },
    JWT_SECRET,
    { expiresIn: '30d' }
  );
}

async function verifyGoogleIdToken(credential) {
  if (!GOOGLE_CLIENT_ID) {
    const err = new Error('Google Sign-In is not configured on the server (missing GOOGLE_CLIENT_ID).');
    err.status = 503;
    throw err;
  }
  if (!credential) {
    const err = new Error('Missing Google credential token.');
    err.status = 400;
    throw err;
  }
  const resp = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
  if (!resp.ok) {
    const err = new Error('Invalid Google credential token.');
    err.status = 401;
    throw err;
  }
  const payload = await resp.json();
  if (payload.aud !== GOOGLE_CLIENT_ID) {
    const err = new Error('Google token audience mismatch.');
    err.status = 401;
    throw err;
  }
  const isVerified = payload.email_verified === true || payload.email_verified === 'true';
  if (!isVerified || !payload.email || !payload.sub) {
    const err = new Error('Google account email is not verified.');
    err.status = 401;
    throw err;
  }
  return {
    sub: String(payload.sub),
    email: String(payload.email).trim().toLowerCase(),
    name: String(payload.name || payload.email.split('@')[0]).trim()
  };
}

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

app.get('/api/auth/config', (req, res) => {
  res.json({
    googleClientId: GOOGLE_CLIENT_ID || null,
    googleEnabled: Boolean(GOOGLE_CLIENT_ID)
  });
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!name || !email || password.length < 6) {
      return res.status(400).json({ error: 'Name, valid email, and password (min 6 chars) are required.' });
    }

    const db = readDb();
    const existing = db.users.find((u) => u.email === email || u.googleEmail === email);
    if (existing) {
      if (!existing.passwordHash && existing.googleSub) {
        return res.status(409).json({
          error: 'This email is already registered via Google. Sign in with Google instead—you can add a password inside Account Settings.'
        });
      }
      return res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = {
      id: 'u_' + Date.now(),
      name,
      email,
      passwordHash,
      googleSub: null,
      googleEmail: null,
      createdAt: new Date().toISOString()
    };

    db.users.push(user);
    db.userData[user.id] = getEmptyUserData();
    writeDb(db);

    const token = signUserToken(user);
    res.status(201).json({
      token,
      user: sanitizeUser(user)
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
    const user = db.users.find((u) => u.email === email || u.googleEmail === email);
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (!user.passwordHash) {
      return res.status(401).json({
        error: 'This account uses Google Sign-In. Click "Continue with Google" below (or set a password in Account Settings).'
      });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signUserToken(user);
    res.json({
      token,
      user: sanitizeUser(user)
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error during login.' });
  }
});

app.post('/api/auth/google', async (req, res) => {
  try {
    const googleUser = await verifyGoogleIdToken(req.body.credential);
    const db = readDb();

    // Match by Google ID first, or by canonical email / linked googleEmail so we NEVER create duplicate accounts
    let user = db.users.find(
      (u) => u.googleSub === googleUser.sub || u.email === googleUser.email || u.googleEmail === googleUser.email
    );

    let linked = false;
    let isNew = false;

    if (user) {
      if (user.googleSub && user.googleSub !== googleUser.sub) {
        return res.status(409).json({
          error: 'This email is already linked to a different Google account.'
        });
      }
      if (!user.googleSub) {
        user.googleSub = googleUser.sub;
        user.googleEmail = googleUser.email;
        writeDb(db);
        linked = true;
      }
    } else {
      user = {
        id: 'u_' + Date.now(),
        name: googleUser.name,
        email: googleUser.email,
        passwordHash: null,
        googleSub: googleUser.sub,
        googleEmail: googleUser.email,
        createdAt: new Date().toISOString()
      };
      db.users.push(user);
      db.userData[user.id] = getEmptyUserData();
      writeDb(db);
      isNew = true;
    }

    const token = signUserToken(user);
    res.json({
      token,
      user: sanitizeUser(user),
      linked,
      isNew
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Google Sign-In failed.' });
  }
});

app.post('/api/auth/link-google', authMiddleware, async (req, res) => {
  try {
    const googleUser = await verifyGoogleIdToken(req.body.credential);
    const db = readDb();

    const currentUser = db.users.find((u) => u.id === req.user.id);
    if (!currentUser) {
      return res.status(404).json({ error: 'User not found.' });
    }

    // Prevent linking a Google account or Gmail that already belongs to another account
    const conflict = db.users.find(
      (u) =>
        u.id !== currentUser.id &&
        (u.googleSub === googleUser.sub || u.email === googleUser.email || u.googleEmail === googleUser.email)
    );
    if (conflict) {
      return res.status(409).json({
        error: 'This Google account is already associated with another FlowLedger account.'
      });
    }

    currentUser.googleSub = googleUser.sub;
    currentUser.googleEmail = googleUser.email;
    writeDb(db);

    res.json({ user: sanitizeUser(currentUser) });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Could not link Google account.' });
  }
});

app.post('/api/auth/set-password', authMiddleware, async (req, res) => {
  try {
    const password = String(req.body.password || '');
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }
    const db = readDb();
    const currentUser = db.users.find((u) => u.id === req.user.id);
    if (!currentUser) {
      return res.status(404).json({ error: 'User not found.' });
    }
    currentUser.passwordHash = await bcrypt.hash(password, 10);
    writeDb(db);
    res.json({ user: sanitizeUser(currentUser) });
  } catch (err) {
    res.status(500).json({ error: 'Could not update password.' });
  }
});

app.get('/api/auth/me', authMiddleware, (req, res) => {
  const db = readDb();
  const user = db.users.find((u) => u.id === req.user.id);
  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }
  res.json({ user: sanitizeUser(user) });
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
