import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";

const productionProjectRef = "cmtwqwqdsrrndcboqcic";
const requiredEnvironment = [
  "ORDERPILOT_TEST_SUPABASE_URL",
  "ORDERPILOT_TEST_SUPABASE_PROJECT_REF",
  "ORDERPILOT_TEST_SUPABASE_PUBLISHABLE_KEY",
  "ORDERPILOT_TEST_OWNER_A_EMAIL",
  "ORDERPILOT_TEST_OWNER_A_PASSWORD",
  "ORDERPILOT_TEST_OWNER_B_EMAIL",
  "ORDERPILOT_TEST_OWNER_B_PASSWORD",
] as const;
const missingEnvironment = requiredEnvironment.filter((name) => !process.env[name]);
const skipReason = missingEnvironment.length
  ? `Requires an isolated Supabase project and two verified test owners; missing: ${missingEnvironment.join(", ")}`
  : false;

const clientOptions = { auth: { autoRefreshToken: false, persistSession: false } };
const createTestClient = (url: string, key: string) => createClient(url, key, clientOptions);

test("Phase 3 order history, reservation, cancellation, completion, and shop isolation", { skip: skipReason }, async () => {
  const url = process.env.ORDERPILOT_TEST_SUPABASE_URL!;
  const projectRef = process.env.ORDERPILOT_TEST_SUPABASE_PROJECT_REF!;
  const hostname = new URL(url).hostname;
  const urlProjectRef = hostname.endsWith(".supabase.co") ? hostname.split(".")[0] : "local";
  assert.notEqual(projectRef, productionProjectRef, "Refusing to create test orders in production");
  assert.equal(urlProjectRef, projectRef, "Test URL and explicitly configured test project reference must match");

  const ownerA = createTestClient(url, process.env.ORDERPILOT_TEST_SUPABASE_PUBLISHABLE_KEY!);
  const ownerB = createTestClient(url, process.env.ORDERPILOT_TEST_SUPABASE_PUBLISHABLE_KEY!);
  const [signInA, signInB] = await Promise.all([
    ownerA.auth.signInWithPassword({
      email: process.env.ORDERPILOT_TEST_OWNER_A_EMAIL!,
      password: process.env.ORDERPILOT_TEST_OWNER_A_PASSWORD!,
    }),
    ownerB.auth.signInWithPassword({
      email: process.env.ORDERPILOT_TEST_OWNER_B_EMAIL!,
      password: process.env.ORDERPILOT_TEST_OWNER_B_PASSWORD!,
    }),
  ]);
  assert.equal(signInA.error, null, "Owner A test account must sign in");
  assert.equal(signInB.error, null, "Owner B test account must sign in");
  assert.ok(signInA.data.user?.email_confirmed_at, "Owner A must be verified");
  assert.ok(signInB.data.user?.email_confirmed_at, "Owner B must be verified");

  const [membershipA, membershipB] = await Promise.all([
    ownerA.from("shop_members").select("shop_id").eq("user_id", signInA.data.user.id),
    ownerB.from("shop_members").select("shop_id").eq("user_id", signInB.data.user.id),
  ]);
  assert.equal(membershipA.error, null);
  assert.equal(membershipB.error, null);
  assert.equal(membershipA.data?.length, 1);
  assert.equal(membershipB.data?.length, 1);
  const shopA = membershipA.data![0].shop_id;
  const shopB = membershipB.data![0].shop_id;
  assert.notEqual(shopA, shopB, "Owners must belong to different test shops");

  const fixtureTag = `phase3-order-test-${randomUUID()}`;
  const productResult = await ownerA.rpc("owner_create_product", {
    p_shop_id: shopA, p_name: fixtureTag,
    p_short_description: null, p_brand: null, p_category: null,
  });
  assert.equal(productResult.error, null, "Test-only product should be created in the isolated project");
  const productId = productResult.data as string;
  const variantResult = await ownerA.rpc("owner_save_product_variant", {
    p_shop_id: shopA,
    p_product_id: productId,
    p_variant_id: null,
    p_label: `${fixtureTag} each`,
    p_dimension: "count",
    p_sell_mode: "loose",
    p_pack_size_base: null,
    p_pack_size_unit: null,
    p_stock_unit: "piece",
    p_price_paise: 1000,
    p_sku: null,
  });
  assert.equal(variantResult.error, null);
  const variantId = variantResult.data as string;
  const initialStock = await ownerA.rpc("owner_set_initial_stock", {
    p_shop_id: shopA,
    p_variant_id: variantId,
    p_on_hand: 10,
    p_low_stock_threshold: 0,
    p_idempotency_key: randomUUID(),
  });
  assert.equal(initialStock.error, null);

  async function createOrder() {
    const response = await ownerA.rpc("owner_create_order", {
      p_shop_id: shopA,
      p_items: [{ variant_id: variantId, quantity: "2.000" }],
      p_idempotency_key: randomUUID(),
      p_customer_name: null,
      p_customer_phone: null,
      p_customer_id: null,
      p_save_customer: false,
    });
    assert.equal(response.error, null, "Owner order creation should succeed in the test shop");
    assert.ok(response.data?.id, "The RPC must return the persisted order ID");
    return response.data as { id: string; status: string; version: number };
  }

  const cancellable = await createOrder();
  assert.equal(cancellable.status, "pending_approval");
  const [listedOrder, orderItems, otherShopOrder] = await Promise.all([
    ownerA.from("orders").select("id,shop_id,status").eq("shop_id", shopA).eq("id", cancellable.id).maybeSingle(),
    ownerA.from("order_items").select("id,variant_id,quantity").eq("shop_id", shopA).eq("order_id", cancellable.id),
    ownerB.from("orders").select("id").eq("shop_id", shopA).eq("id", cancellable.id),
  ]);
  assert.equal(listedOrder.error, null);
  assert.equal(listedOrder.data?.id, cancellable.id, "Created order must appear in the selected shop's history query");
  assert.equal(listedOrder.data?.shop_id, shopA);
  assert.equal(orderItems.error, null);
  assert.equal(orderItems.data?.length, 1, "Order items must be saved with their order");
  assert.equal(orderItems.data?.[0].variant_id, variantId);
  assert.equal(Number(orderItems.data?.[0].quantity), 2);
  assert.equal(otherShopOrder.error, null);
  assert.deepEqual(otherShopOrder.data, [], "Another shop owner must not see this order");

  const crossShopWrite = await ownerB.rpc("owner_create_product", {
    p_shop_id: shopA, p_name: `${fixtureTag} forbidden`,
    p_short_description: null, p_brand: null, p_category: null,
  });
  assert.ok(crossShopWrite.error, "Another shop owner must not create records in this shop");
  assert.match(crossShopWrite.error.message, /UNAUTHORIZED/i);

  const confirmForCancellation = await ownerA.rpc("owner_confirm_order", {
    p_shop_id: shopA, p_order_id: cancellable.id,
    p_expected_version: cancellable.version, p_acknowledge_low_stock: false,
  });
  assert.equal(confirmForCancellation.error, null);
  const reservedAfterConfirmation = await ownerA.from("inventory")
    .select("on_hand,reserved").eq("shop_id", shopA).eq("variant_id", variantId).single();
  assert.equal(reservedAfterConfirmation.error, null);
  assert.equal(Number(reservedAfterConfirmation.data.on_hand), 10);
  assert.equal(Number(reservedAfterConfirmation.data.reserved), 2);
  assert.equal(Number(reservedAfterConfirmation.data.on_hand) - Number(reservedAfterConfirmation.data.reserved), 8);

  const cancelled = await ownerA.rpc("owner_cancel_order", {
    p_shop_id: shopA, p_order_id: cancellable.id, p_reason: "Integration test cancellation",
  });
  assert.equal(cancelled.error, null);
  const cancelLedger = await ownerA.from("inventory_ledger")
    .select("txn_type,reserved_delta").eq("shop_id", shopA).eq("variant_id", variantId)
    .eq("ref_id", cancellable.id).eq("txn_type", "release");
  assert.equal(cancelLedger.error, null);
  assert.equal(cancelLedger.data?.length, 1);
  assert.equal(Number(cancelLedger.data?.[0].reserved_delta), -2);
  const inventoryAfterCancel = await ownerA.from("inventory")
    .select("on_hand,reserved").eq("shop_id", shopA).eq("variant_id", variantId).single();
  assert.equal(Number(inventoryAfterCancel.data?.on_hand), 10);
  assert.equal(Number(inventoryAfterCancel.data?.reserved), 0);

  const completable = await createOrder();
  const confirmForCompletion = await ownerA.rpc("owner_confirm_order", {
    p_shop_id: shopA, p_order_id: completable.id,
    p_expected_version: completable.version, p_acknowledge_low_stock: false,
  });
  assert.equal(confirmForCompletion.error, null);
  const payment = await ownerA.rpc("owner_record_full_payment", {
    p_shop_id: shopA, p_order_id: completable.id, p_method: "cash",
  });
  assert.equal(payment.error, null);
  const completed = await ownerA.rpc("owner_complete_order", {
    p_shop_id: shopA, p_order_id: completable.id,
  });
  assert.equal(completed.error, null);
  const completeLedger = await ownerA.from("inventory_ledger")
    .select("txn_type,on_hand_delta,reserved_delta").eq("shop_id", shopA)
    .eq("variant_id", variantId).eq("ref_id", completable.id).eq("txn_type", "complete_sale");
  assert.equal(completeLedger.error, null);
  assert.equal(completeLedger.data?.length, 1, "Completion should deduct stock exactly once");
  assert.equal(Number(completeLedger.data?.[0].on_hand_delta), -2);
  assert.equal(Number(completeLedger.data?.[0].reserved_delta), -2);
  const inventoryAfterCompletion = await ownerA.from("inventory")
    .select("on_hand,reserved").eq("shop_id", shopA).eq("variant_id", variantId).single();
  assert.equal(Number(inventoryAfterCompletion.data?.on_hand), 8);
  assert.equal(Number(inventoryAfterCompletion.data?.reserved), 0);

  const duplicateCompletion = await ownerA.rpc("owner_complete_order", {
    p_shop_id: shopA, p_order_id: completable.id,
  });
  assert.equal(duplicateCompletion.error, null);
  assert.equal(duplicateCompletion.data?.duplicate_request, true);
  const finalLedger = await ownerA.from("inventory_ledger")
    .select("id").eq("shop_id", shopA).eq("variant_id", variantId)
    .eq("ref_id", completable.id).eq("txn_type", "complete_sale");
  assert.equal(finalLedger.data?.length, 1, "A replay must not create another stock deduction");
});
