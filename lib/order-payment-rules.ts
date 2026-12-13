export function hasFullPaymentRecord(
  totalPaise: number,
  paymentAmountPaise: number | null | undefined,
) {
  return Number.isSafeInteger(totalPaise)
    && totalPaise >= 0
    && Number.isSafeInteger(paymentAmountPaise)
    && paymentAmountPaise === totalPaise;
}
