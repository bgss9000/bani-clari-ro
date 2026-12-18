// Configurare centrală Bani Clari RO
// După ce creezi produsul pe Gumroad (€7 / ~35 lei), completează GUMROAD_PRODUCT_ID și GUMROAD_CHECKOUT_URL.

window.BANI_CLARI_CONFIG = {
  APP_NAME: "Bani Clari RO",
  VERSION: "1.0.1",
  CURRENCY: "lei",
  PRICE_LABEL: "35 lei (€7) • plată unică",
  SUPPORT_EMAIL: "andradagolici@gmail.com",

  // Completează după publicarea produsului Bani Clari RO pe Gumroad:
  GUMROAD_PRODUCT_ID: "",
  GUMROAD_CHECKOUT_URL: "https://brighttools22.gumroad.com/",
  MAX_LICENSE_USES: 5,

  // Limite versiune gratuită (Pro deblochează tot nelimitat)
  FREE_LIMITS: {
    MAX_EXPENSES_PER_MONTH: 10,
    MAX_GOALS: 1,
    MAX_SAVED_LOANS: 1,
  },
};
