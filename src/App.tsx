import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Bell,
  Check,
  Copy,
  ExternalLink,
  MapPin,
  Phone,
  Search,
  Settings,
  ShoppingBag,
  Star,
  X,
} from 'lucide-react';
import {
  CATEGORIES,
  CategoryId,
  DEFAULT_SITE_SETTINGS,
  MENU_ITEMS,
  MenuItem,
  OrderRecord,
  STORE_INFO,
  SiteSettings,
  formatPrice,
  getStoreOpenStatus,
  toBanglaDigits,
} from './data/menuData';
import { Header } from './components/Header';
import { MenuCard } from './components/MenuCard';
import { ItemDetailModal } from './components/ItemDetailModal';
import { CartDrawer, CartItem } from './components/CartDrawer';
import { ReviewsModal } from './components/ReviewsModal';
import { AdminDashboard } from './components/AdminDashboard';

type SortOption = 'default' | 'price-asc' | 'price-desc' | 'name-asc';
type CategoryFilter = 'all' | CategoryId;

function playNotificationChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  } catch {
    // Audio playback may require prior user gesture
  }
}

export default function App() {
  const [view, setView] = useState<'store' | 'admin'>(() =>
    window.location.hash === '#admin' ? 'admin' : 'store'
  );
  const [lang, setLang] = useState<'bn' | 'en'>('bn');

  // Server-synced storefront state
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [menuItems, setMenuItems] = useState<MenuItem[]>(MENU_ITEMS);

  // Storefront filters & cart
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('default');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [detailItemId, setDetailItemId] = useState<string | null>(null);
  const [reviewsOpen, setReviewsOpen] = useState(false);
  const [copiedBkash, setCopiedBkash] = useState(false);
  const [heroImgError, setHeroImgError] = useState(false);

  // Live customer order & notification banner
  const [activeOrder, setActiveOrder] = useState<OrderRecord | null>(null);
  const [liveNotificationToast, setLiveNotificationToast] = useState<{
    orderNumber: string;
    message: string;
    messageBn: string;
  } | null>(null);

  // Admin session (token held strictly in JS memory, never localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminOrders, setAdminOrders] = useState<OrderRecord[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  const storeStatus = useMemo(() => getStoreOpenStatus(), []);

  useEffect(() => {
    setHeroImgError(false);
  }, [settings.heroImage]);

  // Initial state hydration from server
  useEffect(() => {
    fetch('/api/state')
      .then((r) => r.json())
      .then((data: { settings?: SiteSettings; menuItems?: MenuItem[] }) => {
        if (data.settings) setSettings(data.settings);
        if (data.menuItems && data.menuItems.length > 0) {
          setMenuItems(data.menuItems);
        }
      })
      .catch(() => {
        // Keep bundled defaults if offline
      });
  }, []);

  // Keep activeOrder updated if user refreshes or reconnects
  const activeOrderId = activeOrder?.id;
  const adminTokenRef = useRef<string | null>(adminToken);
  const activeOrderIdRef = useRef<string | undefined>(activeOrderId);

  useEffect(() => {
    adminTokenRef.current = adminToken;
    if (adminToken && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: 'auth:admin', token: adminToken })
      );
    }
  }, [adminToken]);

  useEffect(() => {
    activeOrderIdRef.current = activeOrderId;
    if (activeOrderId && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: 'subscribe:order', orderId: activeOrderId })
      );
    }
  }, [activeOrderId]);

  // Real-time WebSocket connection
  useEffect(() => {
    let closedByCleanup = false;
    let reconnectTimer: number | undefined;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        if (adminTokenRef.current) {
          ws.send(
            JSON.stringify({
              type: 'auth:admin',
              token: adminTokenRef.current,
            })
          );
        }
        if (activeOrderIdRef.current) {
          ws.send(
            JSON.stringify({
              type: 'subscribe:order',
              orderId: activeOrderIdRef.current,
            })
          );
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            settings?: SiteSettings;
            menuItems?: MenuItem[];
            order?: OrderRecord;
          };

          if (msg.type === 'settings:updated' && msg.settings) {
            setSettings(msg.settings);
          } else if (msg.type === 'menu:updated' && msg.menuItems) {
            setMenuItems(msg.menuItems);
          } else if (msg.type === 'order:created' && msg.order) {
            const incomingOrder = msg.order;
            setAdminOrders((prev) => {
              if (prev.some((o) => o.id === incomingOrder.id)) return prev;
              return [incomingOrder, ...prev];
            });
            if (adminTokenRef.current) {
              playNotificationChime();
            }
          } else if (
            (msg.type === 'order:updated' || msg.type === 'order:notified') &&
            msg.order
          ) {
            const updatedOrder = msg.order;
            setAdminOrders((prev) =>
              prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o))
            );
            if (activeOrderIdRef.current === updatedOrder.id) {
              setActiveOrder(updatedOrder);
              if (
                msg.type === 'order:notified' &&
                updatedOrder.notifications.length > 0
              ) {
                const latest =
                  updatedOrder.notifications[
                    updatedOrder.notifications.length - 1
                  ];
                setLiveNotificationToast({
                  orderNumber: updatedOrder.orderNumber,
                  message: latest.message,
                  messageBn: latest.messageBn,
                });
                playNotificationChime();
              }
            }
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByCleanup) {
          reconnectTimer = window.setTimeout(connect, 2000);
        }
      };
    };

    connect();
    return () => {
      closedByCleanup = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  const openAdminConsole = () => {
    window.history.replaceState(null, '', '#admin');
    setView('admin');
  };

  const exitAdminConsole = () => {
    window.history.replaceState(null, '', '#top');
    setView('store');
  };

  const handleOrdersSynced = useCallback((orders: OrderRecord[]) => {
    setAdminOrders(orders);
  }, []);

  const handleOrderUpdated = useCallback((updated: OrderRecord) => {
    setAdminOrders((prev) =>
      prev.map((o) => (o.id === updated.id ? updated : o))
    );
  }, []);

  const makeCartKey = (itemId: string, variantLabel?: string) =>
    variantLabel ? `${itemId}::${variantLabel}` : itemId;

  const getQtyForVariant = (itemId: string, variantLabel?: string) => {
    const key = makeCartKey(itemId, variantLabel);
    return cart.find((c) => c.key === key)?.quantity ?? 0;
  };

  const handleAddToCart = (
    item: MenuItem,
    variantLabel: string | undefined,
    unitPrice: number,
    quantityToAdd = 1
  ) => {
    const key = makeCartKey(item.id, variantLabel);
    setCart((prev) => {
      const existing = prev.find((c) => c.key === key);
      if (existing) {
        return prev.map((c) =>
          c.key === key
            ? { ...c, quantity: c.quantity + quantityToAdd }
            : c
        );
      }
      return [
        ...prev,
        {
          key,
          itemId: item.id,
          name: item.name,
          variantLabel,
          unitPrice,
          quantity: quantityToAdd,
        },
      ];
    });
  };

  const handleUpdateQtyByKey = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) =>
          c.key === key ? { ...c, quantity: c.quantity + delta } : c
        )
        .filter((c) => c.quantity > 0)
    );
  };

  const handleUpdateQtyByItem = (
    itemId: string,
    variantLabel: string | undefined,
    delta: number
  ) => {
    handleUpdateQtyByKey(makeCartKey(itemId, variantLabel), delta);
  };

  const handleRemoveItem = (key: string) => {
    setCart((prev) => prev.filter((c) => c.key !== key));
  };

  const handleCopyBkash = async () => {
    try {
      await navigator.clipboard.writeText(STORE_INFO.bkashNumber);
      setCopiedBkash(true);
      setTimeout(() => setCopiedBkash(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const cartCount = cart.reduce((sum, c) => sum + c.quantity, 0);
  const cartTotal = cart.reduce((sum, c) => sum + c.unitPrice * c.quantity, 0);

  const detailItem = useMemo(
    () => menuItems.find((m) => m.id === detailItemId) ?? null,
    [menuItems, detailItemId]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = menuItems.filter((item) => {
      if (activeCategory !== 'all' && item.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      const catMeta = CATEGORIES.find((c) => c.id === item.category);
      return (
        item.name.toLowerCase().includes(q) ||
        item.descriptionEn.toLowerCase().includes(q) ||
        item.descriptionBn.toLowerCase().includes(q) ||
        (catMeta?.name.toLowerCase().includes(q) ?? false) ||
        (catMeta?.nameBn.includes(q) ?? false)
      );
    });

    if (sortBy === 'price-asc') {
      list = [...list].sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price-desc') {
      list = [...list].sort((a, b) => b.price - a.price);
    } else if (sortBy === 'name-asc') {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    }

    return list;
  }, [menuItems, activeCategory, searchQuery, sortBy]);

  const groupedSections = useMemo(() => {
    if (activeCategory !== 'all') {
      const cat = CATEGORIES.find((c) => c.id === activeCategory);
      if (!cat) return [];
      return [{ category: cat, items: filteredItems }];
    }
    return CATEGORIES.map((cat) => ({
      category: cat,
      items: filteredItems.filter((item) => item.category === cat.id),
    })).filter((group) => group.items.length > 0);
  }, [activeCategory, filteredItems]);

  const handleSelectCategoryAndScroll = (catId: CategoryFilter) => {
    setActiveCategory(catId);
    const el = document.getElementById('menu');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  if (view === 'admin') {
    return (
      <AdminDashboard
        lang={lang}
        adminToken={adminToken}
        orders={adminOrders}
        menuItems={menuItems}
        settings={settings}
        wsConnected={wsConnected}
        onSetAdminToken={setAdminToken}
        onOrdersSynced={handleOrdersSynced}
        onOrderUpdated={handleOrderUpdated}
        onMenuUpdated={setMenuItems}
        onSettingsUpdated={setSettings}
        onExit={exitAdminConsole}
      />
    );
  }

  return (
    <div id="top" className="min-h-screen bg-[#F9F8F6] text-[#171412]">
      <Header
        lang={lang}
        logoUrl={settings.logoUrl}
        cartCount={cartCount}
        cartTotal={cartTotal}
        onOpenCart={() => setCartOpen(true)}
      />

      {/* Live Customer Notification Banner (10s SLA / Admin Update) */}
      {liveNotificationToast && (
        <div
          role="status"
          className="border-b border-[#166534]/25 bg-[#F0F9F3] px-4 py-3 text-[#171412]"
        >
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="flex flex-1 items-center gap-2.5 text-left text-xs sm:text-sm cursor-pointer"
            >
              <Bell className="h-4 w-4 shrink-0 text-[#166534]" aria-hidden="true" />
              <span className="font-mono-num font-bold text-[#166534]">
                {liveNotificationToast.orderNumber}
              </span>
              <span className="font-medium text-[#171412]">
                {lang === 'bn'
                  ? liveNotificationToast.messageBn
                  : liveNotificationToast.message}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setLiveNotificationToast(null)}
              aria-label="Dismiss notification"
              className="rounded p-1 text-[#575049] hover:text-[#171412] cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <main>
        {/* Hero Split */}
        <section className="mx-auto max-w-6xl px-4 pt-6 pb-8 sm:px-6 sm:pt-10 sm:pb-10">
          <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
            {/* Left Copy Column */}
            <div className="flex flex-col justify-between lg:col-span-6 lg:py-2">
              <div>
                {/* Utility Row: Status + Language Switch + Admin Entry */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#575049]">
                    <span
                      className={
                        storeStatus.isOpen
                          ? 'font-semibold text-[#166534]'
                          : 'font-semibold text-[#B45309]'
                      }
                    >
                      {storeStatus.isOpen
                        ? lang === 'bn'
                          ? 'এখন খোলা'
                          : 'Open Now'
                        : lang === 'bn'
                        ? 'বন্ধ'
                        : 'Closed'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">
                      {STORE_INFO.hoursLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {lang === 'bn' ? 'কন্টাক্টলেস মেনু' : 'Contactless Menu'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <div
                      className="inline-flex items-center rounded-lg border border-[#E2DCD2] bg-[#FFFFFF] p-0.5"
                      role="group"
                      aria-label="Language"
                    >
                      <button
                        type="button"
                        onClick={() => setLang('bn')}
                        className={`h-7 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          lang === 'bn'
                            ? 'bg-[#171412] text-white'
                            : 'text-[#575049] hover:text-[#171412]'
                        }`}
                      >
                        বাংলা
                      </button>
                      <button
                        type="button"
                        onClick={() => setLang('en')}
                        className={`h-7 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          lang === 'en'
                            ? 'bg-[#171412] text-white'
                            : 'text-[#575049] hover:text-[#171412]'
                        }`}
                      >
                        EN
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={openAdminConsole}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E2DCD2] bg-[#FFFFFF] px-2.5 text-xs font-semibold text-[#575049] hover:border-[#171412] hover:text-[#171412] whitespace-nowrap cursor-pointer"
                    >
                      <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{lang === 'bn' ? 'অ্যাডমিন' : 'Admin'}</span>
                    </button>
                  </div>
                </div>

                <h1
                  className="mt-5 font-display text-4xl font-bold tracking-tight text-[#171412] sm:text-5xl"
                  style={{ textWrap: 'balance' }}
                >
                  {lang === 'bn'
                    ? 'FoodHive-Oxyzen ডিজিটাল মেনু'
                    : 'FoodHive-Oxyzen Kitchen & Cafe'}
                </h1>

                <p className="mt-3 max-w-xl text-base leading-relaxed text-[#575049]">
                  {lang === 'bn'
                    ? 'অক্সিজেন মোড়ের এম জাহাঙ্গীর সেন্টারে তাজা ৮" ব্রেড পিজ্জা, সিগনেচার মিট বক্স, ক্রিস্পি বার্গার, কোল্ড কফি এবং রিফ্রেশিং শেক—সরাসরি টেবিল বা পার্সেল অর্ডার করুন।'
                    : 'Oven-baked 8" bread pizzas, loaded meat boxes, crispy burgers, cold coffee, and creamy shakes—crafted fresh at M Jahangir Center, Oxygen Moor, Chattogram.'}
                </p>

                <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[#575049]">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin
                      className="h-4 w-4 text-[#D9480F]"
                      aria-hidden="true"
                    />
                    <span>{STORE_INFO.address}</span>
                  </span>
                  <a
                    href={`tel:${STORE_INFO.phone}`}
                    className="inline-flex items-center gap-1.5 font-mono-num font-medium text-[#171412] hover:text-[#D9480F] transition-colors"
                  >
                    <Phone
                      className="h-4 w-4 text-[#D9480F]"
                      aria-hidden="true"
                    />
                    <span>{STORE_INFO.phone}</span>
                  </a>
                </div>
              </div>

              {/* Primary Hero Actions */}
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#menu"
                  className="inline-flex h-11 items-center justify-center rounded-lg bg-[#D9480F] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#B83B0B] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] focus-visible:ring-offset-2"
                >
                  {lang === 'bn' ? 'মেনু দেখুন' : 'Explore Full Menu'}
                </a>

                <button
                  type="button"
                  onClick={() => setReviewsOpen(true)}
                  className="inline-flex h-11 items-center gap-2 rounded-lg border border-[#E2DCD2] bg-[#FFFFFF] px-4 py-2.5 text-sm font-semibold text-[#171412] transition-colors hover:border-[#171412] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F]"
                >
                  <Star className="h-4 w-4 text-[#D9480F]" aria-hidden="true" />
                  <span>
                    {lang === 'bn' ? 'গুগলে রিভিউ দেখুন' : 'Google Reviews'}
                  </span>
                </button>

                {activeOrder && (
                  <button
                    type="button"
                    onClick={() => setCartOpen(true)}
                    className="inline-flex h-11 items-center gap-2 rounded-lg border border-[#166534]/35 bg-[#F0F9F3] px-4 py-2.5 text-xs font-semibold text-[#166534] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {activeOrder.orderNumber} · {activeOrder.status}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Right Stretched Hero Spread */}
            <div className="lg:col-span-6">
              <div className="relative h-64 w-full overflow-hidden rounded-2xl border border-[#E7E2DA] bg-[#EFECE6] sm:h-80 lg:h-full lg:min-h-[380px]">
                {!heroImgError ? (
                  <img
                    src={settings.heroImage}
                    alt="FoodHive-Oxyzen pizza, crispy burger, loaded meat box and iced chocolate shake"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgError(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-[#EFECE6] p-8 text-center">
                    <span className="font-display text-2xl font-bold text-[#171412]">
                      FoodHive-Oxyzen · Oxygen Moor
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Full-width 4-Column Store Facts Strip */}
          <div
            id="bkash-pay"
            className="mt-8 grid grid-cols-2 divide-y divide-[#E7E2DA] overflow-hidden rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] sm:grid-cols-4 sm:divide-x sm:divide-y-0"
          >
            <div className="p-4 sm:p-5">
              <div className="font-mono-num text-2xl font-bold text-[#171412]">
                {lang === 'bn' ? toBanglaDigits(menuItems.length) : menuItems.length}
              </div>
              <div className="mt-0.5 text-xs font-medium text-[#6B645C]">
                {lang === 'bn' ? 'মোট আইটেম' : 'Menu Items'}
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="font-mono-num text-2xl font-bold text-[#171412]">
                {lang === 'bn' ? toBanglaDigits(6) : '6'}
              </div>
              <div className="mt-0.5 text-xs font-medium text-[#6B645C]">
                {lang === 'bn' ? 'ক্যাটাগরি' : 'Categories'}
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="font-mono-num text-sm font-bold text-[#171412] sm:text-base">
                {STORE_INFO.hoursLabel}
              </div>
              <div className="mt-1 text-xs font-medium text-[#6B645C]">
                {lang === 'bn' ? 'প্রতিদিন খোলা থাকে' : 'Daily Opening Hours'}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 p-4 sm:p-5">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-sm font-bold text-[#E2136E] sm:text-base">
                  <span>bKash</span>
                  <span className="font-mono-num text-[#171412] truncate">
                    {STORE_INFO.bkashNumber}
                  </span>
                </div>
                <div className="mt-0.5 text-xs font-medium text-[#6B645C]">
                  {lang === 'bn' ? 'বিকাশ পেমেন্ট নম্বর' : 'Instant bKash Pay'}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyBkash}
                aria-label={
                  lang === 'bn' ? 'বিকাশ নম্বর কপি করুন' : 'Copy bKash number'
                }
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E7E2DA] bg-[#F9F8F6] text-[#171412] hover:border-[#E2136E] hover:text-[#E2136E] cursor-pointer"
              >
                {copiedBkash ? (
                  <Check
                    className="h-4 w-4 text-[#166534]"
                    aria-hidden="true"
                  />
                ) : (
                  <Copy className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </section>

        {/* Visual Category Quick-Browse */}
        <section
          id="categories"
          className="mx-auto max-w-6xl border-t border-[#E7E2DA] px-4 py-8 sm:px-6 sm:py-10"
        >
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="font-display text-xl font-bold text-[#171412] sm:text-2xl">
              {lang === 'bn' ? 'ক্যাটাগরি অনুযায়ী দেখুন' : 'Browse by Category'}
            </h2>
            <span className="text-xs font-medium text-[#6B645C]">
              {lang === 'bn'
                ? '৬টি ক্যাটাগরি · ৪১ আইটেম'
                : '6 Categories · 41 Items'}
            </span>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {CATEGORIES.map((cat) => {
              const isSelected = activeCategory === cat.id;
              const catImage = settings.categoryImages[cat.id] || cat.image;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleSelectCategoryAndScroll(cat.id)}
                  className={`group flex flex-col overflow-hidden rounded-xl border text-left transition-all duration-150 hover:-translate-y-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] ${
                    isSelected
                      ? 'border-[#D9480F] bg-[#FFFFFF] shadow-sm'
                      : 'border-[#E7E2DA] bg-[#FFFFFF] hover:border-[#C8BFB3]'
                  }`}
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-[#F3F0EA]">
                    {catImage ? (
                      <img
                        src={catImage}
                        alt={cat.name}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-[#FDF1ED]">
                        <svg
                          viewBox="0 0 80 60"
                          className="h-12 w-16"
                          fill="none"
                          aria-hidden="true"
                        >
                          <path
                            d="M18 30 C18 42, 28 46, 40 46 C52 46, 62 42, 62 30 Z"
                            fill="#FFFFFF"
                            stroke="#C83E2B"
                            strokeWidth="2"
                          />
                          <ellipse
                            cx="40"
                            cy="30"
                            rx="22"
                            ry="7"
                            fill="#DC2626"
                            opacity="0.85"
                          />
                        </svg>
                      </div>
                    )}
                  </div>
                  <div className="p-3">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-display text-sm font-semibold text-[#171412] truncate">
                        {cat.name}
                      </span>
                      <span className="font-mono-num text-xs text-[#6B645C]">
                        {lang === 'bn' ? toBanglaDigits(cat.count) : cat.count}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#6B645C] truncate">
                      {lang === 'bn' ? cat.nameBn : cat.taglineEn}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Menu Search, Filter & Full Catalog */}
        <section
          id="menu"
          className="mx-auto max-w-6xl border-t border-[#E7E2DA] px-4 py-8 sm:px-6 sm:py-10"
        >
          {/* Search & Sort Row */}
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B645C]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  lang === 'bn'
                    ? 'মেনুতে খুঁজুন... (যেমন: Meat Box, Pizza, Shake)'
                    : 'Search menu... (e.g. Meat Box, Pizza, Shake)'
                }
                aria-label={
                  lang === 'bn' ? 'মেনুতে খুঁজুন' : 'Search menu items'
                }
                className="h-11 w-full rounded-xl border border-[#E2DCD2] bg-[#FFFFFF] pl-10 pr-10 text-sm text-[#171412] placeholder:text-[#8A8279] focus:border-[#171412] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={lang === 'bn' ? 'মুছুন' : 'Clear search'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#6B645C] hover:text-[#171412] cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <ArrowUpDown
                className="h-4 w-4 text-[#6B645C]"
                aria-hidden="true"
              />
              <label htmlFor="menu-sort" className="sr-only">
                Sort menu
              </label>
              <select
                id="menu-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="h-11 rounded-xl border border-[#E2DCD2] bg-[#FFFFFF] px-3.5 text-sm font-medium text-[#171412] focus:border-[#171412] focus:outline-none cursor-pointer"
              >
                <option value="default">
                  {lang === 'bn' ? 'Sort: ডিফল্ট মেনু' : 'Sort: Menu Order'}
                </option>
                <option value="price-asc">
                  {lang === 'bn'
                    ? 'দাম: কম থেকে বেশি'
                    : 'Price: Low to High'}
                </option>
                <option value="price-desc">
                  {lang === 'bn'
                    ? 'দাম: বেশি থেকে কম'
                    : 'Price: High to Low'}
                </option>
                <option value="name-asc">
                  {lang === 'bn' ? 'নাম: A থেকে Z' : 'Name: A to Z'}
                </option>
              </select>
            </div>
          </div>

          {/* Interactive Category Filter Tabs */}
          <div
            className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
            role="tablist"
            aria-label="Menu Categories"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeCategory === 'all'}
              onClick={() => setActiveCategory('all')}
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] ${
                activeCategory === 'all'
                  ? 'bg-[#171412] text-[#FFFFFF]'
                  : 'border border-[#E7E2DA] bg-[#FFFFFF] text-[#575049] hover:border-[#171412] hover:text-[#171412]'
              }`}
            >
              <span>{lang === 'bn' ? 'সব' : 'All'}</span>
              <span className="font-mono-num opacity-75">
                {lang === 'bn'
                  ? toBanglaDigits(menuItems.length)
                  : menuItems.length}
              </span>
            </button>

            {CATEGORIES.map((cat) => {
              const isSelected = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] ${
                    isSelected
                      ? 'bg-[#171412] text-[#FFFFFF]'
                      : 'border border-[#E7E2DA] bg-[#FFFFFF] text-[#575049] hover:border-[#171412] hover:text-[#171412]'
                  }`}
                >
                  <span>{cat.name}</span>
                  <span className="font-mono-num opacity-75">
                    {lang === 'bn' ? toBanglaDigits(cat.count) : cat.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Grouped Menu Sections */}
          {groupedSections.length === 0 ? (
            <div className="mt-10 rounded-2xl border border-[#E7E2DA] bg-[#FFFFFF] p-10 text-center">
              <h3 className="font-display text-lg font-semibold text-[#171412]">
                {lang === 'bn'
                  ? 'কোনো আইটেম পাওয়া যায়নি'
                  : 'No matching menu items'}
              </h3>
              <p className="mt-1 text-sm text-[#6B645C]">
                {lang === 'bn'
                  ? 'অন্য কোনো নাম লিখে খুঁজুন অথবা সব ক্যাটাগরি নির্বাচন করুন।'
                  : 'Try a different keyword or reset the category filter.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveCategory('all');
                }}
                className="mt-4 inline-flex h-10 items-center rounded-lg bg-[#171412] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D9480F] cursor-pointer"
              >
                {lang === 'bn' ? 'সব মেনু দেখুন' : 'Show All 41 Items'}
              </button>
            </div>
          ) : (
            <div className="mt-8 space-y-12">
              {groupedSections.map(({ category, items }) => (
                <section
                  key={category.id}
                  aria-labelledby={`cat-${category.id}`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#E7E2DA] pb-3">
                    <div className="flex items-baseline gap-2.5">
                      <h3
                        id={`cat-${category.id}`}
                        className="font-display text-2xl font-bold text-[#171412]"
                      >
                        {category.name}
                      </h3>
                      <span className="font-mono-num text-sm font-medium text-[#6B645C]">
                        {lang === 'bn'
                          ? toBanglaDigits(items.length)
                          : items.length}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-[#6B645C]">
                      {lang === 'bn' ? category.taglineBn : category.taglineEn}
                    </p>
                  </div>

                  <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    {items.map((item) => (
                      <MenuCard
                        key={item.id}
                        item={item}
                        categoryImages={settings.categoryImages}
                        lang={lang}
                        getQtyForVariant={getQtyForVariant}
                        onAdd={(it, variantLabel, unitPrice) =>
                          handleAddToCart(it, variantLabel, unitPrice, 1)
                        }
                        onUpdateQty={handleUpdateQtyByItem}
                        onOpenDetail={(it) => setDetailItemId(it.id)}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </section>

        {/* Store Location & Direct Channels */}
        <section
          id="location"
          className="mx-auto max-w-6xl border-t border-[#E7E2DA] px-4 py-10 sm:px-6 sm:py-12"
        >
          <div className="grid grid-cols-1 gap-6 rounded-2xl border border-[#E7E2DA] bg-[#FFFFFF] p-6 sm:p-8 lg:grid-cols-12 lg:items-center">
            {settings.locationImage && (
              <div className="lg:col-span-4">
                <div className="aspect-[4/3] overflow-hidden rounded-xl border border-[#E7E2DA] bg-[#F3F0EA]">
                  <img
                    src={settings.locationImage}
                    alt="FoodHive-Oxyzen at M Jahangir Center"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
            )}

            <div
              className={
                settings.locationImage ? 'lg:col-span-5' : 'lg:col-span-7'
              }
            >
              <div className="text-xs font-semibold text-[#D9480F]">
                {lang === 'bn'
                  ? 'ভিজিট ও যোগাযোগ'
                  : 'Visit & Direct Contact'}
              </div>
              <h2 className="mt-1.5 font-display text-2xl font-bold text-[#171412] sm:text-3xl">
                FoodHive-Oxyzen
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#575049]">
                {STORE_INFO.address}
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[#575049]">
                <span className="font-mono-num font-medium text-[#171412]">
                  {STORE_INFO.hoursLabel}
                </span>
                <span aria-hidden="true">·</span>
                <a
                  href={`tel:${STORE_INFO.phone}`}
                  className="font-mono-num font-semibold text-[#171412] hover:text-[#D9480F]"
                >
                  {STORE_INFO.phone}
                </a>
                <span aria-hidden="true">·</span>
                <span>
                  bKash:{' '}
                  <strong className="font-mono-num text-[#E2136E]">
                    {STORE_INFO.bkashNumber}
                  </strong>
                </span>
              </div>
            </div>

            <div
              className={`flex flex-wrap gap-3 lg:justify-end ${
                settings.locationImage ? 'lg:col-span-3' : 'lg:col-span-5'
              }`}
            >
              <a
                href={STORE_INFO.googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#171412] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#D9480F] whitespace-nowrap shrink-0"
              >
                <MapPin className="h-4 w-4" aria-hidden="true" />
                <span>
                  {lang === 'bn' ? 'গুগল ম্যাপে দিকনির্দেশনা' : 'Directions'}
                </span>
              </a>

              <button
                type="button"
                onClick={() => setReviewsOpen(true)}
                className="inline-flex h-11 items-center gap-2 rounded-lg border border-[#E2DCD2] bg-[#F9F8F6] px-4 py-2 text-xs font-semibold text-[#171412] transition-colors hover:border-[#171412] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Star className="h-4 w-4 text-[#D9480F]" aria-hidden="true" />
                <span>
                  {lang === 'bn' ? 'গুগলে রিভিউ দেখুন' : 'Google Reviews'}
                </span>
              </button>

              <a
                href={STORE_INFO.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center gap-2 rounded-lg border border-[#E2DCD2] bg-[#F9F8F6] px-4 py-2 text-xs font-semibold text-[#171412] transition-colors hover:border-[#171412] whitespace-nowrap shrink-0"
              >
                <span>Facebook</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Minimalist Footer */}
      <footer className="border-t border-[#E7E2DA] bg-[#F9F8F6]">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-6 text-xs text-[#6B645C] sm:flex-row sm:items-center sm:px-6">
          <div>
            <span className="font-semibold text-[#171412]">
              FoodHive-Oxyzen
            </span>
            <span className="mx-2" aria-hidden="true">
              ·
            </span>
            <span>{STORE_INFO.address}</span>
          </div>
          <div className="flex items-center gap-4">
            <a
              href={`tel:${STORE_INFO.phone}`}
              className="font-mono-num hover:text-[#171412]"
            >
              {STORE_INFO.phone}
            </a>
            <a
              href={STORE_INFO.facebookUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#171412]"
            >
              Facebook
            </a>
            <button
              type="button"
              onClick={() => setReviewsOpen(true)}
              className="hover:text-[#171412] cursor-pointer"
            >
              {lang === 'bn' ? 'গুগল রিভিউ' : 'Reviews'}
            </button>
            <button
              type="button"
              onClick={openAdminConsole}
              className="font-medium text-[#171412] hover:text-[#D9480F] cursor-pointer"
            >
              {lang === 'bn' ? 'অ্যাডমিন প্যানেল' : 'Admin Panel'}
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Compact Floating Order Bar */}
      {cartCount > 0 && !cartOpen && (
        <div className="fixed inset-x-0 bottom-3 z-40 mx-auto max-w-md px-4 md:hidden">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="flex h-12 w-full items-center justify-between rounded-xl bg-[#171412] px-4 text-sm font-semibold text-white shadow-lg hover:bg-[#D9480F] transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              <span>
                {lang === 'bn'
                  ? `${toBanglaDigits(cartCount)}টি আইটেম · অর্ডার দেখুন`
                  : `${cartCount} items · View Bag`}
              </span>
            </span>
            <span className="font-mono-num">
              {formatPrice(cartTotal, lang)}
            </span>
          </button>
        </div>
      )}

      {/* Modals & Drawers */}
      <ItemDetailModal
        item={detailItem}
        menuItems={menuItems}
        categoryImages={settings.categoryImages}
        lang={lang}
        onClose={() => setDetailItemId(null)}
        onAddToCart={handleAddToCart}
      />

      <CartDrawer
        open={cartOpen}
        lang={lang}
        logoUrl={settings.logoUrl}
        items={cart}
        activeOrder={activeOrder}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateQtyByKey}
        onRemoveItem={handleRemoveItem}
        onClearCart={() => setCart([])}
        onOrderCreated={(order) => setActiveOrder(order)}
        onClearActiveOrder={() => setActiveOrder(null)}
      />

      <ReviewsModal
        open={reviewsOpen}
        lang={lang}
        onClose={() => setReviewsOpen(false)}
      />
    </div>
  );
}
