import Link from "next/link";
import { DashboardFrame } from "@/components/dashboard-frame";
import { OwnerOrderForm, type CustomerChoice, type OrderVariantChoice } from "@/components/owner-order-form";
import { StatusNotice } from "@/components/status-notice";
import { getOwnerShops } from "@/lib/supabase/owner";

export const instant = false;

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<{ shop?: string; error?: string }> }) {
  const params = await searchParams;
  const { supabase, user, shops, shop } = await getOwnerShops(params.shop);
  const [productsResult, variantsResult, customersResult] = await Promise.all([
    supabase.from("products").select("id,name,brand").eq("shop_id", shop.id).eq("active", true).order("name"),
    supabase.from("product_variants").select("id,product_id,label,stock_unit,sell_mode,price_paise,active").eq("shop_id", shop.id).eq("active", true).order("label"),
    supabase.from("customers").select("id,name,phone").eq("shop_id", shop.id).is("archived_at", null).order("name"),
  ]);
  if (productsResult.error || variantsResult.error || customersResult.error) {
    throw new Error("Could not load the order form.");
  }
  const products = productsResult.data ?? [];
  const productMap = new Map(products.map((product) => [product.id, product]));
  const variantRows = (variantsResult.data ?? []).filter((variant) => productMap.has(variant.product_id));
  const variantIds = variantRows.map((variant) => variant.id);
  let inventoryByVariant = new Map<string, { on_hand: number; reserved: number }>();
  if (variantIds.length) {
    const { data, error } = await supabase.from("inventory")
      .select("variant_id,on_hand,reserved").eq("shop_id", shop.id).in("variant_id", variantIds);
    if (error) throw new Error("Could not load current inventory.");
    inventoryByVariant = new Map((data ?? []).map((row) => [row.variant_id, { on_hand: Number(row.on_hand), reserved: Number(row.reserved) }]));
  }
  const variants: OrderVariantChoice[] = variantRows.map((variant) => {
    const product = productMap.get(variant.product_id)!;
    const inventory = inventoryByVariant.get(variant.id);
    return {
      id: variant.id,
      productId: variant.product_id,
      productName: product.name,
      brand: product.brand,
      label: variant.label,
      stockUnit: variant.stock_unit,
      sellMode: variant.sell_mode,
      pricePaise: Number(variant.price_paise),
      onHand: inventory?.on_hand ?? null,
      reserved: inventory?.reserved ?? null,
    };
  });
  const customers = (customersResult.data ?? []) as CustomerChoice[];

  return <DashboardFrame email={user.email ?? "Owner"} shopId={shop.id} shopName={shop.name} shops={shops} active="orders">
    <div className="page-heading"><Link className="back-link" href={`/dashboard/orders?shop=${shop.id}`}>← Orders</Link><div className="welcome-row"><div><p className="eyebrow">NEW ORDER</p><h1>Create order</h1><p className="muted">Order creation does not reserve stock. Review the order and confirm it when ready.</p></div></div></div>
    <StatusNotice error={params.error} />
    {variants.length ? <section className="content-card"><OwnerOrderForm shopId={shop.id} variants={variants} customers={customers} /></section> : <section className="content-card empty-state"><strong>No active product variants</strong><p>Add a product variant and initialize inventory before creating an order.</p><Link className="button button-primary" href={`/dashboard/products?shop=${shop.id}`}>Open products</Link></section>}
    <footer className="footer-note">OrderPilot <span>·</span> {shop.currency_code}</footer>
  </DashboardFrame>;
}
