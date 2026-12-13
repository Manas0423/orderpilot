"use client";

import { useMemo, useRef, useState } from "react";
import { createOwnerOrder } from "@/app/actions/orders";
import { SubmitButton } from "@/components/submit-button";
import { orderQuantityInputConstraints } from "@/lib/order-quantity-input";
import { formatPaise, lineTotalPaise } from "@/lib/order-rules";

export type OrderVariantChoice = {
  id: string;
  productId: string;
  productName: string;
  brand: string | null;
  label: string;
  stockUnit: string;
  sellMode: string;
  pricePaise: number;
  onHand: number | null;
  reserved: number | null;
};

export type CustomerChoice = { id: string; name: string; phone: string };
type Line = { key: number; productId: string; variantId: string; quantity: string };

export function OwnerOrderForm({ shopId, variants, customers }: {
  shopId: string;
  variants: OrderVariantChoice[];
  customers: CustomerChoice[];
}) {
  const keyRef = useRef<HTMLInputElement>(null);
  const lineCounter = useRef(1);
  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<Line[]>([{ key: 0, productId: "", variantId: "", quantity: "1" }]);
  const [customerId, setCustomerId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [saveCustomer, setSaveCustomer] = useState(false);

  const productChoices = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    const all = new Map<string, { id: string; name: string; brand: string | null }>();
    for (const variant of variants) {
      if (!term || `${variant.productName} ${variant.brand ?? ""}`.toLocaleLowerCase().includes(term)) {
        all.set(variant.productId, { id: variant.productId, name: variant.productName, brand: variant.brand });
      }
    }
    return [...all.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [search, variants]);

  const selectedCustomer = customers.find((customer) => customer.id === customerId);
  const itemPayload = lines.filter((line) => line.variantId).map((line) => ({
    variant_id: line.variantId,
    quantity: line.quantity,
  }));
  const totalPaise = itemPayload.reduce<bigint>((total, item) => {
    const choice = variants.find((variant) => variant.id === item.variant_id);
    const linePaise = choice ? lineTotalPaise(choice.pricePaise, item.quantity) : null;
    return total + BigInt(linePaise ?? 0);
  }, BigInt("0"));

  function updateLine(key: number, values: Partial<Line>) {
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...values } : line));
  }

  function addLine() {
    setLines((current) => [...current, { key: lineCounter.current++, productId: "", variantId: "", quantity: "1" }]);
  }

  return <form action={createOwnerOrder} className="owner-order-form" onSubmit={() => {
    if (keyRef.current && !keyRef.current.value) keyRef.current.value = globalThis.crypto.randomUUID();
  }}>
    <input type="hidden" name="shop_id" value={shopId} />
    <input ref={keyRef} type="hidden" name="idempotency_key" defaultValue="" />
    <input type="hidden" name="items" value={JSON.stringify(itemPayload)} />

    <section className="order-form-section">
      <div className="card-heading"><div><p className="eyebrow">CUSTOMER</p><h2>Customer details <span className="optional">optional for walk-ins</span></h2></div></div>
      {customers.length > 0 && <label className="order-customer-select">Link saved customer
        <select value={customerId} onChange={(event) => {
          const nextId = event.target.value;
          const saved = customers.find((customer) => customer.id === nextId);
          setCustomerId(nextId);
          if (saved) { setCustomerName(saved.name); setCustomerPhone(saved.phone); setSaveCustomer(false); }
          else { setCustomerName(""); setCustomerPhone(""); }
        }}>
          <option value="">Enter order-only details</option>
          {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name} · {customer.phone}</option>)}
        </select>
      </label>}
      <div className="order-customer-fields">
        <label>Customer name<input name="customer_name" value={customerName} onChange={(event) => setCustomerName(event.target.value)} maxLength={160} required={saveCustomer} readOnly={Boolean(selectedCustomer)} /></label>
        <label>Phone<input name="customer_phone" value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} maxLength={40} required={saveCustomer} readOnly={Boolean(selectedCustomer)} /></label>
      </div>
      {!selectedCustomer && <label className="order-save-customer"><input type="checkbox" name="save_customer" checked={saveCustomer} onChange={(event) => setSaveCustomer(event.target.checked)} /> Save as a customer profile (name and phone required)</label>}
      {selectedCustomer && <input type="hidden" name="customer_id" value={selectedCustomer.id} />}
    </section>

    <section className="order-form-section">
      <div className="card-heading"><div><p className="eyebrow">ORDER ITEMS</p><h2>Choose products and quantities</h2><p className="muted">Prices shown are current catalogue prices. The server re-reads prices when saving.</p></div></div>
      <label className="order-search">Search products<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by product or brand" /></label>
      <div className="owner-order-lines">
        {lines.map((line) => {
          const lineVariants = variants.filter((variant) => variant.productId === line.productId);
          const selectedVariant = variants.find((variant) => variant.id === line.variantId);
          const quantityConstraints = orderQuantityInputConstraints(selectedVariant?.sellMode);
          const available = selectedVariant && selectedVariant.onHand !== null && selectedVariant.reserved !== null
            ? Math.max(0, selectedVariant.onHand - selectedVariant.reserved) : null;
          const linePaise = selectedVariant ? lineTotalPaise(selectedVariant.pricePaise, line.quantity) : null;
          return <div className="owner-order-line" key={line.key}>
            <label>Product<select value={line.productId} onChange={(event) => updateLine(line.key, { productId: event.target.value, variantId: "" })} required>
              <option value="">Choose a product</option>
              {productChoices.map((product) => <option key={product.id} value={product.id}>{product.name}{product.brand ? ` · ${product.brand}` : ""}</option>)}
            </select></label>
            <label>Variant<select value={line.variantId} onChange={(event) => updateLine(line.key, { variantId: event.target.value })} required disabled={!line.productId}>
              <option value="">Choose a variant</option>
              {lineVariants.map((variant) => <option key={variant.id} value={variant.id}>{variant.label} · {formatPaise(variant.pricePaise)} / {variant.stockUnit}</option>)}
            </select></label>
            <label>Quantity<input type="number" {...quantityConstraints} value={line.quantity} onChange={(event) => updateLine(line.key, { quantity: event.target.value })} required /></label>
            <div className="order-line-total"><small>Subtotal</small><strong>{linePaise === null ? "—" : formatPaise(linePaise)}</strong>
              <small>{available === null ? "Stock not initialized" : `Recorded available: ${available} ${selectedVariant?.stockUnit}`}</small>
            </div>
            {lines.length > 1 && <button className="remove-line" type="button" aria-label="Remove order item" onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}>×</button>}
          </div>;
        })}
      </div>
      <div className="order-form-footer"><button className="button button-secondary" type="button" onClick={addLine}>+ Add another product</button><p className="order-grand-total">Order total <strong>{formatPaise(totalPaise)}</strong></p></div>
    </section>
    <div className="form-actions"><a className="button button-secondary" href={`/dashboard/orders?shop=${shopId}`}>Cancel</a><SubmitButton className="button button-primary" pendingLabel="Creating…">Create order</SubmitButton></div>
  </form>;
}
