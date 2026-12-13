import Link from "next/link";
import { signOut } from "@/app/actions/auth";
import { SubmitButton } from "@/components/submit-button";
import styles from "./dashboard-frame.module.css";

type ShopChoice = { id: string; name: string };
type NavigationItem = {
  label: string;
  href: string;
  active: boolean;
  icon: "overview" | "products" | "inventory" | "orders";
};

function NavigationIcon({ name }: { name: NavigationItem["icon"] }) {
  const paths = {
    overview: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.3" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.3" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.3" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.3" /></>,
    products: <><path d="m12 3 8.5 4.5v9L12 21l-8.5-4.5v-9L12 3Z" /><path d="m3.8 7.6 8.2 4.5 8.2-4.5M12 12.1V21M7.6 5.3l8.5 4.6" /></>,
    inventory: <><path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5v-9Z" /><path d="m4.2 7.7 7.8 4.4 7.8-4.4M12 12.1V21M8 5.2l8 4.5" /></>,
    orders: <><path d="M5 4h2l2.1 11.2a2 2 0 0 0 2 1.6h6.3a2 2 0 0 0 2-1.6L21 8H8" /><circle cx="11" cy="20" r="1" /><circle cx="18" cy="20" r="1" /></>,
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

export function DashboardFrame({
  email,
  shopId,
  shopName,
  shops,
  active,
  children,
}: {
  email: string;
  shopId: string;
  shopName: string;
  shops: ShopChoice[];
  active: "overview" | "products" | "inventory" | "orders";
  children: React.ReactNode;
}) {
  const navigation: NavigationItem[] = [
    { label: "Overview", href: `/dashboard?shop=${shopId}`, active: active === "overview", icon: "overview" },
    { label: "Products", href: `/dashboard/products?shop=${shopId}`, active: active === "products", icon: "products" },
    { label: "Inventory", href: `/dashboard/inventory?shop=${shopId}`, active: active === "inventory", icon: "inventory" },
    { label: "Orders", href: `/dashboard/orders?shop=${shopId}`, active: active === "orders", icon: "orders" },
  ];

  return (
    <main className={styles.dashboard}>
      <aside className={styles.sidebar}>
        <Link className={styles.brand} href={`/dashboard?shop=${shopId}`}>
          <span className={styles.brandMark} aria-hidden="true">O</span>
          <span className={styles.brandName}>orderpilot<span>.</span><small>Your shop, in good order</small></span>
        </Link>

        <div className={styles.shopCard}>
          <span className={styles.shopAvatar}>{shopName.slice(0, 1).toUpperCase()}</span>
          <span className={styles.shopCopy}><strong>{shopName}</strong><small><i /> Owner workspace</small></span>
        </div>
        {shops.length > 1 && <div className={styles.shopList} aria-label="Your shops">
          {shops.map((shop) => <Link key={shop.id} href={`/dashboard?shop=${shop.id}`} className={shop.id === shopId ? styles.shopChoiceSelected : styles.shopChoice}>{shop.name}</Link>)}
        </div>}

        <p className={styles.navLabel}>WORKSPACE</p>
        <nav className={styles.navigation} aria-label="Main navigation">
          {navigation.map((item) => <Link key={item.label} className={item.active ? styles.navLinkActive : styles.navLink} href={item.href} aria-current={item.active ? "page" : undefined}>
            <NavigationIcon name={item.icon} /><span>{item.label}</span>
          </Link>)}
        </nav>

        <div className={styles.sidebarBottom}>
          <div className={styles.ownerCard}>
            <span className={styles.ownerAvatar}>{email.slice(0, 1).toUpperCase()}</span>
            <span className={styles.ownerCopy}><strong>{email}</strong><small>Shop owner</small></span>
          </div>
          <form action={signOut}>
            <SubmitButton className={styles.logoutButton} pendingLabel="Logging out…">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/></svg><span>Log out</span>
            </SubmitButton>
          </form>
        </div>
      </aside>

      <section className={styles.main}>
        <header className={styles.topbar}>
          <div className={styles.breadcrumb}>Workspace <span>/</span> <strong>{active[0].toUpperCase() + active.slice(1)}</strong></div>
          <div className={styles.privateBadge}><i /> Private shop workspace</div>
        </header>
        <div className={styles.pageContent}>{children}</div>
      </section>
    </main>
  );
}
