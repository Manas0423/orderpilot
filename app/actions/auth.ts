"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function value(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

async function callbackUrl() {
  const headerStore = await headers();
  const origin = headerStore.get("origin");
  const host = headerStore.get("x-forwarded-host") ?? headerStore.get("host");
  if (!origin || !host) return undefined;
  try {
    const parsed = new URL(origin);
    if (parsed.host !== host) return undefined;
    return new URL("/auth/callback?next=/dashboard", parsed).toString();
  } catch {
    return undefined;
  }
}

export async function signIn(formData: FormData) {
  const email = value(formData, "email").toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) redirect("/login?error=Enter%20your%20email%20and%20password");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) redirect("/login?error=Sign-in%20failed.%20Check%20your%20details%20and%20email%20verification.");
  redirect("/dashboard");
}

export async function signUp(formData: FormData) {
  const shopName = value(formData, "shop_name");
  const email = value(formData, "email").toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (shopName.length < 2 || !email || password.length < 8) {
    redirect("/signup?error=Enter%20a%20shop%20name,%20valid%20email,%20and%20password%20of%20at%20least%208%20characters.");
  }

  const supabase = await createClient();
  const emailRedirectTo = await callbackUrl();
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { shop_name: shopName }, ...(emailRedirectTo ? { emailRedirectTo } : {}) },
  });
  if (error) redirect("/signup?error=Registration%20failed.%20Please%20check%20the%20details%20and%20try%20again.");
  redirect("/check-email");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
