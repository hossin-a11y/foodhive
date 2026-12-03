import { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  Clock,
  Copy,
  Minus,
  Phone,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  OrderRecord,
  STORE_INFO,
  formatPrice,
  toBanglaDigits,
} from '../data/menuData';

export interface CartItem {
  key: string;
  itemId: string;
  name: string;
  variantLabel?: string;
  unitPrice: number;
  quantity: number;
}

interface CartDrawerProps {
  open: boolean;
  lang: 'bn' | 'en';
  logoUrl?: string;
  items: CartItem[];
  activeOrder: OrderRecord | null;
  onClose: () => void;
  onUpdateQty: (key: string, delta: number) => void;
  onRemoveItem: (key: string) => void;
  onClearCart: () => void;
  onOrderCreated: (order: OrderRecord) => void;
  onClearActiveOrder: () => void;
}

type DiningMode = 'dinein' | 'takeaway' | 'delivery';
type PaymentMethod = 'bkash' | 'cash';

export function CartDrawer({
  open,
  lang,
  logoUrl,
  items,
  activeOrder,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onOrderCreated,
  onClearActiveOrder,
}: CartDrawerProps) {
  const [diningMode, setDiningMode] = useState<DiningMode>('dinein');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('bkash');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [tableOrAddress, setTableOrAddress] = useState('');
  const [trxId, setTrxId] = useState('');
  const [copiedBkash, setCopiedBkash] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!activeOrder || activeOrder.notifications.length > 0) {
      setSecondsLeft(0);
      return;
    }

    const updateTimer = () => {
      const diffMs =
        new Date(activeOrder.notifyDeadlineAt).getTime() - Date.now();
      setSecondsLeft(Math.max(0, Math.ceil(diffMs / 1000)));
    };
    updateTimer();
    const timer = window.setInterval(updateTimer, 500);
    return () => window.clearInterval(timer);
  }, [activeOrder]);

  if (!open) return null;

  const subtotal = items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );
  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);

  const handleCopyBkash = async () => {
    try {
      await navigator.clipboard.writeText(STORE_INFO.bkashNumber);
      setCopiedBkash(true);
      setTimeout(() => setCopiedBkash(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0 || submitting) return;

    if (!customerName.trim() || !customerPhone.trim()) {
      setFormError(
        lang === 'bn'
          ? 'অনুগ্রহ করে আপনার নাম ও মোবাইল নম্বর দিন।'
          : 'Please enter your name and mobile number.'
      );
      return;
    }

    if (diningMode === 'delivery' && !tableOrAddress.trim()) {
      setFormError(
        lang === 'bn'
          ? 'ডেলিভারির জন্য আপনার ঠিকানা লিখুন।'
          : 'Please enter your delivery address.'
      );
      return;
    }

    setFormError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: items.map((it) => ({
            itemId: it.itemId,
            variantLabel: it.variantLabel,
            quantity: it.quantity,
          })),
          diningMode,
          paymentMethod,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          tableOrAddress: tableOrAddress.trim(),
          trxId: trxId.trim() || undefined,
        }),
      });

      const data = (await res.json()) as { order?: OrderRecord; error?: string };
      if (!res.ok || !data.order) {
        setFormError(
          data.error ||
            (lang === 'bn'
              ? 'অর্ডার পাঠাতে সমস্যা হয়েছে।'
              : 'Could not submit order.')
        );
        return;
      }

      onOrderCreated(data.order);
      onClearCart();
    } catch {
      setFormError(
        lang === 'bn'
          ? 'সার্ভারের সাথে সংযোগ পাওয়া যায়নি।'
          : 'Network error while submitting order.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const buildOrderText = (r: OrderRecord) => {
    const lines = [
      `FoodHive-Oxyzen Order ${r.orderNumber}`,
      `Customer: ${r.customerName} (${r.customerPhone})`,
      `Mode: ${r.diningMode}${r.tableOrAddress ? ` - ${r.tableOrAddress}` : ''}`,
      `Payment: ${
        r.paymentMethod === 'bkash'
          ? `bKash (${STORE_INFO.bkashNumber})`
          : 'Cash'
      }${r.trxId ? ` · TrxID: ${r.trxId}` : ''}`,
      '---',
      ...r.items.map(
        (it) =>
          `${it.quantity}x ${it.name}${
            it.variantLabel ? ` (${it.variantLabel})` : ''
          } = ৳${it.unitPrice * it.quantity}`
      ),
      '---',
      `Total: ৳${r.total}`,
    ];
    return lines.join('\n');
  };

  const handleCopyReceipt = async () => {
    if (!activeOrder) return;
    try {
      await navigator.clipboard.writeText(buildOrderText(activeOrder));
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const showingReceipt = Boolean(activeOrder && items.length === 0);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#171412]/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-drawer-title"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-md flex-col bg-[#FFFFFF] text-[#171412] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-[#E7E2DA] px-5 py-4">
          <div className="flex items-center gap-2.5">
            {logoUrl && (
              <img
                src={logoUrl}
                alt="FoodHive-Oxyzen"
                referrerPolicy="no-referrer"
                className="h-7 w-7 rounded-md border border-[#E7E2DA] object-cover"
              />
            )}
            <div>
              <h2
                id="cart-drawer-title"
                className="font-display text-lg font-bold text-[#171412]"
              >
                {showingReceipt
                  ? lang === 'bn'
                    ? 'লাইভ অর্ডার স্ট্যাটাস'
                    : 'Live Order Status'
                  : lang === 'bn'
                  ? 'আপনার অর্ডার ব্যাগ'
                  : 'Your Order Bag'}
              </h2>
              {!showingReceipt && (
                <p className="text-xs text-[#6B645C]">
                  {lang === 'bn'
                    ? `মোট ${toBanglaDigits(totalCount)}টি আইটেম · FoodHive-Oxyzen`
                    : `${totalCount} items · FoodHive-Oxyzen`}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#E7E2DA] text-[#575049] hover:bg-[#F3F0EA] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {showingReceipt && activeOrder ? (
            <div className="space-y-4">
              {/* Real-Time Notification Status Box */}
              {activeOrder.notifications.length === 0 ? (
                <div className="rounded-xl border border-[#D9480F]/30 bg-[#FDF4EF] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono-num text-xs font-semibold text-[#D9480F]">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {lang === 'bn'
                          ? `${toBanglaDigits(secondsLeft)} সেকেন্ডের মধ্যে কনফার্মেশন...`
                          : `Confirmation arriving in ${secondsLeft}s...`}
                      </span>
                    </span>
                    <span className="font-mono-num text-xs font-bold text-[#171412]">
                      {activeOrder.orderNumber}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#575049]">
                    {lang === 'bn'
                      ? 'আপনার অর্ডারটি অ্যাডমিন অ্যাপে পৌঁছে গেছে। ১০ সেকেন্ডের মধ্যে নোটিফিকেশন পাবেন।'
                      : 'Your order is live on the Admin console. You will receive a confirmation notification within 10 seconds.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {activeOrder.notifications.map((notif) => (
                    <div
                      key={notif.id}
                      className="rounded-xl border border-[#166534]/30 bg-[#F0F9F3] p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#166534]">
                          <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {notif.byAdmin
                              ? lang === 'bn'
                                ? 'অ্যাডমিন নোটিফিকেশন'
                                : 'Admin Update'
                              : lang === 'bn'
                              ? 'অর্ডার কনফার্মেশন'
                              : 'Order Confirmed'}
                          </span>
                        </span>
                        <span className="font-mono-num text-[11px] text-[#575049]">
                          {new Date(notif.sentAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm font-semibold text-[#171412]">
                        {lang === 'bn' ? notif.messageBn : notif.message}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {/* Order Slip Details */}
              <div className="rounded-xl border border-[#E7E2DA] bg-[#F9F8F6] p-4 text-sm">
                <div className="mb-3 flex items-center justify-between border-b border-[#E7E2DA] pb-2.5 text-xs">
                  <span className="font-mono-num font-bold text-[#171412]">
                    {activeOrder.orderNumber}
                  </span>
                  <span className="font-semibold text-[#D9480F] uppercase">
                    {activeOrder.status}
                  </span>
                </div>

                <div className="space-y-2 border-b border-[#E7E2DA] pb-3">
                  {activeOrder.items.map((it) => (
                    <div
                      key={it.key}
                      className="flex items-center justify-between gap-3 text-xs"
                    >
                      <span className="text-[#171412]">
                        {it.quantity}× {it.name}
                        {it.variantLabel ? ` (${it.variantLabel})` : ''}
                      </span>
                      <span className="font-mono-num font-semibold text-[#171412]">
                        {formatPrice(it.unitPrice * it.quantity, lang)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex items-center justify-between font-semibold">
                  <span>{lang === 'bn' ? 'সর্বমোট' : 'Total'}</span>
                  <span className="font-mono-num text-base text-[#171412]">
                    {formatPrice(activeOrder.total, lang)}
                  </span>
                </div>
                <div className="mt-3 space-y-1 text-xs text-[#575049]">
                  <div>
                    {lang === 'bn' ? 'গ্রাহক:' : 'Customer:'}{' '}
                    <span className="font-medium text-[#171412]">
                      {activeOrder.customerName} ({activeOrder.customerPhone})
                    </span>
                  </div>
                  <div>
                    {lang === 'bn' ? 'পেমেন্ট:' : 'Payment:'}{' '}
                    <span className="font-medium text-[#171412]">
                      {activeOrder.paymentMethod === 'bkash'
                        ? `bKash (${STORE_INFO.bkashNumber})`
                        : lang === 'bn'
                        ? 'ক্যাশ পেমেন্ট'
                        : 'Cash'}
                      {activeOrder.trxId
                        ? ` · TrxID: ${activeOrder.trxId}`
                        : ''}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyReceipt}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-[#171412] bg-[#FFFFFF] px-4 py-2 text-sm font-semibold text-[#171412] hover:bg-[#F3F0EA] cursor-pointer"
                >
                  {copiedSummary ? (
                    <Check
                      className="h-4 w-4 text-[#166534]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {copiedSummary
                      ? lang === 'bn'
                        ? 'অর্ডার স্লিপ কপি হয়েছে'
                        : 'Order Slip Copied'
                      : lang === 'bn'
                      ? 'অর্ডার স্লিপ কপি করুন'
                      : 'Copy Order Slip'}
                  </span>
                </button>

                <a
                  href={`tel:${STORE_INFO.phone}`}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#D9480F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#B83B0B]"
                >
                  <Phone className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {lang === 'bn'
                      ? `কল করুন (${STORE_INFO.phone})`
                      : `Call Counter (${STORE_INFO.phone})`}
                  </span>
                </a>

                <button
                  type="button"
                  onClick={onClearActiveOrder}
                  className="mt-1 text-xs font-medium text-[#6B645C] underline underline-offset-4 hover:text-[#171412] cursor-pointer"
                >
                  {lang === 'bn' ? 'নতুন অর্ডার করুন' : 'Start Another Order'}
                </button>
              </div>
            </div>
          ) : items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-16 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#F3F0EA] text-[#6B645C]">
                <ShoppingBag className="h-6 w-6" aria-hidden="true" />
              </div>
              <h3 className="mt-4 font-display text-base font-semibold text-[#171412]">
                {lang === 'bn' ? 'আপনার ব্যাগ খালি' : 'Your order bag is empty'}
              </h3>
              <p className="mt-1.5 max-w-xs text-sm text-[#6B645C]">
                {lang === 'bn'
                  ? 'মেনু থেকে পিজ্জা, বার্গার, মিট বক্স বা শেক যোগ করে অর্ডার তৈরি করুন।'
                  : 'Select pizzas, meat boxes, burgers, or shakes from the menu to start your order.'}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-5 inline-flex h-10 items-center justify-center rounded-lg bg-[#171412] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D9480F] cursor-pointer"
              >
                {lang === 'bn' ? 'মেনু দেখুন' : 'Browse Menu'}
              </button>
            </div>
          ) : (
            <form
              id="checkout-form"
              onSubmit={handlePlaceOrder}
              className="space-y-5"
            >
              {/* Items List */}
              <div className="divide-y divide-[#ECE7DF]">
                {items.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-start justify-between gap-3 py-3 first:pt-0"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-[#171412]">
                        {item.name}
                      </div>
                      {item.variantLabel && (
                        <div className="text-xs text-[#6B645C]">
                          {item.variantLabel}
                        </div>
                      )}
                      <div className="mt-1 font-mono-num text-xs font-medium text-[#575049]">
                        {formatPrice(item.unitPrice, lang)} ×{' '}
                        {lang === 'bn'
                          ? toBanglaDigits(item.quantity)
                          : item.quantity}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="inline-flex h-9 items-center rounded-lg border border-[#E2DCD2] bg-[#F9F8F6]">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.key, -1)}
                          aria-label={
                            lang === 'bn' ? 'সংখ্যা কমান' : 'Decrease quantity'
                          }
                          className="inline-flex h-full w-8 items-center justify-center text-[#171412] hover:bg-[#ECE7DF] rounded-l-lg cursor-pointer"
                        >
                          <Minus className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <span className="w-6 text-center font-mono-num text-xs font-semibold">
                          {lang === 'bn'
                            ? toBanglaDigits(item.quantity)
                            : item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.key, 1)}
                          aria-label={
                            lang === 'bn' ? 'সংখ্যা বাড়ান' : 'Increase quantity'
                          }
                          className="inline-flex h-full w-8 items-center justify-center text-[#171412] hover:bg-[#ECE7DF] rounded-r-lg cursor-pointer"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.key)}
                        aria-label={
                          lang === 'bn' ? 'আইটেম সরান' : 'Remove item'
                        }
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#6B645C] hover:bg-[#FDF1ED] hover:text-[#DC2626] cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Dining Mode */}
              <div className="border-t border-[#E7E2DA] pt-4">
                <span className="text-xs font-semibold text-[#575049]">
                  {lang === 'bn' ? 'অর্ডারের ধরন' : 'Order Type'}
                </span>
                <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-lg bg-[#F3F0EA] p-1">
                  {(
                    [
                      { id: 'dinein', bn: 'ডাইন-ইন', en: 'Dine-in' },
                      { id: 'takeaway', bn: 'পার্সেল', en: 'Takeaway' },
                      { id: 'delivery', bn: 'ডেলিভারি', en: 'Delivery' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setDiningMode(mode.id)}
                      className={`h-9 rounded-md px-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        diningMode === mode.id
                          ? 'bg-[#FFFFFF] text-[#171412] shadow-sm'
                          : 'text-[#575049] hover:text-[#171412]'
                      }`}
                    >
                      {lang === 'bn' ? mode.bn : mode.en}
                    </button>
                  ))}
                </div>
              </div>

              {/* Payment Method */}
              <div className="space-y-2.5">
                <span className="text-xs font-semibold text-[#575049]">
                  {lang === 'bn' ? 'পেমেন্ট মাধ্যম' : 'Payment Method'}
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('bkash')}
                    className={`flex h-11 items-center justify-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                      paymentMethod === 'bkash'
                        ? 'border-[#E2136E] bg-[#FDF2F7] text-[#171412]'
                        : 'border-[#E2DCD2] bg-[#FFFFFF] text-[#575049]'
                    }`}
                  >
                    <span className="font-bold text-[#E2136E]">bKash</span>
                    <span className="font-mono-num">
                      {STORE_INFO.bkashNumber}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cash')}
                    className={`flex h-11 items-center justify-center rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                      paymentMethod === 'cash'
                        ? 'border-[#171412] bg-[#171412] text-white'
                        : 'border-[#E2DCD2] bg-[#FFFFFF] text-[#575049]'
                    }`}
                  >
                    {lang === 'bn' ? 'ক্যাশ পেমেন্ট' : 'Cash Payment'}
                  </button>
                </div>

                {paymentMethod === 'bkash' && (
                  <div className="rounded-xl border border-[#E2136E]/25 bg-[#FDF2F7]/65 p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[#171412]">
                          bKash Number:{' '}
                        </span>
                        <span className="font-mono-num font-bold text-[#E2136E]">
                          {STORE_INFO.bkashNumber}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyBkash}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E2136E]/30 bg-white px-2.5 text-[11px] font-semibold text-[#E2136E] hover:bg-[#FDF2F7] cursor-pointer"
                      >
                        {copiedBkash ? (
                          <Check className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>
                          {copiedBkash
                            ? lang === 'bn'
                              ? 'কপিড'
                              : 'Copied'
                            : lang === 'bn'
                            ? 'কপি'
                            : 'Copy'}
                        </span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={trxId}
                      onChange={(e) => setTrxId(e.target.value)}
                      placeholder={
                        lang === 'bn'
                          ? 'বিকাশ TrxID দিন (ঐচ্ছিক)'
                          : 'bKash TrxID (optional)'
                      }
                      className="mt-2.5 h-9 w-full rounded-lg border border-[#E2DCD2] bg-white px-3 text-xs text-[#171412] placeholder:text-[#8A8279] focus:border-[#E2136E] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Customer Fields */}
              <div className="space-y-2.5 border-t border-[#E7E2DA] pt-4">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder={lang === 'bn' ? 'আপনার নাম *' : 'Your Name *'}
                    className="h-10 w-full rounded-lg border border-[#E2DCD2] bg-[#F9F8F6] px-3 text-xs text-[#171412] placeholder:text-[#8A8279] focus:border-[#171412] focus:bg-white focus:outline-none"
                  />
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder={
                      lang === 'bn' ? 'মোবাইল নম্বর *' : 'Mobile Number *'
                    }
                    className="h-10 w-full rounded-lg border border-[#E2DCD2] bg-[#F9F8F6] px-3 font-mono-num text-xs text-[#171412] placeholder:text-[#8A8279] focus:border-[#171412] focus:bg-white focus:outline-none"
                  />
                </div>
                <input
                  type="text"
                  value={tableOrAddress}
                  onChange={(e) => setTableOrAddress(e.target.value)}
                  placeholder={
                    diningMode === 'delivery'
                      ? lang === 'bn'
                        ? 'অক্সিজেন মোড় ডেলিভারি ঠিকানা *'
                        : 'Delivery address near Oxygen Moor *'
                      : diningMode === 'dinein'
                      ? lang === 'bn'
                        ? 'টেবিল নম্বর / বিশেষ নির্দেশনা (ঐচ্ছিক)'
                        : 'Table number / note (optional)'
                      : lang === 'bn'
                      ? 'পিকআপ সময় বা নির্দেশনা (ঐচ্ছিক)'
                      : 'Pickup note (optional)'
                  }
                  className="h-10 w-full rounded-lg border border-[#E2DCD2] bg-[#F9F8F6] px-3 text-xs text-[#171412] placeholder:text-[#8A8279] focus:border-[#171412] focus:bg-white focus:outline-none"
                />
                {formError && (
                  <p className="text-xs font-medium text-[#DC2626]" role="alert">
                    {formError}
                  </p>
                )}
              </div>
            </form>
          )}
        </div>

        {/* Sticky Footer */}
        {!showingReceipt && items.length > 0 && (
          <div className="border-t border-[#E7E2DA] bg-[#F9F8F6] px-5 py-4">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-[#575049]">
                {lang === 'bn' ? 'সর্বমোট বিল' : 'Order Subtotal'}
              </span>
              <span className="font-mono-num text-lg font-bold text-[#171412]">
                {formatPrice(subtotal, lang)}
              </span>
            </div>
            <button
              type="submit"
              form="checkout-form"
              disabled={submitting}
              className="mt-3 flex h-11 w-full items-center justify-center rounded-lg bg-[#D9480F] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#B83B0B] disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] focus-visible:ring-offset-2"
            >
              {submitting
                ? lang === 'bn'
                  ? 'অর্ডার পাঠানো হচ্ছে...'
                  : 'Submitting Order...'
                : lang === 'bn'
                ? `অর্ডার কনফার্ম করুন · ${formatPrice(subtotal, lang)}`
                : `Confirm Order · ${formatPrice(subtotal, lang)}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
