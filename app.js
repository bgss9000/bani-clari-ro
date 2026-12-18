(function () {
  "use strict";

  const CFG = window.BANI_CLARI_CONFIG || {};
  const FIN = window.BaniClariFinance;
  const STORAGE_KEY = "bani_clari_ro_state_v1";

  const RO_MONTHS = [
    "Ianuarie", "Februarie", "Martie", "Aprilie", "Mai", "Iunie",
    "Iulie", "August", "Septembrie", "Octombrie", "Noiembrie", "Decembrie",
  ];

  function currentMonthKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }

  function shiftMonthKey(key, delta) {
    const [y, m] = key.split("-").map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }

  function formatMonthKeyRo(key) {
    const [y, m] = key.split("-").map(Number);
    return `${RO_MONTHS[(m - 1) % 12]} ${y}`;
  }

  function defaultState() {
    const mk = currentMonthKey();
    return {
      pro: { active: false, licenseKey: "", email: "", verifiedAt: null },
      loan: {
        principal: 250000,
        annualRatePct: 6.5,
        years: 25,
        extraMonthly: 500,
        extraLumpSum: 0,
        lumpSumMonth: 1,
        strategy: "reduce_term",
      },
      savedLoans: [],
      budget: {
        selectedMonth: mk,
        income: 6500,
        split: { nevoi: 50, dorinte: 30, economii: 20 },
        expensesByMonth: {
          [mk]: [
            { id: "seed-1", amount: 1850, category: "Chirie / Rată", bucket: "nevoi", note: "Rată apartament", createdAt: Date.now() - 86400000 },
            { id: "seed-2", amount: 640, category: "Supermarket", bucket: "nevoi", note: "Cumpărături săptămânale", createdAt: Date.now() - 43200000 },
            { id: "seed-3", amount: 500, category: "Plată anticipată credit", bucket: "economii", note: "Scădere perioadă", createdAt: Date.now() - 10000000 },
          ],
        },
      },
      goals: [
        { id: "goal-seed-1", name: "Fond de urgență (3 salarii)", target: 19500, current: 4200 },
      ],
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      const base = defaultState();
      return {
        ...base,
        ...parsed,
        pro: { ...base.pro, ...(parsed.pro || {}) },
        loan: { ...base.loan, ...(parsed.loan || {}) },
        budget: {
          ...base.budget,
          ...(parsed.budget || {}),
          split: { ...base.budget.split, ...((parsed.budget && parsed.budget.split) || {}) },
          expensesByMonth: (parsed.budget && parsed.budget.expensesByMonth) || base.budget.expensesByMonth,
        },
        savedLoans: Array.isArray(parsed.savedLoans) ? parsed.savedLoans : [],
        goals: Array.isArray(parsed.goals) ? parsed.goals : base.goals,
      };
    } catch (_) {
      return defaultState();
    }
  }

  let state = loadState();
  let lastSim = null;
  let deferredPrompt = null;
  let toastTimer = null;

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      // Storage full or unavailable
    }
  }

  function isPro() {
    return Boolean(state.pro && state.pro.active);
  }

  function $(id) {
    return document.getElementById(id);
  }

  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("is-visible"), 2600);
  }

  function switchTab(panelId) {
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("is-active", p.id === panelId));
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("is-active", b.dataset.tab === panelId));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ==================== TAB 1: LOAN SIMULATOR ==================== */
  function renderLoanChart(sim) {
    const svg = $("loanBalanceChart");
    const W = 360;
    const H = 150;
    const padL = 8;
    const padR = 8;
    const padT = 14;
    const padB = 22;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const maxYears = Math.max(1, sim.baseYearlyBalances.length - 1);
    const maxVal = Math.max(1, sim.principal);

    const toPoints = (arr) =>
      arr
        .map((val, idx) => {
          const x = padL + (idx / maxYears) * plotW;
          const y = padT + (1 - Math.max(0, val) / maxVal) * plotH;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(" ");

    const basePts = toPoints(sim.baseYearlyBalances);
    const newPts = toPoints(sim.yearlyBalances);

    const lastNewIdx = sim.yearlyBalances.length - 1;
    const lastNewX = padL + (lastNewIdx / maxYears) * plotW;
    const baseYBottom = padT + plotH;
    const newArea = `${padL},${baseYBottom} ${newPts} ${lastNewX.toFixed(1)},${baseYBottom}`;

    const midYear = Math.round(maxYears / 2);

    svg.innerHTML = `
      <line x1="${padL}" y1="${baseYBottom}" x2="${W - padR}" y2="${baseYBottom}" stroke="#e5e7eb" stroke-width="1"/>
      <line x1="${padL}" y1="${padT + plotH / 2}" x2="${W - padR}" y2="${padT + plotH / 2}" stroke="#f1f0eb" stroke-width="1" stroke-dasharray="4 4"/>
      <polygon points="${newArea}" fill="rgba(5, 150, 105, 0.13)"/>
      <polyline points="${basePts}" fill="none" stroke="#9ca3af" stroke-width="2.2" stroke-dasharray="5 4" stroke-linecap="round"/>
      <polyline points="${newPts}" fill="none" stroke="#059669" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="${lastNewX.toFixed(1)}" cy="${baseYBottom}" r="4.5" fill="#059669" stroke="#ffffff" stroke-width="2"/>
      <text x="${padL}" y="${H - 4}" fill="#6b7280" font-size="10.5" font-weight="700">Azi</text>
      <text x="${(padL + plotW / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle" fill="#6b7280" font-size="10.5" font-weight="700">Anul ${midYear}</text>
      <text x="${W - padR}" y="${H - 4}" text-anchor="end" fill="#6b7280" font-size="10.5" font-weight="700">Anul ${maxYears}</text>
    `;
  }

  function renderLoanUI() {
    const pro = isPro();
    const sim = FIN.simulateLoan({
      principal: state.loan.principal,
      annualRatePct: state.loan.annualRatePct,
      years: state.loan.years,
      extraMonthly: state.loan.extraMonthly,
      extraLumpSum: pro ? state.loan.extraLumpSum : 0,
      lumpSumMonth: pro ? state.loan.lumpSumMonth : 1,
      strategy: state.loan.strategy,
    });
    lastSim = sim;

    $("heroSavedInterest").textContent = Math.round(sim.interestSaved).toLocaleString("ro-RO");
    if (sim.strategy === "reduce_term") {
      $("heroSavedTime").textContent =
        sim.monthsSaved > 0
          ? `Scapi cu ${FIN.formatDurationRo(sim.monthsSaved)} mai devreme`
          : "Adaugă o plată anticipată ca să vezi economiile";
    } else {
      const diffRate = Math.max(0, sim.baseMonthlyPayment - sim.finalMonthlyPayment);
      $("heroSavedTime").textContent =
        diffRate > 1
          ? `Rata scade treptat cu până la ${FIN.formatLei(diffRate)}/lună`
          : "Adaugă o plată anticipată pentru scăderea ratei";
    }

    $("heroMonthlyPayment").textContent = FIN.formatLei(sim.baseMonthlyPayment);
    $("heroNewDuration").textContent = FIN.formatDurationRo(sim.newMonths);

    const endDate = new Date();
    endDate.setMonth(endDate.getMonth() + sim.newMonths);
    $("payoffDateLabel").textContent = `Achitat: ${RO_MONTHS[endDate.getMonth()].slice(0, 3)} ${endDate.getFullYear()}`;

    $("barBaseInterestVal").textContent = FIN.formatLei(sim.baseTotalInterest);
    $("barNewInterestVal").textContent = FIN.formatLei(sim.newTotalInterest);
    const ratio = sim.baseTotalInterest > 0 ? Math.max(4, (sim.newTotalInterest / sim.baseTotalInterest) * 100) : 0;
    $("barNewInterest").style.width = `${Math.min(100, ratio).toFixed(1)}%`;

    $("ratioBaseTotal").textContent = `${FIN.formatLei(sim.baseTotalPaid)} (${sim.baseRepayRatio.toFixed(2).replace(".", ",")}×)`;
    $("ratioNewTotal").textContent = `${FIN.formatLei(sim.newTotalPaid)} (${sim.newRepayRatio.toFixed(2).replace(".", ",")}×)`;

    $("stratReduceTerm").classList.toggle("is-active", state.loan.strategy === "reduce_term");
    $("stratReducePayment").classList.toggle("is-active", state.loan.strategy === "reduce_payment");

    renderLoanChart(sim);

    // Schedule table (first 6 months free, full scrollable up to 360 months in Pro)
    const tbody = $("scheduleBody");
    const limit = pro ? sim.schedule.length : Math.min(6, sim.schedule.length);
    const rowsHtml = [];
    for (let i = 0; i < limit; i++) {
      const row = sim.schedule[i];
      rowsHtml.push(`
        <tr>
          <td>#${row.month}</td>
          <td>${Math.round(row.payment).toLocaleString("ro-RO")}</td>
          <td style="color: var(--danger);">${Math.round(row.interest).toLocaleString("ro-RO")}</td>
          <td style="color: var(--positive);">${row.extra > 0 ? "+" + Math.round(row.extra).toLocaleString("ro-RO") : "—"}</td>
          <td>${Math.round(row.balance).toLocaleString("ro-RO")}</td>
        </tr>
      `);
    }
    tbody.innerHTML = rowsHtml.join("");

    // Pro gates inside Credit tab
    $("lumpSumLocked").classList.toggle("hidden", pro);
    $("lumpSumUnlocked").classList.toggle("hidden", !pro);
    $("lumpSumBadge").textContent = pro ? "ACTIV" : "PRO";
    $("lumpSumBadge").classList.toggle("pro-tag--unlocked", pro);
    $("scheduleProBanner").classList.toggle("hidden", pro || sim.schedule.length <= 6);

    renderSavedLoans();
  }

  function syncLoanInputsFromState() {
    $("inputPrincipal").value = state.loan.principal;
    $("sliderPrincipal").value = Math.min(1000000, Math.max(10000, state.loan.principal));
    $("inputRate").value = state.loan.annualRatePct;
    $("sliderRate").value = Math.min(18, Math.max(2, state.loan.annualRatePct));
    $("inputYears").value = state.loan.years;
    $("sliderYears").value = Math.min(35, Math.max(1, state.loan.years));
    $("inputExtraMonthly").value = state.loan.extraMonthly;
    $("sliderExtraMonthly").value = Math.min(5000, Math.max(0, state.loan.extraMonthly));
    $("inputLumpSum").value = state.loan.extraLumpSum || 0;
    $("sliderLumpSum").value = Math.min(100000, Math.max(0, state.loan.extraLumpSum || 0));
    $("inputLumpMonth").value = state.loan.lumpSumMonth || 1;
  }

  function renderSavedLoans() {
    const list = $("savedLoansList");
    $("savedLoansCount").textContent = `${state.savedLoans.length} salvate`;
    if (state.savedLoans.length === 0) {
      list.innerHTML = `<div class="empty-state">Nu ai salvat încă niciun credit. Apasă „Salvează creditul” sus pentru a-l păstra.</div>`;
      return;
    }
    list.innerHTML = state.savedLoans
      .map(
        (item) => `
        <div class="saved-item">
          <div style="min-width:0;">
            <div class="saved-item-title">${escapeHtml(item.name)}</div>
            <div class="saved-item-meta num">${FIN.formatLei(item.principal)} • ${item.annualRatePct}% • ${item.years} ani • +${FIN.formatLei(item.extraMonthly)}/lună</div>
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0;">
            <button class="btn btn--secondary btn--sm" type="button" data-load-loan="${item.id}">Încarcă</button>
            <button class="icon-del" type="button" data-del-loan="${item.id}" aria-label="Șterge credit">×</button>
          </div>
        </div>`
      )
      .join("");
  }

  /* ==================== TAB 2: BUDGET ==================== */
  function renderBudgetUI() {
    const pro = isPro();
    const mk = state.budget.selectedMonth;
    $("currentMonthLabel").textContent = formatMonthKeyRo(mk);
    $("inputIncome").value = state.budget.income;

    const expenses = state.budget.expensesByMonth[mk] || [];
    const summary = FIN.summarizeBudget(state.budget.income, expenses, state.budget.split);

    $("sumSpent").textContent = FIN.formatLei(summary.totalSpent);
    const remEl = $("sumRemaining");
    remEl.textContent = FIN.formatLei(summary.remaining);
    remEl.classList.toggle("sum-tile-v--pos", summary.remaining >= 0);
    remEl.classList.toggle("sum-tile-v--neg", summary.remaining < 0);
    $("sumSavingsRate").textContent = `${Math.round(summary.savingsRate)}%`;

    $("lblPctNevoi").textContent = summary.pct.nevoi;
    $("lblPctDorinte").textContent = summary.pct.dorinte;
    $("lblPctEconomii").textContent = summary.pct.economii;

    const setBucket = (key, barId, valId) => {
      const s = summary.spent[key];
      const t = summary.targets[key];
      $(valId).textContent = `${Math.round(s).toLocaleString("ro-RO")} / ${Math.round(t).toLocaleString("ro-RO")} lei`;
      const pct = t > 0 ? Math.min(100, (s / t) * 100) : s > 0 ? 100 : 0;
      const bar = $(barId);
      bar.style.width = `${pct.toFixed(1)}%`;
      if (key !== "economii" && s > t && t > 0) {
        bar.style.background = "var(--danger)";
      } else {
        bar.style.background = "";
      }
    };

    setBucket("nevoi", "barBucketNevoi", "valBucketNevoi");
    setBucket("dorinte", "barBucketDorinte", "valBucketDorinte");
    setBucket("economii", "barBucketEconomii", "valBucketEconomii");

    const maxFree = (CFG.FREE_LIMITS && CFG.FREE_LIMITS.MAX_EXPENSES_PER_MONTH) || 10;
    $("expenseLimitTag").textContent = pro ? `${expenses.length} cheltuieli (PRO)` : `${expenses.length} / ${maxFree} gratuite`;

    const listEl = $("expensesList");
    if (expenses.length === 0) {
      listEl.innerHTML = `<div class="empty-state">Nicio cheltuială adăugată pentru ${formatMonthKeyRo(mk)}.</div>`;
    } else {
      listEl.innerHTML = expenses
        .slice()
        .reverse()
        .map(
          (e) => `
          <div class="expense-row">
            <div class="expense-left">
              <div class="expense-cat">${escapeHtml(e.category)}</div>
              <div class="expense-note">${escapeHtml(e.note || (e.bucket === "economii" ? "Economii / Anticipat" : e.bucket === "dorinte" ? "Dorințe" : "Nevoi"))}</div>
            </div>
            <div class="expense-right">
              <span class="expense-amt num" style="color:${e.bucket === "economii" ? "var(--positive)" : "var(--ink-primary)"}">${FIN.formatLei(e.amount)}</span>
              <button class="icon-del" type="button" data-del-exp="${e.id}" aria-label="Șterge cheltuială">×</button>
            </div>
          </div>`
        )
        .join("");
    }
  }

  /* ==================== TAB 3: GOALS ==================== */
  function renderGoalsUI() {
    const pro = isPro();
    const maxFree = (CFG.FREE_LIMITS && CFG.FREE_LIMITS.MAX_GOALS) || 1;
    $("goalLimitTag").textContent = pro ? `${state.goals.length} obiective (PRO)` : `${state.goals.length} / ${maxFree} gratuit`;

    const wrap = $("goalsList");
    if (state.goals.length === 0) {
      wrap.innerHTML = `<div class="card"><div class="empty-state">Creează primul tău obiectiv de economii mai jos.</div></div>`;
      return;
    }

    wrap.innerHTML = state.goals
      .map((g) => {
        const pct = g.target > 0 ? Math.min(100, Math.round((g.current / g.target) * 100)) : 0;
        const left = Math.max(0, g.target - g.current);
        return `
          <div class="goal-card">
            <div class="goal-top">
              <div>
                <div class="goal-name">${escapeHtml(g.name)}</div>
                <div class="card-sub num" style="margin-top:2px;">
                  ${FIN.formatLei(g.current)} din ${FIN.formatLei(g.target)} ${left > 0 ? `• Mai ai ${FIN.formatLei(left)}` : "• Obiectiv atins ✓"}
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:6px;">
                <span class="goal-pct num">${pct}%</span>
                <button class="icon-del" type="button" data-del-goal="${g.id}" aria-label="Șterge obiectiv">×</button>
              </div>
            </div>
            <div class="bar-track">
              <div class="bar-fill bar-fill--emerald" style="width:${pct}%;"></div>
            </div>
            <div class="goal-quick-row">
              <button class="quick-add num" type="button" data-add-goal="${g.id}" data-amt="100">+100 lei</button>
              <button class="quick-add num" type="button" data-add-goal="${g.id}" data-amt="250">+250 lei</button>
              <button class="quick-add num" type="button" data-add-goal="${g.id}" data-amt="500">+500 lei</button>
              <button class="quick-add" type="button" data-add-goal-custom="${g.id}">+ Altă sumă</button>
            </div>
          </div>`;
      })
      .join("");
  }

  /* ==================== TAB 4: PRO & INSTALL ==================== */
  function renderProUI() {
    const pro = isPro();
    const chip = $("headerProChip");
    if (pro) {
      chip.textContent = "PRO activ ✓";
      chip.classList.remove("status-chip--upgrade");
      chip.classList.add("status-chip--pro");
    } else {
      chip.textContent = "Deblochează PRO";
      chip.classList.add("status-chip--upgrade");
      chip.classList.remove("status-chip--pro");
    }

    $("proUpgradeArea").classList.toggle("hidden", pro);
    $("proActiveBox").classList.toggle("hidden", !pro);
    $("proPlanPill").textContent = pro ? "ACTIVAT ✓" : CFG.PRICE_LABEL || "35 lei • plată unică";
    $("proPlanPill").classList.toggle("pro-tag--unlocked", pro);

    if (pro && state.pro.email) {
      $("proActiveMeta").textContent = `Licență activă pentru ${state.pro.email}.`;
    }

    if (CFG.GUMROAD_CHECKOUT_URL) {
      $("btnBuyPro").href = CFG.GUMROAD_CHECKOUT_URL;
    }
    if (CFG.SUPPORT_EMAIL) {
      $("supportEmailLink").href = `mailto:${CFG.SUPPORT_EMAIL}`;
      $("supportEmailLink").textContent = CFG.SUPPORT_EMAIL;
    }

    const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    if (isStandalone) {
      $("installStatusBadge").textContent = "Instalat ✓";
    }
  }

  async function verifyGumroadLicense(rawKey) {
    const key = String(rawKey || "").trim();
    const msgEl = $("licenseMsg");
    if (!key) {
      msgEl.textContent = "Introdu codul de licență primit pe email de la Gumroad.";
      msgEl.className = "license-msg license-msg--err";
      return;
    }

    if (!CFG.GUMROAD_PRODUCT_ID) {
      msgEl.textContent = "Produsul Gumroad nu este încă conectat în config.js. Contactează suportul.";
      msgEl.className = "license-msg license-msg--err";
      return;
    }

    const btn = $("btnActivateLicense");
    btn.disabled = true;
    btn.textContent = "Verific...";
    msgEl.textContent = "";

    try {
      const maxUses = Number(CFG.MAX_LICENSE_USES) || 5;
      const body = new URLSearchParams({
        product_id: CFG.GUMROAD_PRODUCT_ID,
        license_key: key,
        increment_uses_count: "true",
      });
      const res = await fetch("https://api.gumroad.com/v2/licenses/verify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      });
      const data = await res.json();
      if (data && data.success && !(data.purchase && (data.purchase.refunded || data.purchase.chargebacked))) {
        if (typeof data.uses === "number" && data.uses > maxUses) {
          msgEl.textContent = `Acest cod a atins limita de ${maxUses} dispozitive. Scrie-ne la ${CFG.SUPPORT_EMAIL || "suport"} pentru resetare.`;
          msgEl.className = "license-msg license-msg--err";
          return;
        }
        state.pro = {
          active: true,
          licenseKey: key,
          email: (data.purchase && data.purchase.email) || "",
          verifiedAt: new Date().toISOString(),
        };
        saveState();
        renderAll();
        showToast("Bani Clari PRO a fost activat ✓");
      } else {
        msgEl.textContent = "Cod invalid sau anulat. Verifică codul din emailul Gumroad.";
        msgEl.className = "license-msg license-msg--err";
      }
    } catch (_) {
      msgEl.textContent = "Eroare de conexiune. Verifică internetul și încearcă din nou.";
      msgEl.className = "license-msg license-msg--err";
    } finally {
      btn.disabled = false;
      btn.textContent = "Activează";
    }
  }

  function renderAll() {
    renderLoanUI();
    renderBudgetUI();
    renderGoalsUI();
    renderProUI();
  }

  /* ==================== EVENT BINDINGS ==================== */
  function bindEvents() {
    // Bottom tab bar
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    $("headerProChip").addEventListener("click", () => switchTab("panelPro"));
    document.querySelectorAll("[data-open-pro]").forEach((btn) => {
      btn.addEventListener("click", () => switchTab("panelPro"));
    });

    // Loan presets
    document.querySelectorAll("[data-loan-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [p, r, y, ex] = btn.dataset.loanPreset.split(",").map(Number);
        state.loan.principal = p;
        state.loan.annualRatePct = r;
        state.loan.years = y;
        state.loan.extraMonthly = ex;
        document.querySelectorAll("[data-loan-preset]").forEach((b) => b.classList.toggle("is-active", b === btn));
        syncLoanInputsFromState();
        saveState();
        renderLoanUI();
      });
    });

    // Sync slider + input pairs
    const bindLoanPair = (inputId, sliderId, fieldKey) => {
      const inp = $(inputId);
      const sld = $(sliderId);
      const update = (val) => {
        const num = Number(val);
        if (!Number.isFinite(num)) return;
        state.loan[fieldKey] = num;
        saveState();
        renderLoanUI();
      };
      inp.addEventListener("input", () => {
        sld.value = inp.value;
        update(inp.value);
      });
      sld.addEventListener("input", () => {
        inp.value = sld.value;
        update(sld.value);
      });
    };

    bindLoanPair("inputPrincipal", "sliderPrincipal", "principal");
    bindLoanPair("inputRate", "sliderRate", "annualRatePct");
    bindLoanPair("inputYears", "sliderYears", "years");
    bindLoanPair("inputExtraMonthly", "sliderExtraMonthly", "extraMonthly");
    bindLoanPair("inputLumpSum", "sliderLumpSum", "extraLumpSum");

    $("inputLumpMonth").addEventListener("input", (e) => {
      state.loan.lumpSumMonth = Math.max(1, Number(e.target.value) || 1);
      saveState();
      renderLoanUI();
    });

    $("stratReduceTerm").addEventListener("click", () => {
      state.loan.strategy = "reduce_term";
      saveState();
      renderLoanUI();
    });
    $("stratReducePayment").addEventListener("click", () => {
      state.loan.strategy = "reduce_payment";
      saveState();
      renderLoanUI();
    });

    $("btnCopyLoanSummary").addEventListener("click", async () => {
      if (!lastSim) return;
      const baseRatioStr = lastSim.baseRepayRatio.toFixed(2).replace(".", ",");
      const text = `Bani Clari RO — La un credit de ${FIN.formatLei(lastSim.principal)} (${lastSim.annualRatePct}%), fără rambursare anticipată dai băncii ${FIN.formatLei(lastSim.baseTotalPaid)} (${baseRatioStr} lei la fiecare 1 leu împrumutat). Cu +${FIN.formatLei(state.loan.extraMonthly)}/lună economisesc ${FIN.formatLei(lastSim.interestSaved)} dobândă și scap cu ${FIN.formatDurationRo(lastSim.monthsSaved)} mai devreme!`;
      try {
        await navigator.clipboard.writeText(text);
        showToast("Rezultatul a fost copiat ✓");
      } catch (_) {
        showToast("Copiat: " + FIN.formatLei(lastSim.interestSaved) + " economisiți");
      }
    });

    $("btnSaveLoan").addEventListener("click", () => {
      const maxFree = (CFG.FREE_LIMITS && CFG.FREE_LIMITS.MAX_SAVED_LOANS) || 1;
      if (!isPro() && state.savedLoans.length >= maxFree) {
        showToast("În varianta gratuită poți salva 1 credit. Activează PRO pentru credite nelimitate.");
        switchTab("panelPro");
        return;
      }
      const label = prompt("Nume pentru acest credit:", `Credit ${Math.round(state.loan.principal / 1000)}K`);
      if (!label) return;
      state.savedLoans.push({
        id: "loan-" + Date.now(),
        name: label.trim().slice(0, 40),
        ...state.loan,
      });
      saveState();
      renderSavedLoans();
      showToast("Credit salvat ✓");
    });

    $("savedLoansList").addEventListener("click", (e) => {
      const loadId = e.target.dataset.loadLoan;
      const delId = e.target.dataset.delLoan;
      if (loadId) {
        const found = state.savedLoans.find((x) => x.id === loadId);
        if (found) {
          state.loan = {
            principal: found.principal,
            annualRatePct: found.annualRatePct,
            years: found.years,
            extraMonthly: found.extraMonthly,
            extraLumpSum: found.extraLumpSum || 0,
            lumpSumMonth: found.lumpSumMonth || 1,
            strategy: found.strategy || "reduce_term",
          };
          syncLoanInputsFromState();
          saveState();
          renderLoanUI();
          showToast(`Încărcat: ${found.name}`);
        }
      } else if (delId) {
        state.savedLoans = state.savedLoans.filter((x) => x.id !== delId);
        saveState();
        renderSavedLoans();
        showToast("Credit șters");
      }
    });

    $("btnExportScheduleCsv").addEventListener("click", () => {
      if (!isPro()) {
        showToast("Exportul în Excel este disponibil în Bani Clari PRO.");
        switchTab("panelPro");
        return;
      }
      if (!lastSim) return;
      const csv = FIN.buildCsv(
        ["Luna", "Rata (lei)", "Principal (lei)", "Dobanda (lei)", "Anticipat (lei)", "Sold ramas (lei)"],
        lastSim.schedule.map((r) => [r.month, r.payment, r.principal, r.interest, r.extra, r.balance])
      );
      downloadFile("bani-clari-scadentar.csv", csv, "text/csv;charset=utf-8");
      showToast("Scadențar exportat în Excel (CSV) ✓");
    });

    // Budget interactions
    $("btnPrevMonth").addEventListener("click", () => {
      if (!isPro()) {
        showToast("Istoricul pe mai multe luni este disponibil în Bani Clari PRO.");
        switchTab("panelPro");
        return;
      }
      state.budget.selectedMonth = shiftMonthKey(state.budget.selectedMonth, -1);
      saveState();
      renderBudgetUI();
    });

    $("btnNextMonth").addEventListener("click", () => {
      if (!isPro()) {
        showToast("Istoricul pe mai multe luni este disponibil în Bani Clari PRO.");
        switchTab("panelPro");
        return;
      }
      state.budget.selectedMonth = shiftMonthKey(state.budget.selectedMonth, 1);
      saveState();
      renderBudgetUI();
    });

    $("inputIncome").addEventListener("input", (e) => {
      state.budget.income = Math.max(0, Number(e.target.value) || 0);
      saveState();
      renderBudgetUI();
    });

    document.querySelectorAll("[data-income-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.budget.income = Number(btn.dataset.incomePreset);
        saveState();
        renderBudgetUI();
      });
    });

    $("btnToggleCustomSplit").addEventListener("click", () => {
      if (!isPro()) {
        showToast("Procentele personalizate sunt disponibile în Bani Clari PRO.");
        switchTab("panelPro");
        return;
      }
      $("splitNevoi").value = state.budget.split.nevoi;
      $("splitDorinte").value = state.budget.split.dorinte;
      $("splitEconomii").value = state.budget.split.economii;
      $("customSplitEditor").classList.toggle("hidden");
    });

    $("btnSaveSplit").addEventListener("click", () => {
      const n = Number($("splitNevoi").value) || 0;
      const d = Number($("splitDorinte").value) || 0;
      const ec = Number($("splitEconomii").value) || 0;
      if (Math.round(n + d + ec) !== 100) {
        showToast("Suma procentelor trebuie să fie exact 100%.");
        return;
      }
      state.budget.split = { nevoi: n, dorinte: d, economii: ec };
      $("customSplitEditor").classList.add("hidden");
      saveState();
      renderBudgetUI();
      showToast("Procente salvate ✓");
    });

    $("expenseForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const mk = state.budget.selectedMonth;
      const list = state.budget.expensesByMonth[mk] || [];
      const maxFree = (CFG.FREE_LIMITS && CFG.FREE_LIMITS.MAX_EXPENSES_PER_MONTH) || 10;
      if (!isPro() && list.length >= maxFree) {
        showToast(`Ai atins limita de ${maxFree} cheltuieli gratuite. Deblochează PRO!`);
        switchTab("panelPro");
        return;
      }
      const amount = Number($("expAmount").value);
      if (!amount || amount <= 0) return;
      const [category, bucket] = $("expCategory").value.split("|");
      const note = $("expNote").value.trim();

      list.push({
        id: "exp-" + Date.now(),
        amount,
        category,
        bucket,
        note,
        createdAt: Date.now(),
      });
      state.budget.expensesByMonth[mk] = list;
      $("expAmount").value = "";
      $("expNote").value = "";
      saveState();
      renderBudgetUI();
      showToast(`Adăugat: ${FIN.formatLei(amount)}`);
    });

    $("expensesList").addEventListener("click", (e) => {
      const delId = e.target.dataset.delExp;
      if (!delId) return;
      const mk = state.budget.selectedMonth;
      state.budget.expensesByMonth[mk] = (state.budget.expensesByMonth[mk] || []).filter((x) => x.id !== delId);
      saveState();
      renderBudgetUI();
      showToast("Cheltuială ștearsă");
    });

    $("btnExportBudgetCsv").addEventListener("click", () => {
      if (!isPro()) {
        showToast("Exportul bugetului în Excel este disponibil în Bani Clari PRO.");
        switchTab("panelPro");
        return;
      }
      const mk = state.budget.selectedMonth;
      const list = state.budget.expensesByMonth[mk] || [];
      const csv = FIN.buildCsv(
        ["Luna", "Categorie", "Tip", "Suma (lei)", "Nota"],
        list.map((x) => [mk, x.category, x.bucket, x.amount, x.note || ""])
      );
      downloadFile(`bani-clari-buget-${mk}.csv`, csv, "text/csv;charset=utf-8");
      showToast("Buget exportat în Excel (CSV) ✓");
    });

    // Goals interactions
    document.querySelectorAll("[data-goal-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [name, target] = btn.dataset.goalPreset.split(",");
        $("goalName").value = name;
        $("goalTarget").value = target;
      });
    });

    $("goalForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const maxFree = (CFG.FREE_LIMITS && CFG.FREE_LIMITS.MAX_GOALS) || 1;
      if (!isPro() && state.goals.length >= maxFree) {
        showToast("Gratuit poți avea 1 obiectiv activ. Deblochează PRO pentru obiective nelimitate!");
        switchTab("panelPro");
        return;
      }
      const name = $("goalName").value.trim();
      const target = Number($("goalTarget").value);
      const current = Math.max(0, Number($("goalCurrent").value) || 0);
      if (!name || !target || target <= 0) return;

      state.goals.push({ id: "goal-" + Date.now(), name, target, current });
      $("goalName").value = "";
      $("goalTarget").value = "";
      $("goalCurrent").value = "0";
      saveState();
      renderGoalsUI();
      showToast("Obiectiv creat ✓");
    });

    $("goalsList").addEventListener("click", (e) => {
      const addId = e.target.dataset.addGoal;
      const customId = e.target.dataset.addGoalCustom;
      const delId = e.target.dataset.delGoal;

      if (addId) {
        const amt = Number(e.target.dataset.amt) || 0;
        const g = state.goals.find((x) => x.id === addId);
        if (g) {
          g.current = FIN.round2(g.current + amt);
          saveState();
          renderGoalsUI();
          showToast(`+${FIN.formatLei(amt)} la ${g.name}`);
        }
      } else if (customId) {
        const g = state.goals.find((x) => x.id === customId);
        if (!g) return;
        const val = Number(prompt(`Câți lei adaugi la "${g.name}"?`, "300"));
        if (val && val > 0) {
          g.current = FIN.round2(g.current + val);
          saveState();
          renderGoalsUI();
          showToast(`+${FIN.formatLei(val)} adăugați ✓`);
        }
      } else if (delId) {
        state.goals = state.goals.filter((x) => x.id !== delId);
        saveState();
        renderGoalsUI();
        showToast("Obiectiv șters");
      }
    });

    // Pro & Backup interactions
    $("btnActivateLicense").addEventListener("click", () => {
      verifyGumroadLicense($("inputLicenseKey").value);
    });

    $("btnDeactivateLicense").addEventListener("click", () => {
      if (!confirm("Dezactivezi licența PRO de pe acest telefon?")) return;
      state.pro = { active: false, licenseKey: "", email: "", verifiedAt: null };
      saveState();
      renderAll();
      showToast("Licența a fost dezactivată.");
    });

    $("btnExportBackup").addEventListener("click", () => {
      if (!isPro()) {
        showToast("Backup-ul JSON este disponibil în Bani Clari PRO.");
        return;
      }
      const payload = JSON.stringify({ ...state, exportedAt: new Date().toISOString() }, null, 2);
      downloadFile(`bani-clari-backup-${currentMonthKey()}.json`, payload, "application/json");
      showToast("Backup descărcat ✓");
    });

    $("inputImportBackup").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const imported = JSON.parse(String(reader.result));
          if (!imported.loan || !imported.budget) throw new Error("Invalid");
          state = { ...loadState(), ...imported };
          saveState();
          syncLoanInputsFromState();
          renderAll();
          showToast("Date restaurate cu succes ✓");
        } catch (_) {
          showToast("Fișier backup invalid.");
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    });

    $("btnResetData").addEventListener("click", () => {
      if (!confirm("Ștergi toate datele salvate local și revii la valorile inițiale?")) return;
      const keepPro = state.pro;
      state = defaultState();
      state.pro = keepPro;
      saveState();
      syncLoanInputsFromState();
      renderAll();
      showToast("Datele au fost resetate.");
    });

    // Native Android/Chrome PWA install button
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredPrompt = e;
      $("btnPwaInstall").classList.remove("hidden");
    });

    $("btnPwaInstall").addEventListener("click", async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice && choice.outcome === "accepted") {
        $("btnPwaInstall").classList.add("hidden");
        $("installStatusBadge").textContent = "Instalat ✓";
        showToast("Bani Clari a fost instalat ✓");
      }
      deferredPrompt = null;
    });
  }

  function initInAppBanner() {
    const ua = navigator.userAgent || "";
    const params = new URLSearchParams(window.location.search);
    const isInApp = /TikTok|musical_ly|BytedanceWebview|Instagram|FBAN|FBAV|Line\//i.test(ua) || params.get("preview_inapp") === "1";
    const banner = $("inAppBanner");
    if (!banner || !isInApp) return;

    banner.classList.remove("hidden");
    $("btnCloseInApp").addEventListener("click", () => banner.classList.add("hidden"));
    $("btnCopyAppUrl").addEventListener("click", async () => {
      const cleanUrl = window.location.origin + window.location.pathname;
      try {
        await navigator.clipboard.writeText(cleanUrl);
        showToast("Link copiat — lipește-l în Safari / Chrome ✓");
      } catch (_) {
        showToast("Deschide din meniul ⋯ sus-dreapta");
      }
    });
  }

  function initUrlKeyPrefill() {
    const params = new URLSearchParams(window.location.search);
    const urlKey = params.get("key");
    if (urlKey && !isPro()) {
      $("inputLicenseKey").value = urlKey.trim();
      switchTab("panelPro");
    }
  }

  // Register Service Worker for offline PWA capability
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  syncLoanInputsFromState();
  bindEvents();
  initInAppBanner();
  renderAll();
  initUrlKeyPrefill();
})();
