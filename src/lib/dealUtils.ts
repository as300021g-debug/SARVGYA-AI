export interface MerchantScoutCard {
  id: string;
  store: string;
  perk: string;
  searchQuery: string;
  merchantUrl: string;
}

export const MERCHANT_SCOUT_CARDS: MerchantScoutCard[] = [
  {
    id: "amazon",
    store: "Amazon Deals",
    perk: "Search today's electronics & Prime price drops",
    searchQuery: "Amazon electronics laptop today deals bank offers",
    merchantUrl: "https://www.amazon.in/gp/goldbox",
  },
  {
    id: "flipkart",
    store: "Flipkart SuperDeals",
    perk: "Scout live card & exchange discounts",
    searchQuery: "Flipkart electronics instant bank discount offers",
    merchantUrl: "https://www.flipkart.com/offers-store",
  },
  {
    id: "bestbuy",
    store: "Best Buy Tech",
    perk: "Inspect price match & certified open-box deals",
    searchQuery: "Best Buy laptop headphones open box deal of the day",
    merchantUrl: "https://www.bestbuy.com/site/misc/deal-of-the-day/pcmcat248000050016.c",
  },
  {
    id: "apple",
    store: "Apple Education Store",
    perk: "Official student pricing & gift card promotions",
    searchQuery: "Apple Store education discount MacBook Air promotions",
    merchantUrl: "https://www.apple.com/us-edu/store",
  },
];

const IGNORE_CODES = new Set([
  "HTTP",
  "HTTPS",
  "HTML",
  "JSON",
  "UTF8",
  "NONE",
  "NULL",
  "TRUE",
  "FALSE",
  "USD",
  "INR",
  "EUR",
  "OFF",
  "SALE",
  "DEAL",
  "CODE",
  "PROMO",
]);

/**
 * Extracts explicit uppercase promo/coupon codes mentioned in grounded markdown
 * (e.g. backtick-wrapped codes or `Code: XYZ123`) while filtering out noise words.
 */
export function extractCouponCodes(text: string): string[] {
  if (!text) return [];
  const found = new Set<string>();

  const backtickMatches = text.matchAll(/`([A-Z0-9_-]{4,18})`/g);
  for (const m of backtickMatches) {
    const candidate = m[1];
    if (!IGNORE_CODES.has(candidate) && /[A-Z]/.test(candidate) && /[0-9A-Z]{4,}/.test(candidate)) {
      found.add(candidate);
    }
  }

  const labelMatches = text.matchAll(/(?:promo|coupon|voucher)\s*(?:code)?\s*[:\-]\s*([A-Z0-9]{4,18})\b/gi);
  for (const m of labelMatches) {
    const candidate = m[1].toUpperCase();
    if (!IGNORE_CODES.has(candidate) && /\d/.test(candidate)) {
      found.add(candidate);
    }
  }

  return Array.from(found).slice(0, 6);
}
