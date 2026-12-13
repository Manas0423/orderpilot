import { SubmitButton } from "@/components/submit-button";

export function ProductFieldsForm({
  action,
  shopId,
  productId,
  returnPath,
  product,
  submitLabel,
}: {
  action: (formData: FormData) => void | Promise<void>;
  shopId: string;
  productId?: string;
  returnPath: string;
  product?: { name: string; short_description: string | null; brand: string | null; category: string | null };
  submitLabel: string;
}) {
  return (
    <form action={action} className="catalog-form">
      <input type="hidden" name="shop_id" value={shopId} />
      <input type="hidden" name="return_path" value={returnPath} />
      {productId && <input type="hidden" name="product_id" value={productId} />}
      <label>Product name<input name="name" defaultValue={product?.name ?? ""} minLength={1} maxLength={160} required /></label>
      <label>Description <span className="optional">optional</span><input name="description" defaultValue={product?.short_description ?? ""} maxLength={500} /></label>
      <label>Brand <span className="optional">optional</span><input name="brand" defaultValue={product?.brand ?? ""} maxLength={120} /></label>
      <label>Category <span className="optional">optional</span><input name="category" defaultValue={product?.category ?? ""} maxLength={120} /></label>
      <SubmitButton className="button button-primary">{submitLabel}</SubmitButton>
    </form>
  );
}
