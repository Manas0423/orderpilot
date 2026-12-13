import "server-only";
import { redirect } from "next/navigation";
import { hasOwnerShopMembership } from "@/lib/supabase/owner-membership";
import { createClient } from "@/lib/supabase/server";

export async function requireOwnerShop(shopId: string) {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || !user.email_confirmed_at) redirect("/login?error=Please%20sign%20in%20with%20a%20verified%20email");
  if (!shopId) redirect("/dashboard");

  const isMember = await hasOwnerShopMembership(user.id, shopId, async (memberUserId, memberShopId) =>
    await supabase.from("shop_members")
      .select("shop_id")
      .eq("user_id", memberUserId)
      .eq("shop_id", memberShopId)
      .maybeSingle(),
  );

  if (!isMember) redirect("/dashboard?error=Shop%20access%20denied");
  return { supabase, user, shopId };
}

export async function getOwnerShops(requestedShopId?: string) {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");
  if (!user.email_confirmed_at) redirect("/login?error=Verify%20your%20email%20before%20continuing");

  const { data: memberships, error: membershipError } = await supabase
    .from("shop_members").select("shop_id").eq("user_id", user.id);
  if (membershipError) throw new Error("Could not load shop access.");
  const ids = [...new Set((memberships ?? []).map((membership) => membership.shop_id))];
  if (ids.length === 0) redirect("/dashboard?setup=shop");

  const { data: shops, error: shopsError } = await supabase
    .from("shops").select("id,name,currency_code,created_at").in("id", ids).order("created_at");
  if (shopsError || !shops?.length) throw new Error("Could not load your authorized shop.");

  const selected = requestedShopId && ids.includes(requestedShopId)
    ? shops.find((shop) => shop.id === requestedShopId)
    : shops[0];
  if (!selected) redirect("/dashboard?error=Shop%20access%20denied");
  return { supabase, user, shops, shop: selected };
}
