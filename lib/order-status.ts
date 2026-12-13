export const orderStatusFilters = [
  { value: "all", label: "All Orders" },
  { value: "pending_approval", label: "Pending Confirmation" },
  { value: "confirmed", label: "Confirmed" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
  { value: "draft", label: "Draft" },
  { value: "needs_clarification", label: "Needs Clarification" },
  { value: "rejected", label: "Rejected" },
] as const;

export type OrderStatusFilter = (typeof orderStatusFilters)[number]["value"];

export const unavailableOrderStages = [
  "Preparing",
  "Ready for Pickup",
  "Out for Delivery",
] as const;

const statusLabels: Record<Exclude<OrderStatusFilter, "all">, string> = {
  pending_approval: "Pending Confirmation",
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
  draft: "Draft",
  needs_clarification: "Needs Clarification",
  rejected: "Rejected",
};

export function parseOrderStatusFilter(value: string | string[] | undefined): OrderStatusFilter {
  if (typeof value !== "string") return "all";
  return orderStatusFilters.some((filter) => filter.value === value)
    ? value as OrderStatusFilter
    : "all";
}

export function getOrderStatusLabel(status: string): string {
  return status in statusLabels
    ? statusLabels[status as keyof typeof statusLabels]
    : status.replaceAll("_", " ");
}

export function filterOrdersByStatus<T extends { status: string }>(
  orders: T[],
  filter: OrderStatusFilter,
): T[] {
  return filter === "all" ? orders : orders.filter((order) => order.status === filter);
}

export function countOrdersByStatus(orders: { status: string }[]): Record<string, number> {
  return orders.reduce<Record<string, number>>((counts, order) => {
    counts[order.status] = (counts[order.status] ?? 0) + 1;
    return counts;
  }, {});
}

export function isOrderCancellationEligible(status: string, hasPayment: boolean): boolean {
  return status === "confirmed" && !hasPayment;
}
