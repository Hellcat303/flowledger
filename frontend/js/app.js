(function () {
  const EXPENSE_CATEGORIES = [
    'Food & Dining',
    'Transport',
    'Bills & Utilities',
    'Shopping',
    'Entertainment',
    'Other'
  ];
  const INCOME_CATEGORIES = [
    'Salary',
    'Freelance',
    'Investment',
    'Other'
  ];
  const CURRENCY_CONFIG = {
    IDR: { locale: 'id-ID', symbol: 'Rp', decimals: 0 },
    USD: { locale: 'en-US', symbol: '$', decimals: 2 },
    EUR: { locale: 'de-DE', symbol: '€', decimals: 2 },
    GBP: { locale: 'en-GB', symbol: '£', decimals: 2 }
  };

  const VALID_THEMES = ['light', 'dark', 'cyberpunk', 'matcha', 'gold'];

  const ALLOCATION_RULES = {
    '50-30-20': { needs: 50, wants: 30, savings: 20 },
    '60-20-20': { needs: 60, wants: 20, savings: 20 },
    '70-10-20': { needs: 70, wants: 10, savings: 20 }
  };

  const TOUR_STEPS = [
    {
      view: 'overview',
      selector: '#quickTaskInput',
      title: '1. Quick Add Tasks',
      body: 'Type any task right here on your Overview dashboard and press Add.',
      hint: 'Click Next to continue.',
      requireTargetClick: false
    },
    {
      view: 'overview',
      selector: '#overviewAddTxBtn',
      title: '2. Log Income & Expenses',
      body: 'Click + Log anytime to record spending or income. Your balance and Safe-to-Spend update live.',
      hint: 'Click Next to continue.',
      requireTargetClick: false
    },
    {
      view: 'overview',
      selector: '[data-nav="todos"]',
      title: '3. Open Your To-Do List',
      body: 'Click the highlighted To-Do tab to organize tasks by priority, due date, and category.',
      hint: 'Click the highlighted To-Do tab above to advance.',
      requireTargetClick: true
    },
    {
      view: 'todos',
      selector: '#openNewTaskModalBtn',
      title: '4. Detailed Tasks & Filters',
      body: 'Use New Task for full details like priority, due date, and notes, or filter your list.',
      hint: 'Click Next to explore Finances.',
      requireTargetClick: false
    },
    {
      view: 'todos',
      selector: '[data-nav="finance"]',
      title: '5. Finances, Goals & Safe-to-Spend',
      body: 'Click the highlighted Finances tab to plan your monthly income split, savings goals, and recurring bills.',
      hint: 'Click the highlighted Finances tab above to advance.',
      requireTargetClick: true
    },
    {
      view: 'finance',
      selector: '[data-nav="calendar"]',
      title: '6. Unified Calendar View',
      body: 'Click the highlighted Calendar tab to see your task deadlines, recurring bills, and paydays on one schedule.',
      hint: 'Click the highlighted Calendar tab above to advance.',
      requireTargetClick: true
    },
    {
      view: 'calendar',
      selector: '#themeSelect',
      title: '7. Pick Your Theme',
      body: 'Switch between Light, Dark, Cyberpunk, Matcha Latte, and Midnight Gold anytime. Reopen this tour via the ? button.',
      hint: '',
      requireTargetClick: false
    }
  ];

  let currentUser = null;
  let state = {
    currency: 'IDR',
    theme: 'light',
    showTutorial: false,
    monthlyIncomeTarget: 0,
    allocationRule: '50-30-20',
    activeView: 'overview',
    tasks: [],
    transactions: [],
    goals: [],
    recurring: [],
    budgets: {}
  };

  const now = new Date();
  let calYear = now.getFullYear();
  let calMonth = now.getMonth();
  let selectedDateStr = now.toISOString().slice(0, 10);

  let tourActive = false;
  let tourIndex = 0;
  let categoryChart = null;
  let cashflowChart = null;
  let toastTimer = null;

  function showToast(msg) {
    const el = document.getElementById('toast');
    const msgEl = document.getElementById('toastMessage');
    msgEl.textContent = msg;
    el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
  }

  function applyTheme(theme) {
    const valid = VALID_THEMES.includes(theme) ? theme : 'light';
    document.body.dataset.theme = valid;
    const sel = document.getElementById('themeSelect');
    if (sel) sel.value = valid;
  }

  function formatMoney(amount) {
    const cfg = CURRENCY_CONFIG[state.currency] || CURRENCY_CONFIG.IDR;
    const num = Number(amount) || 0;
    try {
      return new Intl.NumberFormat(cfg.locale, {
        style: 'currency',
        currency: state.currency,
        minimumFractionDigits: cfg.decimals,
        maximumFractionDigits: cfg.decimals
      }).format(num);
    } catch (e) {
      return cfg.symbol + ' ' + num.toLocaleString();
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function priorityBadge(priority) {
    if (priority === 'High') return 'bg-rose-50 text-rose-700 border-rose-200';
    if (priority === 'Medium') return 'bg-amber-50 text-amber-700 border-amber-200';
    return 'bg-slate-100 text-slate-600 border-slate-200';
  }

  async function persistState() {
    if (!currentUser) return;
    await window.FlowAPI.saveUserData(currentUser.id, {
      currency: state.currency,
      theme: state.theme,
      showTutorial: state.showTutorial,
      monthlyIncomeTarget: state.monthlyIncomeTarget,
      allocationRule: state.allocationRule,
      tasks: state.tasks,
      transactions: state.transactions,
      goals: state.goals,
      recurring: state.recurring,
      budgets: state.budgets
    });
  }

  function showAuthScreen() {
    if (typeof initGoogleAuthButton === 'function') {
      googleFlowMode = 'auth';
      initGoogleAuthButton();
    }
    stopTour(false);
    applyTheme('light');
    document.getElementById('authScreen').classList.remove('hidden');
    document.getElementById('appShell').classList.add('hidden');
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  function showAppShell() {
    document.getElementById('authScreen').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');
    document.getElementById('userNameBadge').textContent = currentUser ? currentUser.name : 'Account';
    const syncEl = document.getElementById('syncModeBadge');
    if (window.FlowAPI.isServerMode()) {
      syncEl.textContent = 'Synced';
      syncEl.className = 'hidden lg:inline-block text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200';
    } else {
      syncEl.textContent = 'Local Demo';
      syncEl.className = 'hidden lg:inline-block text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200';
    }
    applyTheme(state.theme || 'light');
    switchView(state.activeView || 'overview');
    renderAll();
    if (state.showTutorial) {
      setTimeout(() => startTour(0), 150);
    }
  }

  function switchView(viewName) {
    state.activeView = viewName;
    ['overview', 'todos', 'finance', 'calendar'].forEach((v) => {
      const sec = document.getElementById('view-' + v);
      if (sec) sec.classList.toggle('hidden', v !== viewName);
    });
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      const isMatch = btn.dataset.nav === viewName;
      btn.classList.toggle('tab-active', isMatch);
      btn.classList.toggle('tab-inactive', !isMatch);
    });
    if (viewName === 'finance') {
      renderCharts();
    } else if (viewName === 'calendar') {
      renderCalendar();
    }
  }

  function computeFinanceTotals() {
    let income = 0;
    let expense = 0;
    let incomeCount = 0;
    let expenseCount = 0;
    const categorySpend = {};
    EXPENSE_CATEGORIES.forEach((c) => { categorySpend[c] = 0; });

    const currentYm = new Date().toISOString().slice(0, 7);
    let currentMonthExpense = 0;
    let currentMonthIncome = 0;

    state.transactions.forEach((tx) => {
      const amt = Number(tx.amount) || 0;
      const ym = (tx.date || '').slice(0, 7);
      if (tx.type === 'income') {
        income += amt;
        incomeCount += 1;
        if (ym === currentYm) currentMonthIncome += amt;
      } else {
        expense += amt;
        expenseCount += 1;
        if (ym === currentYm) currentMonthExpense += amt;
        const cat = EXPENSE_CATEGORIES.includes(tx.category) ? tx.category : 'Other';
        categorySpend[cat] = (categorySpend[cat] || 0) + amt;
      }
    });

    const balance = income - expense;
    const savingsRate = income > 0 ? Math.round(((income - expense) / income) * 100) : 0;
    return {
      income, expense, balance, savingsRate, incomeCount, expenseCount,
      categorySpend, currentMonthExpense, currentMonthIncome
    };
  }

  function computeSafeToSpend(fin) {
    const baseIncome = Number(state.monthlyIncomeTarget) > 0
      ? Number(state.monthlyIncomeTarget)
      : fin.currentMonthIncome;
    const rule = ALLOCATION_RULES[state.allocationRule] || ALLOCATION_RULES['50-30-20'];
    const needsAmt = baseIncome * (rule.needs / 100);
    const wantsAmt = baseIncome * (rule.wants / 100);
    const savingsAmt = baseIncome * (rule.savings / 100);

    const today = new Date();
    const totalDaysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
    const daysLeft = Math.max(1, totalDaysInMonth - today.getDate() + 1);
    const spendablePool = (needsAmt + wantsAmt) - fin.currentMonthExpense;
    const safeDaily = baseIncome > 0 ? Math.max(0, spendablePool / daysLeft) : 0;

    return { baseIncome, rule, needsAmt, wantsAmt, savingsAmt, daysLeft, safeDaily, spendablePool };
  }

  function renderKPIs() {
    const totalTasks = state.tasks.length;
    const completedTasks = state.tasks.filter((t) => t.completed).length;
    const activeTasks = totalTasks - completedTasks;
    const taskPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    document.getElementById('kpiActiveTasks').textContent = String(activeTasks);
    document.getElementById('kpiTaskRate').textContent = taskPct + '% done';
    document.getElementById('kpiTaskBar').style.width = taskPct + '%';

    const fin = computeFinanceTotals();
    document.getElementById('kpiBalance').textContent = formatMoney(fin.balance);
    document.getElementById('kpiSavingsRate').textContent = 'Savings rate: ' + fin.savingsRate + '%';
    document.getElementById('kpiIncome').textContent = formatMoney(fin.income);
    document.getElementById('kpiIncomeCount').textContent = fin.incomeCount + (fin.incomeCount === 1 ? ' entry' : ' entries');
    document.getElementById('kpiExpenses').textContent = formatMoney(fin.expense);
    document.getElementById('kpiExpenseCount').textContent = fin.expenseCount + (fin.expenseCount === 1 ? ' entry' : ' entries');

    const safe = computeSafeToSpend(fin);
    document.getElementById('kpiSafeDaily').textContent = formatMoney(safe.safeDaily);
    document.getElementById('kpiSafeSub').textContent = safe.baseIncome > 0
      ? `${safe.daysLeft}d left in month (${state.allocationRule.replace(/-/g, '/')})`
      : 'Set monthly income in Finances';
  }

  function renderAllocationPlanner() {
    const fin = computeFinanceTotals();
    const safe = computeSafeToSpend(fin);
    const incInput = document.getElementById('allocationIncomeInput');
    if (document.activeElement !== incInput) {
      incInput.value = state.monthlyIncomeTarget > 0 ? state.monthlyIncomeTarget : '';
    }
    document.getElementById('allocationRuleSelect').value = state.allocationRule || '50-30-20';

    document.getElementById('allocNeedsPct').textContent = safe.rule.needs + '%';
    document.getElementById('allocWantsPct').textContent = safe.rule.wants + '%';
    document.getElementById('allocSavingsPct').textContent = safe.rule.savings + '%';

    document.getElementById('allocNeedsAmt').textContent = formatMoney(safe.needsAmt);
    document.getElementById('allocWantsAmt').textContent = formatMoney(safe.wantsAmt);
    document.getElementById('allocSavingsAmt').textContent = formatMoney(safe.savingsAmt);

    document.getElementById('allocDaysLeft').textContent = safe.daysLeft + 'd left';
    document.getElementById('allocSafeDailyAmt').textContent = formatMoney(safe.safeDaily);
    document.getElementById('allocSafeNote').textContent = safe.baseIncome > 0
      ? `Remaining spendable: ${formatMoney(Math.max(0, safe.spendablePool))}`
      : 'Enter monthly income above';
  }

  function renderGoals() {
    const container = document.getElementById('goalsGrid');
    if (!state.goals || state.goals.length === 0) {
      container.innerHTML = '<p class="text-sm text-slate-400 py-6 text-center">No savings goals yet. Create one to start tracking!</p>';
      return;
    }
    container.innerHTML = state.goals.map((g) => {
      const target = Number(g.target) || 1;
      const saved = Number(g.saved) || 0;
      const pct = Math.min(100, Math.round((saved / target) * 100));
      return `
        <div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <p class="text-sm font-semibold text-slate-800 truncate">${escapeHtml(g.title)}</p>
              ${g.deadline ? `<p class="text-[11px] text-slate-400">Target: ${escapeHtml(g.deadline)}</p>` : ''}
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" data-action="deposit-goal" data-id="${escapeHtml(g.id)}" class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 transition">+ Deposit</button>
              <button type="button" data-action="delete-goal" data-id="${escapeHtml(g.id)}" title="Delete Goal" class="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50">
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
              </button>
            </div>
          </div>
          <div class="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
            <div class="bg-emerald-500 h-full rounded-full transition-all duration-300" style="width: ${pct}%"></div>
          </div>
          <div class="flex items-center justify-between text-xs text-slate-500">
            <span>${formatMoney(saved)} saved (${pct}%)</span>
            <span>Goal: ${formatMoney(target)}</span>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderRecurring() {
    const container = document.getElementById('recurringList');
    if (!state.recurring || state.recurring.length === 0) {
      container.innerHTML = '<p class="text-sm text-slate-400 py-6 text-center">No recurring bills or paydays yet.</p>';
      return;
    }
    const sorted = [...state.recurring].sort((a, b) => (a.nextDate || '').localeCompare(b.nextDate || ''));
    container.innerHTML = sorted.map((r) => {
      const isInc = r.type === 'income';
      const badgeCls = isInc ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700';
      const amtCls = isInc ? 'text-emerald-600' : 'text-rose-600';
      return `
        <div class="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 bg-white">
          <div class="min-w-0">
            <p class="text-sm font-medium text-slate-800 truncate">${escapeHtml(r.title)}</p>
            <div class="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-slate-500">
              <span class="px-2 py-0.5 rounded-full font-medium ${badgeCls}">${escapeHtml(r.frequency)}</span>
              <span>Next: ${escapeHtml(r.nextDate)}</span>
            </div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <span class="text-xs sm:text-sm font-semibold ${amtCls}">${isInc ? '+' : '-'}${formatMoney(r.amount)}</span>
            <button type="button" data-action="log-recurring" data-id="${escapeHtml(r.id)}" class="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 transition" title="Log transaction & advance next due date">Log</button>
            <button type="button" data-action="delete-recurring" data-id="${escapeHtml(r.id)}" class="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" title="Delete">
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderTaskItemHTML(task, compact) {
    const checkedClass = task.completed ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300 bg-white hover:border-indigo-400';
    const titleClass = task.completed ? 'line-through text-slate-400' : 'text-slate-800';
    return `
      <div class="flex items-start justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition">
        <div class="flex items-start gap-3 min-w-0 flex-1">
          <button type="button" data-action="toggle-task" data-id="${escapeHtml(task.id)}" aria-label="Toggle task" class="mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${checkedClass}">
            ${task.completed ? '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>' : ''}
          </button>
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium ${titleClass} break-words">${escapeHtml(task.title)}</p>
            <div class="flex flex-wrap items-center gap-1.5 mt-1">
              <span class="text-[11px] font-medium px-2 py-0.5 rounded-full border ${priorityBadge(task.priority)}">${escapeHtml(task.priority)}</span>
              <span class="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">${escapeHtml(task.category)}</span>
              ${task.due ? `<span class="text-[11px] text-slate-400">Due ${escapeHtml(task.due)}</span>` : ''}
              ${task.repeat && task.repeat !== 'none' ? `<span class="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">&#8635; ${escapeHtml(task.repeat)}</span>` : ''}
            </div>
            ${!compact && task.notes ? `<p class="text-xs text-slate-500 mt-1.5 break-words">${escapeHtml(task.notes)}</p>` : ''}
          </div>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" data-action="edit-task" data-id="${escapeHtml(task.id)}" title="Edit" class="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition">
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
          </button>
          <button type="button" data-action="delete-task" data-id="${escapeHtml(task.id)}" title="Delete" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition">
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
          </button>
        </div>
      </div>
    `;
  }

  function renderOverviewTasks() {
    const container = document.getElementById('overviewTaskList');
    const priorityRank = { High: 0, Medium: 1, Low: 2 };
    const sorted = [...state.tasks].sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      return (priorityRank[a.priority] ?? 3) - (priorityRank[b.priority] ?? 3);
    });
    const top = sorted.slice(0, 5);
    if (top.length === 0) {
      container.innerHTML = '<p class="text-sm text-slate-400 py-6 text-center">No tasks yet. Add one above!</p>';
      return;
    }
    container.innerHTML = top.map((t) => renderTaskItemHTML(t, true)).join('');
  }

  function renderFullTodos() {
    const container = document.getElementById('fullTodoList');
    const q = document.getElementById('todoSearch').value.trim().toLowerCase();
    const status = document.getElementById('todoStatusFilter').value;
    const prio = document.getElementById('todoPriorityFilter').value;
    const cat = document.getElementById('todoCategoryFilter').value;

    const filtered = state.tasks.filter((t) => {
      if (q && !t.title.toLowerCase().includes(q) && !(t.notes || '').toLowerCase().includes(q)) return false;
      if (status === 'active' && t.completed) return false;
      if (status === 'completed' && !t.completed) return false;
      if (prio !== 'all' && t.priority !== prio) return false;
      if (cat !== 'all' && t.category !== cat) return false;
      return true;
    });

    if (filtered.length === 0) {
      container.innerHTML = '<div class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-400">No tasks yet or none match your filters.</div>';
      return;
    }
    container.innerHTML = filtered.map((t) => renderTaskItemHTML(t, false)).join('');
  }

  function renderOverviewTransactions() {
    const container = document.getElementById('overviewTxList');
    const sorted = [...state.transactions].sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 5);
    if (sorted.length === 0) {
      container.innerHTML = '<p class="text-sm text-slate-400 py-6 text-center">No transactions logged yet.</p>';
      return;
    }
    container.innerHTML = sorted.map((tx) => {
      const isInc = tx.type === 'income';
      const amtClass = isInc ? 'text-emerald-600' : 'text-rose-600';
      const sign = isInc ? '+' : '-';
      return `
        <div class="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-white">
          <div class="min-w-0">
            <p class="text-sm font-medium text-slate-800 truncate">${escapeHtml(tx.desc)}</p>
            <p class="text-xs text-slate-400">${escapeHtml(tx.category)} • ${escapeHtml(tx.date)}</p>
          </div>
          <span class="text-sm font-semibold ${amtClass} shrink-0">${sign}${formatMoney(tx.amount)}</span>
        </div>
      `;
    }).join('');
  }

  function renderBudgetGrid(targetId) {
    const container = document.getElementById(targetId);
    const fin = computeFinanceTotals();
    container.innerHTML = EXPENSE_CATEGORIES.map((cat) => {
      const limit = Number(state.budgets[cat]) || 0;
      const spent = fin.categorySpend[cat] || 0;
      const pct = limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : 0;
      const over = limit > 0 && spent > limit;
      let barColor = 'bg-emerald-500';
      if (over || pct >= 100) barColor = 'bg-rose-500';
      else if (pct >= 75) barColor = 'bg-amber-500';

      return `
        <div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60">
          <div class="flex items-center justify-between text-xs font-medium mb-1.5">
            <span class="text-slate-700">${escapeHtml(cat)}</span>
            <span class="${over ? 'text-rose-600 font-semibold' : 'text-slate-500'}">${pct}%</span>
          </div>
          <div class="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
            <div class="${barColor} h-full rounded-full transition-all duration-300" style="width: ${pct}%"></div>
          </div>
          <div class="flex items-center justify-between text-[11px] text-slate-500 mt-1.5">
            <span>${formatMoney(spent)} spent</span>
            <span>of ${formatMoney(limit)}</span>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderTransactionsTable() {
    const tbody = document.getElementById('txTableBody');
    const q = document.getElementById('txSearch').value.trim().toLowerCase();
    const typeFilter = document.getElementById('txTypeFilter').value;
    const catFilter = document.getElementById('txCategoryFilter').value;

    const sorted = [...state.transactions]
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      .filter((tx) => {
        if (q && !tx.desc.toLowerCase().includes(q) && !tx.category.toLowerCase().includes(q)) return false;
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (catFilter !== 'all' && tx.category !== catFilter) return false;
        return true;
      });

    if (sorted.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="py-8 text-center text-sm text-slate-400">No transactions found.</td></tr>';
      return;
    }

    tbody.innerHTML = sorted.map((tx) => {
      const isInc = tx.type === 'income';
      const amtClass = isInc ? 'text-emerald-600' : 'text-rose-600';
      const sign = isInc ? '+' : '-';
      return `
        <tr class="hover:bg-slate-50/80 transition">
          <td class="py-3 px-3 text-slate-500 whitespace-nowrap">${escapeHtml(tx.date)}</td>
          <td class="py-3 px-3 font-medium text-slate-800">${escapeHtml(tx.desc)}</td>
          <td class="py-3 px-3"><span class="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">${escapeHtml(tx.category)}</span></td>
          <td class="py-3 px-3 text-right font-semibold whitespace-nowrap ${amtClass}">${sign}${formatMoney(tx.amount)}</td>
          <td class="py-3 px-3 text-right whitespace-nowrap">
            <button type="button" data-action="edit-tx" data-id="${escapeHtml(tx.id)}" class="p-1 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50" title="Edit">
              <svg class="w-4 h-4 inline" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
            </button>
            <button type="button" data-action="delete-tx" data-id="${escapeHtml(tx.id)}" class="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" title="Delete">
              <svg class="w-4 h-4 inline" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
            </button>
          </td>
        </tr>
      `;
    }).join('');
  }

  function populateTxCategoryFilter() {
    const sel = document.getElementById('txCategoryFilter');
    const prev = sel.value;
    const allCats = Array.from(new Set([...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES]));
    sel.innerHTML = '<option value="all">All Categories</option>' +
      allCats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    if (allCats.includes(prev)) sel.value = prev;
  }

  function renderCharts() {
    if (typeof Chart === 'undefined') return;
    const fin = computeFinanceTotals();
    const isDarkSurface = ['dark', 'cyberpunk', 'gold'].includes(state.theme);
    const labelColor = isDarkSurface ? '#cbd5e1' : '#475569';
    const gridColor = isDarkSurface ? 'rgba(148, 163, 184, 0.16)' : 'rgba(15, 23, 42, 0.08)';

    const catLabels = EXPENSE_CATEGORIES.filter((c) => fin.categorySpend[c] > 0);
    const catData = catLabels.map((c) => fin.categorySpend[c]);

    const catCtx = document.getElementById('expenseCategoryChart').getContext('2d');
    if (categoryChart) categoryChart.destroy();
    categoryChart = new Chart(catCtx, {
      type: 'doughnut',
      data: {
        labels: catLabels.length ? catLabels : ['No expenses yet'],
        datasets: [{
          data: catData.length ? catData : [1],
          backgroundColor: catData.length
            ? ['#4f46e5', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#64748b']
            : [isDarkSurface ? '#334155' : '#e2e8f0'],
          borderWidth: 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { color: labelColor, boxWidth: 12, padding: 14 } }
        }
      }
    });

    const monthMap = {};
    state.transactions.forEach((tx) => {
      const ym = (tx.date || '2026-12').slice(0, 7);
      if (!monthMap[ym]) monthMap[ym] = { income: 0, expense: 0 };
      if (tx.type === 'income') monthMap[ym].income += Number(tx.amount) || 0;
      else monthMap[ym].expense += Number(tx.amount) || 0;
    });
    const months = Object.keys(monthMap).sort();
    const incSeries = months.map((m) => monthMap[m].income);
    const expSeries = months.map((m) => monthMap[m].expense);

    const cfCtx = document.getElementById('cashflowChart').getContext('2d');
    if (cashflowChart) cashflowChart.destroy();
    cashflowChart = new Chart(cfCtx, {
      type: 'bar',
      data: {
        labels: months.length ? months : ['No data'],
        datasets: [
          { label: 'Income', data: incSeries.length ? incSeries : [0], backgroundColor: '#10b981', borderRadius: 6 },
          { label: 'Expenses', data: expSeries.length ? expSeries : [0], backgroundColor: '#f43f5e', borderRadius: 6 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { color: labelColor, boxWidth: 12, padding: 14 } }
        },
        scales: {
          x: { ticks: { color: labelColor }, grid: { color: gridColor } },
          y: { beginAtZero: true, ticks: { color: labelColor }, grid: { color: gridColor } }
        }
      }
    });
  }

  // ==================== UNIFIED CALENDAR ====================
  function renderCalendar() {
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'];
    document.getElementById('calMonthLabel').textContent = `${monthNames[calMonth]} ${calYear}`;

    const firstDay = new Date(calYear, calMonth, 1).getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const grid = document.getElementById('calendarGrid');

    const cells = [];
    for (let i = 0; i < firstDay; i++) {
      cells.push('<div class="min-h-[68px] rounded-xl bg-slate-50/40"></div>');
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(calMonth + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      const dateStr = `${calYear}-${mm}-${dd}`;

      const dayTasks = state.tasks.filter((t) => t.due === dateStr);
      const dayRec = state.recurring.filter((r) => r.nextDate === dateStr);
      const dayTx = state.transactions.filter((tx) => tx.date === dateStr);

      const isSelected = dateStr === selectedDateStr;
      const borderCls = isSelected ? 'border-indigo-500 ring-2 ring-indigo-500/30' : 'border-slate-200 hover:border-slate-300';

      const dots = [];
      if (dayTasks.length) dots.push(`<span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold">${dayTasks.length}T</span>`);
      dayRec.forEach((r) => {
        const cls = r.type === 'income' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700';
        dots.push(`<span class="px-1.5 py-0.5 rounded ${cls} text-[10px] font-semibold">${r.type === 'income' ? 'Pay' : 'Bill'}</span>`);
      });
      if (dayTx.some((tx) => tx.type === 'expense')) {
        dots.push('<span class="w-2 h-2 rounded-full bg-rose-500 inline-block"></span>');
      }
      if (dayTx.some((tx) => tx.type === 'income')) {
        dots.push('<span class="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span>');
      }

      cells.push(`
        <button type="button" data-cal-date="${dateStr}" class="min-h-[68px] p-1.5 rounded-xl border ${borderCls} text-left flex flex-col justify-between transition bg-white">
          <span class="text-xs font-semibold ${isSelected ? 'text-indigo-600' : 'text-slate-700'}">${d}</span>
          <div class="flex flex-wrap items-center gap-1 mt-1">${dots.join('')}</div>
        </button>
      `);
    }

    grid.innerHTML = cells.join('');
    renderSelectedDayAgenda();
  }

  function renderSelectedDayAgenda() {
    document.getElementById('selectedDayTitle').textContent = selectedDateStr;
    const container = document.getElementById('selectedDayAgenda');

    const dayTasks = state.tasks.filter((t) => t.due === selectedDateStr);
    const dayRec = state.recurring.filter((r) => r.nextDate === selectedDateStr);
    const dayTx = state.transactions.filter((tx) => tx.date === selectedDateStr);

    if (!dayTasks.length && !dayRec.length && !dayTx.length) {
      container.innerHTML = '<p class="text-sm text-slate-400 py-6 text-center">Nothing scheduled or logged for this day.</p>';
      return;
    }

    const parts = [];
    dayTasks.forEach((t) => {
      parts.push(`
        <div class="p-3 rounded-xl border border-slate-200 bg-slate-50/60 flex items-center justify-between gap-2">
          <div class="min-w-0">
            <span class="text-[10px] font-semibold uppercase text-indigo-600">Task</span>
            <p class="text-sm font-medium text-slate-800 ${t.completed ? 'line-through text-slate-400' : ''}">${escapeHtml(t.title)}</p>
          </div>
          <span class="text-[11px] px-2 py-0.5 rounded-full border ${priorityBadge(t.priority)}">${escapeHtml(t.priority)}</span>
        </div>
      `);
    });

    dayRec.forEach((r) => {
      const isInc = r.type === 'income';
      parts.push(`
        <div class="p-3 rounded-xl border border-slate-200 bg-slate-50/60 flex items-center justify-between gap-2">
          <div class="min-w-0">
            <span class="text-[10px] font-semibold uppercase ${isInc ? 'text-emerald-600' : 'text-amber-600'}">${isInc ? 'Payday' : 'Recurring Bill'}</span>
            <p class="text-sm font-medium text-slate-800">${escapeHtml(r.title)}</p>
          </div>
          <span class="text-xs font-semibold ${isInc ? 'text-emerald-600' : 'text-rose-600'}">${isInc ? '+' : '-'}${formatMoney(r.amount)}</span>
        </div>
      `);
    });

    dayTx.forEach((tx) => {
      const isInc = tx.type === 'income';
      parts.push(`
        <div class="p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2">
          <div class="min-w-0">
            <span class="text-[10px] font-semibold uppercase text-slate-400">${escapeHtml(tx.category)}</span>
            <p class="text-sm font-medium text-slate-800">${escapeHtml(tx.desc)}</p>
          </div>
          <span class="text-xs font-semibold ${isInc ? 'text-emerald-600' : 'text-rose-600'}">${isInc ? '+' : '-'}${formatMoney(tx.amount)}</span>
        </div>
      `);
    });

    container.innerHTML = parts.join('');
  }

  function renderAll() {
    document.getElementById('currencySelect').value = state.currency || 'IDR';
    document.getElementById('themeSelect').value = state.theme || 'light';
    renderKPIs();
    renderOverviewTasks();
    renderOverviewTransactions();
    renderBudgetGrid('overviewBudgetGrid');
    renderFullTodos();
    renderAllocationPlanner();
    renderGoals();
    renderRecurring();
    populateTxCategoryFilter();
    renderBudgetGrid('financeBudgetGrid');
    renderTransactionsTable();
    if (state.activeView === 'finance') {
      renderCharts();
    } else if (state.activeView === 'calendar') {
      renderCalendar();
    }
    if (typeof lucide !== 'undefined') {
      lucide.createIcons();
    }
  }

  function openModal(id) {
    document.getElementById(id).classList.remove('hidden');
  }
  function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
  }

  // ==================== INTERACTIVE SPOTLIGHT TOUR ====================
  function positionTour() {
    if (!tourActive) return;
    const step = TOUR_STEPS[tourIndex];
    const target = document.querySelector(step.selector);
    const spotlight = document.getElementById('tourSpotlight');
    const popover = document.getElementById('tourPopover');

    if (!target) {
      spotlight.classList.add('hidden');
      return;
    }

    target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    const rect = target.getBoundingClientRect();
    const pad = 6;

    spotlight.style.top = (rect.top - pad) + 'px';
    spotlight.style.left = (rect.left - pad) + 'px';
    spotlight.style.width = (rect.width + pad * 2) + 'px';
    spotlight.style.height = (rect.height + pad * 2) + 'px';
    spotlight.classList.remove('hidden');

    popover.classList.remove('hidden');
    const popRect = popover.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let top = rect.bottom + 14;
    if (top + popRect.height > vh - 12) {
      top = Math.max(12, rect.top - popRect.height - 14);
    }
    let left = rect.left;
    if (left + popRect.width > vw - 12) {
      left = Math.max(12, vw - popRect.width - 12);
    }
    if (left < 12) left = 12;

    popover.style.top = top + 'px';
    popover.style.left = left + 'px';
  }

  function renderTourStep() {
    const step = TOUR_STEPS[tourIndex];
    if (state.activeView !== step.view) {
      switchView(step.view);
    }
    document.getElementById('tourStepBadge').textContent = `Step ${tourIndex + 1} of ${TOUR_STEPS.length}`;
    document.getElementById('tourTitle').textContent = step.title;
    document.getElementById('tourBody').textContent = step.body;

    const hintEl = document.getElementById('tourHint');
    if (step.hint) {
      hintEl.textContent = step.hint;
      hintEl.classList.remove('hidden');
    } else {
      hintEl.classList.add('hidden');
    }

    document.getElementById('tourPrevBtn').classList.toggle('hidden', tourIndex === 0);
    const nextBtn = document.getElementById('tourNextBtn');
    nextBtn.textContent = tourIndex === TOUR_STEPS.length - 1 ? 'Finish' : 'Next';

    requestAnimationFrame(positionTour);
  }

  function startTour(index) {
    tourActive = true;
    tourIndex = index || 0;
    renderTourStep();
  }

  async function stopTour(markCompleted) {
    tourActive = false;
    document.getElementById('tourSpotlight').classList.add('hidden');
    document.getElementById('tourPopover').classList.add('hidden');
    if (markCompleted && state.showTutorial) {
      state.showTutorial = false;
      await persistState();
    }
  }

  document.getElementById('openTutorialBtn').addEventListener('click', () => startTour(0));
  document.getElementById('tourSkipBtn').addEventListener('click', () => stopTour(true));
  document.getElementById('tourPrevBtn').addEventListener('click', () => {
    if (tourIndex > 0) {
      tourIndex -= 1;
      renderTourStep();
    }
  });
  document.getElementById('tourNextBtn').addEventListener('click', () => {
    if (tourIndex < TOUR_STEPS.length - 1) {
      tourIndex += 1;
      renderTourStep();
    } else {
      stopTour(true);
      showToast('Tour completed!');
    }
  });

  window.addEventListener('resize', positionTour);
  window.addEventListener('scroll', positionTour, true);

  function openTaskModal(taskId) {
    const editIdEl = document.getElementById('taskEditId');
    const titleEl = document.getElementById('taskTitle');
    const catEl = document.getElementById('taskCategory');
    const prioEl = document.getElementById('taskPriority');
    const dueEl = document.getElementById('taskDue');
    const notesEl = document.getElementById('taskNotes');
    const modalTitle = document.getElementById('taskModalTitle');

    if (taskId) {
      const t = state.tasks.find((item) => item.id === taskId);
      if (!t) return;
      modalTitle.textContent = 'Edit Task';
      editIdEl.value = t.id;
      titleEl.value = t.title;
      catEl.value = t.category;
      prioEl.value = t.priority;
      dueEl.value = t.due || '';
      document.getElementById('taskRepeat').value = t.repeat || 'none';
      notesEl.value = t.notes || '';
    } else {
      modalTitle.textContent = 'New Task';
      editIdEl.value = '';
      titleEl.value = '';
      catEl.value = 'Work';
      prioEl.value = 'Medium';
      dueEl.value = new Date().toISOString().slice(0, 10);
      document.getElementById('taskRepeat').value = 'none';
      notesEl.value = '';
    }
    openModal('taskModal');
  }

  function syncTxModalCategoryOptions(type, selectedCat) {
    const sel = document.getElementById('txCategory');
    const list = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    sel.innerHTML = list.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    if (selectedCat && list.includes(selectedCat)) {
      sel.value = selectedCat;
    }
    document.getElementById('txType').value = type;
    document.querySelectorAll('.tx-type-btn').forEach((b) => {
      const active = b.dataset.txType === type;
      b.className = active
        ? 'tx-type-btn py-2 rounded-lg text-sm font-medium bg-white shadow-sm ' + (type === 'income' ? 'text-emerald-600' : 'text-rose-600')
        : 'tx-type-btn py-2 rounded-lg text-sm font-medium text-slate-600';
    });
  }

  function openTxModal(txId) {
    const editIdEl = document.getElementById('txEditId');
    const descEl = document.getElementById('txDesc');
    const amtEl = document.getElementById('txAmount');
    const dateEl = document.getElementById('txDate');
    const modalTitle = document.getElementById('txModalTitle');

    if (txId) {
      const tx = state.transactions.find((item) => item.id === txId);
      if (!tx) return;
      modalTitle.textContent = 'Edit Transaction';
      editIdEl.value = tx.id;
      descEl.value = tx.desc;
      amtEl.value = tx.amount;
      dateEl.value = tx.date;
      syncTxModalCategoryOptions(tx.type, tx.category);
    } else {
      modalTitle.textContent = 'Add Transaction';
      editIdEl.value = '';
      descEl.value = '';
      amtEl.value = '';
      dateEl.value = new Date().toISOString().slice(0, 10);
      syncTxModalCategoryOptions('expense', 'Food & Dining');
    }
    openModal('txModal');
  }

  function syncRecurringCategoryOptions(type) {
    const sel = document.getElementById('recCategory');
    const list = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    sel.innerHTML = list.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  }

  function openBudgetModal() {
    const container = document.getElementById('budgetInputsContainer');
    container.innerHTML = EXPENSE_CATEGORIES.map((cat) => `
      <div class="flex items-center justify-between gap-3">
        <label class="text-sm font-medium text-slate-700">${escapeHtml(cat)}</label>
        <input type="number" step="any" min="0" data-budget-cat="${escapeHtml(cat)}" value="${Number(state.budgets[cat]) || 0}" class="w-40 rounded-xl border border-slate-200 px-3 py-1.5 text-sm text-right focus:outline-none focus:ring-2 focus:ring-indigo-500" />
      </div>
    `).join('');
    openModal('budgetModal');
  }

  function setAuthMode(mode) {
    const isReg = mode === 'register';
    document.getElementById('authMode').value = mode;
    document.getElementById('authNameField').classList.toggle('hidden', !isReg);
    document.getElementById('authName').required = isReg;
    document.getElementById('authSubmitBtn').textContent = isReg ? 'Create Account' : 'Sign In';
    document.getElementById('authError').classList.add('hidden');
    document.querySelectorAll('.auth-tab-btn').forEach((b) => {
      const active = b.dataset.authTab === mode;
      b.className = active
        ? 'auth-tab-btn py-2 rounded-lg text-sm font-medium bg-white text-slate-900 shadow-sm'
        : 'auth-tab-btn py-2 rounded-lg text-sm font-medium text-slate-600';
    });
  }

  document.querySelectorAll('.auth-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => setAuthMode(btn.dataset.authTab));
  });

  async function enterSession(user) {
    currentUser = user;
    const data = await window.FlowAPI.loadUserData(user.id);
    state = Object.assign(
      {
        currency: 'IDR',
        theme: 'light',
        showTutorial: false,
        monthlyIncomeTarget: 0,
        allocationRule: '50-30-20',
        activeView: 'overview',
        tasks: [],
        transactions: [],
        goals: [],
        recurring: [],
        budgets: {}
      },
      data
    );
    showAppShell();
  }

  document.getElementById('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const mode = document.getElementById('authMode').value;
    const name = document.getElementById('authName').value.trim();
    const email = document.getElementById('authEmail').value.trim();
    const password = document.getElementById('authPassword').value;
    const errEl = document.getElementById('authError');
    errEl.classList.add('hidden');

    try {
      const user = mode === 'register'
        ? await window.FlowAPI.register(name, email, password)
        : await window.FlowAPI.login(email, password);
      await enterSession(user);
      showToast('Welcome, ' + user.name);
    } catch (err) {
      errEl.textContent = err.message || 'Authentication failed.';
      errEl.classList.remove('hidden');
    }
  });

  document.getElementById('demoLoginBtn').addEventListener('click', async () => {
    try {
      const user = await window.FlowAPI.login('demo@flowledger.app', 'demo1234');
      await enterSession(user);
      showToast('Signed in to Demo Account');
    } catch (err) {
      showToast(err.message || 'Could not sign in');
    }
  });

  document.getElementById('logoutBtn').addEventListener('click', () => {
    window.FlowAPI.logout();
    currentUser = null;
    document.getElementById('authForm').reset();
    document.getElementById('authError').classList.add('hidden');
    setAuthMode('login');
    showAuthScreen();
    showToast('Signed out');
  });

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchView(btn.dataset.nav);
      if (tourActive && TOUR_STEPS[tourIndex].requireTargetClick && TOUR_STEPS[tourIndex].selector === `[data-nav="${btn.dataset.nav}"]`) {
        tourIndex += 1;
        renderTourStep();
      }
    });
  });
  document.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.goto));
  });
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });

  document.getElementById('themeSelect').addEventListener('change', async (e) => {
    state.theme = e.target.value;
    applyTheme(state.theme);
    await persistState();
    if (state.activeView === 'finance') renderCharts();
    showToast('Theme: ' + state.theme);
  });

  document.getElementById('currencySelect').addEventListener('change', async (e) => {
    state.currency = e.target.value;
    await persistState();
    renderAll();
    showToast('Currency updated to ' + state.currency);
  });

  document.getElementById('allocationIncomeInput').addEventListener('input', async (e) => {
    const val = parseFloat(e.target.value);
    state.monthlyIncomeTarget = isNaN(val) || val < 0 ? 0 : val;
    renderAllocationPlanner();
    renderKPIs();
    await persistState();
  });

  document.getElementById('allocationRuleSelect').addEventListener('change', async (e) => {
    state.allocationRule = e.target.value;
    renderAllocationPlanner();
    renderKPIs();
    await persistState();
  });

  document.getElementById('quickTaskForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('quickTaskInput');
    const title = input.value.trim();
    if (!title) return;
    state.tasks.unshift({
      id: 't_' + Date.now(),
      title,
      category: 'Personal',
      priority: 'Medium',
      due: new Date().toISOString().slice(0, 10),
      notes: '',
      completed: false
    });
    input.value = '';
    await persistState();
    renderAll();
    showToast('Task added');
  });

  document.getElementById('openNewTaskModalBtn').addEventListener('click', () => openTaskModal(null));
  document.getElementById('openNewTxModalBtn').addEventListener('click', () => openTxModal(null));
  document.getElementById('overviewAddTxBtn').addEventListener('click', () => openTxModal(null));
  document.getElementById('openBudgetModalBtn').addEventListener('click', openBudgetModal);
  document.getElementById('openDataModalBtn').addEventListener('click', () => openModal('dataModal'));

  document.getElementById('openNewGoalModalBtn').addEventListener('click', () => {
    document.getElementById('goalForm').reset();
    document.getElementById('goalSaved').value = '0';
    openModal('goalModal');
  });

  document.getElementById('openNewRecurringModalBtn').addEventListener('click', () => {
    document.getElementById('recurringForm').reset();
    document.getElementById('recNextDate').value = new Date().toISOString().slice(0, 10);
    syncRecurringCategoryOptions('expense');
    openModal('recurringModal');
  });

  document.getElementById('recType').addEventListener('change', (e) => {
    syncRecurringCategoryOptions(e.target.value);
  });

  document.getElementById('clearCompletedBtn').addEventListener('click', async () => {
    const before = state.tasks.length;
    state.tasks = state.tasks.filter((t) => !t.completed);
    await persistState();
    renderAll();
    const removed = before - state.tasks.length;
    showToast(removed ? `Cleared ${removed} completed task(s)` : 'No completed tasks to clear');
  });

  document.querySelectorAll('.tx-type-btn').forEach((btn) => {
    btn.addEventListener('click', () => syncTxModalCategoryOptions(btn.dataset.txType, null));
  });

  document.getElementById('taskForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = document.getElementById('taskEditId').value;
    const payload = {
      title: document.getElementById('taskTitle').value.trim(),
      category: document.getElementById('taskCategory').value,
      priority: document.getElementById('taskPriority').value,
      due: document.getElementById('taskDue').value,
      repeat: document.getElementById('taskRepeat').value,
      notes: document.getElementById('taskNotes').value.trim()
    };
    if (!payload.title) return;
    if (editId) {
      const idx = state.tasks.findIndex((t) => t.id === editId);
      if (idx !== -1) state.tasks[idx] = Object.assign({}, state.tasks[idx], payload);
      showToast('Task updated');
    } else {
      state.tasks.unshift(Object.assign({ id: 't_' + Date.now(), completed: false }, payload));
      showToast('Task created');
    }
    await persistState();
    closeModal('taskModal');
    renderAll();
  });

  document.getElementById('txForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = document.getElementById('txEditId').value;
    const amount = parseFloat(document.getElementById('txAmount').value);
    if (isNaN(amount) || amount <= 0) return;
    const payload = {
      type: document.getElementById('txType').value,
      desc: document.getElementById('txDesc').value.trim(),
      amount,
      date: document.getElementById('txDate').value,
      category: document.getElementById('txCategory').value
    };
    if (!payload.desc) return;
    if (editId) {
      const idx = state.transactions.findIndex((tx) => tx.id === editId);
      if (idx !== -1) state.transactions[idx] = Object.assign({}, state.transactions[idx], payload);
      showToast('Transaction updated');
    } else {
      state.transactions.unshift(Object.assign({ id: 'tx_' + Date.now() }, payload));
      showToast('Transaction logged');
    }
    await persistState();
    closeModal('txModal');
    renderAll();
  });

  document.getElementById('goalForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = document.getElementById('goalTitle').value.trim();
    const target = parseFloat(document.getElementById('goalTarget').value);
    const saved = parseFloat(document.getElementById('goalSaved').value) || 0;
    const deadline = document.getElementById('goalDeadline').value;
    if (!title || isNaN(target) || target <= 0) return;
    state.goals.push({ id: 'g_' + Date.now(), title, target, saved, deadline });
    await persistState();
    closeModal('goalModal');
    renderAll();
    showToast('Savings goal added');
  });

  document.getElementById('depositForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const gid = document.getElementById('depositGoalId').value;
    const amt = parseFloat(document.getElementById('depositAmount').value);
    if (!gid || isNaN(amt) || amt <= 0) return;
    const g = state.goals.find((item) => item.id === gid);
    if (g) {
      g.saved = (Number(g.saved) || 0) + amt;
      await persistState();
      closeModal('depositModal');
      renderAll();
      showToast('Deposit added to ' + g.title);
    }
  });

  document.getElementById('recurringForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = document.getElementById('recTitle').value.trim();
    const amount = parseFloat(document.getElementById('recAmount').value);
    const type = document.getElementById('recType').value;
    const frequency = document.getElementById('recFrequency').value;
    const nextDate = document.getElementById('recNextDate').value;
    const category = document.getElementById('recCategory').value;
    if (!title || isNaN(amount) || amount <= 0 || !nextDate) return;
    state.recurring.push({ id: 'r_' + Date.now(), type, title, amount, category, frequency, nextDate });
    await persistState();
    closeModal('recurringModal');
    renderAll();
    showToast('Recurring item saved');
  });

  document.getElementById('budgetForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    document.querySelectorAll('[data-budget-cat]').forEach((inp) => {
      const cat = inp.dataset.budgetCat;
      const val = parseFloat(inp.value);
      state.budgets[cat] = isNaN(val) || val < 0 ? 0 : val;
    });
    await persistState();
    closeModal('budgetModal');
    renderAll();
    showToast('Budgets updated');
  });

  function advanceDateStr(dateStr, freq) {
    const d = new Date(dateStr + 'T00:00:00');
    if (isNaN(d.getTime())) return dateStr;
    if (freq === 'weekly') d.setDate(d.getDate() + 7);
    else d.setMonth(d.getMonth() + 1);
    return d.toISOString().slice(0, 10);
  }

  document.addEventListener('click', async (e) => {
    const calBtn = e.target.closest('[data-cal-date]');
    if (calBtn) {
      selectedDateStr = calBtn.dataset.calDate;
      renderCalendar();
      return;
    }

    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;

    if (action === 'toggle-task') {
      const t = state.tasks.find((item) => item.id === id);
      if (t) {
        if (!t.completed && t.repeat && t.repeat !== 'none') {
          const baseDate = t.due || new Date().toISOString().slice(0, 10);
          const d = new Date(baseDate + 'T00:00:00');
          if (!isNaN(d.getTime())) {
            if (t.repeat === 'daily') d.setDate(d.getDate() + 1);
            else if (t.repeat === 'weekly') d.setDate(d.getDate() + 7);
            else if (t.repeat === 'monthly') d.setMonth(d.getMonth() + 1);
            t.due = d.toISOString().slice(0, 10);
          }
          t.completed = false;
          await persistState();
          renderAll();
          showToast('Completed! Next due: ' + t.due);
          return;
        }
        t.completed = !t.completed;
        await persistState();
        renderAll();
      }
    } else if (action === 'edit-task') {
      openTaskModal(id);
    } else if (action === 'delete-task') {
      state.tasks = state.tasks.filter((item) => item.id !== id);
      await persistState();
      renderAll();
      showToast('Task deleted');
    } else if (action === 'edit-tx') {
      openTxModal(id);
    } else if (action === 'delete-tx') {
      state.transactions = state.transactions.filter((item) => item.id !== id);
      await persistState();
      renderAll();
      showToast('Transaction deleted');
    } else if (action === 'deposit-goal') {
      const g = state.goals.find((item) => item.id === id);
      if (g) {
        document.getElementById('depositModalTitle').textContent = 'Deposit to ' + g.title;
        document.getElementById('depositGoalId').value = g.id;
        document.getElementById('depositAmount').value = '';
        openModal('depositModal');
      }
    } else if (action === 'delete-goal') {
      state.goals = state.goals.filter((item) => item.id !== id);
      await persistState();
      renderAll();
      showToast('Goal removed');
    } else if (action === 'log-recurring') {
      const r = state.recurring.find((item) => item.id === id);
      if (r) {
        state.transactions.unshift({
          id: 'tx_' + Date.now(),
          type: r.type,
          desc: r.title,
          amount: r.amount,
          category: r.category,
          date: r.nextDate
        });
        r.nextDate = advanceDateStr(r.nextDate, r.frequency);
        await persistState();
        renderAll();
        showToast('Logged & advanced next due date');
      }
    } else if (action === 'delete-recurring') {
      state.recurring = state.recurring.filter((item) => item.id !== id);
      await persistState();
      renderAll();
      showToast('Recurring item removed');
    }
  });

  document.getElementById('calPrevBtn').addEventListener('click', () => {
    calMonth -= 1;
    if (calMonth < 0) {
      calMonth = 11;
      calYear -= 1;
    }
    renderCalendar();
  });
  document.getElementById('calNextBtn').addEventListener('click', () => {
    calMonth += 1;
    if (calMonth > 11) {
      calMonth = 0;
      calYear += 1;
    }
    renderCalendar();
  });
  document.getElementById('calTodayBtn').addEventListener('click', () => {
    const t = new Date();
    calYear = t.getFullYear();
    calMonth = t.getMonth();
    selectedDateStr = t.toISOString().slice(0, 10);
    renderCalendar();
  });

  ['todoSearch', 'todoStatusFilter', 'todoPriorityFilter', 'todoCategoryFilter'].forEach((id) => {
    document.getElementById(id).addEventListener('input', renderFullTodos);
    document.getElementById(id).addEventListener('change', renderFullTodos);
  });
  ['txSearch', 'txTypeFilter', 'txCategoryFilter'].forEach((id) => {
    document.getElementById(id).addEventListener('input', renderTransactionsTable);
    document.getElementById(id).addEventListener('change', renderTransactionsTable);
  });

  document.getElementById('exportJsonBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'flowledger-backup.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Backup downloaded');
  });

  document.getElementById('importJsonInput').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed.tasks)) state.tasks = parsed.tasks;
      if (Array.isArray(parsed.transactions)) state.transactions = parsed.transactions;
      if (Array.isArray(parsed.goals)) state.goals = parsed.goals;
      if (Array.isArray(parsed.recurring)) state.recurring = parsed.recurring;
      if (parsed.budgets && typeof parsed.budgets === 'object') state.budgets = parsed.budgets;
      if (parsed.currency) state.currency = parsed.currency;
      if (typeof parsed.monthlyIncomeTarget === 'number') state.monthlyIncomeTarget = parsed.monthlyIncomeTarget;
      if (parsed.allocationRule) state.allocationRule = parsed.allocationRule;
      if (parsed.theme) {
        state.theme = parsed.theme;
        applyTheme(state.theme);
      }
      await persistState();
      closeModal('dataModal');
      renderAll();
      showToast('Backup imported');
    } catch (err) {
      showToast('Invalid JSON backup file');
    } finally {
      e.target.value = '';
    }
  });

  document.getElementById('resetSampleBtn').addEventListener('click', async () => {
    const sample = window.FlowAPI.getSampleData();
    state.currency = sample.currency;
    state.monthlyIncomeTarget = sample.monthlyIncomeTarget;
    state.allocationRule = sample.allocationRule;
    state.tasks = sample.tasks;
    state.transactions = sample.transactions;
    state.goals = sample.goals;
    state.recurring = sample.recurring;
    state.budgets = sample.budgets;
    await persistState();
    closeModal('dataModal');
    renderAll();
    showToast('Sample data loaded');
  });

  document.getElementById('clearAllDataBtn').addEventListener('click', async () => {
    state.tasks = [];
    state.transactions = [];
    state.goals = [];
    state.recurring = [];
    state.monthlyIncomeTarget = 0;
    await persistState();
    closeModal('dataModal');
    renderAll();
    showToast('All data cleared');
  });

  // ==================== BULK IMPORT & GOOGLE CALENDAR (.ICS) ====================
  function setImportTab(tab) {
    document.querySelectorAll('.import-tab-btn').forEach((b) => {
      const active = b.dataset.importTab === tab;
      b.className = active
        ? 'import-tab-btn py-2 rounded-lg bg-white text-slate-900 shadow-sm'
        : 'import-tab-btn py-2 rounded-lg text-slate-600';
    });
    document.getElementById('importPanelIcs').classList.toggle('hidden', tab !== 'ics');
    document.getElementById('importPanelTasks').classList.toggle('hidden', tab !== 'tasks');
    document.getElementById('importPanelTx').classList.toggle('hidden', tab !== 'tx');
  }

  document.querySelectorAll('.import-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => setImportTab(btn.dataset.importTab));
  });

  document.getElementById('openBulkImportBtn').addEventListener('click', () => {
    closeModal('dataModal');
    setImportTab('ics');
    openModal('importModal');
  });

  document.getElementById('openImportFromCalBtn').addEventListener('click', () => {
    setImportTab('ics');
    openModal('importModal');
  });

  function parseIcsDate(val) {
    const clean = String(val || '').replace(/[^0-9]/g, '');
    if (clean.length >= 8) {
      return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;
    }
    return new Date().toISOString().slice(0, 10);
  }

  document.getElementById('importIcsInput').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const raw = await file.text();
      const unfolded = raw.replace(/\r?\n[ \t]/g, '');
      const blocks = unfolded.split('BEGIN:VEVENT').slice(1);
      let added = 0;
      blocks.forEach((blk, idx) => {
        const endIdx = blk.indexOf('END:VEVENT');
        const body = endIdx !== -1 ? blk.slice(0, endIdx) : blk;
        const sumMatch = body.match(/^SUMMARY[^:]*:(.*)$/m);
        const dtMatch = body.match(/^DTSTART[^:]*:(.*)$/m);
        const descMatch = body.match(/^DESCRIPTION[^:]*:(.*)$/m);
        const title = sumMatch ? sumMatch[1].trim().replace(/\\n/g, ' ') : '';
        if (!title) return;
        const due = dtMatch ? parseIcsDate(dtMatch[1]) : new Date().toISOString().slice(0, 10);
        const notes = descMatch ? descMatch[1].trim().replace(/\\n/g, ' ').slice(0, 200) : '';
        state.tasks.unshift({
          id: 't_ics_' + Date.now() + '_' + idx,
          title,
          category: 'Personal',
          priority: 'Medium',
          due,
          repeat: 'none',
          notes,
          completed: false
        });
        added += 1;
      });
      if (added > 0) {
        await persistState();
        closeModal('importModal');
        renderAll();
        showToast(`Imported ${added} event(s) from Google Calendar`);
      } else {
        showToast('No calendar events found in .ics file');
      }
    } catch (err) {
      showToast('Could not parse .ics file');
    } finally {
      e.target.value = '';
    }
  });

  function splitCsvLine(line) {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  async function importBulkTasksFromText(text) {
    const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let added = 0;
    lines.forEach((line, idx) => {
      if (idx === 0 && /^title\b/i.test(line)) return;
      const cols = splitCsvLine(line);
      const title = cols[0];
      if (!title) return;
      const category = ['Work', 'Personal', 'Finance', 'Health'].includes(cols[1]) ? cols[1] : 'Personal';
      const priority = ['High', 'Medium', 'Low'].includes(cols[2]) ? cols[2] : 'Medium';
      const due = cols[3] && /^\d{4}-\d{2}-\d{2}$/.test(cols[3]) ? cols[3] : new Date().toISOString().slice(0, 10);
      const repeat = ['daily', 'weekly', 'monthly'].includes((cols[4] || '').toLowerCase()) ? cols[4].toLowerCase() : 'none';
      state.tasks.unshift({
        id: 't_bulk_' + Date.now() + '_' + idx,
        title,
        category,
        priority,
        due,
        repeat,
        notes: '',
        completed: false
      });
      added += 1;
    });
    if (added > 0) {
      await persistState();
      closeModal('importModal');
      renderAll();
      showToast(`Imported ${added} task(s)`);
    } else {
      showToast('No valid tasks found to import');
    }
  }

  async function importBulkTxFromText(text) {
    const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let added = 0;
    lines.forEach((line, idx) => {
      if (idx === 0 && /^date\b/i.test(line)) return;
      const cols = splitCsvLine(line);
      if (cols.length < 3) return;
      const date = /^\d{4}-\d{2}-\d{2}$/.test(cols[0]) ? cols[0] : new Date().toISOString().slice(0, 10);
      const desc = cols[1] || 'Imported transaction';
      const rawAmt = parseFloat(String(cols[2] || '').replace(/[^0-9.-]/g, ''));
      if (isNaN(rawAmt) || rawAmt === 0) return;
      const explicitType = (cols[3] || '').toLowerCase();
      const type = explicitType === 'income' || explicitType === 'expense'
        ? explicitType
        : (rawAmt < 0 ? 'expense' : 'income');
      const amount = Math.abs(rawAmt);
      const category = cols[4] || (type === 'income' ? 'Other' : 'Other');
      state.transactions.unshift({
        id: 'tx_bulk_' + Date.now() + '_' + idx,
        type,
        desc,
        amount,
        category,
        date
      });
      added += 1;
    });
    if (added > 0) {
      await persistState();
      closeModal('importModal');
      renderAll();
      showToast(`Imported ${added} transaction(s)`);
    } else {
      showToast('No valid transactions found to import');
    }
  }

  document.getElementById('runBulkTasksBtn').addEventListener('click', () => {
    importBulkTasksFromText(document.getElementById('bulkTasksText').value);
  });
  document.getElementById('importTasksCsvInput').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    document.getElementById('bulkTasksText').value = await file.text();
    e.target.value = '';
  });

  document.getElementById('runBulkTxBtn').addEventListener('click', () => {
    importBulkTxFromText(document.getElementById('bulkTxText').value);
  });
  document.getElementById('importTxCsvInput').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    document.getElementById('bulkTxText').value = await file.text();
    e.target.value = '';
  });

  // ==================== PWA INSTALL & SERVICE WORKER ====================
  let deferredInstallPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const btn = document.getElementById('installAppBtn');
    if (btn) btn.classList.remove('hidden');
  });

  const installBtn = document.getElementById('installAppBtn');
  if (installBtn) {
    installBtn.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      installBtn.classList.add('hidden');
    });
  }

  if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost')) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  let googleClientId = null;
  let googleFlowMode = 'auth'; // 'auth' | 'link'

  function renderAccountModal() {
    if (!currentUser) return;
    document.getElementById('accountModalEmail').textContent = currentUser.email || currentUser.name;
    const statusText = document.getElementById('googleLinkStatusText');
    const badge = document.getElementById('googleLinkBadge');
    const linkWrap = document.getElementById('googleLinkBtnWrap');
    const unavail = document.getElementById('googleLinkUnavailable');

    if (currentUser.googleLinked) {
      statusText.textContent = 'Linked to ' + (currentUser.googleEmail || currentUser.email);
      badge.classList.remove('hidden');
      linkWrap.classList.add('hidden');
      unavail.classList.add('hidden');
    } else {
      statusText.textContent = 'Link Google to sign in with one click (same account, no duplicates).';
      badge.classList.add('hidden');
      if (googleClientId && window.google && window.google.accounts && window.google.accounts.id) {
        linkWrap.classList.remove('hidden');
        unavail.classList.add('hidden');
        linkWrap.innerHTML = '';
        googleFlowMode = 'link';
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: handleGoogleCredential
        });
        window.google.accounts.id.renderButton(linkWrap, {
          theme: 'outline',
          size: 'medium',
          text: 'continue_with',
          shape: 'pill'
        });
      } else {
        linkWrap.classList.add('hidden');
        unavail.classList.remove('hidden');
      }
    }

    const pwText = document.getElementById('passwordStatusText');
    const pwForm = document.getElementById('setPasswordForm');
    if (currentUser.hasPassword === false) {
      pwText.textContent = 'No password set yet (Google-only login). Add one below if you also want email login.';
      pwForm.classList.remove('hidden');
    } else {
      pwText.textContent = 'Password login is active for ' + (currentUser.email || 'this account') + '.';
      pwForm.classList.add('hidden');
    }
  }

  async function handleGoogleCredential(response) {
    const errEl = document.getElementById('authError');
    if (errEl) errEl.classList.add('hidden');
    try {
      if (googleFlowMode === 'link' && currentUser) {
        const updatedUser = await window.FlowAPI.linkGoogle(response.credential);
        currentUser = updatedUser;
        renderAccountModal();
        showToast('Google account linked!');
        return;
      }
      const res = await window.FlowAPI.loginWithGoogle(response.credential);
      await enterSession(res.user);
      if (res.linked) {
        showToast('Google linked to your existing FlowLedger account!');
      } else {
        showToast('Welcome, ' + res.user.name);
      }
    } catch (err) {
      if (googleFlowMode === 'auth' && errEl) {
        errEl.textContent = err.message || 'Google Sign-In failed.';
        errEl.classList.remove('hidden');
      } else {
        showToast(err.message || 'Could not link Google account');
      }
    }
  }

  function initGoogleAuthButton() {
    if (!googleClientId || !window.google || !window.google.accounts || !window.google.accounts.id) {
      return;
    }
    const section = document.getElementById('googleAuthSection');
    const wrap = document.getElementById('googleSignInBtnWrap');
    if (!section || !wrap) return;
    section.classList.remove('hidden');
    wrap.innerHTML = '';
    googleFlowMode = 'auth';
    window.google.accounts.id.initialize({
      client_id: googleClientId,
      callback: handleGoogleCredential
    });
    window.google.accounts.id.renderButton(wrap, {
      theme: 'outline',
      size: 'large',
      width: 340,
      text: 'continue_with',
      shape: 'pill'
    });
  }

  const openAccBtn = document.getElementById('openAccountModalBtn');
  if (openAccBtn) {
    openAccBtn.addEventListener('click', () => {
      renderAccountModal();
      openModal('accountModal');
    });
  }

  const setPwForm = document.getElementById('setPasswordForm');
  if (setPwForm) {
    setPwForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pw = document.getElementById('newAccountPassword').value;
      try {
        const updatedUser = await window.FlowAPI.setPassword(pw);
        currentUser = updatedUser;
        document.getElementById('newAccountPassword').value = '';
        renderAccountModal();
        showToast('Password added to your account');
      } catch (err) {
        showToast(err.message || 'Could not set password');
      }
    });
  }

  (async function init() {
    setAuthMode('login');
    const cfg = await window.FlowAPI.getAuthConfig();
    googleClientId = cfg && cfg.googleClientId ? cfg.googleClientId : null;
    if (googleClientId) {
      if (window.google && window.google.accounts && window.google.accounts.id) {
        initGoogleAuthButton();
      } else {
        window.addEventListener('load', initGoogleAuthButton, { once: true });
      }
    }
    const user = await window.FlowAPI.getSession();
    if (user) {
      await enterSession(user);
    } else {
      showAuthScreen();
    }
  })();
})();
