import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { DashboardFrame } from "@/components/dashboard-frame";
import { StatusNotice } from "@/components/status-notice";
import { resolveDashboardOrders } from "@/lib/dashboard-order-data";
import { getOwnerShops } from "@/lib/supabase/owner";
import styles from "./dashboard.module.css";

export const instant = false;

type Product = { id: string; name: string; category: string | null; active: boolean };
type InventoryRow = { on_hand: number; reserved: number; low_stock_threshold: number };
type MetricIconName = "products" | "inventory" | "attention" | "orders";
type DashboardPageProps = { searchParams: Promise<{ shop?: string; message?: string; error?: string }> };

function MetricIcon({ name }: { name: MetricIconName }) {
  const paths = {
    products: <><path d="m12 3 8.5 4.5v9L12 21l-8.5-4.5v-9L12 3Z" /><path d="m3.8 7.6 8.2 4.5 8.2-4.5M12 12.1V21" /></>,
    inventory: <><path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5v-9Z" /><path d="m4.2 7.7 7.8 4.4 7.8-4.4M12 12.1V21" /></>,
    attention: <><path d="M12 3 2.8 19h18.4L12 3Z" /><path d="M12 9v4m0 3h.01" /></>,
    orders: <><path d="M5 4h2l2.1 11.2a2 2 0 0 0 2 1.6h6.3a2 2 0 0 0 2-1.6L21 8H8" /><circle cx="11" cy="20" r="1" /><circle cx="18" cy="20" r="1" /></>,
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

function DashboardLoading() {
  return <main className={styles.loading} aria-busy="true"><p>Loading your shop overview…</p></main>;
}

export default function DashboardPage(props: DashboardPageProps) {
  return <Suspense fallback={<DashboardLoading />}><DashboardContent {...props} /></Suspense>;
}

async function DashboardContent({ searchParams }: DashboardPageProps) {
  await connection();
  const params = await searchParams;
  const { supabase, user, shops, shop } = await getOwnerShops(params.shop);
  const [productsResult, inventoryResult, ordersResult] = await Promise.all([
    supabase.from("products").select("id,name,category,active", { count: "exact" }).eq("shop_id", shop.id).eq("active", true).order("name").limit(8),
    supabase.from("inventory").select("on_hand,reserved,low_stock_threshold", { count: "exact" }).eq("shop_id", shop.id).order("updated_at", { ascending: false }).limit(8),
    supabase.from("orders").select("id,display_number,status,created_at", { count: "exact" }).eq("shop_id", shop.id).order("created_at", { ascending: false }).limit(5),
  ]);
  if (productsResult.error || inventoryResult.error) throw new Error("Could not load shop data.");
  const { orderManagementPending, recentOrders, orderCount } = resolveDashboardOrders(ordersResult);
  const products = (productsResult.data ?? []) as Product[];
  const inventory = (inventoryResult.data ?? []) as InventoryRow[];
  const lowStockCount = inventory.filter((item) => Number(item.on_hand) - Number(item.reserved) <= Number(item.low_stock_threshold)).length;
  const productCount = productsResult.count ?? products.length;
  const inventoryCount = inventoryResult.count ?? inventory.length;

  return <DashboardFrame email={user.email ?? "Owner"} shopId={shop.id} shopName={shop.name} shops={shops} active="overview">
    <div className={styles.overview}>
      <header className={styles.welcome}>
        <div><p className={styles.kicker}>SHOP OVERVIEW <span>·</span> {shop.currency_code} WORKSPACE</p><h1>Good to see you, <em>{shop.name}</em></h1><p className={styles.intro}>Here’s a clear view of what’s happening in your shop.</p></div>
        {!orderManagementPending && <Link className={styles.createOrderLink} href={`/dashboard/orders/new?shop=${shop.id}`}><span aria-hidden="true">＋</span> Create order</Link>}
        <div className={styles.shopNote}><span className={styles.noteMark}>✳</span><span><strong>Made for your shop</strong><small>Private owner workspace</small></span></div>
      </header>

      <StatusNotice message={params.message} error={params.error} />

      <section className={styles.metrics} aria-label="Shop summary">
        <article className={`${styles.metric} ${styles.metricBlue}`}><div className={styles.metricTop}><span>Active products</span><span className={styles.metricIcon}><MetricIcon name="products" /></span></div><strong>{productCount}</strong><small>In your catalogue</small></article>
        <article className={`${styles.metric} ${styles.metricGreen}`}><div className={styles.metricTop}><span>Inventory records</span><span className={styles.metricIcon}><MetricIcon name="inventory" /></span></div><strong>{inventoryCount}</strong><small>Tracked variants</small></article>
        <article className={`${styles.metric} ${styles.metricOrange}`}><div className={styles.metricTop}><span>Low stock in recent sample</span><span className={styles.metricIcon}><MetricIcon name="attention" /></span></div><strong>{lowStockCount}</strong><small>Among the latest {inventory.length} records</small></article>
        <article className={`${styles.metric} ${styles.metricPurple}`}><div className={styles.metricTop}><span>Orders</span><span className={styles.metricIcon}><MetricIcon name="orders" /></span></div><strong>{orderManagementPending ? "—" : orderCount}</strong><small>{orderManagementPending ? "Database setup pending" : "Across your shop"}</small></article>
      </section>

      <div className={styles.dashboardGrid}>
        <section className={styles.panel}>
          <div className={styles.panelHeading}><div><p className={styles.eyebrow}>ORDER MANAGEMENT</p><h2>Recent orders</h2><p>Review orders before stock is reserved.</p></div>{!orderManagementPending && <Link className={styles.panelLink} href={`/dashboard/orders?shop=${shop.id}`}>See all <span aria-hidden="true">→</span></Link>}</div>
          {orderManagementPending ? <div className={styles.setupNotice}><strong>Order management setup pending</strong><p>The order database migration has not been applied yet. Orders will appear here after setup.</p></div> : recentOrders.length ? <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>ORDER</th><th>STATUS</th><th>CREATED</th><th><span className={styles.srOnly}>Actions</span></th></tr></thead><tbody>{recentOrders.map((order) => <tr key={order.id}><td><strong>{order.display_number}</strong></td><td><span className={styles.orderStatus}>{order.status.replaceAll("_", " ")}</span></td><td>{new Date(order.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</td><td><Link className={styles.rowLink} href={`/dashboard/orders/${order.id}?shop=${shop.id}`}>Review <span aria-hidden="true">→</span></Link></td></tr>)}</tbody></table></div> : <div className={styles.emptyState}><p>No orders yet. Create an order using your catalogue.</p><Link className={styles.primaryLink} href={`/dashboard/orders/new?shop=${shop.id}`}>Create order <span aria-hidden="true">→</span></Link></div>}
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeading}><div><p className={styles.eyebrow}>YOUR CATALOGUE</p><h2>Products</h2><p>Active items in {shop.name}.</p></div><Link className={styles.panelLink} href={`/dashboard/products?shop=${shop.id}`}>View all <span aria-hidden="true">→</span></Link></div>
          {products.length ? <div className={styles.productList}>{products.slice(0, 5).map((product, index) => <Link className={styles.productRow} key={product.id} href={`/dashboard/products/${product.id}?shop=${shop.id}`}><span className={styles.productMark}>{product.name.slice(0, 1).toUpperCase()}</span><span className={styles.productCopy}><strong>{product.name}</strong><small>{product.category || "Uncategorised"}</small></span><span className={styles.productIndex}>{String(index + 1).padStart(2, "0")}</span></Link>)}</div> : <div className={styles.emptyState}><p>Your catalogue is empty. Add a product to get started.</p><Link className={styles.primaryLink} href={`/dashboard/products?shop=${shop.id}`}>Add product <span aria-hidden="true">→</span></Link></div>}
        </section>

        <section className={`${styles.panel} ${styles.inventoryPanel}`}>
          <div className={styles.panelHeading}><div><p className={styles.eyebrow}>STOCK CONTROL</p><h2>Inventory snapshot</h2><p>On-hand and reserved quantities stay server-authoritative.</p></div><Link className={styles.panelLink} href={`/dashboard/inventory?shop=${shop.id}`}>Manage stock <span aria-hidden="true">→</span></Link></div>
          <div className={styles.inventorySummary}><span className={styles.inventorySummaryIcon}><MetricIcon name="inventory" /></span><div><strong>{inventoryCount}</strong><small>inventory records in this shop</small></div><Link className={styles.primaryLink} href={`/dashboard/inventory?shop=${shop.id}`}>Open inventory <span aria-hidden="true">→</span></Link></div>
        </section>

        <section className={`${styles.panel} ${styles.shopPanel}`}>
          <div><p className={styles.eyebrow}>SHOP DETAILS</p><h2>{shop.name}</h2><p className={styles.shopDescription}>This workspace and its records are isolated to your owner account.</p></div>
          <div className={styles.shopMeta}><div><small>Currency</small><strong>{shop.currency_code}</strong></div><div><small>Owner account</small><strong className={styles.ownerEmail}>{user.email ?? "Owner"}</strong></div></div>
        </section>
      </div>
      <footer className={styles.footer}>OrderPilot <span>·</span> Your shop, in good order</footer>
    </div>
  </DashboardFrame>;
}
