import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const FIN = require("../finance.js");

// 1. Standard Romanian mortgage monthly payment check
// 250,000 lei, 6.5% annual, 25 years (300 months) -> ~1,688.02 lei/month
const pmt = FIN.calcMonthlyPayment(250000, 6.5, 300);
assert.ok(Math.abs(pmt - 1688.02) < 0.1, `Expected ~1688.02, got ${pmt}`);

// 2. Zero interest edge case
assert.equal(FIN.calcMonthlyPayment(12000, 0, 12), 1000);

// 3. Early repayment (reduce term) saves huge interest and years
const simTerm = FIN.simulateLoan({
  principal: 250000,
  annualRatePct: 6.5,
  years: 25,
  extraMonthly: 500,
  strategy: "reduce_term",
});
assert.ok(simTerm.interestSaved > 90000, `Expected >90k interest saved, got ${simTerm.interestSaved}`);
assert.ok(simTerm.monthsSaved >= 90, `Expected >=90 months saved, got ${simTerm.monthsSaved}`);
assert.equal(simTerm.schedule[simTerm.schedule.length - 1].balance, 0);
assert.ok(simTerm.baseRepayRatio > 2.0, `Expected baseRepayRatio > 2.0, got ${simTerm.baseRepayRatio}`);
assert.ok(simTerm.newRepayRatio < simTerm.baseRepayRatio, "Early repayment must lower repay ratio");

// 4. Reduce payment keeps full term (or close) and lowers monthly payment, still saves interest
const simPay = FIN.simulateLoan({
  principal: 250000,
  annualRatePct: 6.5,
  years: 25,
  extraMonthly: 500,
  strategy: "reduce_payment",
});
assert.ok(simPay.interestSaved > 50000, `Expected >50k interest saved, got ${simPay.interestSaved}`);
assert.ok(simPay.interestSaved < simTerm.interestSaved, "Reduce term must save more interest than reduce payment");
assert.ok(simPay.finalMonthlyPayment < simPay.baseMonthlyPayment, "Monthly payment must decrease");

// 5. Lump sum combined with monthly saves even more
const simLump = FIN.simulateLoan({
  principal: 250000,
  annualRatePct: 6.5,
  years: 25,
  extraMonthly: 500,
  extraLumpSum: 20000,
  lumpSumMonth: 1,
  strategy: "reduce_term",
});
assert.ok(simLump.interestSaved > simTerm.interestSaved + 15000, "Lump sum must boost savings");

// 6. Romanian duration formatting
assert.equal(FIN.formatDurationRo(0), "0 luni");
assert.equal(FIN.formatDurationRo(1), "1 lună");
assert.equal(FIN.formatDurationRo(12), "1 an");
assert.equal(FIN.formatDurationRo(13), "1 an și 1 lună");
assert.equal(FIN.formatDurationRo(94), "7 ani și 10 luni");

// 7. Budget summary 50/30/20
const b = FIN.summarizeBudget(6000, [
  { amount: 2000, bucket: "nevoi", category: "Chirie" },
  { amount: 500, bucket: "dorinte", category: "Ieșiri" },
  { amount: 1000, bucket: "economii", category: "Economii" },
]);
assert.equal(b.targets.nevoi, 3000);
assert.equal(b.targets.dorinte, 1800);
assert.equal(b.targets.economii, 1200);
assert.equal(b.totalSpent, 3500);
assert.equal(b.remaining, 2500);

// 8. CSV with UTF-8 BOM and semicolon separator
const csv = FIN.buildCsv(["Lună", "Sumă"], [[1, "1.500"]]);
assert.ok(csv.startsWith("\uFEFFLună;Sumă\r\n1;1.500"));

console.log("ALL BANI CLARI FINANCE TESTS PASSED ✓", {
  basePayment: FIN.round2(pmt),
  savedInterestTerm: simTerm.interestSaved,
  savedTimeTerm: FIN.formatDurationRo(simTerm.monthsSaved),
});
