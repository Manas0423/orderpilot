import assert from "node:assert/strict";
import test from "node:test";
import {
  countOrdersByStatus,
  filterOrdersByStatus,
  getOrderStatusLabel,
  isOrderCancellationEligible,
  parseOrderStatusFilter,
  unavailableOrderStages,
} from "./order-status.ts";

const orders = [
  { id: "1", status: "pending_approval" },
  { id: "2", status: "confirmed" },
  { id: "3", status: "confirmed" },
  { id: "4", status: "completed" },
  { id: "5", status: "cancelled" },
  { id: "6", status: "needs_clarification" },
];

test("All Orders includes every order and status filters match only the selected backend state", () => {
  assert.equal(parseOrderStatusFilter(undefined), "all");
  assert.equal(parseOrderStatusFilter("preparing"), "all");
  assert.deepEqual(filterOrdersByStatus(orders, "all"), orders);
  assert.deepEqual(filterOrdersByStatus(orders, "confirmed").map((order) => order.id), ["2", "3"]);
  assert.deepEqual(filterOrdersByStatus(orders, "pending_approval").map((order) => order.id), ["1"]);
  assert.deepEqual(filterOrdersByStatus(orders, "cancelled").map((order) => order.id), ["5"]);
});

test("status labels and counts use existing backend statuses", () => {
  assert.equal(getOrderStatusLabel("pending_approval"), "Pending Confirmation");
  assert.equal(getOrderStatusLabel("needs_clarification"), "Needs Clarification");
  assert.deepEqual(countOrdersByStatus(orders), {
    pending_approval: 1,
    confirmed: 2,
    completed: 1,
    cancelled: 1,
    needs_clarification: 1,
  });
  assert.deepEqual(unavailableOrderStages, ["Preparing", "Ready for Pickup", "Out for Delivery"]);
});

test("only unpaid confirmed orders are cancellation eligible", () => {
  assert.equal(isOrderCancellationEligible("confirmed", false), true);
  assert.equal(isOrderCancellationEligible("confirmed", true), false);
  assert.equal(isOrderCancellationEligible("pending_approval", false), false);
  assert.equal(isOrderCancellationEligible("completed", false), false);
});
