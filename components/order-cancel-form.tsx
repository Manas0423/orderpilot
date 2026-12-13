"use client";

import { cancelConfirmedOrder } from "@/app/actions/orders";
import { SubmitButton } from "@/components/submit-button";

export function OrderCancelForm({
  shopId,
  orderId,
  displayNumber,
  includeReason = false,
}: {
  shopId: string;
  orderId: string;
  displayNumber: string;
  includeReason?: boolean;
}) {
  return (
    <form
      action={cancelConfirmedOrder}
      className="order-action-form order-cancel-form"
      onSubmit={(event) => {
        const confirmed = window.confirm(
          `Cancel ${displayNumber}? Reserved stock will be released and the order history will be kept. This cannot be undone.`,
        );
        if (!confirmed) event.preventDefault();
      }}
    >
      <input type="hidden" name="shop_id" value={shopId} />
      <input type="hidden" name="order_id" value={orderId} />
      {includeReason && <label>Cancellation reason (optional)<input name="reason" maxLength={500} /></label>}
      <SubmitButton className="button button-danger" pendingLabel="Cancelling…">
        Cancel order
      </SubmitButton>
    </form>
  );
}
