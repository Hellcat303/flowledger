(function (global) {
  const TOKEN_KEY = 'flowledger_token_v1';
  const DEMO_DB_KEY = 'flowledger_demo_accounts_v1';
  const DEMO_SESSION_KEY = 'flowledger_demo_session_v1';

  function getEmptyData() {
    return {
      currency: 'IDR',
      theme: 'light',
      showTutorial: true,
      monthlyIncomeTarget: 0,
      allocationRule: '50-30-20',
      tasks: [],
      transactions: [],
      goals: [],
      recurring: [],
      budgets: {
        'Food & Dining': 0,
        'Transport': 0,
        'Bills & Utilities': 0,
        'Shopping': 0,
        'Entertainment': 0,
        'Other': 0
      }
    };
  }

  function getSampleData() {
    return {
      currency: 'IDR',
      theme: 'light',
      showTutorial: false,
      monthlyIncomeTarget: 14900000,
      allocationRule: '50-30-20',
      tasks: [
        {
          id: 't1',
          title: 'Pay monthly internet & electricity bills',
          category: 'Finance',
          priority: 'High',
          due: '2026-12-10',
          notes: 'Check auto-debit balance first',
          completed: false
        },
        {
          id: 't2',
          title: 'Finish Q4 project summary report',
          category: 'Work',
          priority: 'High',
          due: '2026-12-11',
          notes: 'Include revenue metrics and timeline',
          completed: false
        },
        {
          id: 't3',
          title: 'Weekly grocery run',
          category: 'Personal',
          priority: 'Medium',
          due: '2026-12-12',
          notes: 'Vegetables, coffee beans, oats',
          completed: false
        },
        {
          id: 't4',
          title: '30-minute evening run',
          category: 'Health',
          priority: 'Low',
          due: '2026-12-09',
          notes: '',
          completed: true
        }
      ],
      transactions: [
        { id: 'tx1', type: 'income', desc: 'Monthly Salary', amount: 12500000, category: 'Salary', date: '2026-12-01' },
        { id: 'tx2', type: 'expense', desc: 'Apartment Rent & Utilities', amount: 3200000, category: 'Bills & Utilities', date: '2026-12-02' },
        { id: 'tx3', type: 'expense', desc: 'Weekly Groceries', amount: 650000, category: 'Food & Dining', date: '2026-12-04' },
        { id: 'tx4', type: 'income', desc: 'UI Design Freelance', amount: 2400000, category: 'Freelance', date: '2026-12-05' },
        { id: 'tx5', type: 'expense', desc: 'Commute & Fuel', amount: 320000, category: 'Transport', date: '2026-12-06' },
        { id: 'tx6', type: 'expense', desc: 'Coffee & Lunch', amount: 185000, category: 'Food & Dining', date: '2026-12-08' },
        { id: 'tx7', type: 'expense', desc: 'Streaming & Cloud Storage', amount: 210000, category: 'Entertainment', date: '2026-12-09' },
        { id: 'tx8', type: 'income', desc: 'Monthly Salary', amount: 12500000, category: 'Salary', date: '2026-11-01' },
        { id: 'tx9', type: 'expense', desc: 'Bills & Rent', amount: 3150000, category: 'Bills & Utilities', date: '2026-11-03' },
        { id: 'tx10', type: 'expense', desc: 'Dining & Groceries', amount: 1450000, category: 'Food & Dining', date: '2026-11-14' }
      ],
      goals: [
        { id: 'g1', title: 'Emergency Fund', target: 30000000, saved: 12500000, deadline: '2027-06-01' },
        { id: 'g2', title: 'New Laptop Upgrade', target: 15000000, saved: 6200000, deadline: '2027-03-15' }
      ],
      recurring: [
        { id: 'r1', type: 'income', title: 'Monthly Salary', amount: 12500000, category: 'Salary', frequency: 'monthly', nextDate: '2027-01-01' },
        { id: 'r2', type: 'expense', title: 'Apartment Rent', amount: 2800000, category: 'Bills & Utilities', frequency: 'monthly', nextDate: '2026-12-15' },
        { id: 'r3', type: 'expense', title: 'Internet & Fiber', amount: 420000, category: 'Bills & Utilities', frequency: 'monthly', nextDate: '2026-12-20' }
      ],
      budgets: {
        'Food & Dining': 2000000,
        'Transport': 800000,
        'Bills & Utilities': 3500000,
        'Shopping': 1000000,
        'Entertainment': 600000,
        'Other': 500000
      }
    };
  }

  function safeGetStorage(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function safeSetStorage(key, val) {
    try {
      localStorage.setItem(key, val);
    } catch (e) {
      // Ignore storage errors
    }
  }

  function safeRemoveStorage(key) {
    try {
      localStorage.removeItem(key);
    } catch (e) {
      // Ignore storage errors
    }
  }

  let memoryDemoDb = null;
  function getDemoDb() {
    const raw = safeGetStorage(DEMO_DB_KEY);
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch (e) {
        // fallback
      }
    }
    if (memoryDemoDb) return memoryDemoDb;
    memoryDemoDb = {
      users: [
        { id: 'u_demo', name: 'Demo User', email: 'demo@flowledger.app', password: 'demo1234' }
      ],
      userData: {
        u_demo: getSampleData()
      }
    };
    safeSetStorage(DEMO_DB_KEY, JSON.stringify(memoryDemoDb));
    return memoryDemoDb;
  }

  function saveDemoDb(db) {
    memoryDemoDb = db;
    safeSetStorage(DEMO_DB_KEY, JSON.stringify(db));
  }

  let serverAvailable = null;

  async function tryServerFetch(path, options) {
    if (serverAvailable === false) return null;
    try {
      const token = safeGetStorage(TOKEN_KEY);
      const headers = Object.assign({ 'Content-Type': 'application/json' }, (options && options.headers) || {});
      if (token) headers.Authorization = 'Bearer ' + token;
      const res = await fetch(path, Object.assign({}, options, { headers }));
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        serverAvailable = false;
        return null;
      }
      serverAvailable = true;
      const body = await res.json();
      return { ok: res.ok, status: res.status, body };
    } catch (e) {
      serverAvailable = false;
      return null;
    }
  }

  global.FlowAPI = {
    getEmptyData,
    getSampleData,
    isServerMode() {
      return serverAvailable === true;
    },
    async getSession() {
      const token = safeGetStorage(TOKEN_KEY);
      if (token) {
        const res = await tryServerFetch('/api/auth/me', { method: 'GET' });
        if (res && res.ok && res.body && res.body.user) {
          return res.body.user;
        }
        if (res && res.status === 401) {
          safeRemoveStorage(TOKEN_KEY);
          return null;
        }
      }
      const demoId = safeGetStorage(DEMO_SESSION_KEY);
      if (demoId) {
        const db = getDemoDb();
        const user = db.users.find((u) => u.id === demoId);
        if (user) return { id: user.id, name: user.name, email: user.email };
      }
      return null;
    },
    async register(name, email, password) {
      const cleanEmail = String(email || '').trim().toLowerCase();
      const res = await tryServerFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email: cleanEmail, password })
      });
      if (res) {
        if (!res.ok) throw new Error((res.body && res.body.error) || 'Registration failed');
        safeSetStorage(TOKEN_KEY, res.body.token);
        return res.body.user;
      }
      const db = getDemoDb();
      if (db.users.some((u) => u.email === cleanEmail)) {
        throw new Error('An account with this email already exists.');
      }
      const user = { id: 'u_' + Date.now(), name: name.trim(), email: cleanEmail, password };
      db.users.push(user);
      db.userData[user.id] = getEmptyData();
      saveDemoDb(db);
      safeSetStorage(DEMO_SESSION_KEY, user.id);
      return { id: user.id, name: user.name, email: user.email };
    },
    async login(email, password) {
      const cleanEmail = String(email || '').trim().toLowerCase();
      const res = await tryServerFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: cleanEmail, password })
      });
      if (res) {
        if (!res.ok) throw new Error((res.body && res.body.error) || 'Login failed');
        safeSetStorage(TOKEN_KEY, res.body.token);
        return res.body.user;
      }
      const db = getDemoDb();
      const user = db.users.find((u) => u.email === cleanEmail && u.password === password);
      if (!user) {
        throw new Error('Invalid email or password.');
      }
      safeSetStorage(DEMO_SESSION_KEY, user.id);
      return { id: user.id, name: user.name, email: user.email };
    },
    async getAuthConfig() {
      const res = await tryServerFetch('/api/auth/config', { method: 'GET' });
      if (res && res.ok && res.body) return res.body;
      return { googleClientId: null, googleEnabled: false };
    },
    async loginWithGoogle(credential) {
      const res = await tryServerFetch('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({ credential })
      });
      if (!res) {
        throw new Error('Google Sign-In requires the live server.');
      }
      if (!res.ok) throw new Error((res.body && res.body.error) || 'Google Sign-In failed');
      safeSetStorage(TOKEN_KEY, res.body.token);
      return res.body;
    },
    async linkGoogle(credential) {
      const res = await tryServerFetch('/api/auth/link-google', {
        method: 'POST',
        body: JSON.stringify({ credential })
      });
      if (!res) {
        throw new Error('Account linking requires the live server.');
      }
      if (!res.ok) throw new Error((res.body && res.body.error) || 'Could not link Google account');
      return res.body.user;
    },
    async setPassword(password) {
      const res = await tryServerFetch('/api/auth/set-password', {
        method: 'POST',
        body: JSON.stringify({ password })
      });
      if (!res) {
        throw new Error('Updating password requires the live server.');
      }
      if (!res.ok) throw new Error((res.body && res.body.error) || 'Could not set password');
      return res.body.user;
    },
    logout() {
      safeRemoveStorage(TOKEN_KEY);
      safeRemoveStorage(DEMO_SESSION_KEY);
    },
    async loadUserData(userId) {
      const res = await tryServerFetch('/api/data', { method: 'GET' });
      if (res && res.ok) {
        return res.body;
      }
      const db = getDemoDb();
      return db.userData[userId] || getEmptyData();
    },
    async saveUserData(userId, payload) {
      const res = await tryServerFetch('/api/data', {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      if (res && res.ok) return true;
      const db = getDemoDb();
      db.userData[userId] = payload;
      saveDemoDb(db);
      return true;
    }
  };
})(window);
