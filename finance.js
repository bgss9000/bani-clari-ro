// Motor matematic financiar — Bani Clari RO
// Functioneaza atat in browser (window.BaniClariFinance), cat si in Node.js pentru teste unitare.

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.BaniClariFinance = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  function formatLei(amount, withDecimals) {
    const num = Number(amount);
    if (!Number.isFinite(num)) return "0 lei";
    const opts = withDecimals
      ? { minimumFractionDigits: 2, maximumFractionDigits: 2 }
      : { maximumFractionDigits: 0 };
    return `${Math.round(withDecimals ? num * 100 : num) === 0 ? "0" : num.toLocaleString("ro-RO", opts)} lei`;
  }

  function formatDurationRo(totalMonths) {
    const m = Math.max(0, Math.round(Number(totalMonths) || 0));
    const years = Math.floor(m / 12);
    const months = m % 12;
    const parts = [];
    if (years > 0) {
      parts.push(years === 1 ? "1 an" : `${years} ani`);
    }
    if (months > 0 || years === 0) {
      parts.push(months === 1 ? "1 lună" : `${months} luni`);
    }
    return parts.join(" și ");
  }

  /**
   * Calculează rata lunară standard (anuitate / rate egale).
   */
  function calcMonthlyPayment(principal, annualRatePct, months) {
    const P = Math.max(0, Number(principal) || 0);
    const n = Math.max(1, Math.round(Number(months) || 1));
    const r = Math.max(0, Number(annualRatePct) || 0) / 100 / 12;
    if (P === 0) return 0;
    if (r === 0) return P / n;
    const factor = Math.pow(1 + r, n);
    return (P * (r * factor)) / (factor - 1);
  }

  /**
   * Simulează un credit cu rate egale, opțional cu:
   * - extraMonthly: plată anticipată lunară recurentă (lei)
   * - extraLumpSum: plată anticipată unică (lei) în luna lumpSumMonth (1-indexed)
   * - strategy: "reduce_term" (scădere perioadă) sau "reduce_payment" (scădere rată)
   */
  function simulateLoan({
    principal,
    annualRatePct,
    years,
    extraMonthly = 0,
    extraLumpSum = 0,
    lumpSumMonth = 1,
    strategy = "reduce_term",
  }) {
    const P0 = Math.max(1000, Number(principal) || 0);
    const rateAnnual = Math.max(0, Math.min(50, Number(annualRatePct) || 0));
    const totalMonthsBase = Math.max(1, Math.round((Number(years) || 1) * 12));
    const r = rateAnnual / 100 / 12;

    const baseMonthlyPayment = calcMonthlyPayment(P0, rateAnnual, totalMonthsBase);

    // 1. Scenariu de bază (fără rambursări anticipate)
    let baseBalance = P0;
    let baseTotalInterest = 0;
    const baseYearlyBalances = [round2(P0)];

    for (let m = 1; m <= totalMonthsBase && baseBalance > 0.01; m++) {
      const interest = baseBalance * r;
      let principalPaid = baseMonthlyPayment - interest;
      if (principalPaid > baseBalance) principalPaid = baseBalance;
      baseBalance = Math.max(0, baseBalance - principalPaid);
      baseTotalInterest += interest;
      if (m % 12 === 0 || m === totalMonthsBase) {
        baseYearlyBalances.push(round2(baseBalance));
      }
    }

    // 2. Scenariu cu rambursare anticipată
    const extraM = Math.max(0, Number(extraMonthly) || 0);
    const extraOnce = Math.max(0, Number(extraLumpSum) || 0);
    const onceMonth = Math.max(1, Math.round(Number(lumpSumMonth) || 1));

    let balance = P0;
    let currentPayment = baseMonthlyPayment;
    let totalInterest = 0;
    let totalExtraPaid = 0;
    let actualMonths = 0;
    const schedule = [];
    const yearlyBalances = [round2(P0)];

    for (let m = 1; m <= totalMonthsBase && balance > 0.01; m++) {
      actualMonths = m;
      const interest = balance * r;
      let principalScheduled = Math.max(0, currentPayment - interest);
      if (principalScheduled > balance) {
        principalScheduled = balance;
      }

      const regularPaid = principalScheduled + interest;
      balance = Math.max(0, balance - principalScheduled);
      totalInterest += interest;

      // Aplicăm plățile anticipate direct în sold (principal)
      let extraThisMonth = 0;
      if (extraOnce > 0 && m === onceMonth && balance > 0.01) {
        const applied = Math.min(balance, extraOnce);
        balance -= applied;
        extraThisMonth += applied;
      }
      if (extraM > 0 && balance > 0.01) {
        const applied = Math.min(balance, extraM);
        balance -= applied;
        extraThisMonth += applied;
      }

      totalExtraPaid += extraThisMonth;

      // Dacă strategia este "scădere rată", recalculăm rata pentru lunile rămase
      if (strategy === "reduce_payment" && extraThisMonth > 0 && balance > 0.01) {
        const remainingMonths = totalMonthsBase - m;
        if (remainingMonths > 0) {
          currentPayment = calcMonthlyPayment(balance, rateAnnual, remainingMonths);
        }
      }

      schedule.push({
        month: m,
        payment: round2(regularPaid),
        interest: round2(interest),
        principal: round2(principalScheduled),
        extra: round2(extraThisMonth),
        balance: round2(balance),
      });

      if (m % 12 === 0 || balance <= 0.01) {
        yearlyBalances.push(round2(balance));
      }
    }

    const interestSaved = Math.max(0, baseTotalInterest - totalInterest);
    const monthsSaved = Math.max(0, totalMonthsBase - actualMonths);
    const finalMonthlyPayment = schedule.length > 0 ? schedule[schedule.length - 1].payment : baseMonthlyPayment;
    const paymentAfterFirstExtra =
      strategy === "reduce_payment" && schedule.length > 1
        ? schedule[Math.min(1, schedule.length - 1)].payment
        : baseMonthlyPayment;

    const baseTotalPaid = round2(P0 + baseTotalInterest);
    const newTotalPaid = round2(P0 + totalInterest);
    const baseRepayRatio = P0 > 0 ? round2(baseTotalPaid / P0) : 1;
    const newRepayRatio = P0 > 0 ? round2(newTotalPaid / P0) : 1;

    return {
      principal: round2(P0),
      annualRatePct: rateAnnual,
      baseMonths: totalMonthsBase,
      baseMonthlyPayment: round2(baseMonthlyPayment),
      baseTotalInterest: round2(baseTotalInterest),
      baseTotalPaid,
      baseRepayRatio,
      newMonths: actualMonths,
      newTotalInterest: round2(totalInterest),
      newTotalPaid,
      newRepayRatio,
      totalExtraPaid: round2(totalExtraPaid),
      interestSaved: round2(interestSaved),
      monthsSaved,
      finalMonthlyPayment: round2(finalMonthlyPayment),
      paymentAfterFirstExtra: round2(paymentAfterFirstExtra),
      strategy,
      baseYearlyBalances,
      yearlyBalances,
      schedule,
    };
  }

  /**
   * Calculează bugetul lunar pe regula 50/30/20 (sau procente personalizate) și cheltuielile reale.
   */
  function summarizeBudget(income, expenses, split) {
    const netIncome = Math.max(0, Number(income) || 0);
    const pct = {
      nevoi: Number(split && split.nevoi != null ? split.nevoi : 50),
      dorinte: Number(split && split.dorinte != null ? split.dorinte : 30),
      economii: Number(split && split.economii != null ? split.economii : 20),
    };

    const targets = {
      nevoi: round2((netIncome * pct.nevoi) / 100),
      dorinte: round2((netIncome * pct.dorinte) / 100),
      economii: round2((netIncome * pct.economii) / 100),
    };

    const spent = { nevoi: 0, dorinte: 0, economii: 0 };
    const byCategory = {};
    let totalSpent = 0;

    (expenses || []).forEach((item) => {
      const amt = Math.max(0, Number(item.amount) || 0);
      const bucket = spent[item.bucket] !== undefined ? item.bucket : "nevoi";
      spent[bucket] = round2(spent[bucket] + amt);
      totalSpent = round2(totalSpent + amt);
      const cat = item.category || "Altele";
      byCategory[cat] = round2((byCategory[cat] || 0) + amt);
    });

    const remaining = round2(netIncome - totalSpent);
    const savingsRate = netIncome > 0 ? round2(((spent.economii + Math.max(0, remaining)) / netIncome) * 100) : 0;

    return {
      netIncome: round2(netIncome),
      pct,
      targets,
      spent,
      totalSpent,
      remaining,
      savingsRate,
      byCategory,
    };
  }

  /**
   * Construiește CSV compatibil cu Excel în România (UTF-8 BOM + separator `;`).
   */
  function buildCsv(headers, rows) {
    const escapeCell = (val) => {
      const s = String(val == null ? "" : val).replace(/"/g, '""');
      return /[;"\n\r]/.test(s) ? `"${s}"` : s;
    };
    const lines = [headers.map(escapeCell).join(";")];
    rows.forEach((row) => {
      lines.push(row.map(escapeCell).join(";"));
    });
    return "\uFEFF" + lines.join("\r\n");
  }

  return {
    round2,
    formatLei,
    formatDurationRo,
    calcMonthlyPayment,
    simulateLoan,
    summarizeBudget,
    buildCsv,
  };
});
