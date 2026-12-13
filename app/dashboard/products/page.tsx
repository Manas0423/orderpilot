import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { createProduct } from "@/app/actions/catalog";
import { DashboardFrame } from "@/components/dashboard-frame";
import { StatusNotice } from "@/components/status-notice";
import { SubmitButton } from "@/components/submit-button";
import { getOwnerShops } from "@/lib/supabase/owner";

export const instant = false;

type Product = { id: string; name: string; short_description: string | null; brand: string | null; category: string | null; active: boolean; created_at: string };
type ProductVariantPrice = {
  price_paise: number;
  active: boolean;
};
type ProductWithVariantPrices = Product & { product_variants: ProductVariantPrice[] | null };
type ProductsPageProps = { searchParams: Promise<{ shop?: string; q?: string; archived?: string; message?: string; error?: string }> };

function ProductsLoading() {
  return <main className="page-content" aria-busy="true"><p className="muted">Loading products…</p></main>;
}

export default function ProductsPage(props: ProductsPageProps) {
  return <Suspense fallback={<ProductsLoading />}><ProductsContent {...props} /></Suspense>;
}

async function ProductsContent({ searchParams }: ProductsPageProps) {
  await connection();
  const params = await searchParams;
  const { supabase, user, shops, shop } = await getOwnerShops(params.shop);
  const query = (params.q ?? "").trim().slice(0, 80);
  const archived = params.archived === "1";
  let request = supabase.from("products").select("id,name,short_description,brand,category,active,created_at,product_variants(price_paise,active)", { count: "exact" })
    .eq("shop_id", shop.id).eq("active", !archived).order("name").limit(100);
  if (query) request = request.ilike("name", `%${query}%`);
  const { data, count, error } = await request;
  if (error) throw new Error("Could not load products.");
  const products = (data ?? []) as ProductWithVariantPrices[];
  const pricesByProduct = new Map(products.map((product) => [
    product.id,
    (product.product_variants ?? [])
      .filter((variant) => variant.active)
      .map((variant) => Number(variant.price_paise)),
  ]));

  const formatPrice = (paise: number) => new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(paise / 100);

  const getProductPrice = (productId: string) => {
    const prices = pricesByProduct.get(productId) ?? [];
    if (!prices.length) return "—";
    const minPrice = Math.min(...prices);
    if (prices.length === 1) return formatPrice(minPrice);
    return `${formatPrice(minPrice)} – ${formatPrice(Math.max(...prices))}`;
  };

  return <DashboardFrame email={user.email ?? "Owner"} shopId={shop.id} shopName={shop.name} shops={shops} active="products">
    <div className="welcome-row"><div><p className="eyebrow">CATALOGUE</p><h1>Products</h1><p className="muted">Manage product details and their sellable variants.</p></div><Link className="button button-secondary" href={`/dashboard/inventory?shop=${shop.id}`}>Open inventory →</Link></div>
    <StatusNotice message={params.message} error={params.error} />
    <section className="content-card"><div className="card-heading"><div><p className="eyebrow">NEW ITEM</p><h2>Add a product</h2><p className="muted">Name is required. Details can be added now or later.</p></div></div>
      <form action={createProduct} className="catalog-form">
        <input type="hidden" name="shop_id" value={shop.id} />
        <label>Product name<input name="name" minLength={1} maxLength={160} required /></label>
        <label>Description<input name="description" maxLength={500} /></label>
        <label>Brand<input name="brand" maxLength={120} /></label>
        <label>Category<input name="category" maxLength={120} /></label>
        <SubmitButton className="button button-primary" pendingLabel="Adding…">Add product</SubmitButton>
      </form>
    </section>
    <section className="content-card"><div className="card-heading"><div><p className="eyebrow">YOUR SHOP</p><h2>{archived ? "Archived products" : "Product list"}</h2><p className="muted">{count ?? products.length} {archived ? "archived" : "active"} products{query ? ` matching “${query}”` : ""}.</p></div><Link className="count-pill" href={`/dashboard/products?shop=${shop.id}${archived ? "" : "&archived=1"}`}>{archived ? "View active" : "View archived"}</Link></div>
      <form className="search-form" action="/dashboard/products" method="get"><input type="hidden" name="shop" value={shop.id} />{archived && <input type="hidden" name="archived" value="1" />}<label className="sr-only" htmlFor="product-search">Search products by name</label><input id="product-search" name="q" defaultValue={query} placeholder="Search by product name" /><button className="button button-secondary" type="submit">Search</button>{query && <Link className="clear-link" href={`/dashboard/products?shop=${shop.id}${archived ? "&archived=1" : ""}`}>Clear</Link>}</form>
      {products.length ? <div className="table-wrap"><table><thead><tr><th>Product</th><th>Price</th><th>Brand</th><th>Category</th><th>Status</th><th /></tr></thead><tbody>{products.map((product) => <tr key={product.id}><td><span className="product-avatar">{product.name.slice(0, 1).toUpperCase()}</span><span className="table-product"><strong>{product.name}</strong>{product.short_description && <small>{product.short_description}</small>}</span></td><td>{getProductPrice(product.id)}</td><td>{product.brand || "—"}</td><td>{product.category || "—"}</td><td><span className={product.active ? "status active-status" : "status inactive-status"}>{product.active ? "Active" : "Archived"}</span></td><td><Link className="table-action" href={`/dashboard/products/${product.id}?shop=${shop.id}`}>{archived ? "View" : "Edit / variants"} →</Link></td></tr>)}</tbody></table></div> : <div className="empty-state"><span className="empty-icon">▦</span><strong>{query ? "No matching products" : archived ? "No archived products" : "Your catalogue is empty"}</strong><p>{query ? "Try a different product name." : "Add a product above, then add one or more variants and starting stock."}</p></div>}
    </section>
    <footer className="footer-note">OrderPilot <span>·</span> {shop.currency_code} · {user.email}</footer>
  </DashboardFrame>;
}
