type MembershipRow = { shop_id: string };
type MembershipLookup = (userId: string, shopId: string) => Promise<{
  data: MembershipRow | null;
  error: unknown | null;
}>;

export async function hasOwnerShopMembership(
  userId: string,
  shopId: string,
  lookup: MembershipLookup,
) {
  if (!userId || !shopId) return false;

  try {
    const { data, error } = await lookup(userId, shopId);
    return !error && data?.shop_id === shopId;
  } catch {
    return false;
  }
}
