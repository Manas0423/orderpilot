export const PREDEFINED_REASONS = ["count_correction", "damaged", "lost", "found"] as const;

export const STOCK_UNITS = [
  { value: "piece", label: "Piece" },
  { value: "kg", label: "Kilogram" },
  { value: "gram", label: "Gram" },
  { value: "litre", label: "Litre" },
  { value: "ml", label: "Millilitre" },
  { value: "packet", label: "Packet" },
] as const;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type PredefinedReason = (typeof PREDEFINED_REASONS)[number];

export type AdjustmentItem = {
  variant_id: string;
  counted_quantity: number;
  reason: { kind: "predefined"; code: PredefinedReason } | { kind: "custom"; text: string };
};

export function isUuid(value: string) {
  return UUID_PATTERN.test(value);
}

export function productNameSearch(query: string) {
  return query.trim().slice(0, 80).replace(/[%_\\]/g, "");
}

export function rupeesToPaise(value: string) {
  const trimmed = value.trim();
  if (!trimmed || trimmed.startsWith("-")) return null;
  const match = trimmed.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  const paise = BigInt(match[1]) * BigInt("100") + BigInt((match[2] ?? "").padEnd(2, "0"));
  if (paise > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(paise);
}

export function parseQuantity(value: string) {
  const trimmed = value.trim();
  if (!/^\d+(?:\.\d{1,3})?$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function isWholeQuantity(value: number) {
  return Number.isFinite(value) && value === Math.trunc(value);
}

export function stockDifference(counted: number, onHand: number) {
  return Math.round((counted - onHand) * 1000) / 1000;
}

export function availableQuantity(onHand: number, reserved: number) {
  return Math.round((onHand - reserved) * 1000) / 1000;
}

export function validateCountedStock(counted: number, reserved: number) {
  if (!Number.isFinite(counted) || counted < 0) return "Stock cannot be negative.";
  if (!Number.isFinite(reserved) || reserved < 0) return "Reserved stock is invalid.";
  if (counted < reserved) return "Counted stock cannot be below reserved stock.";
  return null;
}

export function validateVariantInput(input: {
  label: string;
  sellMode: string;
  dimension: string;
  priceRupees: string;
  packSize: string;
  packUnit: string;
  stockUnit: string;
}) {
  if (!input.label.trim()) return { ok: false as const, error: "Variant name is required." };
  if (!["mass", "volume", "count"].includes(input.dimension)) {
    return { ok: false as const, error: "Choose mass, volume, or count." };
  }
  const pricePaise = rupeesToPaise(input.priceRupees);
  if (pricePaise === null) {
    return { ok: false as const, error: "Enter a price of zero or more, with at most two decimal places." };
  }

  if (input.sellMode === "packaged") {
    const packSize = parseQuantity(input.packSize);
    const packUnit = input.packUnit.trim();
    if (packSize === null || packSize <= 0 || !packUnit || packUnit.length > 40) {
      return { ok: false as const, error: "Packaged variants need a positive pack size and content unit." };
    }
    return { ok: true as const, pricePaise, packSize, packUnit, stockUnit: "packet" };
  }

  if (input.sellMode === "loose") {
    if (input.packSize.trim() || input.packUnit.trim()) {
      return { ok: false as const, error: "Loose variants cannot have a pack size." };
    }
    const stockUnit = input.stockUnit.trim();
    if (!stockUnit || stockUnit.length > 40) return { ok: false as const, error: "Choose a unit for this loose variant." };
    return { ok: true as const, pricePaise, packSize: null, packUnit: null, stockUnit };
  }

  return { ok: false as const, error: "Choose packaged or loose." };
}

function isPredefinedReason(value: string): value is PredefinedReason {
  return (PREDEFINED_REASONS as readonly string[]).includes(value);
}

export function parseAdjustmentItems(value: unknown) {
  if (!Array.isArray(value) || value.length === 0) {
    return { ok: false as const, error: "Add at least one adjustment row." };
  }

  const items: AdjustmentItem[] = [];
  const seen = new Set<string>();
  for (const row of value) {
    if (!row || typeof row !== "object") return { ok: false as const, error: "Adjustment rows are invalid." };
    const record = row as Record<string, unknown>;
    const variantId = String(record.variant_id ?? "");
    if (!isUuid(variantId)) return { ok: false as const, error: "Choose a valid product variant." };
    if (seen.has(variantId)) return { ok: false as const, error: "Each variant can appear only once in an adjustment." };
    seen.add(variantId);

    const counted = record.counted_quantity;
    if (typeof counted !== "number" || !Number.isFinite(counted) || counted < 0 || counted > 999999999.999) {
      return { ok: false as const, error: "Counted stock cannot be negative." };
    }
    if (Math.abs(counted * 1000 - Math.round(counted * 1000)) > 1e-6) {
      return { ok: false as const, error: "Use at most three decimal places for quantities." };
    }

    const reason = record.reason;
    if (!reason || typeof reason !== "object") return { ok: false as const, error: "Choose a reason for every adjustment." };
    const reasonRecord = reason as Record<string, unknown>;
    if (reasonRecord.kind === "predefined") {
      const code = String(reasonRecord.code ?? "");
      if (!isPredefinedReason(code)) return { ok: false as const, error: "Choose a valid adjustment reason." };
      items.push({ variant_id: variantId, counted_quantity: counted, reason: { kind: "predefined", code } });
      continue;
    }
    if (reasonRecord.kind === "custom") {
      const text = String(reasonRecord.text ?? "").trim();
      if (!text || text.length > 200) return { ok: false as const, error: "Enter a reason for this adjustment." };
      items.push({ variant_id: variantId, counted_quantity: counted, reason: { kind: "custom", text } });
      continue;
    }
    return { ok: false as const, error: "Choose a reason for every adjustment." };
  }

  return { ok: true as const, items };
}
