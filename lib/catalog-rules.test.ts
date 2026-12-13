import assert from "node:assert/strict";
import test from "node:test";
import {
  availableQuantity,
  parseAdjustmentItems,
  rupeesToPaise,
  stockDifference,
  validateCountedStock,
  validateVariantInput,
} from "./catalog-rules.ts";

const variantId = "11111111-1111-4111-8111-111111111111";

test("stores rupees as integer paise", () => {
  assert.equal(rupeesToPaise("25.50"), 2550);
  assert.equal(rupeesToPaise("25.5"), 2550);
  assert.equal(rupeesToPaise("0"), 0);
  assert.equal(rupeesToPaise("0.5"), 50);
});

test("rejects negative and imprecise prices", () => {
  assert.equal(rupeesToPaise("-1"), null);
  assert.equal(rupeesToPaise("-0.01"), null);
  assert.equal(rupeesToPaise("25.555"), null);
  assert.equal(rupeesToPaise(""), null);
});

test("requires a positive pack size only for packaged variants", () => {
  const packaged = validateVariantInput({
    label: "1 kg bag",
    sellMode: "packaged",
    dimension: "mass",
    priceRupees: "25.50",
    packSize: "1",
    packUnit: "kg",
    stockUnit: "packet",
  });
  assert.equal(packaged.ok, true);
  if (packaged.ok) {
    assert.equal(packaged.pricePaise, 2550);
    assert.equal(packaged.packSize, 1);
    assert.equal(packaged.stockUnit, "packet");
  }

  assert.equal(validateVariantInput({
    label: "Bag",
    sellMode: "packaged",
    dimension: "mass",
    priceRupees: "10",
    packSize: "",
    packUnit: "",
    stockUnit: "packet",
  }).ok, false);

  assert.equal(validateVariantInput({
    label: "Bag",
    sellMode: "packaged",
    dimension: "mass",
    priceRupees: "10",
    packSize: "0",
    packUnit: "kg",
    stockUnit: "packet",
  }).ok, false);

  const loose = validateVariantInput({
    label: "Loose rice",
    sellMode: "loose",
    dimension: "mass",
    priceRupees: "80",
    packSize: "",
    packUnit: "",
    stockUnit: "kg",
  });
  assert.equal(loose.ok, true);
  if (loose.ok) assert.equal(loose.packSize, null);

  assert.equal(validateVariantInput({
    label: "Loose rice",
    sellMode: "loose",
    dimension: "mass",
    priceRupees: "80",
    packSize: "1",
    packUnit: "kilogram",
    stockUnit: "kg",
  }).ok, false);
});

test("calculates counted-stock differences and blocks negative or reserved conflicts", () => {
  assert.equal(stockDifference(10, 4), 6);
  assert.equal(stockDifference(4, 10), -6);
  assert.equal(availableQuantity(10, 3), 7);
  assert.equal(validateCountedStock(-1, 0), "Stock cannot be negative.");
  assert.equal(validateCountedStock(4, 5), "Counted stock cannot be below reserved stock.");
  assert.equal(validateCountedStock(5, 5), null);
});

test("requires a predefined or custom adjustment reason", () => {
  const predefined = parseAdjustmentItems([{
    variant_id: variantId,
    counted_quantity: 8,
    reason: { kind: "predefined", code: "damaged" },
  }]);
  assert.equal(predefined.ok, true);

  const custom = parseAdjustmentItems([{
    variant_id: variantId,
    counted_quantity: 8,
    reason: { kind: "custom", text: "  spilled while packing  " },
  }]);
  assert.equal(custom.ok, true);
  if (custom.ok) assert.equal(custom.items[0].reason.kind === "custom" && custom.items[0].reason.text, "spilled while packing");

  assert.equal(parseAdjustmentItems([{
    variant_id: variantId,
    counted_quantity: 8,
    reason: { kind: "custom", text: "   " },
  }]).ok, false);

  assert.equal(parseAdjustmentItems([{
    variant_id: variantId,
    counted_quantity: 8,
    reason: { kind: "predefined", code: "other" },
  }]).ok, false);

  assert.equal(parseAdjustmentItems([{
    variant_id: variantId,
    counted_quantity: -1,
    reason: { kind: "predefined", code: "lost" },
  }]).ok, false);
});
