import { setInitialStock } from "@/app/actions/catalog";
import { SubmitButton } from "@/components/submit-button";

export function InitialStockForm({ shopId, variantId }: { shopId: string; variantId: string }) {
  return (
    <form action={setInitialStock} className="inline-stock-form">
      <input type="hidden" name="shop_id" value={shopId} />
      <input type="hidden" name="variant_id" value={variantId} />
      <label>Initial on hand<input name="on_hand" type="number" min="0" step="0.001" required /></label>
      <label>Low-stock threshold<input name="low_stock_threshold" type="number" min="0" step="0.001" defaultValue="0" required /></label>
      <SubmitButton className="button button-primary" pendingLabel="Recording…">Record initial stock</SubmitButton>
    </form>
  );
}
