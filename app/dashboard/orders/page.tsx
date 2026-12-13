import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { DashboardFrame } from "@/components/dashboard-frame";
import { OrderCancelForm } from "@/components/order-cancel-form";
import { StatusNotice } from "@/components/status-notice";
import { resolveOrdersListing } from "@/lib/dashboard-order-data";
import { formatPaise } from "@/lib/order-rules";
import {
  countOrdersByStatus,
  filterOrdersByStatus,
  getOrderStatusLabel,
  isOrderCancellationEligible,
  orderStatusFilters,
  parseOrderStatusFilter,
  unavailableOrderStages,
} from "@/lib/order-status";
import { getOwnerShops } from "@/lib/supabase/owner";

export const instant = false;

type Order = {
  id: string;
  display_number: string;
  channel: string;
  status: string;
  customer_name_snapshot: string | null;
  subtotal_paise: number;
  created_at: string;
};

type OrdersPageProps = { searchParams: Promise<{ shop?: string; status?: string | string[]; message?: string; error?: string }> };

function OrdersLoading() {
  return <main className="page-content" aria-busy="true"><p className="muted">Loading orders…</p></main>;
}

export default function OrdersPage(props: OrdersPageProps) {
  return <Suspense fallback={<OrdersLoading />}><OrdersContent {...props} /></Suspense>;
}

async function OrdersContent({ searchParams }: OrdersPageProps) {
  await connection();
  const params = await searchParams;
  const { supabase, user, shops, shop } = await getOwnerShops(params.shop);
  const { data, error } = await supabase.from("orders")
    .select("id,display_number,channel,status,customer_name_snapshot,subtotal_paise,created_at")
    .eq("shop_id", shop.id).order("created_at", { ascending: false });
  const { orderManagementPending, orders } = resolveOrdersListing({ data: data as Order[] | null, error });
  const statusFilter = parseOrderStatusFilter(params.status);
  const statusCounts = countOrdersByStatus(orders);
  const visibleOrders = filterOrdersByStatus(orders, statusFilter);
  const confirmedIds = orders.filter((order) => order.status === "confirmed").map((order) => order.id);
  let paidOrderIds = new Set<string>();
  if (!orderManagementPending && confirmedIds.length) {
    const { data: payments, error: paymentsError } = await supabase.from("order_payments")
      .select("order_id").eq("shop_id", shop.id).in("order_id", confirmedIds);
    if (paymentsError) throw new Error("Could not load payment status for orders.");
    paidOrderIds = new Set((payments ?? []).map((payment) => payment.order_id));
  }

  return <DashboardFrame email={user.email ?? "Owner"} shopId={shop.id} shopName={shop.name} shops={shops} active="orders">
    <div className="welcome-row"><div><p className="eyebrow">ORDER MANAGEMENT</p><h1>Orders</h1><p className="muted">Create orders, confirm availability and review payment status.</p></div>{!orderManagementPending && <Link className="button button-primary" href={`/dashboard/orders/new?shop=${shop.id}`}>＋ Create order</Link>}</div>
    <StatusNotice message={params.message} error={params.error} />
    <section className="content-card"><div className="card-heading"><div><p className="eyebrow">ORDER HISTORY</p><h2>{orderManagementPending ? "Orders" : statusFilter === "all" ? `${orders.length} orders` : `${visibleOrders.length} of ${orders.length} orders`}</h2><p className="muted">Orders are listed newest first. Stock is reserved only after confirmation.</p></div></div>
      {orderManagementPending ? <div className="empty-state compact-state"><strong>Order management setup pending</strong><p>The Order Management database migration has not been applied yet. Orders will appear here after setup.</p></div> : <>
      <nav className="order-status-filters" aria-label="Filter orders by status">
        {orderStatusFilters.map((filter) => (
          <Link
            key={filter.value}
            href={`/dashboard/orders?shop=${encodeURIComponent(shop.id)}${filter.value === "all" ? "" : `&status=${filter.value}`}`}
            className={`order-status-filter${statusFilter === filter.value ? " selected" : ""}`}
            aria-current={statusFilter === filter.value ? "page" : undefined}
          >
            {filter.label}<span>{filter.value === "all" ? orders.length : statusCounts[filter.value] ?? 0}</span>
          </Link>
        ))}
        {unavailableOrderStages.map((stage) => <span className="order-status-filter unavailable" aria-disabled="true" key={stage}>{stage}<span>—</span></span>)}
      </nav>
      <p className="order-status-note">Preparing, Ready for Pickup, and Out for Delivery filters are unavailable because those states are not part of the current order workflow.</p>
      {visibleOrders.length ? <div className="table-wrap"><table><thead><tr><th>Order</th><th>Customer</th><th>Channel</th><th>Status</th><th>Total</th><th>Created</th><th>Actions</th></tr></thead><tbody>{visibleOrders.map((order) => <tr key={order.id}>
        <td><strong>{order.display_number}</strong></td>
        <td>{order.customer_name_snapshot || "Walk-in"}</td>
        <td>{order.channel.replaceAll("_", " ")}</td>
        <td><span className={order.status === "confirmed" ? "status active-status" : order.status === "cancelled" || order.status === "rejected" ? "status inactive-status" : "status low-status"}>{getOrderStatusLabel(order.status)}</span></td>
        <td><strong>{formatPaise(Number(order.subtotal_paise))}</strong></td>
        <td>{new Date(order.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}</td>
        <td><div className="order-row-actions"><Link className="table-action" href={`/dashboard/orders/${order.id}?shop=${shop.id}`}>Open →</Link>{isOrderCancellationEligible(order.status, paidOrderIds.has(order.id)) && <OrderCancelForm shopId={shop.id} orderId={order.id} displayNumber={order.display_number} />}</div></td>
      </tr>)}</tbody></table></div> : <div className="empty-state"><span className="empty-icon">▧</span><strong>{statusFilter === "all" ? "No orders yet" : `No ${getOrderStatusLabel(statusFilter).toLowerCase()} orders`}</strong><p>{statusFilter === "all" ? "Create an order by selecting products and quantities. Current catalogue prices are used and stock is checked at confirmation." : "Try another status filter to see more orders."}</p>{statusFilter === "all" && <Link className="button button-primary" href={`/dashboard/orders/new?shop=${shop.id}`}>Create order</Link>}</div>}
      </>}
    </section>
    <footer className="footer-note">OrderPilot <span>·</span> {shop.currency_code} · {user.email}</footer>
  </DashboardFrame>;
}
