// Local-currency price lists. Prices are set per currency (not live FX) so a customer's
// price never changes between invoices. Values are "USD cents -> local minor units" multipliers,
// then rounded to a friendly price point. Update the rates table when you review pricing.

export interface CurrencyInfo {
  code: string;
  /** Local units per 1 USD used to build the price list. */
  rate: number;
  /** Minor units per major unit (JPY = 1, most = 100, KWD = 1000). */
  minor: number;
  /** Round each price to a multiple of this many major units (e.g. 5 EGP). */
  roundTo: number;
}

export const CURRENCIES: Record<string, CurrencyInfo> = {
  USD: { code: "USD", rate: 1, minor: 100, roundTo: 1 },
  EUR: { code: "EUR", rate: 0.92, minor: 100, roundTo: 1 },
  GBP: { code: "GBP", rate: 0.79, minor: 100, roundTo: 1 },
  AED: { code: "AED", rate: 3.6725, minor: 100, roundTo: 1 },
  SAR: { code: "SAR", rate: 3.75, minor: 100, roundTo: 1 },
  QAR: { code: "QAR", rate: 3.64, minor: 100, roundTo: 1 },
  KWD: { code: "KWD", rate: 0.307, minor: 1000, roundTo: 1 },
  EGP: { code: "EGP", rate: 48, minor: 100, roundTo: 5 },
  TRY: { code: "TRY", rate: 34, minor: 100, roundTo: 5 },
  INR: { code: "INR", rate: 84, minor: 100, roundTo: 10 },
  BRL: { code: "BRL", rate: 5.4, minor: 100, roundTo: 1 },
  MXN: { code: "MXN", rate: 18, minor: 100, roundTo: 5 },
  CAD: { code: "CAD", rate: 1.37, minor: 100, roundTo: 1 },
  AUD: { code: "AUD", rate: 1.52, minor: 100, roundTo: 1 },
  JPY: { code: "JPY", rate: 150, minor: 1, roundTo: 100 },
};

export const SUPPORTED_CURRENCIES = Object.keys(CURRENCIES);

/** Convert a USD-cent amount into the local currency's minor units, rounded to a price point. */
export function toLocalMinor(usdCents: number, currency: string): number {
  const c = CURRENCIES[currency] ?? CURRENCIES.USD;
  const major = (usdCents / 100) * c.rate;
  const rounded = Math.max(c.roundTo, Math.round(major / c.roundTo) * c.roundTo);
  return Math.round(rounded * c.minor);
}

export function formatMoney(minorUnits: number, currency: string, locale: string): string {
  const c = CURRENCIES[currency] ?? CURRENCIES.USD;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: c.code,
    maximumFractionDigits: c.minor === 1 ? 0 : 2,
    minimumFractionDigits: 0,
  }).format(minorUnits / c.minor);
}

/** Pick a default currency from a country code (used at signup). */
export function currencyForCountry(country?: string | null): string {
  const map: Record<string, string> = {
    US: "USD", GB: "GBP", AE: "AED", SA: "SAR", QA: "QAR", KW: "KWD", EG: "EGP", TR: "TRY",
    IN: "INR", BR: "BRL", MX: "MXN", CA: "CAD", AU: "AUD", JP: "JPY",
    DE: "EUR", FR: "EUR", ES: "EUR", IT: "EUR", NL: "EUR", IE: "EUR", PT: "EUR", BE: "EUR", AT: "EUR",
  };
  return (country && map[country.toUpperCase()]) || "USD";
}
