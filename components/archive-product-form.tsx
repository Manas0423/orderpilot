"use client";

import { archiveProduct } from "@/app/actions/catalog";
import { SubmitButton } from "@/components/submit-button";

export function ArchiveProductForm({ shopId, productId, productName }: { shopId: string; productId: string; productName: string }) {
  return (
    <form
      action={archiveProduct}
      className="archive-row"
      onSubmit={(event) => {
        const confirmed = window.confirm(`Archive “${productName}”? It will leave the active catalogue. Stock history stays saved.`);
        if (!confirmed) event.preventDefault();
      }}
    >
      <input type="hidden" name="shop_id" value={shopId} />
      <input type="hidden" name="product_id" value={productId} />
      <p className="muted">Archiving hides this product from the active catalogue and keeps its history.</p>
      <SubmitButton className="button button-danger" pendingLabel="Archiving…">Archive product</SubmitButton>
    </form>
  );
}
