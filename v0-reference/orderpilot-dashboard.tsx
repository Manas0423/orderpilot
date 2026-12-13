'use client'

import { useState } from 'react'
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, Bell,
  Box, ChevronDown, CircleHelp, Command, CreditCard, Download, Ellipsis,
  LayoutDashboard, LogOut, Menu, Package, Plus, Search, Settings, ShoppingBag,
  ShoppingCart, Sparkles, Users, X,
} from 'lucide-react'

const navigation = [
  { label: 'Dashboard', icon: LayoutDashboard },
  { label: 'Products', icon: Package, count: '248' },
  { label: 'Orders', icon: ShoppingCart, count: '12' },
  { label: 'Inventory', icon: Box, alert: true },
  { label: 'Customers', icon: Users },
  { label: 'Analytics', icon: BarChart3 },
]

const stats = [
  { label: 'Total orders', value: '128', change: '+12.8%', note: 'vs. yesterday', tone: 'blue', icon: ShoppingBag },
  { label: 'Total sales', value: '₹24,680', change: '+8.2%', note: 'vs. yesterday', tone: 'green', icon: CreditCard },
  { label: 'Low stock items', value: '08', change: 'Needs attention', note: 'across 5 products', tone: 'orange', icon: Package },
  { label: 'Total customers', value: '1,284', change: '+4.6%', note: 'this month', tone: 'purple', icon: Users },
]

const orders = [
  { id: '#ORD-2841', name: 'Priya Sharma', initials: 'PS', color: 'peach', items: '4 items', amount: '₹1,240', status: 'Delivered', time: '10:42 am' },
  { id: '#ORD-2840', name: 'Rahul Mehta', initials: 'RM', color: 'blue', items: '2 items', amount: '₹560', status: 'Processing', time: '10:28 am' },
  { id: '#ORD-2839', name: 'Ananya Iyer', initials: 'AI', color: 'lilac', items: '7 items', amount: '₹2,180', status: 'Delivered', time: '10:15 am' },
  { id: '#ORD-2838', name: 'Vikram Patel', initials: 'VP', color: 'mint', items: '3 items', amount: '₹845', status: 'Pending', time: '9:56 am' },
]

const products = [
  { name: 'Amul Gold Milk', category: 'Dairy · 500 ml', price: '₹34', sold: '86 sold', progress: 84, art: 'milk' },
  { name: 'Aashirvaad Atta', category: 'Staples · 5 kg', price: '₹285', sold: '64 sold', progress: 66, art: 'atta' },
  { name: 'Tata Salt', category: 'Staples · 1 kg', price: '₹28', sold: '52 sold', progress: 52, art: 'salt' },
]

const chartValues: Record<string, number[]> = {
  '7D': [27, 38, 34, 55, 46, 66, 58, 77, 65, 89, 72, 96],
  '30D': [24, 33, 29, 49, 42, 59, 51, 69, 61, 81, 74, 94],
  '90D': [19, 28, 38, 31, 53, 49, 67, 58, 77, 71, 85, 96],
  '1Y': [16, 24, 30, 28, 42, 39, 55, 51, 68, 63, 82, 95],
}

function BrandMark() {
  return <div className="brand-lockup"><div className="brand-icon"><Command size={19} strokeWidth={2.4} /></div><div><div className="brand-name">orderpilot<span>.</span></div><div className="brand-tagline">Your Kirana, Our Technology</div></div></div>
}

function Sidebar({ active, setActive, mobileOpen, close }: { active: string; setActive: (value: string) => void; mobileOpen: boolean; close: () => void }) {
  return <>
    {mobileOpen && <button className="sidebar-scrim" aria-label="Close navigation" onClick={close} />}
    <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
      <div className="sidebar-top"><BrandMark /><button className="mobile-close icon-button" onClick={close} aria-label="Close menu"><X size={19} /></button></div>
      <div className="shop-switcher"><div className="shop-avatar">S</div><div className="shop-details"><strong>Sharma General Store</strong><span><i className="online-dot" /> Open · Andheri, Mumbai</span></div><ChevronDown size={16} className="switch-chevron" /></div>
      <div className="nav-label">WORKSPACE</div>
      <nav className="main-nav" aria-label="Main navigation">{navigation.map(({ label, icon: Icon, count, alert }) => <button key={label} className={`nav-item ${active === label ? 'nav-item-active' : ''}`} onClick={() => { setActive(label); close() }}><Icon size={18} strokeWidth={1.8} /><span>{label}</span>{count && <small>{count}</small>}{alert && <i className="nav-alert" />}</button>)}</nav>
      <div className="nav-label nav-label-lower">PREFERENCES</div>
      <nav className="main-nav" aria-label="Preferences"><button className={`nav-item ${active === 'Settings' ? 'nav-item-active' : ''}`} onClick={() => setActive('Settings')}><Settings size={18} /><span>Settings</span></button><button className={`nav-item ${active === 'Help & support' ? 'nav-item-active' : ''}`} onClick={() => setActive('Help & support')}><CircleHelp size={18} /><span>Help &amp; support</span></button></nav>
      <div className="sidebar-bottom"><div className="upgrade-card"><div className="upgrade-icon"><Sparkles size={15} /></div><strong>Grow with OrderPilot</strong><p>Get more insights and sell smarter with Pro.</p><button onClick={() => setActive('Upgrade to Pro')}>Explore Pro <ArrowRight size={14} /></button><span className="upgrade-stamp">PRO</span></div><div className="profile-row"><div className="profile-avatar">AS</div><div className="profile-copy"><strong>Arjun Sharma</strong><span>Shop owner</span></div><button className="icon-button logout" aria-label="Log out" onClick={() => setActive('Logout')}><LogOut size={17} /></button></div></div>
    </aside>
  </>
}

function MetricCard({ item }: { item: (typeof stats)[number] }) {
  const Icon = item.icon
  return <article className={`metric-card metric-${item.tone}`}><div className="metric-top"><span>{item.label}</span><span className="metric-icon"><Icon size={17} strokeWidth={1.8} /></span></div><div className="metric-value">{item.value}</div><div className="metric-foot">{item.tone !== 'orange' ? <span className="positive-change"><ArrowUpRight size={13} />{item.change}</span> : <span className="attention-change"><span className="attention-dot" />{item.change}</span>}<span>{item.note}</span></div><div className="metric-lines" aria-hidden="true" /></article>
}

function SalesChart({ range }: { range: string }) {
  const values = chartValues[range]
  const points = values.map((value, index) => `${44 + index * 68},${190 - value * 1.55}`).join(' ')
  const area = `44,190 ${points} 792,190`
  return <div className="chart-wrap"><div className="chart-y-labels"><span>₹30k</span><span>₹20k</span><span>₹10k</span><span>₹0</span></div><svg className="sales-chart" viewBox="0 0 836 210" role="img" aria-label={`Sales trend over ${range}`} preserveAspectRatio="none"><defs><linearGradient id="sales-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#355b89" stopOpacity=".18" /><stop offset="100%" stopColor="#355b89" stopOpacity="0" /></linearGradient></defs>{[30, 82, 135, 190].map((y) => <line key={y} x1="44" y1={y} x2="792" y2={y} className="chart-grid" />)}<polygon points={area} fill="url(#sales-fill)" /><polyline points={points} className="chart-line" />{values.map((value, index) => <circle key={index} cx={44 + index * 68} cy={190 - value * 1.55} r={index === 9 ? 5 : 3} className={index === 9 ? 'chart-point chart-point-active' : 'chart-point'} />)}</svg><div className="chart-x-labels">{(range === '7D' ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : range === '1Y' ? ['Jan', 'Mar', 'May', 'Jul', 'Sep', 'Nov', 'Dec'] : ['1 Jun', '5 Jun', '10 Jun', '15 Jun', '20 Jun', '25 Jun', '30 Jun']).map((label) => <span key={label}>{label}</span>)}</div><div className="chart-tooltip"><span>Friday, 21 Jun</span><strong>₹18,420</strong></div></div>
}

function SalesOverview({ range, setRange }: { range: string; setRange: (value: string) => void }) {
  return <section className="panel sales-panel"><div className="panel-heading"><div><div className="eyebrow">THE BIG PICTURE</div><h2>Sales overview</h2><p>A little progress adds up to a lot.</p></div><div className="panel-heading-actions"><button className="export-button"><Download size={15} /> <span>Export</span></button><div className="range-switch" role="group" aria-label="Chart date range">{['7D', '30D', '90D', '1Y'].map((item) => <button key={item} className={range === item ? 'range-active' : ''} aria-pressed={range === item} onClick={() => setRange(item)}>{item}</button>)}</div></div></div><div className="sales-total"><strong>₹2,48,560</strong><span className="positive-change"><ArrowUpRight size={14} /> 14.8%</span><span className="sales-period">compared to last month</span></div><SalesChart range={range} /></section>
}

function CategoryPanel() {
  const categories = [{ name: 'Groceries', value: '42%', color: 'cat-blue' }, { name: 'Dairy & eggs', value: '26%', color: 'cat-green' }, { name: 'Snacks', value: '18%', color: 'cat-orange' }, { name: 'Others', value: '14%', color: 'cat-purple' }]
  return <section className="panel category-panel"><div className="panel-heading"><div><div className="eyebrow">WHAT SELLS</div><h2>Sales by category</h2><p>Where your customers are shopping</p></div><button className="more-button icon-button" aria-label="More category options"><Ellipsis size={20} /></button></div><div className="donut-wrap"><div className="donut-chart"><div className="donut-center"><strong>₹2.4L</strong><span>this month</span></div></div></div><div className="category-legend">{categories.map((category) => <div className="legend-row" key={category.name}><span className={`legend-swatch ${category.color}`} /><span>{category.name}</span><strong>{category.value}</strong></div>)}</div></section>
}

function RecentOrders() {
  return <section className="panel orders-panel"><div className="panel-heading"><div><div className="eyebrow">FRESH OFF THE COUNTER</div><h2>Recent orders</h2><p>Keeping track of every little thing.</p></div><button className="text-link">See all orders <ArrowRight size={15} /></button></div><div className="orders-table-wrap"><table className="orders-table"><thead><tr><th>ORDER</th><th>CUSTOMER</th><th>AMOUNT</th><th>STATUS</th><th>TIME</th></tr></thead><tbody>{orders.map((order) => <tr key={order.id}><td><span className="order-id">{order.id}</span><small>{order.items}</small></td><td><div className="customer-cell"><span className={`customer-avatar avatar-${order.color}`}>{order.initials}</span><span>{order.name}</span></div></td><td className="amount-cell">{order.amount}</td><td><span className={`status status-${order.status.toLowerCase()}`}><i />{order.status}</span></td><td className="time-cell">{order.time}</td></tr>)}</tbody></table></div></section>
}

function TopProducts() {
  return <section className="panel products-panel"><div className="panel-heading"><div><div className="eyebrow">CUSTOMER FAVOURITES</div><h2>Top products</h2><p>The fastest movers in your store.</p></div><button className="more-button icon-button" aria-label="More product options"><Ellipsis size={20} /></button></div><div className="product-list">{products.map((product, index) => <div className="product-row" key={product.name}><div className={`product-art product-${product.art}`}><span>{product.art === 'milk' ? 'AMUL' : product.art === 'atta' ? 'AASHIRVAAD' : 'TATA'}</span><small>{product.art === 'milk' ? 'GOLD' : product.art === 'atta' ? 'ATTA' : 'SALT'}</small></div><div className="product-info"><div className="product-name-row"><div><strong>{product.name}</strong><span>{product.category}</span></div><strong className="product-price">{product.price}</strong></div><div className="product-progress-track"><span style={{ width: `${product.progress}%` }} /></div><div className="product-sold"><span>{product.sold} this week</span><span>#{index + 1} bestseller</span></div></div></div>)}</div><button className="all-products-link">View all products <ArrowRight size={15} /></button></section>
}

const initialInventory = [
  { sku: 'DAI-001', name: 'Amul Gold Milk', category: 'Dairy', variant: '500 ml pouch', stock: 8, reorder: 20, price: '₹34', updated: 'Today, 10:42 am' },
  { sku: 'STA-014', name: 'Aashirvaad Atta', category: 'Staples', variant: '5 kg pack', stock: 42, reorder: 15, price: '₹285', updated: 'Today, 9:18 am' },
  { sku: 'STA-021', name: 'Tata Salt', category: 'Staples', variant: '1 kg pack', stock: 3, reorder: 18, price: '₹28', updated: 'Yesterday' },
  { sku: 'SNK-036', name: 'Parle-G Gold', category: 'Snacks', variant: '1 kg family pack', stock: 0, reorder: 12, price: '₹80', updated: 'Yesterday' },
  { sku: 'BEV-008', name: 'Tata Tea Premium', category: 'Beverages', variant: '500 g pouch', stock: 26, reorder: 10, price: '₹245', updated: 'Mon, 4:20 pm' },
  { sku: 'DAI-009', name: 'Mother Dairy Curd', category: 'Dairy', variant: '400 g cup', stock: 6, reorder: 16, price: '₹35', updated: 'Mon, 3:05 pm' },
  { sku: 'SNK-041', name: 'Britannia Good Day', category: 'Snacks', variant: '600 g pack', stock: 31, reorder: 14, price: '₹95', updated: 'Mon, 11:12 am' },
]

function InventoryPage() {
  const [items, setItems] = useState(initialInventory)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All items')
  const [updatedSku, setUpdatedSku] = useState('')
  const lowStockCount = items.filter((item) => item.stock > 0 && item.stock <= item.reorder).length
  const outOfStockCount = items.filter((item) => item.stock === 0).length
  const visibleItems = items.filter((item) => {
    const matchesQuery = `${item.name} ${item.sku} ${item.category}`.toLowerCase().includes(query.toLowerCase())
    const matchesFilter = filter === 'All items' || (filter === 'Low stock' && item.stock > 0 && item.stock <= item.reorder) || (filter === 'Out of stock' && item.stock === 0)
    return matchesQuery && matchesFilter
  })

  function restock(sku: string) {
    setItems((current) => current.map((item) => item.sku === sku ? { ...item, stock: item.stock + 10, updated: 'Just now' } : item))
    setUpdatedSku(sku)
  }

  return <div className="content-area inventory-content">
    <div className="inventory-heading"><div><div className="greeting-overline">WORKSPACE <span className="greeting-divider">·</span> STOCK CONTROL</div><h1>Inventory <em>management</em></h1><p>Keep every shelf accounted for, from the back room to the counter.</p></div><button className="inventory-add-button" onClick={() => { setItems((current) => [{ sku: `NEW-${String(current.length + 1).padStart(3, '0')}`, name: 'New product', category: 'Uncategorized', variant: 'Add product details', stock: 0, reorder: 10, price: '—', updated: 'Just now' }, ...current]); setFilter('All items'); setQuery('') }}><Plus size={16} /> Add product</button></div>
    <section className="inventory-metrics" aria-label="Inventory summary">
      <article className="inventory-metric"><span className="inventory-metric-icon inventory-icon-blue"><Box size={18} /></span><div><span>Total products</span><strong>{items.length}</strong></div><small>Across your catalogue</small></article>
      <article className="inventory-metric"><span className="inventory-metric-icon inventory-icon-amber"><ArrowDownRight size={18} /></span><div><span>Low stock</span><strong>{String(lowStockCount).padStart(2, '0')}</strong></div><small>Below reorder level</small></article>
      <article className="inventory-metric"><span className="inventory-metric-icon inventory-icon-red"><Box size={18} /></span><div><span>Out of stock</span><strong>{String(outOfStockCount).padStart(2, '0')}</strong></div><small>Needs replenishing</small></article>
      <article className="inventory-metric"><span className="inventory-metric-icon inventory-icon-green"><Activity size={18} /></span><div><span>Stock value</span><strong>₹84,290</strong></div><small>At retail price</small></article>
    </section>
    <section className="panel inventory-panel">
      <div className="inventory-panel-heading"><div><div className="eyebrow">YOUR CATALOGUE</div><h2>Stock on hand</h2><p>Review quantities and replenish products before they run out.</p></div><div className="inventory-live"><i /> Live inventory</div></div>
      <div className="inventory-toolbar"><div className="inventory-filters" role="group" aria-label="Filter inventory">{['All items', 'Low stock', 'Out of stock'].map((option) => <button key={option} className={filter === option ? 'inventory-filter-active' : ''} aria-pressed={filter === option} onClick={() => setFilter(option)}>{option}{option === 'Low stock' && <span>{lowStockCount}</span>}{option === 'Out of stock' && <span>{outOfStockCount}</span>}</button>)}</div><label className="inventory-search"><Search size={15} /><input aria-label="Search inventory" placeholder="Search products or SKU..." value={query} onChange={(event) => setQuery(event.target.value)} /></label></div>
      <div className="inventory-table-wrap"><table className="inventory-table"><thead><tr><th>PRODUCT</th><th>SKU</th><th>ON HAND</th><th>REORDER AT</th><th>UNIT PRICE</th><th>LAST UPDATED</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{visibleItems.map((item) => { const status = item.stock === 0 ? 'out' : item.stock <= item.reorder ? 'low' : 'healthy'; return <tr key={item.sku}><td><div className="inventory-product"><span className={`inventory-product-mark inventory-mark-${item.category.toLowerCase()}`}><Package size={17} /></span><span><strong>{item.name}</strong><small>{item.category} · {item.variant}</small></span></div></td><td className="inventory-sku">{item.sku}</td><td><span className="inventory-quantity">{item.stock}<small> units</small></span></td><td className="inventory-muted">{item.reorder} units</td><td className="inventory-price">{item.price}</td><td className="inventory-updated">{item.updated}</td><td><div className="inventory-row-actions"><span className={`inventory-status inventory-status-${status}`}><i />{status === 'out' ? 'Out of stock' : status === 'low' ? 'Low stock' : 'In stock'}</span><button className="restock-button" aria-label={`Restock ${item.name} by 10 units`} onClick={() => restock(item.sku)}><Plus size={14} /> Restock</button></div></td></tr> })}</tbody></table>{visibleItems.length === 0 && <div className="inventory-empty">No products match these filters.</div>}</div>
      {updatedSku && <p className="inventory-feedback" role="status">Stock updated for {items.find((item) => item.sku === updatedSku)?.name}.</p>}
      <div className="inventory-table-footer"><span>Showing <strong>{visibleItems.length}</strong> of <strong>{items.length}</strong> products</span><button onClick={() => { setFilter('All items'); setQuery('') }}>Clear filters <ArrowRight size={14} /></button></div>
    </section>
    <footer className="dashboard-footer"><span>Made for the heart of your neighbourhood.</span><span><Activity size={13} /> Inventory synced just now</span></footer>
  </div>
}

export function OrderPilotDashboard() {
  const today = new Date()
  const todayLabel = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }).format(today)
  const shortDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(today)
  const [active, setActive] = useState('Dashboard')
  const [range, setRange] = useState('30D')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [notice, setNotice] = useState(false)
  return <div className="dashboard-app"><Sidebar active={active} setActive={setActive} mobileOpen={mobileOpen} close={() => setMobileOpen(false)} /><main className="main-area"><header className="topbar"><div className="topbar-left"><button className="mobile-menu icon-button" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={21} /></button><div className="breadcrumb">Workspace <span>/</span> <strong>{active}</strong></div></div><div className="topbar-actions"><div className={`search-box ${searchOpen ? 'search-expanded' : ''}`}><Search size={16} /><input aria-label="Search orders, products" placeholder="Search anything..." /><kbd>⌘ K</kbd></div><button className="mobile-search icon-button" aria-label="Open search" onClick={() => setSearchOpen(!searchOpen)}><Search size={19} /></button><button className={`notification-button icon-button ${notice ? 'notification-on' : ''}`} aria-label="Notifications" onClick={() => setNotice(!notice)}><Bell size={19} /><i /></button><div className="topbar-divider" /><button className="topbar-profile"><span className="profile-avatar small-avatar">AS</span><ChevronDown size={15} /></button></div></header>{active === 'Inventory' ? <InventoryPage /> : <div className="content-area"><div className="welcome-row"><div><div className="greeting-overline"><span className="sun-mark">☼</span> {todayLabel} <span className="greeting-divider">·</span> Andheri, Mumbai</div><h1>Good Morning, <em>Shopkeeper!</em></h1><p>Your store is humming along nicely. Here&apos;s the lay of the land.</p></div><button className="date-button"><span className="date-icon">▦</span> Today, {shortDate} <ChevronDown size={15} /></button></div><div className="section-kicker"><span>TODAY AT A GLANCE</span><i /></div><section className="metrics-grid" aria-label="Today's metrics">{stats.map((item) => <MetricCard key={item.label} item={item} />)}</section><div className="dashboard-grid"><SalesOverview range={range} setRange={setRange} /><CategoryPanel /><RecentOrders /><TopProducts /></div><footer className="dashboard-footer"><span>Made for the heart of your neighbourhood.</span><span><Activity size={13} /> All systems running smoothly</span></footer></div>}</main></div>
}
