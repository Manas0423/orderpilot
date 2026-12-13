import Link from "next/link";

export default function CheckEmailPage() {
  return (
    <main className="auth-shell"><section className="auth-card">
      <a className="brand" href="/login"><span className="brand-mark">O</span><span>OrderPilot</span></a>
      <div className="status-icon">✉</div><p className="eyebrow">ONE LAST STEP</p>
      <h1>Check your email</h1>
      <p className="muted">Use the verification link we sent you. Your shop will be set up when your email is verified.</p>
      <Link className="button button-secondary full-button" href="/login">Back to sign in</Link>
    </section></main>
  );
}
