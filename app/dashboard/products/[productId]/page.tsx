import Link from "next/link";
import { archiveProduct, saveVariant, updateProduct } from "@/app/actions/catalog";
import { DashboardFrame } from "@/components/dashboard-frame";
import { StatusNotice } from "@/components/status-notice";
import { SubmitButton } from "@/components/submit-button";
import { getOwnerShops } from "@/lib/supabase/owner";

export const instant = false;

type Product = { id: string; name: string; short_description: string | null; brand: string | null; category: string | null; active: boolean };
type Variant = { id: string; label: string; dimension: string; sell_mode: string; pack_size_base: number | null; pack_size_unit: string | null; stock_unit: string; price_paise: number; sku: string | null; active: boolean };
const units = ["piece", "kg", "gram", "litre", "ml", "packet"];
const price = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(paise) / 100);

function VariantForm({ shopId, productId, variant }: { shopId: string; productId: string; variant?: Variant }) {
  const packaged = variant?.sell_mode === "packaged";
  const unitsId = `approved-stock-units-${variant?.id ?? "new"}`;
  return <form action={saveVariant} className="variant-form">
    <input type="hidden" name="shop_id" value={shopId} />
    <input type="hidden" name="product_id" value={productId} />
    <input type="hidden" name="variant_id" value={variant?.id ?? ""} />
    <label>Variant label<input name="label" defaultValue={variant?.label ?? ""} placeholder="e.g. 1 kg bag" maxLength={120} required /></label>
    <label>Dimension<select name="dimension" defaultValue={variant?.dimension ?? "mass"}><option value="mass">Mass</option><option value="volume">Volume</option><option value="count">Count</option></select></label>
    <label>Sell mode<select name="sell_mode" defaultValue={variant?.sell_mode ?? "loose"}><option value="loose">Loose</option><option value="packaged">Packaged</option></select></label>
    <label>Unit for loose stock<input name="stock_unit" list={unitsId} defaultValue={packaged ? "packet" : variant?.stock_unit ?? "piece"} placeholder="Choose or enter a custom unit" /></label>
    <label>Pack size<input name="pack_size" type="number" min="0.001" step="0.001" defaultValue={variant?.pack_size_base ?? ""} placeholder="Only for packaged variants" /></label>
    <label>Pack content unit<input name="pack_size_unit" list={unitsId} defaultValue={variant?.pack_size_unit ?? ""} placeholder="e.g. gram, ml, piece" /></label>
    <label>Price (₹)<input name="price_rupees" inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" defaultValue={variant ? (Number(variant.price_paise) / 100).toFixed(2) : ""} placeholder="0.00" required /></label>
    <label>SKU <span className="optional">optional</span><input name="sku" defaultValue={variant?.sku ?? ""} maxLength={80} /></label>
    <datalist id={unitsId}>{units.map((unit) => <option key={unit} value={unit} />)}</datalist>
    <div className="variant-form-foot"><p className="muted">Common units: {units.join(", ")}. You can enter a custom shop unit. Packaged stock is counted in whole packets.</p><SubmitButton className="button button-primary" pendingLabel={variant ? "Saving…" : "Adding…"}>{variant ? "Save variant" : "Add variant"}</SubmitButton></div>
  </form>;
}

export default async function ProductDetailPage({ params, searchParams }: { params: Promise<{ productId: string }>; searchParams: Promise<{ shop?: string; message?: string; error?: string }> }) {
  const [{ productId }, query] = await Promise.all([params, searchParams]);
  const { supabase, user, shops, shop } = await getOwnerShops(query.shop);
  const [productResult, variantsResult] = await Promise.all([
    supabase.from("products").select("id,name,short_description,brand,category,active").eq("shop_id", shop.id).eq("id", productId).maybeSingle<Product>(),
    supabase.from("product_variants")
      .select("id,label,dimension,sell_mode,pack_size_base,pack_size_unit,stock_unit,price_paise,sku,active")
      .eq("shop_id", shop.id).eq("product_id", productId).order("created_at"),
  ]);
  const { data, error } = productResult;
  if (error || !data) return <DashboardFrame email={user.email ?? "Owner"} shopId={shop.id} shopName={shop.name} shops={shops} active="products"><div className="page-heading"><Link className="back-link" href={`/dashboard/products?shop=${shop.id}`}>← Products</Link><h1>Product not found</h1><p className="muted">This product is not available in the selected shop.</p></div></DashboardFrame>;
  const { data: variantData, error: variantError } = variantsResult;
  if (variantError) throw new Error("Could not load product variants.");
  const variants = (variantData ?? []) as Variant[];

  return <DashboardFrame email={user.email ?? "Owner"} shopId={shop.id} shopName={shop.name} shops={shops} active="products">
    <div className="page-heading"><Link className="back-link" href={`/dashboard/products?shop=${shop.id}`}>← Products</Link><div className="welcome-row"><div><p className="eyebrow">PRODUCT DETAILS</p><h1>{data.name}</h1><p className="muted">Edit product details and manage its variants.</p></div><span className={data.active ? "status active-status" : "status inactive-status"}>{data.active ? "Active" : "Archived"}</span></div></div>
    <StatusNotice message={query.message} error={query.error} />
    <section className="content-card"><div className="card-heading"><div><p className="eyebrow">PRODUCT</p><h2>Product details</h2></div></div>
      <form action={updateProduct} className="catalog-form">
        <input type="hidden" name="shop_id" value={shop.id} /><input type="hidden" name="product_id" value={productId} />
        <label>Product name<input name="name" defaultValue={data.name} maxLength={160} required /></label>
        <label>Description<input name="description" defaultValue={data.short_description ?? ""} maxLength={500} /></label>
        <label>Brand<input name="brand" defaultValue={data.brand ?? ""} maxLength={120} /></label>
        <label>Category<input name="category" defaultValue={data.category ?? ""} maxLength={120} /></label>
        <SubmitButton className="button button-primary">Save product</SubmitButton>
      </form>
      {data.active && <form action={archiveProduct} className="archive-row"><input type="hidden" name="shop_id" value={shop.id} /><input type="hidden" name="product_id" value={productId} /><p className="muted">Archiving hides this product from the active catalogue and keeps its history.</p><SubmitButton className="button button-danger" pendingLabel="Archiving…">Archive product</SubmitButton></form>}
    </section>
    <section className="content-card"><div className="card-heading"><div><p className="eyebrow">SELLABLE OPTIONS</p><h2>Variants</h2><p className="muted">Prices are stored as whole paise. Each variant has its own price and stock unit.</p></div><span className="count-pill">{variants.length} total</span></div>
      {variants.map((variant) => <details className="variant-card" key={variant.id}><summary><span><strong>{variant.label}</strong><small>{variant.sell_mode === "packaged" ? `${variant.pack_size_base} ${variant.pack_size_unit} per packet` : `Loose · ${variant.stock_unit}`}</small></span><span className="variant-price">{price(variant.price_paise)}</span><span className="chevron">Edit⌄</span></summary><VariantForm shopId={shop.id} productId={productId} variant={variant} /></details>)}
      {data.active && <details className="variant-card add-variant-card"><summary><span><strong>+ Add another variant</strong><small>Set unit, sell mode and price</small></span><span className="chevron">Open⌄</span></summary><VariantForm shopId={shop.id} productId={productId} /> </details>}
      {!variants.length && <div className="empty-state"><span className="empty-icon">◈</span><strong>No variants yet</strong><p>Add a variant to set a price and make this product available for inventory tracking.</p></div>}
    </section>
    <footer className="footer-note">OrderPilot <span>·</span> {shop.currency_code}</footer>
  </DashboardFrame>;
}
