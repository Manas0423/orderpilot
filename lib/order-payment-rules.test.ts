import assert from "node:assert/strict";
import test from "node:test";
import { hasFullPaymentRecord } from "./order-payment-rules.ts";

test("zero-total order requires a zero-value payment record", () => {
  assert.equal(hasFullPaymentRecord(0, null), false);
  assert.equal(hasFullPaymentRecord(0, 0), true);
  assert.equal(hasFullPaymentRecord(0, 1), false);
});

test("non-zero order requires an exact full payment record", () => {
  assert.equal(hasFullPaymentRecord(1050, null), false);
  assert.equal(hasFullPaymentRecord(1050, 1049), false);
  assert.equal(hasFullPaymentRecord(1050, 1050), true);
});
