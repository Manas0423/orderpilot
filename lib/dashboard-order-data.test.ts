import assert from "node:assert/strict";
import test from "node:test";
import { isOrdersTableUnavailable, resolveDashboardOrders, resolveOrdersListing } from "./dashboard-order-data.ts";

test("recognizes the missing public.orders PostgREST schema-cache response", () => {
  assert.equal(isOrdersTableUnavailable({
    code: "PGRST205",
    message: "Could not find the table 'public.orders' in the schema cache",
  }), true);
});

test("recognizes PostgreSQL undefined_table only when it names orders", () => {
  assert.equal(isOrdersTableUnavailable({ code: "42P01", message: "relation public.orders does not exist" }), true);
  assert.equal(isOrdersTableUnavailable({ code: "42P01", message: "relation public.products does not exist" }), false);
});

test("does not suppress other order-query errors", () => {
  assert.equal(isOrdersTableUnavailable({ code: "42501", message: "permission denied for table orders" }), false);
  assert.equal(isOrdersTableUnavailable({ code: "PGRST205", message: "Could not find the table 'public.products' in the schema cache" }), false);
  assert.equal(isOrdersTableUnavailable(null), false);
});

test("uses an empty order summary only when public.orders is missing", () => {
  assert.deepEqual(resolveDashboardOrders({
    data: null,
    count: null,
    error: { code: "PGRST205", message: "Could not find the table 'public.orders' in the schema cache" },
  }), { orderManagementPending: true, recentOrders: [], orderCount: 0 });
});

test("keeps genuine query failures visible", () => {
  assert.throws(() => resolveDashboardOrders({
    data: null,
    count: null,
    error: { code: "42501", message: "permission denied for table orders" },
  }), /Could not load shop data/);
});

test("uses an Orders setup-pending state only for a missing orders table", () => {
  assert.deepEqual(resolveOrdersListing({
    data: null,
    error: { code: "PGRST205", message: "Could not find the table 'public.orders' in the schema cache" },
  }), { orderManagementPending: true, orders: [] });
});

test("does not suppress genuine Orders listing errors", () => {
  assert.throws(() => resolveOrdersListing({
    data: null,
    error: { code: "42501", message: "permission denied for table orders" },
  }), /Could not load orders/);
});
