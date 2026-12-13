import assert from "node:assert/strict";
import test from "node:test";
import { formatPaise, lineTotalPaise, parseOrderQuantity, parseOwnerOrderItems } from "./order-rules.ts";

const variantId = "11111111-1111-4111-8111-111111111111";

test("normalizes supported positive quantities to three decimal places", () => {
  assert.equal(parseOrderQuantity("2"), "2.000");
  assert.equal(parseOrderQuantity("0.125"), "0.125");
  assert.equal(parseOrderQuantity("0"), null);
  assert.equal(parseOrderQuantity("-1"), null);
  assert.equal(parseOrderQuantity("1.0001"), null);
  assert.equal(parseOrderQuantity("1e2"), null);
});

test("parses order lines without trusting client prices", () => {
  assert.deepEqual(parseOwnerOrderItems([{ variant_id: variantId, quantity: "1.5" }]), {
    ok: true,
    items: [{ variant_id: variantId, quantity: "1.500" }],
  });
  assert.deepEqual(parseOwnerOrderItems([{ variant_id: "bad", quantity: "1" }]), { ok: false });
  assert.deepEqual(parseOwnerOrderItems([{ variant_id: variantId, quantity: "0" }]), { ok: false });
});

test("uses integer paise and half-up per-line rounding", () => {
  assert.equal(lineTotalPaise(105, "1.5"), 158);
  assert.equal(lineTotalPaise(100, "2.25"), 225);
  assert.equal(lineTotalPaise(1, "0.5"), 1);
  assert.equal(formatPaise(12345), "₹123.45");
  assert.equal(formatPaise(BigInt("123456789012345")), "₹12,34,56,78,90,123.45");
});
