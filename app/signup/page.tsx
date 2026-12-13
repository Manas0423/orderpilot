import Link from "next/link";
import { signUp } from "@/app/actions/auth";

export const instant = false;

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <a className="brand" href="/login"><span className="brand-mark">O</span><span>OrderPilot</span></a>
        <p className="eyebrow">A CALMER WAY TO RUN YOUR SHOP</p>
        <h1>Create your shop</h1>
        <p className="muted">We’ll email you a verification link before dashboard access.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <form action={signUp} className="stack-form">
          <label>Shop name<input name="shop_name" autoComplete="organization" minLength={2} required /></label>
          <label>Email address<input name="email" type="email" autoComplete="email" required /></label>
          <label>Password<input name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
          <button className="button button-primary" type="submit">Create account</button>
        </form>
        <p className="auth-foot">Already have an account? <Link href="/login">Sign in</Link></p>
      </section>
    </main>
  );
}
