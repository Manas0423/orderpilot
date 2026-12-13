import { isUuid } from "./catalog-rules.ts";

export type OwnerOrderItemInput = { variant_id: string; quantity: string };

export function parseOrderQuantity(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const quantity = value.trim();
  if (quantity.length > 13 || !/^\d+(?:\.\d{1,3})?$/.test(quantity)) return null;
  const [whole, fraction = ""] = quantity.split(".");
  const milli = BigInt(whole) * BigInt("1000") + BigInt(fraction.padEnd(3, "0"));
  if (milli <= BigInt("0") || milli > BigInt("999999999999")) return null;
  return `${whole}.${fraction.padEnd(3, "0")}`;
}

export function parseOwnerOrderItems(value: unknown): { ok: true; items: OwnerOrderItemInput[] } | { ok: false } {
  if (!Array.isArray(value) || value.length === 0) return { ok: false };
  const items: OwnerOrderItemInput[] = [];
  for (const row of value) {
    if (!row || typeof row !== "object") return { ok: false };
    const item = row as Record<string, unknown>;
    if (typeof item.variant_id !== "string" || !isUuid(item.variant_id)) return { ok: false };
    const quantity = parseOrderQuantity(item.quantity);
    if (quantity === null) return { ok: false };
    items.push({ variant_id: item.variant_id, quantity });
  }
  return { ok: true, items };
}

export function lineTotalPaise(unitPricePaise: number, quantity: string): number | null {
  if (!Number.isSafeInteger(unitPricePaise) || unitPricePaise < 0) return null;
  const normalized = parseOrderQuantity(quantity);
  if (!normalized) return null;
  const [whole, fraction] = normalized.split(".");
  const milli = BigInt(whole) * BigInt("1000") + BigInt(fraction);
  const total = (BigInt(unitPricePaise) * milli + BigInt("500")) / BigInt("1000");
  if (total > BigInt("2147483647")) return null;
  return Number(total);
}

export function formatPaise(amountPaise: number | bigint) {
  const amount = typeof amountPaise === "bigint" ? amountPaise : BigInt(amountPaise);
  const rupees = amount / BigInt("100");
  const paise = (amount % BigInt("100")).toString().padStart(2, "0");
  return `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(rupees)}.${paise}`;
}
