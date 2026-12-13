type DatabaseError = {
  code?: string;
  message?: string | null;
  details?: string | null;
  hint?: string | null;
} | null;

/** Restrict the dashboard fallback to explicit missing-relation responses for public.orders. */
export function isOrdersTableUnavailable(error: DatabaseError) {
  if (!error || (error.code !== "PGRST205" && error.code !== "42P01")) return false;
  const description = [error.message, error.details, error.hint].filter(Boolean).join(" ");
  return /(?:public\.)?orders\b/i.test(description);
}

export function resolveDashboardOrders<T>(result: {
  data: T[] | null;
  count: number | null;
  error: DatabaseError;
}) {
  const orderManagementPending = isOrdersTableUnavailable(result.error);
  if (result.error && !orderManagementPending) throw new Error("Could not load shop data.");
  const recentOrders = orderManagementPending ? [] : result.data ?? [];
  return {
    orderManagementPending,
    recentOrders,
    orderCount: orderManagementPending ? 0 : result.count ?? recentOrders.length,
  };
}

export function resolveOrdersListing<T>(result: { data: T[] | null; error: DatabaseError }) {
  const orderManagementPending = isOrdersTableUnavailable(result.error);
  if (result.error && !orderManagementPending) throw new Error("Could not load orders.");
  return {
    orderManagementPending,
    orders: orderManagementPending ? [] : result.data ?? [],
  };
}
