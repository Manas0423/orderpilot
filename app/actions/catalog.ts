"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseAdjustmentItems, parseQuantity, validateVariantInput } from "@/lib/catalog-rules";
import { requireOwnerShop } from "@/lib/supabase/owner";

function field(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

function optional(formData: FormData, name: string) {
  return field(formData, name) || null;
}

function returnTo(path: string, shopId: string, message?: string, error?: string): never {
  const query = new URLSearchParams({ shop: shopId });
  if (message) query.set("message", message);
  if (error) query.set("error", error);
  redirect(`${path}?${query.toString()}`);
}

function safeDbError(message: string) {
  if (message.includes("UNAUTHORIZED")) return "Shop access denied.";
  if (message.includes("VARIANT_OR_INVENTORY_NOT_FOUND")) return "A selected product variant has no active inventory record.";
  if (message.includes("NOT_FOUND")) return "The requested product or variant was not found.";
  if (message.includes("PACK_SIZE_REQUIRED")) return "Packaged variants need a positive size and unit.";
  if (message.includes("UNIT_DIMENSION_MISMATCH")) return "Choose a unit that matches the selected dimension, or enter a custom unit.";
  if (message.includes("VARIANT_UNIT_LOCKED")) return "Unit and pack details cannot change after stock is recorded.";
  if (message.includes("INVENTORY_ALREADY_INITIALIZED")) return "Initial stock is already recorded for this variant.";
  if (message.includes("RESERVED_CONFLICT")) return "Counted stock cannot be below reserved stock.";
  if (message.includes("DUPLICATE_REQUEST")) return "This request key was already used with different details. Submit again.";
  if (message.includes("PACK_QUANTITY_MUST_BE_WHOLE")) return "Packaged stock must use a whole number of packets.";
  if (message.includes("ADJUSTMENT_REASON_REQUIRED") || message.includes("INVALID_ADJUSTMENT_REASON")) return "Choose a valid adjustment reason.";
  if (message.includes("DUPLICATE_VARIANT")) return "Each variant can appear only once in an adjustment batch.";
  return "Could not save the change. Check the entries and try again.";
}

export async function createProduct(formData: FormData) {
  const shopId = field(formData, "shop_id");
  const context = await requireOwnerShop(shopId);
  const name = field(formData, "name");
  if (!name) returnTo("/dashboard/products", shopId, undefined, "Product name is required.");
  const { error } = await context.supabase.rpc("owner_create_product", {
    p_shop_id: shopId, p_name: name, p_short_description: optional(formData, "description"),
    p_brand: optional(formData, "brand"), p_category: optional(formData, "category"),
  });
  if (error) returnTo("/dashboard/products", shopId, undefined, safeDbError(error.message));
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/products");
  returnTo("/dashboard/products", shopId, "Product added.");
}

export async function updateProduct(formData: FormData) {
  const shopId = field(formData, "shop_id");
  const productId = field(formData, "product_id");
  const context = await requireOwnerShop(shopId);
  const name = field(formData, "name");
  if (!productId || !name) returnTo(`/dashboard/products/${productId}`, shopId, undefined, "Product name is required.");
  const { error } = await context.supabase.rpc("owner_update_product", {
    p_shop_id: shopId, p_product_id: productId, p_name: name,
    p_short_description: optional(formData, "description"),
    p_brand: optional(formData, "brand"), p_category: optional(formData, "category"),
  });
  if (error) returnTo(`/dashboard/products/${productId}`, shopId, undefined, safeDbError(error.message));
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/products");
  revalidatePath(`/dashboard/products/${productId}`);
  returnTo(`/dashboard/products/${productId}`, shopId, "Product saved.");
}

export async function archiveProduct(formData: FormData) {
  const shopId = field(formData, "shop_id");
  const productId = field(formData, "product_id");
  const context = await requireOwnerShop(shopId);
  const { error } = await context.supabase.rpc("owner_archive_product", {
    p_shop_id: shopId, p_product_id: productId,
  });
  if (error) returnTo("/dashboard/products", shopId, undefined, safeDbError(error.message));
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/products");
  revalidatePath(`/dashboard/products/${productId}`);
  returnTo("/dashboard/products", shopId, "Product archived.");
}

export async function saveVariant(formData: FormData) {
  const shopId = field(formData, "shop_id");
  const productId = field(formData, "product_id");
  const variantId = optional(formData, "variant_id");
  const context = await requireOwnerShop(shopId);
  const sellMode = field(formData, "sell_mode");
  const validated = validateVariantInput({
    label: field(formData, "label"), sellMode, dimension: field(formData, "dimension"),
    priceRupees: field(formData, "price_rupees"), packSize: field(formData, "pack_size"),
    packUnit: field(formData, "pack_size_unit"), stockUnit: field(formData, "stock_unit"),
  });
  if (!validated.ok) returnTo(`/dashboard/products/${productId}`, shopId, undefined, validated.error);
  const { error } = await context.supabase.rpc("owner_save_product_variant", {
    p_shop_id: shopId,
    p_product_id: productId,
    p_variant_id: variantId,
    p_label: field(formData, "label"),
    p_dimension: field(formData, "dimension"),
    p_sell_mode: sellMode,
    p_pack_size_base: validated.packSize,
    p_pack_size_unit: validated.packUnit,
    p_stock_unit: validated.stockUnit,
    p_price_paise: validated.pricePaise,
    p_sku: optional(formData, "sku"),
  });
  if (error) returnTo(`/dashboard/products/${productId}`, shopId, undefined, safeDbError(error.message));
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/products");
  revalidatePath(`/dashboard/products/${productId}`);
  revalidatePath("/dashboard/inventory");
  returnTo(`/dashboard/products/${productId}`, shopId, "Variant saved.");
}

export async function setInitialStock(formData: FormData) {
  const shopId = field(formData, "shop_id");
  const variantId = field(formData, "variant_id");
  const context = await requireOwnerShop(shopId);
  const onHand = parseQuantity(field(formData, "on_hand"));
  const threshold = parseQuantity(field(formData, "low_stock_threshold") || "0");
  if (onHand === null || threshold === null) returnTo("/dashboard/inventory", shopId, undefined, "Enter valid quantities with at most three decimal places.");
  const { error } = await context.supabase.rpc("owner_set_initial_stock", {
    p_shop_id: shopId, p_variant_id: variantId, p_on_hand: onHand,
    p_low_stock_threshold: threshold,
  });
  if (error) returnTo("/dashboard/inventory", shopId, undefined, safeDbError(error.message));
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/inventory");
  returnTo("/dashboard/inventory", shopId, "Initial stock recorded.");
}

export async function updateThreshold(formData: FormData) {
  const shopId = field(formData, "shop_id");
  const context = await requireOwnerShop(shopId);
  const threshold = parseQuantity(field(formData, "threshold"));
  if (threshold === null) returnTo("/dashboard/inventory", shopId, undefined, "Enter a valid threshold.");
  const { error } = await context.supabase.rpc("owner_set_low_stock_threshold", {
    p_shop_id: shopId, p_variant_id: field(formData, "variant_id"), p_threshold: threshold,
  });
  if (error) returnTo("/dashboard/inventory", shopId, undefined, safeDbError(error.message));
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/inventory");
  returnTo("/dashboard/inventory", shopId, "Low-stock threshold saved.");
}

export async function adjustInventory(formData: FormData) {
  const shopId = field(formData, "shop_id");
  const context = await requireOwnerShop(shopId);
  let payload: unknown;
  try {
    payload = JSON.parse(field(formData, "items"));
  } catch {
    returnTo("/dashboard/inventory", shopId, undefined, "Adjustment rows are invalid.");
  }
  const parsed = parseAdjustmentItems(payload);
  if (!parsed.ok) returnTo("/dashboard/inventory", shopId, undefined, parsed.error);
  const { error } = await context.supabase.rpc("owner_adjust_inventory", {
    p_shop_id: shopId,
    p_items: parsed.items,
    p_idempotency_key: field(formData, "idempotency_key"),
  });
  if (error) returnTo("/dashboard/inventory", shopId, undefined, safeDbError(error.message));
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/inventory");
  returnTo("/dashboard/inventory", shopId, "Inventory adjustment saved.");
}
