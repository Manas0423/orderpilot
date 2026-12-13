import Link from "next/link";
import { signIn } from "@/app/actions/auth";

export const instant = false;

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <a className="brand" href="/login"><span className="brand-mark">O</span><span>OrderPilot</span></a>
        <p className="eyebrow">YOUR SHOP, IN GOOD ORDER</p>
        <h1>Welcome back</h1>
        <p className="muted">Sign in to manage your shop.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <form action={signIn} className="stack-form">
          <label>Email address<input name="email" type="email" autoComplete="email" required /></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
          <button className="button button-primary" type="submit">Sign in</button>
        </form>
        <p className="auth-foot">New to OrderPilot? <Link href="/signup">Create your shop</Link></p>
      </section>
    </main>
  );
}
