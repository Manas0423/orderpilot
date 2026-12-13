"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isUuid } from "@/lib/catalog-rules";
import { parseOwnerOrderItems } from "@/lib/order-rules";
import { requireOwnerShop } from "@/lib/supabase/owner";

function value(data: FormData, name: string) {
  return String(data.get(name) ?? "").trim();
}

function backToOrderList(shopId: string, message?: string, error?: string): never {
  const params = new URLSearchParams({ shop: shopId });
  if (message) params.set("message", message);
  if (error) params.set("error", error);
  redirect(`/dashboard/orders?${params.toString()}`);
}

function backToNewOrder(shopId: string, error: string): never {
  const params = new URLSearchParams({ shop: shopId, error });
  redirect(`/dashboard/orders/new?${params.toString()}`);
}

function backToOrder(shopId: string, orderId: string, message?: string, error?: string): never {
  const params = new URLSearchParams({ shop: shopId });
  if (message) params.set("message", message);
  if (error) params.set("error", error);
  redirect(`/dashboard/orders/${orderId}?${params.toString()}`);
}

function orderError(message: string) {
  if (message.includes("UNAUTHORIZED")) return "Shop access denied.";
  if (message.includes("NOT_FOUND")) return "The order or selected item could not be found.";
  if (message.includes("CUSTOMER_NOT_FOUND")) return "That saved customer is no longer available.";
  if (message.includes("CUSTOMER_PROFILE_REQUIRES_NAME_AND_PHONE")) return "Enter both a customer name and phone to save a profile.";
  if (message.includes("ORDER_ITEMS_REQUIRED")) return "Add at least one product to the order.";
  if (message.includes("PACK_QUANTITY_MUST_BE_WHOLE")) return "Packaged products must use whole packet quantities.";
  if (message.includes("INSUFFICIENT_STOCK")) return "There is not enough available stock to confirm this order. Review inventory and try again.";
  if (message.includes("LOW_STOCK_NOT_ACKNOWLEDGED")) return "Review the low-stock warning and confirm that you checked the shelf.";
  if (message.includes("VERSION_CONFLICT")) return "This order changed. Reload it and review the latest details.";
  if (message.includes("INVALID_STATE")) return "This order can no longer be changed in its current state.";
  if (message.includes("FULL_PAYMENT_REQUIRED")) return "Record the full payment before completing this order.";
  if (message.includes("ZERO_TOTAL_REQUIRES_OTHER")) return "Zero-value orders must be recorded with payment method Other.";
  if (message.includes("PAYMENT_REVERSAL_REQUIRED")) return "This paid order cannot be cancelled until payment reversal handling is available.";
  if (message.includes("PAYMENT_ALREADY_RECORDED")) return "A payment has already been recorded for this order.";
  if (message.includes("DUPLICATE_REQUEST")) return "This submission key was already used with different order details.";
  if (message.includes("VARIANT_OR_INVENTORY_NOT_FOUND")) return "A selected product has no current inventory record.";
  return "Could not save the order. Check the entries and try again.";
}

export async function createOwnerOrder(formData: FormData) {
  const shopId = value(formData, "shop_id");
  const { supabase } = await requireOwnerShop(shopId);
  let items: unknown;
  try {
    items = JSON.parse(value(formData, "items"));
  } catch {
    return backToNewOrder(shopId, "Order items are invalid.");
  }
  const parsedItems = parseOwnerOrderItems(items);
  if (!parsedItems.ok) {
    return backToNewOrder(shopId, "Add valid products and quantities to the order.");
  }

  const key = value(formData, "idempotency_key");
  if (!isUuid(key)) return backToNewOrder(shopId, "Refresh the form and submit the order again.");
  const customerId = value(formData, "customer_id");
  if (customerId && !isUuid(customerId)) return backToNewOrder(shopId, "Choose a valid saved customer.");
  const { data, error } = await supabase.rpc("owner_create_order", {
    p_shop_id: shopId,
    p_items: parsedItems.items,
    p_idempotency_key: key,
    p_customer_name: value(formData, "customer_name") || null,
    p_customer_phone: value(formData, "customer_phone") || null,
    p_customer_id: customerId || null,
    p_save_customer: value(formData, "save_customer") === "on",
  });
  if (error) {
    const orderTablesMissing = error.code === "42P01"
      && /\b(public\.)?(orders|order_items|customers|shop_order_counters)\b/i.test(error.message);
    if (error.code === "PGRST202" || error.code === "42883" || orderTablesMissing) {
      return backToOrderList(shopId, undefined, "Order management setup is unavailable. No order was saved. Check the database setup and try again.");
    }
    return backToNewOrder(shopId, orderError(error.message));
  }
  if (!data?.id) return backToNewOrder(shopId, "The database did not confirm that this order was saved. Please try again.");
  const orderId = String(data.id);
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/orders");
  revalidatePath(`/dashboard/orders/${orderId}`);
  backToOrderList(shopId, data.duplicate_request ? "Order submission recovered." : "Order created. Open it to review and confirm; stock is reserved only after confirmation.");
}

export async function confirmOwnerOrder(formData: FormData) {
  const shopId = value(formData, "shop_id");
  const orderId = value(formData, "order_id");
  const { supabase } = await requireOwnerShop(shopId);
  if (!isUuid(orderId)) return backToOrderList(shopId, undefined, "Order not found.");
  const version = Number(value(formData, "version"));
  if (!Number.isSafeInteger(version) || version < 1) return backToOrder(shopId, orderId, undefined, "Refresh the order and try again.");
  const { error } = await supabase.rpc("owner_confirm_order", {
    p_shop_id: shopId,
    p_order_id: orderId,
    p_expected_version: version,
    p_acknowledge_low_stock: value(formData, "acknowledge_low_stock") === "on",
  });
  if (error) return backToOrder(shopId, orderId, undefined, orderError(error.message));
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/orders");
  revalidatePath(`/dashboard/orders/${orderId}`);
  revalidatePath("/dashboard/inventory");
  backToOrder(shopId, orderId, "Order confirmed and stock reserved.");
}

export async function recordOrderPayment(formData: FormData) {
  const shopId = value(formData, "shop_id");
  const orderId = value(formData, "order_id");
  const { supabase } = await requireOwnerShop(shopId);
  if (!isUuid(orderId)) return backToOrderList(shopId, undefined, "Order not found.");
  const method = value(formData, "method");
  const { error } = await supabase.rpc("owner_record_full_payment", {
    p_shop_id: shopId, p_order_id: orderId, p_method: method,
  });
  if (error) return backToOrder(shopId, orderId, undefined, orderError(error.message));
  revalidatePath("/dashboard/orders");
  revalidatePath(`/dashboard/orders/${orderId}`);
  backToOrder(shopId, orderId, "Full payment recorded.");
}

export async function completePaidOrder(formData: FormData) {
  const shopId = value(formData, "shop_id");
  const orderId = value(formData, "order_id");
  const { supabase } = await requireOwnerShop(shopId);
  if (!isUuid(orderId)) return backToOrderList(shopId, undefined, "Order not found.");
  const { error } = await supabase.rpc("owner_complete_order", { p_shop_id: shopId, p_order_id: orderId });
  if (error) return backToOrder(shopId, orderId, undefined, orderError(error.message));
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/orders");
  revalidatePath(`/dashboard/orders/${orderId}`);
  revalidatePath("/dashboard/inventory");
  backToOrder(shopId, orderId, "Order completed and stock deducted.");
}

export async function cancelConfirmedOrder(formData: FormData) {
  const shopId = value(formData, "shop_id");
  const orderId = value(formData, "order_id");
  const { supabase } = await requireOwnerShop(shopId);
  if (!isUuid(orderId)) return backToOrderList(shopId, undefined, "Order not found.");
  const { error } = await supabase.rpc("owner_cancel_order", {
    p_shop_id: shopId,
    p_order_id: orderId,
    p_reason: value(formData, "reason") || null,
  });
  if (error) return backToOrder(shopId, orderId, undefined, orderError(error.message));
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/orders");
  revalidatePath(`/dashboard/orders/${orderId}`);
  revalidatePath("/dashboard/inventory");
  backToOrder(shopId, orderId, "Order cancelled and reserved stock released.");
}
