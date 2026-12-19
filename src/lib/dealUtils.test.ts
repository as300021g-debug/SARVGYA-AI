import test from "node:test";
import assert from "node:assert/strict";
import { extractCouponCodes, MERCHANT_SCOUT_CARDS } from "./dealUtils";

test("MERCHANT_SCOUT_CARDS defines live merchant queries without fabricated codes", () => {
  assert.equal(MERCHANT_SCOUT_CARDS.length, 4);
  for (const card of MERCHANT_SCOUT_CARDS) {
    assert.ok(card.searchQuery.length > 10);
    assert.ok(card.merchantUrl.startsWith("https://"));
  }
});

test("extractCouponCodes extracts only explicitly cited promo codes", () => {
  const sample = `
- Store: Logitech Official
- Offer: 15% off peripherals
- Promo Code: \`MXSAVE15\`
- Secondary voucher: TECH2026
- Note: \`NONE\` or \`USD\` should be ignored.
`;
  const codes = extractCouponCodes(sample);
  assert.deepEqual(codes, ["MXSAVE15", "TECH2026"]);
});

test("extractCouponCodes returns empty array when no codes are verified", () => {
  const emptySample = "No guaranteed public coupon code is verified for this item. Check live merchant checkout offer.";
  assert.deepEqual(extractCouponCodes(emptySample), []);
});
