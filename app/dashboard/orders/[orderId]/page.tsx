import Link from "next/link";
import { completePaidOrder, confirmOwnerOrder, recordOrderPayment } from "@/app/actions/orders";
import { DashboardFrame } from "@/components/dashboard-frame";
import { OrderCancelForm } from "@/components/order-cancel-form";
import { StatusNotice } from "@/components/status-notice";
import { SubmitButton } from "@/components/submit-button";
import { hasFullPaymentRecord } from "@/lib/order-payment-rules";
import { formatPaise } from "@/lib/order-rules";
import { getOwnerShops } from "@/lib/supabase/owner";

export const instant = false;

type Order = {
  id: string; display_number: string; channel: string; status: string;
  customer_id: string | null; customer_name_snapshot: string | null;
  customer_phone_snapshot: string | null; subtotal_paise: number; version: number; created_at: string;
};
type Item = { id: string; line_no: number; variant_id: string; quantity: number; unit_price_paise: number; line_total_paise: number };
type Variant = { id: string; product_id: string; label: string; stock_unit: string; sell_mode: string };
type Payment = { amount_paise: number; method: string; recorded_at: string };

export default async function OrderDetailPage({ params, searchParams }: {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<{ shop?: string; message?: string; error?: string }>;
}) {
  const [{ orderId }, query] = await Promise.all([params, searchParams]);
  const { supabase, user, shops, shop } = await getOwnerShops(query.shop);
  const { data: orderData, error: orderError } = await supabase.from("orders")
    .select("id,display_number,channel,status,customer_id,customer_name_snapshot,customer_phone_snapshot,subtotal_paise,version,created_at")
    .eq("shop_id", shop.id).eq("id", orderId).maybeSingle<Order>();
  if (orderError || !orderData) {
    return <DashboardFrame email={user.email ?? "Owner"} shopId={shop.id} shopName={shop.name} shops={shops} active="orders">
      <div className="page-heading"><Link className="back-link" href={`/dashboard/orders?shop=${shop.id}`}>← Orders</Link><h1>Order not found</h1><p className="muted">This order is not available in the selected shop.</p></div>
    </DashboardFrame>;
  }
  const order = orderData;
  const [itemsResult, paymentResult, eventsResult] = await Promise.all([
    supabase.from("order_items").select("id,line_no,variant_id,quantity,unit_price_paise,line_total_paise")
      .eq("shop_id", shop.id).eq("order_id", order.id).order("line_no"),
    supabase.from("order_payments").select("amount_paise,method,recorded_at")
      .eq("shop_id", shop.id).eq("order_id", order.id).maybeSingle<Payment>(),
    supabase.from("order_status_events").select("from_status,to_status,created_at")
      .eq("shop_id", shop.id).eq("order_id", order.id).order("created_at"),
  ]);
  if (itemsResult.error || paymentResult.error || eventsResult.error) throw new Error("Could not load order details.");
  const items = (itemsResult.data ?? []) as Item[];
  const variantIds = [...new Set(items.map((item) => item.variant_id))];
  let variants: Variant[] = [];
  let inventory: { variant_id: string; on_hand: number; reserved: number; low_stock_threshold: number }[] = [];
  let productNames = new Map<string, string>();
  if (variantIds.length) {
    const [variantsResult, inventoryResult] = await Promise.all([
      supabase.from("product_variants").select("id,product_id,label,stock_unit,sell_mode")
        .eq("shop_id", shop.id).in("id", variantIds),
      supabase.from("inventory").select("variant_id,on_hand,reserved,low_stock_threshold")
        .eq("shop_id", shop.id).in("variant_id", variantIds),
    ]);
    if (variantsResult.error || inventoryResult.error) throw new Error("Could not load the order's current stock context.");
    variants = (variantsResult.data ?? []) as Variant[];
    inventory = (inventoryResult.data ?? []).map((row) => ({
      variant_id: row.variant_id, on_hand: Number(row.on_hand), reserved: Number(row.reserved),
      low_stock_threshold: Number(row.low_stock_threshold),
    }));
    const productIds = [...new Set(variants.map((variant) => variant.product_id))];
    if (productIds.length) {
      const { data, error } = await supabase.from("products").select("id,name").eq("shop_id", shop.id).in("id", productIds);
      if (error) throw new Error("Could not load product names for this order.");
      productNames = new Map((data ?? []).map((product) => [product.id, product.name]));
    }
  }
  const variantMap = new Map(variants.map((variant) => [variant.id, variant]));
  const inventoryMap = new Map(inventory.map((row) => [row.variant_id, row]));
  const payment = paymentResult.data as Payment | null;
  const totalPaise = Number(order.subtotal_paise);
  const paid = hasFullPaymentRecord(totalPaise, payment ? Number(payment.amount_paise) : null);
  const lowStockWarnings = items.filter((item) => {
    const row = inventoryMap.get(item.variant_id);
    return row && row.on_hand - row.reserved <= row.low_stock_threshold;
  });

  return <DashboardFrame email={user.email ?? "Owner"} shopId={shop.id} shopName={shop.name} shops={shops} active="orders">
    <div className="page-heading"><Link className="back-link" href={`/dashboard/orders?shop=${shop.id}`}>← Orders</Link><div className="welcome-row"><div><p className="eyebrow">ORDER DETAIL</p><h1>{order.display_number}</h1><p className="muted">Created {new Date(order.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}</p></div><span className="status active-status">{order.status.replaceAll("_", " ")}</span></div></div>
    <StatusNotice message={query.message} error={query.error} />
    <section className="content-card"><div className="card-heading"><div><p className="eyebrow">CUSTOMER</p><h2>{order.customer_name_snapshot || "Walk-in customer"}</h2><p className="muted">{order.customer_phone_snapshot || "No phone provided"}{order.customer_id ? " · Saved customer" : " · Order-only details"}</p></div><span className="count-pill">{order.channel.replaceAll("_", " ")}</span></div>
      <div className="table-wrap"><table><thead><tr><th>Product</th><th>Variant</th><th>Quantity</th><th>Unit price</th><th>Subtotal</th></tr></thead><tbody>{items.map((item) => {
        const variant = variantMap.get(item.variant_id);
        const productName = variant ? productNames.get(variant.product_id) ?? "Archived product" : "Product";
        return <tr key={item.id}><td><strong>{productName}</strong></td><td>{variant?.label ?? "Archived variant"}</td><td>{item.quantity} {variant?.stock_unit}</td><td>{formatPaise(Number(item.unit_price_paise))}</td><td><strong>{formatPaise(Number(item.line_total_paise))}</strong></td></tr>;
      })}</tbody><tfoot><tr><th colSpan={4}>Order total</th><th>{formatPaise(totalPaise)}</th></tr></tfoot></table></div>
    </section>
    <section className="content-card"><div className="card-heading"><div><p className="eyebrow">STOCK AND PAYMENT</p><h2>Order actions</h2><p className="muted">Confirmation reserves current stock. Completion requires full payment.</p></div></div>
      <div className="order-stock-list">{items.map((item) => {
        const variant = variantMap.get(item.variant_id);
        const row = inventoryMap.get(item.variant_id);
        const available = row ? row.on_hand - row.reserved : null;
        return <p key={item.id}><strong>{variant ? productNames.get(variant.product_id) ?? "Product" : "Product"} · {variant?.label ?? "Variant"}</strong><span>{available === null ? "Inventory not initialized" : `System stock (recorded): ${row?.on_hand} on hand · ${row?.reserved} reserved · ${available} available ${variant?.stock_unit}`}</span></p>;
      })}</div>
      {order.status === "pending_approval" && <form action={confirmOwnerOrder} className="order-action-form">
        <input type="hidden" name="shop_id" value={shop.id} /><input type="hidden" name="order_id" value={order.id} /><input type="hidden" name="version" value={order.version} />
        {lowStockWarnings.length > 0 && <label className="order-confirm-check"><input type="checkbox" name="acknowledge_low_stock" required /> I have checked the shelf for the low-stock items above.</label>}
        <SubmitButton className="button button-primary" pendingLabel="Confirming…">Confirm and reserve stock</SubmitButton>
      </form>}
      {order.status === "confirmed" && <div className="order-payment-box">
        {payment ? <p className="form-success" role="status">Full payment recorded: {formatPaise(Number(payment.amount_paise))} by {payment.method.toUpperCase()} on {new Date(payment.recorded_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}.</p> : <>
          <p className="muted">Payment can be recorded at pickup or delivery. The required full amount is <strong>{formatPaise(totalPaise)}</strong>{totalPaise === 0 ? "; record the zero-value payment using Other." : "."}</p>
          <form action={recordOrderPayment} className="order-action-form"><input type="hidden" name="shop_id" value={shop.id} /><input type="hidden" name="order_id" value={order.id} /><label>Payment method<select name="method" defaultValue={totalPaise === 0 ? "other" : "cash"} required>{totalPaise === 0 ? <option value="other">Other</option> : <><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="other">Other</option></>}</select></label><SubmitButton className="button button-secondary" pendingLabel="Recording…">Record full payment</SubmitButton></form>
        </>}
        {paid && <form action={completePaidOrder} className="order-action-form"><input type="hidden" name="shop_id" value={shop.id} /><input type="hidden" name="order_id" value={order.id} /><SubmitButton className="button button-primary" pendingLabel="Completing…">Mark completed</SubmitButton></form>}
        {payment
          ? <p className="muted order-cancel-blocked">This paid order cannot be cancelled until payment reversal handling is available.</p>
          : <OrderCancelForm shopId={shop.id} orderId={order.id} displayNumber={order.display_number} includeReason />}
      </div>}
      {order.status === "completed" && <p className="form-success" role="status">Order completed. Payment: {payment ? `${formatPaise(Number(payment.amount_paise))} by ${payment.method.toUpperCase()}` : "payment record missing; review required"}.</p>}
    </section>
    <section className="content-card"><div className="card-heading"><div><p className="eyebrow">AUDIT HISTORY</p><h2>Status history</h2></div></div>
      {(eventsResult.data ?? []).map((event, index) => <p className="order-history-event" key={`${event.created_at}-${index}`}><strong>{event.to_status.replaceAll("_", " ")}</strong><span>{new Date(event.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}</span></p>)}
    </section>
    <footer className="footer-note">OrderPilot <span>·</span> {shop.currency_code}</footer>
  </DashboardFrame>;
}
