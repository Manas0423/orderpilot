import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { updateThreshold } from "@/app/actions/catalog";
import { DashboardFrame } from "@/components/dashboard-frame";
import { InitialStockForm } from "@/components/initial-stock-form";
import { InventoryAdjustmentForm } from "@/components/inventory-adjustment-form";
import { StatusNotice } from "@/components/status-notice";
import { SubmitButton } from "@/components/submit-button";
import { getOwnerShops } from "@/lib/supabase/owner";

export const instant = false;

type Product = { id: string; name: string; active: boolean };
type Variant = { id: string; product_id: string; label: string; stock_unit: string; sell_mode: string; active: boolean };
type Inventory = { variant_id: string; on_hand: number; reserved: number; low_stock_threshold: number; last_stock_verified_at: string | null; updated_at: string };
type LedgerEntry = { id: string; variant_id: string; txn_type: string; on_hand_delta: number; on_hand_after: number; reason_kind: string | null; reason_code: string | null; reason_text: string | null; created_at: string };

const quantity = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(Number(value));
const reasonLabels: Record<string, string> = { count_correction: "Count correction", damaged: "Damaged", lost: "Lost", found: "Found" };

type InventoryPageProps = { searchParams: Promise<{ shop?: string; message?: string; error?: string }> };

function InventoryLoading() {
  return <main className="page-content" aria-busy="true"><p className="muted">Loading inventory…</p></main>;
}

export default function InventoryPage(props: InventoryPageProps) {
  return <Suspense fallback={<InventoryLoading />}><InventoryContent {...props} /></Suspense>;
}

async function InventoryContent({ searchParams }: InventoryPageProps) {
  await connection();
  const params = await searchParams;
  const { supabase, user, shops, shop } = await getOwnerShops(params.shop);
  const [productResult, variantResult, historyResult] = await Promise.all([
    supabase.from("products").select("id,name,active").eq("shop_id", shop.id).order("name"),
    supabase.from("product_variants").select("id,product_id,label,stock_unit,sell_mode,active").eq("shop_id", shop.id).order("label"),
    supabase.from("inventory_ledger")
      .select("id,variant_id,txn_type,on_hand_delta,on_hand_after,reason_kind,reason_code,reason_text,created_at")
      .eq("shop_id", shop.id).order("created_at", { ascending: false }).limit(30),
  ]);
  const { data: productData, error: productError } = productResult;
  if (productError) throw new Error("Could not load catalogue.");
  const products = (productData ?? []) as Product[];
  const productMap = new Map(products.map((product) => [product.id, product.name]));
  const activeProductIds = new Set(products.filter((product) => product.active).map((product) => product.id));
  const { data: variantData, error: variantError } = variantResult;
  if (variantError) throw new Error("Could not load product variants.");
  const allVariants = (variantData ?? []) as Variant[];
  const variantMap = new Map(allVariants.map((variant) => [variant.id, variant]));
  const variants = allVariants.filter((variant) => variant.active && activeProductIds.has(variant.product_id));
  const variantIds = variants.map((variant) => variant.id);
  let inventory: Inventory[] = [];
  let history: LedgerEntry[] = [];
  if (historyResult.error) throw new Error("Could not load inventory history.");
  history = (historyResult.data ?? []) as LedgerEntry[];
  if (variantIds.length) {
    const inventoryResult = await supabase.from("inventory").select("variant_id,on_hand,reserved,low_stock_threshold,last_stock_verified_at,updated_at").eq("shop_id", shop.id).in("variant_id", variantIds);
    if (inventoryResult.error) throw new Error("Could not load inventory.");
    inventory = (inventoryResult.data ?? []) as Inventory[];
  }
  const inventoryMap = new Map(inventory.map((row) => [row.variant_id, row]));
  const adjustmentChoices = variants.flatMap((variant) => {
    const row = inventoryMap.get(variant.id);
    if (!row) return [];
    return [{ id: variant.id, label: variant.label, unit: variant.stock_unit, productName: productMap.get(variant.product_id) ?? "Product", onHand: Number(row.on_hand) }];
  });

  return <DashboardFrame email={user.email ?? "Owner"} shopId={shop.id} shopName={shop.name} shops={shops} active="inventory">
    <div className="welcome-row"><div><p className="eyebrow">STOCK CONTROL</p><h1>Inventory</h1><p className="muted">Starting stock, counted-stock corrections and permanent history.</p></div><Link className="button button-secondary" href={`/dashboard/products?shop=${shop.id}`}>Manage products →</Link></div>
    <StatusNotice message={params.message} error={params.error} />
    <section className="content-card"><div className="card-heading"><div><p className="eyebrow">CURRENT STOCK</p><h2>Product variants</h2><p className="muted">Available stock is on hand minus reserved. Inventory changes are written through database functions.</p></div><span className="count-pill">{variants.length} variants</span></div>
      {variants.length ? <div className="table-wrap"><table><thead><tr><th>Product / variant</th><th>On hand</th><th>Reserved</th><th>Available</th><th>Low-stock threshold</th><th>Stock setup</th></tr></thead><tbody>{variants.map((variant) => {
        const row = inventoryMap.get(variant.id);
        const productName = productMap.get(variant.product_id) ?? "Product";
        const available = row ? Number(row.on_hand) - Number(row.reserved) : null;
        return <tr key={variant.id}>
          <td><Link className="table-product" href={`/dashboard/products/${variant.product_id}?shop=${shop.id}`}><strong>{productName}</strong><small>{variant.label}</small></Link></td>
          <td>{row ? `${quantity(row.on_hand)} ${variant.stock_unit}` : "Not set"}</td>
          <td>{row ? `${quantity(row.reserved)} ${variant.stock_unit}` : "—"}</td>
          <td>{available === null ? "—" : <span className={available <= Number(row?.low_stock_threshold ?? 0) ? "status low-status" : "status active-status"}>{quantity(available)} {variant.stock_unit}</span>}</td>
          <td>{row ? <form action={updateThreshold} className="threshold-form"><input type="hidden" name="shop_id" value={shop.id} /><input type="hidden" name="variant_id" value={variant.id} /><label className="sr-only" htmlFor={`threshold-${variant.id}`}>Low stock threshold for {productName} {variant.label}</label><input id={`threshold-${variant.id}`} name="threshold" type="number" min="0" step="0.001" defaultValue={row.low_stock_threshold} /><span>{variant.stock_unit}</span><SubmitButton pendingLabel="Saving…">Save</SubmitButton></form> : "Set at stock setup"}</td>
          <td>{row ? <span className="status active-status">Tracked</span> : <details className="initial-stock-details"><summary>Record initial stock</summary><InitialStockForm shopId={shop.id} variantId={variant.id} /></details>}</td>
        </tr>;
      })}</tbody></table></div> : <div className="empty-state"><span className="empty-icon">▤</span><strong>No active variants</strong><p>Add products and variants before recording stock.</p><Link className="button button-primary" href={`/dashboard/products?shop=${shop.id}`}>Open products</Link></div>}
    </section>
    {adjustmentChoices.length > 0 && <section className="content-card"><div className="card-heading"><div><p className="eyebrow">COUNTED STOCK</p><h2>Adjust inventory</h2><p className="muted">Enter the actual count. Negative stock and counts below reserved stock are rejected.</p></div></div><InventoryAdjustmentForm shopId={shop.id} choices={adjustmentChoices} /></section>}
    <section className="content-card"><div className="card-heading"><div><p className="eyebrow">AUDIT TRAIL</p><h2>Inventory history</h2><p className="muted">Entries are append-only and retained indefinitely.</p></div><span className="count-pill">Latest {history.length}</span></div>
      {history.length ? <div className="table-wrap"><table><thead><tr><th>When</th><th>Product / variant</th><th>Event</th><th>Change</th><th>On hand after</th><th>Reason</th></tr></thead><tbody>{history.map((entry) => {
        const variant = variantMap.get(entry.variant_id);
        const reason = entry.reason_kind === "predefined" ? reasonLabels[entry.reason_code ?? ""] ?? entry.reason_code : entry.reason_text;
        return <tr key={entry.id}><td>{new Date(entry.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</td><td><strong>{variant ? productMap.get(variant.product_id) ?? "Archived product" : "Variant"}</strong><small className="table-sub">{variant?.label ?? "Archived variant"}</small></td><td>{entry.txn_type.replaceAll("_", " ")}</td><td>{entry.on_hand_delta > 0 ? "+" : ""}{quantity(entry.on_hand_delta)} {variant?.stock_unit}</td><td>{quantity(entry.on_hand_after)} {variant?.stock_unit}</td><td>{reason || "—"}</td></tr>;
      })}</tbody></table></div> : <div className="empty-state"><span className="empty-icon">⌁</span><strong>No inventory history yet</strong><p>Initial stock and every counted-stock adjustment will appear here.</p></div>}
    </section>
    <footer className="footer-note">OrderPilot <span>·</span> {shop.currency_code} · {user.email}</footer>
  </DashboardFrame>;
}
