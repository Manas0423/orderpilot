"use client";

import { useState } from "react";
import { saveVariant } from "@/app/actions/catalog";
import { SubmitButton } from "@/components/submit-button";
import { STOCK_UNITS } from "@/lib/catalog-rules";

type Variant = {
  id: string;
  label: string;
  dimension: string;
  sell_mode: string;
  pack_size_base: number | null;
  pack_size_unit: string | null;
  stock_unit: string;
  price_paise: number;
  sku: string | null;
};

export function VariantForm({ shopId, productId, variant }: { shopId: string; productId: string; variant?: Variant }) {
  const [sellMode, setSellMode] = useState(variant?.sell_mode === "packaged" ? "packaged" : "loose");
  const packaged = sellMode === "packaged";
  const listId = `approved-stock-units-${variant?.id ?? "new"}`;

  return (
    <form action={saveVariant} className="variant-form">
      <input type="hidden" name="shop_id" value={shopId} />
      <input type="hidden" name="product_id" value={productId} />
      <input type="hidden" name="variant_id" value={variant?.id ?? ""} />
      <input type="hidden" name="sell_mode" value={sellMode} />
      <label>Variant name<input name="label" defaultValue={variant?.label ?? ""} placeholder="e.g. 1 kg bag" maxLength={120} required /></label>
      <label>Dimension<select name="dimension" defaultValue={variant?.dimension ?? "mass"}><option value="mass">Mass</option><option value="volume">Volume</option><option value="count">Count</option></select></label>
      <label>Variant type<select value={sellMode} onChange={(event) => setSellMode(event.target.value)}><option value="loose">Loose</option><option value="packaged">Packaged</option></select></label>
      {packaged ? (
        <>
          <label>Pack size<input name="pack_size" type="number" min="0.001" step="0.001" defaultValue={variant?.pack_size_base ?? ""} required /></label>
          <label>Pack content unit<input name="pack_size_unit" list={listId} defaultValue={variant?.pack_size_unit ?? ""} placeholder="kilogram, gram, litre…" required /></label>
        </>
      ) : (
        <label>Unit<input name="stock_unit" list={listId} defaultValue={variant && variant.sell_mode !== "packaged" ? variant.stock_unit : "piece"} placeholder="Choose a unit or type a custom one" required /></label>
      )}
      <label>Price (₹)<input name="price_rupees" inputMode="decimal" defaultValue={variant ? (Number(variant.price_paise) / 100).toFixed(2) : ""} placeholder="0.00" required /></label>
      <label>SKU <span className="optional">optional</span><input name="sku" defaultValue={variant?.sku ?? ""} maxLength={80} /></label>
      <datalist id={listId}>{STOCK_UNITS.map((unit) => <option key={unit.value} value={unit.value}>{unit.label}</option>)}</datalist>
      <div className="variant-form-foot">
        <p className="muted">{packaged ? "Packaged stock is counted in whole packets. The price is saved in paise." : "Loose variants have no pack size. You can type a custom unit. The price is saved in paise."}</p>
        <SubmitButton className="button button-primary">{variant ? "Save variant" : "Add variant"}</SubmitButton>
      </div>
    </form>
  );
}
