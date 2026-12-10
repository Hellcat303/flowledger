const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

function ensureDb() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    const initial = { users: [], userData: {} };
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
  }
}

function readDb() {
  ensureDb();
  const raw = fs.readFileSync(DB_FILE, 'utf8');
  return JSON.parse(raw);
}

function writeDb(data) {
  ensureDb();
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
}

function getEmptyUserData() {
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

module.exports = { readDb, writeDb, getEmptyUserData };
