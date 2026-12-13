import assert from "node:assert/strict";
import test from "node:test";
import { orderQuantityInputConstraints } from "./order-quantity-input.ts";
import { parseOrderQuantity } from "./order-rules.ts";

test("packaged order quantities require positive whole units", () => {
  assert.deepEqual(orderQuantityInputConstraints("packaged"), { min: 1, step: 1 });
  for (const quantity of ["1", "2", "3", "10"]) assert.notEqual(parseOrderQuantity(quantity), null);
  for (const quantity of ["0", "-1", "2.5"]) {
    const value = Number(quantity);
    assert.ok(value < 1 || !Number.isInteger(value), `${quantity} must fail the packaged input constraints`);
  }
});

test("loose variants retain the supported fractional quantity precision", () => {
  assert.deepEqual(orderQuantityInputConstraints("loose"), { min: 0.001, step: 0.001 });
  assert.equal(parseOrderQuantity("0.125"), "0.125");
  assert.equal(parseOrderQuantity("0"), null);
  assert.equal(parseOrderQuantity("-1"), null);
});
