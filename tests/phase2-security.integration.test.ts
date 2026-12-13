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

const testAdminKey = process.env.ORDERPILOT_TEST_SUPABASE_SECRET_KEY
  ?? process.env.ORDERPILOT_TEST_SERVICE_ROLE_KEY;
const missingEnvironment = [
  ...requiredEnvironment.filter((name) => !process.env[name]),
  ...(!testAdminKey ? ["ORDERPILOT_TEST_SUPABASE_SECRET_KEY (or ORDERPILOT_TEST_SERVICE_ROLE_KEY)"] : []),
];
const skipReason = missingEnvironment.length
  ? `Requires a separate Supabase test project and two verified test owners; missing: ${missingEnvironment.join(", ")}`
  : false;

const clientOptions = { auth: { autoRefreshToken: false, persistSession: false } };
function makeTestClient(url: string, key: string) {
  return createClient(url, key, clientOptions);
}
type TestClient = ReturnType<typeof makeTestClient>;

async function inventoryRows(client: TestClient, shopId: string, variantIds: string[]) {
  const { data, error } = await client.from("inventory")
    .select("variant_id,on_hand,reserved,low_stock_threshold")
    .eq("shop_id", shopId)
    .in("variant_id", variantIds);
  assert.equal(error, null, "Inventory read should succeed for its owner");
  return data ?? [];
}

async function ledgerRows(client: TestClient, shopId: string, variantId: string) {
  const { data, error } = await client.from("inventory_ledger")
    .select("id,txn_type,on_hand_delta,reserved_delta,on_hand_after,reserved_after,reason_kind,reason_code,reason_text,ref_id")
    .eq("shop_id", shopId)
    .eq("variant_id", variantId)
    .order("created_at", { ascending: true });
  assert.equal(error, null, "Ledger read should succeed for its owner");
  return data ?? [];
}

function adjustment(variantId: string, counted: number) {
  return {
    variant_id: variantId,
    counted_quantity: counted,
    reason: { kind: "predefined", code: "count_correction" },
  };
}

test("Phase 2 inventory and cross-shop integration checks", { skip: skipReason }, async (t) => {
  const url = process.env.ORDERPILOT_TEST_SUPABASE_URL!;
  const projectRef = process.env.ORDERPILOT_TEST_SUPABASE_PROJECT_REF!;
  const hostname = new URL(url).hostname;
  const urlProjectRef = hostname.endsWith(".supabase.co") ? hostname.split(".")[0] : "local";
  assert.notEqual(projectRef, productionProjectRef, "Refusing to run integration writes against the production project");
  assert.equal(urlProjectRef, projectRef, "Test URL and explicitly approved test project reference must match");

  const ownerA = makeTestClient(url, process.env.ORDERPILOT_TEST_SUPABASE_PUBLISHABLE_KEY!);
  const ownerB = makeTestClient(url, process.env.ORDERPILOT_TEST_SUPABASE_PUBLISHABLE_KEY!);
  const admin = makeTestClient(url, testAdminKey!);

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
  assert.ok(signInA.data.user?.email_confirmed_at, "Owner A must be email verified");
  assert.ok(signInB.data.user?.email_confirmed_at, "Owner B must be email verified");
  assert.notEqual(signInA.data.user.id, signInB.data.user.id, "Test owners must be separate accounts");

  const [membershipA, membershipB] = await Promise.all([
    ownerA.from("shop_members").select("shop_id").eq("user_id", signInA.data.user.id),
    ownerB.from("shop_members").select("shop_id").eq("user_id", signInB.data.user.id),
  ]);
  assert.equal(membershipA.error, null);
  assert.equal(membershipB.error, null);
  assert.equal(membershipA.data?.length, 1, "Owner A must have exactly one test shop");
  assert.equal(membershipB.data?.length, 1, "Owner B must have exactly one test shop");
  const shopA = membershipA.data![0].shop_id;
  const shopB = membershipB.data![0].shop_id;
  assert.notEqual(shopA, shopB, "Test owners must belong to different shops");

  const tag = `phase2-security-test-${randomUUID()}`;
  const productResult = await ownerA.rpc("owner_create_product", {
    p_shop_id: shopA,
    p_name: tag,
    p_short_description: null,
    p_brand: null,
    p_category: null,
  });
  assert.equal(productResult.error, null, "Test product creation should succeed in the test shop");
  const productA = productResult.data as string;

  const variantResults = await Promise.all(["Test variant A", "Test variant B"].map((label) => ownerA.rpc("owner_save_product_variant", {
    p_shop_id: shopA,
    p_product_id: productA,
    p_variant_id: null,
    p_label: `${tag} ${label}`,
    p_dimension: "count",
    p_sell_mode: "loose",
    p_pack_size_base: null,
    p_pack_size_unit: null,
    p_stock_unit: "piece",
    p_price_paise: 100,
    p_sku: null,
  })));
  assert.equal(variantResults[0].error, null);
  assert.equal(variantResults[1].error, null);
  const sortedVariants = variantResults.map((result) => result.data as string).sort();
  const [variantSmall, variantLarge] = sortedVariants;

  for (const variantId of sortedVariants) {
    const initialized = await ownerA.rpc("owner_set_initial_stock", {
      p_shop_id: shopA,
      p_variant_id: variantId,
      p_on_hand: 10,
      p_low_stock_threshold: 0,
      p_idempotency_key: randomUUID(),
    });
    assert.equal(initialized.error, null, "Initial stock setup should succeed in the isolated test shop");
  }

  // Create a real reservation in the test shop using the service key. This
  // project-only setup is needed because Phase 2 has no reservation RPC yet.
  const reservedVariantLedger = await ledgerRows(ownerA, shopA, variantLarge);
  const reservationRef = randomUUID();
  const reserveStock = await admin.from("inventory")
    .update({ reserved: 5 })
    .eq("shop_id", shopA)
    .eq("variant_id", variantLarge)
    .eq("on_hand", 10)
    .select("variant_id")
    .maybeSingle();
  assert.equal(reserveStock.error, null, "Test-only reservation setup should succeed");
  assert.ok(reserveStock.data, "Test-only reservation setup must affect only the new test variant");
  const reserveLedger = await admin.from("inventory_ledger").insert({
    shop_id: shopA,
    variant_id: variantLarge,
    txn_type: "reserve",
    on_hand_delta: 0,
    reserved_delta: 5,
    on_hand_after: 10,
    reserved_after: 5,
    ref_type: "phase2_test_reservation",
    ref_id: reservationRef,
    reason_kind: null,
    reason_code: null,
    reason_text: null,
    actor_id: signInA.data.user.id,
  });
  assert.equal(reserveLedger.error, null, "Test-only reservation must have an append-only ledger entry");
  assert.equal(reservedVariantLedger.length, 1, "Initial stock should create one ledger entry for the reserved test variant");

  await t.test("negative on-hand adjustment is rejected without inventory or ledger changes", async () => {
    const beforeInventory = await inventoryRows(ownerA, shopA, [variantSmall]);
    const beforeLedger = await ledgerRows(ownerA, shopA, variantSmall);
    const result = await ownerA.rpc("owner_adjust_inventory", {
      p_shop_id: shopA,
      p_items: [adjustment(variantSmall, -1)],
      p_idempotency_key: randomUUID(),
    });
    assert.ok(result.error);
    assert.equal(result.error.code, "22023");
    assert.deepEqual(await inventoryRows(ownerA, shopA, [variantSmall]), beforeInventory);
    assert.deepEqual(await ledgerRows(ownerA, shopA, variantSmall), beforeLedger);
  });

  await t.test("count below reserved stock is rejected without changes", async () => {
    const beforeInventory = await inventoryRows(ownerA, shopA, [variantLarge]);
    const beforeLedger = await ledgerRows(ownerA, shopA, variantLarge);
    const result = await ownerA.rpc("owner_adjust_inventory", {
      p_shop_id: shopA,
      p_items: [adjustment(variantLarge, 4)],
      p_idempotency_key: randomUUID(),
    });
    assert.ok(result.error);
    assert.equal(result.error.code, "P0001");
    assert.match(result.error.message, /RESERVED_CONFLICT/);
    assert.deepEqual(await inventoryRows(ownerA, shopA, [variantLarge]), beforeInventory);
    assert.deepEqual(await ledgerRows(ownerA, shopA, variantLarge), beforeLedger);
  });

  await t.test("bulk adjustment rolls back a valid earlier item when a later item violates reserved stock", async () => {
    const beforeSmallInventory = await inventoryRows(ownerA, shopA, [variantSmall]);
    const beforeLargeInventory = await inventoryRows(ownerA, shopA, [variantLarge]);
    const beforeSmallLedger = await ledgerRows(ownerA, shopA, variantSmall);
    const beforeLargeLedger = await ledgerRows(ownerA, shopA, variantLarge);
    const result = await ownerA.rpc("owner_adjust_inventory", {
      p_shop_id: shopA,
      p_items: [adjustment(variantSmall, 8), adjustment(variantLarge, 4)],
      p_idempotency_key: randomUUID(),
    });
    assert.ok(result.error);
    assert.equal(result.error.code, "P0001");
    assert.match(result.error.message, /RESERVED_CONFLICT/);
    assert.deepEqual(await inventoryRows(ownerA, shopA, [variantSmall]), beforeSmallInventory);
    assert.deepEqual(await inventoryRows(ownerA, shopA, [variantLarge]), beforeLargeInventory);
    assert.deepEqual(await ledgerRows(ownerA, shopA, variantSmall), beforeSmallLedger);
    assert.deepEqual(await ledgerRows(ownerA, shopA, variantLarge), beforeLargeLedger);
  });

  await t.test("successful adjustment writes the correct ledger record and same-key replay is a no-op", async () => {
    const before = await ledgerRows(ownerA, shopA, variantSmall);
    const idempotencyKey = randomUUID();
    const payload = [adjustment(variantSmall, 8)];
    const result = await ownerA.rpc("owner_adjust_inventory", {
      p_shop_id: shopA, p_items: payload, p_idempotency_key: idempotencyKey,
    });
    assert.equal(result.error, null);
    const afterFirst = await ledgerRows(ownerA, shopA, variantSmall);
    assert.equal(afterFirst.length, before.length + 1);
    assert.equal(afterFirst.at(-1)?.txn_type, "stock_adjustment");
    assert.equal(Number(afterFirst.at(-1)?.on_hand_delta), -2);
    assert.equal(Number(afterFirst.at(-1)?.on_hand_after), 8);
    assert.equal(afterFirst.at(-1)?.reason_kind, "predefined");
    assert.equal(afterFirst.at(-1)?.reason_code, "count_correction");

    const replay = await ownerA.rpc("owner_adjust_inventory", {
      p_shop_id: shopA, p_items: payload, p_idempotency_key: idempotencyKey,
    });
    assert.equal(replay.error, null);
    assert.equal(replay.data?.meta?.duplicate_request, true);
    assert.deepEqual(await ledgerRows(ownerA, shopA, variantSmall), afterFirst);

    const changedPayload = await ownerA.rpc("owner_adjust_inventory", {
      p_shop_id: shopA, p_items: [adjustment(variantSmall, 7)], p_idempotency_key: idempotencyKey,
    });
    assert.ok(changedPayload.error);
    assert.equal(changedPayload.error.code, "P0001");
    assert.match(changedPayload.error.message, /DUPLICATE_REQUEST/);
    assert.deepEqual(await ledgerRows(ownerA, shopA, variantSmall), afterFirst);
  });

  await t.test("cross-shop RLS hides product, variant, inventory, and ledger rows", async () => {
    const reads = await Promise.all([
      ownerB.from("products").select("id").eq("id", productA),
      ownerB.from("product_variants").select("id").eq("id", variantSmall),
      ownerB.from("inventory").select("variant_id").eq("variant_id", variantSmall),
      ownerB.from("inventory_ledger").select("id").eq("variant_id", variantSmall),
    ]);
    for (const read of reads) {
      assert.equal(read.error, null);
      assert.deepEqual(read.data, []);
    }
  });

  await t.test("cross-shop RPCs and direct table writes are denied", async () => {
    const calls = await Promise.all([
      ownerB.rpc("owner_create_product", { p_shop_id: shopA, p_name: `${tag}-foreign`, p_short_description: null, p_brand: null, p_category: null }),
      ownerB.rpc("owner_update_product", { p_shop_id: shopA, p_product_id: productA, p_name: `${tag}-tampered`, p_short_description: null, p_brand: null, p_category: null }),
      ownerB.rpc("owner_archive_product", { p_shop_id: shopA, p_product_id: productA }),
      ownerB.rpc("owner_save_product_variant", { p_shop_id: shopA, p_product_id: productA, p_variant_id: null, p_label: `${tag}-foreign-variant`, p_dimension: "count", p_sell_mode: "loose", p_pack_size_base: null, p_pack_size_unit: null, p_stock_unit: "piece", p_price_paise: 100, p_sku: null }),
      ownerB.rpc("owner_adjust_inventory", { p_shop_id: shopA, p_items: [adjustment(variantSmall, 3)], p_idempotency_key: randomUUID() }),
      ownerB.rpc("owner_set_initial_stock", { p_shop_id: shopA, p_variant_id: variantSmall, p_on_hand: 3, p_low_stock_threshold: 0, p_idempotency_key: randomUUID() }),
      ownerB.rpc("owner_set_low_stock_threshold", { p_shop_id: shopA, p_variant_id: variantSmall, p_threshold: 3 }),
    ]);
    for (const call of calls) {
      assert.ok(call.error, "A foreign-shop write must fail");
      assert.equal(call.error.code, "42501");
    }

    const directInsert = await ownerB.from("products").insert({ shop_id: shopA, name: `${tag}-direct-write` });
    assert.ok(directInsert.error, "Direct writes must be denied by table grants/RLS");
    const directProductEdit = await ownerB.from("products")
      .update({ name: `${tag}-direct-tamper` }).eq("id", productA).select("id");
    assert.ok(directProductEdit.error, "Direct cross-shop product edits must be denied");
    const directInventoryEdit = await ownerB.from("inventory")
      .update({ on_hand: 3 }).eq("shop_id", shopA).eq("variant_id", variantSmall).select("variant_id");
    assert.ok(directInventoryEdit.error, "Direct cross-shop inventory edits must be denied");
    const productAfter = await ownerA.from("products").select("name,active").eq("id", productA).single();
    assert.equal(productAfter.error, null);
    assert.equal(productAfter.data.name, tag);
    assert.equal(productAfter.data.active, true);
  });

  await t.test("Next.js server-action cross-shop checks", { skip: "Requires an isolated Next.js E2E server with these test-account sessions; no E2E harness is configured." }, () => {});
});
