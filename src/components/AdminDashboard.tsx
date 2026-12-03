import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Check,
  Clock,
  Image as ImageIcon,
  Lock,
  LogOut,
  RotateCcw,
  Save,
  Search,
  Send,
  Upload,
} from 'lucide-react';
import {
  CATEGORIES,
  CategoryId,
  DEFAULT_SITE_SETTINGS,
  MenuItem,
  OrderRecord,
  OrderStatus,
  SiteSettings,
  formatPrice,
  toBanglaDigits,
} from '../data/menuData';
import { uploadAdminImage } from '../utils/imageUpload';

interface AdminDashboardProps {
  lang: 'bn' | 'en';
  adminToken: string | null;
  orders: OrderRecord[];
  menuItems: MenuItem[];
  settings: SiteSettings;
  wsConnected: boolean;
  onSetAdminToken: (token: string | null) => void;
  onOrdersSynced: (orders: OrderRecord[]) => void;
  onOrderUpdated: (order: OrderRecord) => void;
  onMenuUpdated: (menuItems: MenuItem[]) => void;
  onSettingsUpdated: (settings: SiteSettings) => void;
  onExit: () => void;
}

type AdminTab = 'orders' | 'menu' | 'branding';

export function AdminDashboard({
  lang,
  adminToken,
  orders,
  menuItems,
  settings,
  wsConnected,
  onSetAdminToken,
  onOrdersSynced,
  onOrderUpdated,
  onMenuUpdated,
  onSettingsUpdated,
  onExit,
}: AdminDashboardProps) {
  const [authMode, setAuthMode] = useState<'loading' | 'unclaimed' | 'env' | 'claimed'>(
    'loading'
  );
  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmPasscodeInput, setConfirmPasscodeInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('orders');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [customMessages, setCustomMessages] = useState<Record<string, string>>(
    {}
  );
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  // Menu Editor State
  const [menuSearch, setMenuSearch] = useState('');
  const [menuCategoryFilter, setMenuCategoryFilter] = useState<'all' | CategoryId>('all');
  const [editingDrafts, setEditingDrafts] = useState<
    Record<
      string,
      {
        price: string;
        image: string;
        variants: Record<string, string>;
      }
    >
  >({});
  const [savingItemId, setSavingItemId] = useState<string | null>(null);
  const [savedItemId, setSavedItemId] = useState<string | null>(null);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [adminToast, setAdminToast] = useState<string>('');

  // Branding & Page Pictures State
  const [settingsDraft, setSettingsDraft] = useState<SiteSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setSettingsDraft(settings);
  }, [settings]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/admin/auth-status')
      .then((r) => r.json())
      .then((data: { mode?: 'unclaimed' | 'env' | 'claimed' }) => {
        if (!cancelled && data.mode) {
          setAuthMode(data.mode);
        }
      })
      .catch(() => {
        if (!cancelled) setAuthMode('claimed');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!adminToken) return;
    fetch('/api/admin/orders', {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
      .then((r) => {
        if (r.status === 401) {
          onSetAdminToken(null);
          return null;
        }
        return r.json();
      })
      .then((data: { orders?: OrderRecord[] } | null) => {
        if (data?.orders) {
          onOrdersSynced(data.orders);
        }
      })
      .catch(() => {
        // Handled via ws reconnect
      });
  }, [adminToken, onOrdersSynced, onSetAdminToken]);

  const showToast = (msg: string) => {
    setAdminToast(msg);
    setTimeout(() => setAdminToast(''), 3000);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (authMode === 'unclaimed') {
      if (passcodeInput.trim().length < 6) {
        setAuthError(
          lang === 'bn'
            ? 'পাসকোড কমপক্ষে ৬ অক্ষরের হতে হবে।'
            : 'Passcode must be at least 6 characters.'
        );
        return;
      }
      if (passcodeInput !== confirmPasscodeInput) {
        setAuthError(
          lang === 'bn' ? 'পাসকোড দুটি মিলছে না।' : 'Passcodes do not match.'
        );
        return;
      }
    }

    setAuthBusy(true);
    try {
      const endpoint =
        authMode === 'unclaimed' ? '/api/admin/claim' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      setPasscodeInput('');
      setConfirmPasscodeInput('');
      onSetAdminToken(data.token);
      if (authMode === 'unclaimed') {
        setAuthMode('claimed');
      }
    } catch {
      setAuthError('Network error while signing in.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleNotifyCustomer = async (
    orderId: string,
    message: string,
    messageBn: string,
    status?: OrderStatus
  ) => {
    if (!adminToken) return;
    setBusyOrderId(orderId);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/notify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ message, messageBn, status }),
      });
      const data = (await res.json()) as { order?: OrderRecord; error?: string };
      if (res.ok && data.order) {
        onOrderUpdated(data.order);
        setCustomMessages((prev) => ({ ...prev, [orderId]: '' }));
        showToast(
          lang === 'bn'
            ? `${data.order.orderNumber} গ্রাহককে নোটিফিকেশন পাঠানো হয়েছে`
            : `Notification sent to ${data.order.orderNumber}`
        );
      } else if (res.status === 401) {
        onSetAdminToken(null);
      }
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleStatusChange = async (orderId: string, status: OrderStatus) => {
    if (!adminToken) return;
    setBusyOrderId(orderId);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ status }),
      });
      const data = (await res.json()) as { order?: OrderRecord };
      if (res.ok && data.order) {
        onOrderUpdated(data.order);
      } else if (res.status === 401) {
        onSetAdminToken(null);
      }
    } finally {
      setBusyOrderId(null);
    }
  };

  const getItemDraft = (item: MenuItem) => {
    const existing = editingDrafts[item.id];
    if (existing) return existing;
    const variantsMap: Record<string, string> = {};
    item.variants?.forEach((v) => {
      variantsMap[v.id] = String(v.price);
    });
    return {
      price: String(item.price),
      image: item.image || '',
      variants: variantsMap,
    };
  };

  const updateItemDraft = (
    item: MenuItem,
    patch: Partial<{
      price: string;
      image: string;
      variants: Record<string, string>;
    }>
  ) => {
    const current = getItemDraft(item);
    setEditingDrafts((prev) => ({
      ...prev,
      [item.id]: {
        ...current,
        ...patch,
      },
    }));
  };

  const handleSaveMenuItem = async (item: MenuItem) => {
    if (!adminToken) return;
    const draft = getItemDraft(item);
    setSavingItemId(item.id);
    try {
      const payload: {
        price?: number;
        image?: string;
        variants?: Array<{ id: string; price: number }>;
      } = {
        image: draft.image.trim(),
      };

      if (item.variants && item.variants.length > 0) {
        payload.variants = item.variants.map((v) => ({
          id: v.id,
          price: Number(draft.variants[v.id] ?? v.price),
        }));
      } else {
        payload.price = Number(draft.price);
      }

      const res = await fetch(`/api/admin/menu/${item.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        menuItems?: MenuItem[];
        error?: string;
      };
      if (res.ok && data.menuItems) {
        onMenuUpdated(data.menuItems);
        setSavedItemId(item.id);
        setTimeout(() => setSavedItemId(null), 1800);
        showToast(`${item.name} updated live`);
      } else if (data.error) {
        showToast(data.error);
      }
    } finally {
      setSavingItemId(null);
    }
  };

  const handleUploadForItem = async (item: MenuItem, file: File) => {
    if (!adminToken) return;
    setUploadingKey(`item:${item.id}`);
    try {
      const url = await uploadAdminImage(file, adminToken);
      updateItemDraft(item, { image: url });
      // Save immediately so image updates in 1 step
      const res = await fetch(`/api/admin/menu/${item.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ image: url }),
      });
      const data = (await res.json()) as { menuItems?: MenuItem[] };
      if (res.ok && data.menuItems) {
        onMenuUpdated(data.menuItems);
        showToast(`${item.name} photo updated`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingKey(null);
    }
  };

  const handleSaveSettings = async (nextSettings: SiteSettings) => {
    if (!adminToken) return;
    setSavingSettings(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(nextSettings),
      });
      const data = (await res.json()) as {
        settings?: SiteSettings;
        error?: string;
      };
      if (res.ok && data.settings) {
        onSettingsUpdated(data.settings);
        showToast(
          lang === 'bn'
            ? 'লোগো ও ছবি লাইভ আপডেট হয়েছে'
            : 'Branding & page pictures updated live'
        );
      } else if (data.error) {
        showToast(data.error);
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleUploadSiteImage = async (
    target:
      | { kind: 'logo' }
      | { kind: 'hero' }
      | { kind: 'location' }
      | { kind: 'category'; categoryId: CategoryId },
    file: File
  ) => {
    if (!adminToken) return;
    const key =
      target.kind === 'category'
        ? `cat:${target.categoryId}`
        : `site:${target.kind}`;
    setUploadingKey(key);
    try {
      const url = await uploadAdminImage(file, adminToken);
      const next: SiteSettings = {
        ...settingsDraft,
        categoryImages: { ...settingsDraft.categoryImages },
      };
      if (target.kind === 'logo') next.logoUrl = url;
      if (target.kind === 'hero') next.heroImage = url;
      if (target.kind === 'location') next.locationImage = url;
      if (target.kind === 'category') {
        next.categoryImages[target.categoryId] = url;
      }
      setSettingsDraft(next);
      await handleSaveSettings(next);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingKey(null);
    }
  };

  const filteredMenu = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (menuCategoryFilter !== 'all' && item.category !== menuCategoryFilter) {
        return false;
      }
      if (!q) return true;
      return item.name.toLowerCase().includes(q);
    });
  }, [menuItems, menuSearch, menuCategoryFilter]);

  const unnotifiedCount = orders.filter(
    (o) => o.status === 'new' && o.notifications.length === 0
  ).length;

  // Auth Gate Screen
  if (!adminToken) {
    return (
      <div className="min-h-screen bg-[#F9F8F6] px-4 py-12 text-[#171412]">
        <div className="mx-auto max-w-md">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#575049] hover:text-[#171412] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>
              {lang === 'bn' ? 'মেনুতে ফিরে যান' : 'Back to Storefront'}
            </span>
          </button>

          <div className="mt-6 rounded-2xl border border-[#E7E2DA] bg-[#FFFFFF] p-6 sm:p-8 shadow-sm">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FDF4EF] text-[#D9480F]">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </div>

            <h1 className="mt-4 font-display text-2xl font-bold text-[#171412]">
              {authMode === 'unclaimed'
                ? lang === 'bn'
                  ? 'অ্যাডমিন পাসকোড সেট করুন'
                  : 'Set Up Admin Passcode'
                : lang === 'bn'
                ? 'অ্যাডমিন কন্ট্রোল প্যানেল'
                : 'FoodHive-Oxyzen Admin'}
            </h1>

            <p className="mt-1.5 text-sm leading-relaxed text-[#575049]">
              {authMode === 'unclaimed'
                ? lang === 'bn'
                  ? 'প্রথমবার অ্যাডমিন পাসকোড তৈরি করুন। এটি দিয়ে দাম, ছবি, লোগো ও লাইভ অর্ডার নিয়ন্ত্রণ করতে পারবেন।'
                  : 'Create your restaurant admin passcode to manage prices, photos, app logo, and live customer notifications.'
                : lang === 'bn'
                ? 'মেনু, ছবি, লোগো এবং লাইভ অর্ডার দেখতে পাসকোড দিয়ে প্রবেশ করুন।'
                : 'Enter your admin passcode to manage prices, pictures, logo, and incoming orders.'}
            </p>

            {authMode === 'loading' ? (
              <div className="mt-6 h-10 animate-pulse rounded-lg bg-[#F3F0EA]" />
            ) : (
              <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
                <div>
                  <label
                    htmlFor="admin-passcode"
                    className="block text-xs font-semibold text-[#575049]"
                  >
                    {lang === 'bn' ? 'অ্যাডমিন পাসকোড' : 'Admin Passcode'}
                  </label>
                  <input
                    id="admin-passcode"
                    type="password"
                    required
                    minLength={authMode === 'unclaimed' ? 6 : 1}
                    value={passcodeInput}
                    onChange={(e) => setPasscodeInput(e.target.value)}
                    placeholder={
                      authMode === 'unclaimed'
                        ? lang === 'bn'
                          ? 'কমপক্ষে ৬ অক্ষর লিখুন'
                          : 'Minimum 6 characters'
                        : '••••••••'
                    }
                    className="mt-1.5 h-11 w-full rounded-lg border border-[#E2DCD2] bg-[#F9F8F6] px-3.5 text-sm text-[#171412] focus:border-[#171412] focus:bg-white focus:outline-none"
                  />
                </div>

                {authMode === 'unclaimed' && (
                  <div>
                    <label
                      htmlFor="admin-passcode-confirm"
                      className="block text-xs font-semibold text-[#575049]"
                    >
                      {lang === 'bn'
                        ? 'পাসকোড নিশ্চিত করুন'
                        : 'Confirm Passcode'}
                    </label>
                    <input
                      id="admin-passcode-confirm"
                      type="password"
                      required
                      minLength={6}
                      value={confirmPasscodeInput}
                      onChange={(e) => setConfirmPasscodeInput(e.target.value)}
                      placeholder={
                        lang === 'bn'
                          ? 'পুনরায় পাসকোড লিখুন'
                          : 'Re-enter passcode'
                      }
                      className="mt-1.5 h-11 w-full rounded-lg border border-[#E2DCD2] bg-[#F9F8F6] px-3.5 text-sm text-[#171412] focus:border-[#171412] focus:bg-white focus:outline-none"
                    />
                  </div>
                )}

                {authError && (
                  <p className="text-xs font-medium text-[#DC2626]" role="alert">
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="flex h-11 w-full items-center justify-center rounded-lg bg-[#D9480F] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#B83B0B] disabled:opacity-60 cursor-pointer"
                >
                  {authBusy
                    ? lang === 'bn'
                      ? 'প্রবেশ করা হচ্ছে...'
                      : 'Signing in...'
                    : authMode === 'unclaimed'
                    ? lang === 'bn'
                      ? 'সেটআপ সম্পন্ন করে প্রবেশ করুন'
                      : 'Claim Admin & Continue'
                    : lang === 'bn'
                    ? 'অ্যাডমিন প্যানেলে প্রবেশ করুন'
                    : 'Sign In to Admin'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F9F8F6] text-[#171412]">
      {/* Admin Top Bar */}
      <header className="sticky top-0 z-40 border-b border-[#E7E2DA] bg-[#FFFFFF]">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onExit}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E2DCD2] bg-[#F9F8F6] px-3 text-xs font-semibold text-[#171412] hover:border-[#171412] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{lang === 'bn' ? 'মেনু ভিউ' : 'Storefront'}</span>
            </button>
            <div className="truncate text-sm font-semibold text-[#171412]">
              FoodHive-Oxyzen <span className="text-[#8A8279]">/</span> Admin
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span
              className={`hidden sm:inline-block text-xs font-medium ${
                wsConnected ? 'text-[#166534]' : 'text-[#B45309]'
              }`}
            >
              {wsConnected
                ? lang === 'bn'
                  ? 'লাইভ কানেক্টেড'
                  : 'Live Sync Active'
                : lang === 'bn'
                ? 'পুনঃসংযোগ হচ্ছে...'
                : 'Reconnecting...'}
            </span>
            <button
              type="button"
              onClick={() => onSetAdminToken(null)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E2DCD2] px-3 text-xs font-semibold text-[#575049] hover:border-[#171412] hover:text-[#171412] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{lang === 'bn' ? 'লগআউট' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {adminToast && (
          <div
            role="status"
            className="mb-4 flex items-center justify-between rounded-xl border border-[#166534]/25 bg-[#F0F9F3] px-4 py-3 text-xs font-semibold text-[#166534]"
          >
            <span>{adminToast}</span>
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#E7E2DA] pb-4">
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`inline-flex h-10 items-center gap-2 rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'orders'
                ? 'bg-[#171412] text-white'
                : 'border border-[#E7E2DA] bg-white text-[#575049] hover:text-[#171412]'
            }`}
          >
            <Bell className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {lang === 'bn' ? 'লাইভ অর্ডার' : 'Live Orders'} (
              {lang === 'bn' ? toBanglaDigits(orders.length) : orders.length})
            </span>
            {unnotifiedCount > 0 && (
              <span className="font-mono-num text-[#D9480F]">
                · {unnotifiedCount} new
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('menu')}
            className={`inline-flex h-10 items-center gap-2 rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'menu'
                ? 'bg-[#171412] text-white'
                : 'border border-[#E7E2DA] bg-white text-[#575049] hover:text-[#171412]'
            }`}
          >
            <span>
              {lang === 'bn'
                ? 'মেনু দাম ও ছবি'
                : 'Menu Prices & Item Photos'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('branding')}
            className={`inline-flex h-10 items-center gap-2 rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'branding'
                ? 'bg-[#171412] text-white'
                : 'border border-[#E7E2DA] bg-white text-[#575049] hover:text-[#171412]'
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {lang === 'bn'
                ? 'অ্যাপ লোগো ও পেজ ছবি'
                : 'App Logo & Page Pictures'}
            </span>
          </button>
        </div>

        {/* TAB 1: LIVE ORDERS & 10s NOTIFICATIONS */}
        {activeTab === 'orders' && (
          <section className="mt-6 space-y-4">
            {orders.length === 0 ? (
              <div className="rounded-2xl border border-[#E7E2DA] bg-white p-10 text-center">
                <h2 className="font-display text-lg font-bold text-[#171412]">
                  {lang === 'bn'
                    ? 'এখনো কোনো নতুন অর্ডার আসেনি'
                    : 'No orders received yet'}
                </h2>
                <p className="mt-1 text-sm text-[#6B645C]">
                  {lang === 'bn'
                    ? 'গ্রাহক অর্ডার দেওয়ার সাথে সাথে এখানে দেখা যাবে এবং ১০ সেকেন্ডের মধ্যে নোটিফিকেশন পাঠানো যাবে।'
                    : 'As soon as a customer places an order from the menu, it appears here immediately for 10-second notification dispatch.'}
                </p>
              </div>
            ) : (
              orders.map((order) => {
                const remainingSec = Math.max(
                  0,
                  Math.ceil(
                    (new Date(order.notifyDeadlineAt).getTime() - nowMs) / 1000
                  )
                );
                const needsFirstNotice = order.notifications.length === 0;
                const customText = customMessages[order.id] ?? '';

                return (
                  <article
                    key={order.id}
                    className={`rounded-2xl border bg-white p-5 transition-colors ${
                      needsFirstNotice
                        ? 'border-[#D9480F]'
                        : 'border-[#E7E2DA]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#F1EDE6] pb-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono-num text-sm font-bold text-[#171412]">
                            {order.orderNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-[#575049]">
                            {new Date(order.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold uppercase text-[#D9480F]">
                            {order.status}
                          </span>
                          {needsFirstNotice && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 font-mono-num font-semibold text-[#DC2626]">
                                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                {remainingSec}s SLA
                              </span>
                            </>
                          )}
                        </div>

                        <div className="mt-1.5 text-sm font-semibold text-[#171412]">
                          {order.customerName} ·{' '}
                          <a
                            href={`tel:${order.customerPhone}`}
                            className="font-mono-num underline underline-offset-2 hover:text-[#D9480F]"
                          >
                            {order.customerPhone}
                          </a>
                        </div>
                        <div className="mt-0.5 text-xs text-[#575049]">
                          Mode: <strong className="uppercase">{order.diningMode}</strong>
                          {order.tableOrAddress
                            ? ` · ${order.tableOrAddress}`
                            : ''}
                          {' · '}
                          Payment:{' '}
                          <strong>
                            {order.paymentMethod === 'bkash' ? 'bKash' : 'Cash'}
                          </strong>
                          {order.trxId ? ` (TrxID: ${order.trxId})` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-xl font-bold text-[#171412]">
                          {formatPrice(order.total, lang)}
                        </span>
                        <select
                          aria-label="Order status"
                          value={order.status}
                          onChange={(e) =>
                            handleStatusChange(
                              order.id,
                              e.target.value as OrderStatus
                            )
                          }
                          className="h-9 rounded-lg border border-[#E2DCD2] bg-[#F9F8F6] px-2.5 text-xs font-semibold text-[#171412] cursor-pointer"
                        >
                          <option value="new">New</option>
                          <option value="notified">Notified</option>
                          <option value="preparing">Preparing</option>
                          <option value="ready">Ready</option>
                          <option value="completed">Completed</option>
                        </select>
                      </div>
                    </div>

                    {/* Items ordered */}
                    <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-12">
                      <div className="space-y-1.5 lg:col-span-6">
                        {order.items.map((it) => (
                          <div
                            key={it.key}
                            className="flex items-center justify-between text-xs"
                          >
                            <span className="font-medium text-[#171412]">
                              {it.quantity}× {it.name}
                              {it.variantLabel ? ` (${it.variantLabel})` : ''}
                            </span>
                            <span className="font-mono-num text-[#575049]">
                              {formatPrice(it.unitPrice * it.quantity, lang)}
                            </span>
                          </div>
                        ))}

                        {order.notifications.length > 0 && (
                          <div className="mt-3 space-y-1.5 border-t border-[#F1EDE6] pt-2.5">
                            <div className="text-[11px] font-semibold text-[#6B645C]">
                              Sent Notifications:
                            </div>
                            {order.notifications.map((n) => (
                              <div
                                key={n.id}
                                className="rounded-lg bg-[#F0F9F3] px-3 py-2 text-xs text-[#166534]"
                              >
                                <span className="font-semibold">
                                  {n.byAdmin ? 'Admin' : '10s Auto'}:
                                </span>{' '}
                                {lang === 'bn' ? n.messageBn : n.message}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Admin -> Customer Notification Controls */}
                      <div className="space-y-2.5 border-t border-[#F1EDE6] pt-3 lg:col-span-6 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
                        <div className="text-xs font-semibold text-[#575049]">
                          {lang === 'bn'
                            ? 'গ্রাহককে তাৎক্ষণিক নোটিফিকেশন পাঠান'
                            : 'Send Live Notification to Customer'}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={busyOrderId === order.id}
                            onClick={() =>
                              handleNotifyCustomer(
                                order.id,
                                `Order ${order.orderNumber} confirmed! We are preparing your food now.`,
                                `অর্ডার ${order.orderNumber} কনফার্ম হয়েছে! আপনার খাবার তৈরি করা হচ্ছে।`,
                                'preparing'
                              )
                            }
                            className="h-9 rounded-lg bg-[#D9480F] px-3 text-xs font-semibold text-white hover:bg-[#B83B0B] cursor-pointer"
                          >
                            {lang === 'bn'
                              ? 'কনফার্ম ও রান্না শুরু'
                              : 'Confirm & Preparing'}
                          </button>

                          <button
                            type="button"
                            disabled={busyOrderId === order.id}
                            onClick={() =>
                              handleNotifyCustomer(
                                order.id,
                                `Order ${order.orderNumber} is ready! Please collect or wait for serving.`,
                                `অর্ডার ${order.orderNumber} প্রস্তুত! অনুগ্রহ করে কাউন্টার/টেবিলে গ্রহণ করুন।`,
                                'ready'
                              )
                            }
                            className="h-9 rounded-lg border border-[#171412] bg-white px-3 text-xs font-semibold text-[#171412] hover:bg-[#F3F0EA] cursor-pointer"
                          >
                            {lang === 'bn' ? 'খাবার রেডি' : 'Order Ready'}
                          </button>
                        </div>

                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={customText}
                            onChange={(e) =>
                              setCustomMessages((prev) => ({
                                ...prev,
                                [order.id]: e.target.value,
                              }))
                            }
                            placeholder={
                              lang === 'bn'
                                ? 'কাস্টম মেসেজ লিখুন (যেমন: ১৫ মিনিট লাগবে)...'
                                : 'Custom message to customer...'
                            }
                            className="h-9 flex-1 rounded-lg border border-[#E2DCD2] bg-[#F9F8F6] px-3 text-xs text-[#171412] focus:border-[#171412] focus:bg-white focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={
                              busyOrderId === order.id || !customText.trim()
                            }
                            onClick={() =>
                              handleNotifyCustomer(
                                order.id,
                                customText.trim(),
                                customText.trim()
                              )
                            }
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#171412] px-3 text-xs font-semibold text-white hover:bg-[#D9480F] disabled:opacity-50 cursor-pointer"
                          >
                            <Send className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{lang === 'bn' ? 'পাঠান' : 'Send'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </section>
        )}

        {/* TAB 2: MENU PRICES & ITEM PICTURES */}
        {activeTab === 'menu' && (
          <section className="mt-6 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 max-w-sm">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B645C]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                  placeholder={
                    lang === 'bn' ? 'আইটেম খুঁজুন...' : 'Filter items...'
                  }
                  className="h-10 w-full rounded-lg border border-[#E2DCD2] bg-white pl-9 pr-3 text-xs text-[#171412] focus:border-[#171412] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => setMenuCategoryFilter('all')}
                  className={`h-9 rounded-lg px-3 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    menuCategoryFilter === 'all'
                      ? 'bg-[#171412] text-white'
                      : 'border border-[#E7E2DA] bg-white text-[#575049]'
                  }`}
                >
                  All ({menuItems.length})
                </button>
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setMenuCategoryFilter(cat.id)}
                    className={`h-9 rounded-lg px-3 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      menuCategoryFilter === cat.id
                        ? 'bg-[#171412] text-white'
                        : 'border border-[#E7E2DA] bg-white text-[#575049]'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              {filteredMenu.map((item) => {
                const draft = getItemDraft(item);
                const previewSrc =
                  draft.image ||
                  settings.categoryImages[item.category] ||
                  '';
                const isUploading = uploadingKey === `item:${item.id}`;
                const isSaving = savingItemId === item.id;
                const isSaved = savedItemId === item.id;

                return (
                  <div
                    key={item.id}
                    className="grid grid-cols-1 gap-4 rounded-xl border border-[#E7E2DA] bg-white p-4 md:grid-cols-12 md:items-center"
                  >
                    {/* Thumbnail + Name */}
                    <div className="flex items-center gap-3.5 md:col-span-4">
                      <div className="h-16 w-20 shrink-0 overflow-hidden rounded-lg border border-[#E7E2DA] bg-[#F3F0EA]">
                        {previewSrc ? (
                          <img
                            src={previewSrc}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[10px] font-medium text-[#6B645C]">
                            SVG
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-[#6B645C] uppercase">
                          {item.category}
                        </div>
                        <div className="truncate font-display text-sm font-bold text-[#171412]">
                          {item.name}
                        </div>
                      </div>
                    </div>

                    {/* Price / Variant Price Inputs */}
                    <div className="md:col-span-4">
                      {item.variants && item.variants.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                          {item.variants.map((v) => (
                            <label
                              key={v.id}
                              className="flex flex-col text-[11px] font-medium text-[#575049]"
                            >
                              <span>{v.label} (৳)</span>
                              <input
                                type="number"
                                min={0}
                                value={draft.variants[v.id] ?? String(v.price)}
                                onChange={(e) =>
                                  updateItemDraft(item, {
                                    variants: {
                                      ...draft.variants,
                                      [v.id]: e.target.value,
                                    },
                                  })
                                }
                                className="mt-1 h-9 w-24 rounded-lg border border-[#E2DCD2] bg-[#F9F8F6] px-2.5 font-mono-num text-xs font-semibold text-[#171412] focus:border-[#171412] focus:bg-white focus:outline-none"
                              />
                            </label>
                          ))}
                        </div>
                      ) : (
                        <label className="flex flex-col text-[11px] font-medium text-[#575049]">
                          <span>Price (৳)</span>
                          <input
                            type="number"
                            min={0}
                            value={draft.price}
                            onChange={(e) =>
                              updateItemDraft(item, { price: e.target.value })
                            }
                            className="mt-1 h-9 w-28 rounded-lg border border-[#E2DCD2] bg-[#F9F8F6] px-2.5 font-mono-num text-xs font-semibold text-[#171412] focus:border-[#171412] focus:bg-white focus:outline-none"
                          />
                        </label>
                      )}
                    </div>

                    {/* Image Upload / URL + Save */}
                    <div className="flex flex-wrap items-end gap-2 md:col-span-4 md:justify-end">
                      <label className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E2DCD2] bg-[#F9F8F6] px-3 text-xs font-semibold text-[#171412] hover:border-[#171412] cursor-pointer">
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {isUploading
                            ? 'Uploading...'
                            : lang === 'bn'
                            ? 'ছবি বদলান'
                            : 'Photo'}
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadForItem(item, f);
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>

                      {draft.image && (
                        <button
                          type="button"
                          onClick={() => updateItemDraft(item, { image: '' })}
                          title="Reset to default image"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2DCD2] text-[#6B645C] hover:text-[#171412] cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleSaveMenuItem(item)}
                        className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold text-white transition-colors cursor-pointer ${
                          isSaved
                            ? 'bg-[#166534]'
                            : 'bg-[#171412] hover:bg-[#D9480F]'
                        }`}
                      >
                        {isSaved ? (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Save className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {isSaving
                            ? 'Saving...'
                            : isSaved
                            ? 'Saved'
                            : lang === 'bn'
                            ? 'সেভ'
                            : 'Save'}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* TAB 3: APP LOGO & PAGE PICTURES */}
        {activeTab === 'branding' && (
          <section className="mt-6 space-y-6">
            {/* App Logo + Hero Image + Location Picture */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              {/* App Logo */}
              <div className="flex flex-col justify-between rounded-2xl border border-[#E7E2DA] bg-white p-5">
                <div>
                  <h2 className="font-display text-base font-bold text-[#171412]">
                    {lang === 'bn' ? 'ফুড অ্যাপ লোগো' : 'Food App Logo'}
                  </h2>
                  <p className="mt-1 text-xs text-[#6B645C]">
                    {lang === 'bn'
                      ? 'হেডার বার ও অর্ডার রসিদে দেখানো হবে।'
                      : 'Displayed in the top navigation bar and order receipts.'}
                  </p>

                  <div className="mt-4 flex h-28 items-center justify-center rounded-xl border border-dashed border-[#D6CEC2] bg-[#F9F8F6] p-4">
                    {settingsDraft.logoUrl ? (
                      <img
                        src={settingsDraft.logoUrl}
                        alt="App Logo Preview"
                        referrerPolicy="no-referrer"
                        className="h-20 w-20 rounded-xl border border-[#E7E2DA] object-cover"
                      />
                    ) : (
                      <span className="text-xs text-[#8A8279]">
                        {lang === 'bn' ? 'কোনো লোগো যুক্ত নেই' : 'No logo uploaded'}
                      </span>
                    )}
                  </div>

                  <input
                    type="text"
                    value={settingsDraft.logoUrl}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        logoUrl: e.target.value,
                      })
                    }
                    placeholder="https://... or upload below"
                    className="mt-3 h-9 w-full rounded-lg border border-[#E2DCD2] bg-[#F9F8F6] px-3 text-xs text-[#171412] focus:border-[#171412] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="mt-4 flex items-center gap-2">
                  <label className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#171412] px-3 text-xs font-semibold text-white hover:bg-[#D9480F] cursor-pointer">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {uploadingKey === 'site:logo'
                        ? 'Uploading...'
                        : lang === 'bn'
                        ? 'লোগো আপলোড'
                        : 'Upload Logo'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadSiteImage({ kind: 'logo' }, f);
                        e.currentTarget.value = '';
                      }}
                    />
                  </label>
                  {settingsDraft.logoUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = { ...settingsDraft, logoUrl: '' };
                        setSettingsDraft(next);
                        handleSaveSettings(next);
                      }}
                      className="h-10 rounded-lg border border-[#E2DCD2] px-3 text-xs font-semibold text-[#575049] hover:text-[#DC2626] cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>

              {/* Hero Main Picture */}
              <div className="flex flex-col justify-between rounded-2xl border border-[#E7E2DA] bg-white p-5">
                <div>
                  <h2 className="font-display text-base font-bold text-[#171412]">
                    {lang === 'bn' ? 'প্রধান হিরো ব্যানার ছবি' : 'Hero Banner Picture'}
                  </h2>
                  <p className="mt-1 text-xs text-[#6B645C]">
                    {lang === 'bn'
                      ? 'হোমপেজের উপরের প্রধান ছবি।'
                      : 'Main showcase photo at the top of the storefront.'}
                  </p>

                  <div className="mt-4 h-28 overflow-hidden rounded-xl border border-[#E7E2DA] bg-[#F9F8F6]">
                    <img
                      src={settingsDraft.heroImage}
                      alt="Hero Preview"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>

                  <input
                    type="text"
                    value={settingsDraft.heroImage}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        heroImage: e.target.value,
                      })
                    }
                    placeholder="https://... or upload below"
                    className="mt-3 h-9 w-full rounded-lg border border-[#E2DCD2] bg-[#F9F8F6] px-3 text-xs text-[#171412] focus:border-[#171412] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="mt-4 flex items-center gap-2">
                  <label className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#171412] px-3 text-xs font-semibold text-white hover:bg-[#D9480F] cursor-pointer">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {uploadingKey === 'site:hero'
                        ? 'Uploading...'
                        : lang === 'bn'
                        ? 'হিরো ছবি আপলোড'
                        : 'Upload Hero Photo'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadSiteImage({ kind: 'hero' }, f);
                        e.currentTarget.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const next = {
                        ...settingsDraft,
                        heroImage: DEFAULT_SITE_SETTINGS.heroImage,
                      };
                      setSettingsDraft(next);
                      handleSaveSettings(next);
                    }}
                    title="Reset hero image"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E2DCD2] text-[#575049] hover:text-[#171412] cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Storefront / Location Picture */}
              <div className="flex flex-col justify-between rounded-2xl border border-[#E7E2DA] bg-white p-5">
                <div>
                  <h2 className="font-display text-base font-bold text-[#171412]">
                    {lang === 'bn' ? 'রেস্টুরেন্ট / লোকেশন ছবি' : 'Storefront / Location Photo'}
                  </h2>
                  <p className="mt-1 text-xs text-[#6B645C]">
                    {lang === 'bn'
                      ? 'নিচের লোকেশন কার্ডে দেখানো হবে (ঐচ্ছিক)।'
                      : 'Optional photo displayed inside the Location & Visit card.'}
                  </p>

                  <div className="mt-4 flex h-28 items-center justify-center overflow-hidden rounded-xl border border-dashed border-[#D6CEC2] bg-[#F9F8F6]">
                    {settingsDraft.locationImage ? (
                      <img
                        src={settingsDraft.locationImage}
                        alt="Location Preview"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="text-xs text-[#8A8279]">
                        {lang === 'bn' ? 'কোনো ছবি যুক্ত নেই' : 'Optional photo'}
                      </span>
                    )}
                  </div>

                  <input
                    type="text"
                    value={settingsDraft.locationImage}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        locationImage: e.target.value,
                      })
                    }
                    placeholder="https://... or upload below"
                    className="mt-3 h-9 w-full rounded-lg border border-[#E2DCD2] bg-[#F9F8F6] px-3 text-xs text-[#171412] focus:border-[#171412] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="mt-4 flex items-center gap-2">
                  <label className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#171412] px-3 text-xs font-semibold text-white hover:bg-[#D9480F] cursor-pointer">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {uploadingKey === 'site:location'
                        ? 'Uploading...'
                        : lang === 'bn'
                        ? 'ছবি আপলোড'
                        : 'Upload Photo'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadSiteImage({ kind: 'location' }, f);
                        e.currentTarget.value = '';
                      }}
                    />
                  </label>
                  {settingsDraft.locationImage && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = { ...settingsDraft, locationImage: '' };
                        setSettingsDraft(next);
                        handleSaveSettings(next);
                      }}
                      className="h-10 rounded-lg border border-[#E2DCD2] px-3 text-xs font-semibold text-[#575049] hover:text-[#DC2626] cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Category Pictures */}
            <div className="rounded-2xl border border-[#E7E2DA] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F1EDE6] pb-3">
                <div>
                  <h2 className="font-display text-base font-bold text-[#171412]">
                    {lang === 'bn'
                      ? 'ক্যাটাগরি কার্ডের ছবি'
                      : 'Category Card Pictures'}
                  </h2>
                  <p className="text-xs text-[#6B645C]">
                    {lang === 'bn'
                      ? 'প্রতিটি ক্যাটাগরির ছবি বদলালে মেনুর সংশ্লিষ্ট আইটেমগুলোতেও আপডেট হবে।'
                      : 'Updating a category photo updates both the category strip and its items.'}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={savingSettings}
                  onClick={() => handleSaveSettings(settingsDraft)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#D9480F] px-4 text-xs font-semibold text-white hover:bg-[#B83B0B] disabled:opacity-60 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {savingSettings
                      ? 'Saving...'
                      : lang === 'bn'
                      ? 'সব পরিবর্তন সেভ করুন'
                      : 'Save All URL Changes'}
                  </span>
                </button>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {CATEGORIES.map((cat) => {
                  const currentUrl = settingsDraft.categoryImages[cat.id] || '';
                  const isUploading = uploadingKey === `cat:${cat.id}`;
                  return (
                    <div
                      key={cat.id}
                      className="rounded-xl border border-[#E7E2DA] bg-[#F9F8F6] p-3.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display text-sm font-bold text-[#171412]">
                          {cat.name}
                        </span>
                        <span className="text-xs text-[#6B645C]">
                          {cat.nameBn}
                        </span>
                      </div>

                      <div className="mt-2.5 flex h-28 items-center justify-center overflow-hidden rounded-lg border border-[#E7E2DA] bg-white">
                        {currentUrl ? (
                          <img
                            src={currentUrl}
                            alt={cat.name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="text-xs text-[#8A8279]">
                            Default SVG
                          </span>
                        )}
                      </div>

                      <div className="mt-2.5 flex gap-2">
                        <input
                          type="text"
                          value={currentUrl}
                          onChange={(e) =>
                            setSettingsDraft({
                              ...settingsDraft,
                              categoryImages: {
                                ...settingsDraft.categoryImages,
                                [cat.id]: e.target.value,
                              },
                            })
                          }
                          placeholder="Image URL"
                          className="h-9 flex-1 rounded-lg border border-[#E2DCD2] bg-white px-2.5 text-xs text-[#171412] focus:border-[#171412] focus:outline-none"
                        />
                        <label className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#171412] px-3 text-xs font-semibold text-white hover:bg-[#D9480F] cursor-pointer shrink-0">
                          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isUploading ? '...' : 'Upload'}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="sr-only"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) {
                                handleUploadSiteImage(
                                  { kind: 'category', categoryId: cat.id },
                                  f
                                );
                              }
                              e.currentTarget.value = '';
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
