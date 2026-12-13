import assert from "node:assert/strict";
import test from "node:test";
import { hasOwnerShopMembership } from "./owner-membership.ts";

const ownerId = "11111111-1111-4111-8111-111111111111";
const shopA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const shopB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

test("mocked owner membership allows only the requested shop", async () => {
  const lookupCalls: Array<[string, string]> = [];
  const lookup = async (userId: string, shopId: string) => {
    lookupCalls.push([userId, shopId]);
    return { data: { shop_id: shopA }, error: null };
  };

  assert.equal(await hasOwnerShopMembership(ownerId, shopA, lookup), true);
  assert.equal(await hasOwnerShopMembership(ownerId, shopB, lookup), false);
  assert.deepEqual(lookupCalls, [[ownerId, shopA], [ownerId, shopB]]);
});

test("mocked membership lookup fails closed for missing identity, errors, and exceptions", async () => {
  const lookup = async () => ({ data: null, error: new Error("simulated lookup failure") });
  const throwingLookup = async () => { throw new Error("simulated network failure"); };

  assert.equal(await hasOwnerShopMembership("", shopA, lookup), false);
  assert.equal(await hasOwnerShopMembership(ownerId, "", lookup), false);
  assert.equal(await hasOwnerShopMembership(ownerId, shopA, lookup), false);
  assert.equal(await hasOwnerShopMembership(ownerId, shopA, throwingLookup), false);
});
