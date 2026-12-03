import { useEffect, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import {
  CATEGORIES,
  CategoryId,
  MenuItem,
  formatPrice,
  toBanglaDigits,
} from '../data/menuData';
import { MenuVisual } from './MenuVisual';

interface ItemDetailModalProps {
  item: MenuItem | null;
  menuItems: MenuItem[];
  categoryImages?: Record<CategoryId, string>;
  lang: 'bn' | 'en';
  onClose: () => void;
  onAddToCart: (
    item: MenuItem,
    variantLabel: string | undefined,
    unitPrice: number,
    quantity: number
  ) => void;
}

export function ItemDetailModal({
  item,
  menuItems,
  categoryImages,
  lang,
  onClose,
  onAddToCart,
}: ItemDetailModalProps) {
  const [selectedVariantId, setSelectedVariantId] = useState<string | undefined>(
    undefined
  );
  const [quantity, setQuantity] = useState(1);
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);

  useEffect(() => {
    if (item) {
      setSelectedVariantId(item.variants?.[0]?.id);
      setQuantity(1);
      setSelectedAddonIds([]);
    }
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const categoryMeta = CATEGORIES.find((c) => c.id === item.category);
  const activeVariant = item.variants?.find((v) => v.id === selectedVariantId);
  const unitPrice = activeVariant ? activeVariant.price : item.price;

  const addons = menuItems.filter((m) => m.category === 'addons');
  const showAddonsPairing = item.category === 'snacks' || item.category === 'pizza';

  const selectedAddonsList = addons.filter((a) =>
    selectedAddonIds.includes(a.id)
  );
  const addonsTotal = selectedAddonsList.reduce((sum, a) => sum + a.price, 0);
  const lineTotal = unitPrice * quantity + addonsTotal;

  const toggleAddon = (id: string) => {
    setSelectedAddonIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleConfirmAdd = () => {
    onAddToCart(item, activeVariant?.label, unitPrice, quantity);
    selectedAddonsList.forEach((addon) => {
      onAddToCart(addon, undefined, addon.price, 1);
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#171412]/55 p-0 sm:p-6 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-item-title"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-[#E7E2DA] bg-[#FFFFFF] text-[#171412] shadow-xl md:grid md:grid-cols-12"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
          className="absolute right-3 top-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#FFFFFF]/90 text-[#171412] border border-[#E7E2DA] transition-colors hover:bg-[#F3F0EA] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        {/* Left: Product visual */}
        <div className="md:col-span-5 bg-[#F3F0EA]">
          <MenuVisual
            item={item}
            categoryImages={categoryImages}
            className="h-52 w-full md:h-full md:min-h-[340px]"
          />
        </div>

        {/* Right: Contiguous purchase module */}
        <div className="flex flex-1 flex-col justify-between overflow-y-auto p-5 sm:p-6 md:col-span-7">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#6B645C]">
              <span>
                {lang === 'bn' ? categoryMeta?.nameBn : categoryMeta?.name}
              </span>
              {item.tag && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#D9480F]">{item.tag}</span>
                </>
              )}
            </div>

            <h2
              id="modal-item-title"
              className="mt-1.5 font-display text-2xl font-bold tracking-tight text-[#171412]"
            >
              {item.name}
            </h2>

            <p className="mt-2 text-sm leading-relaxed text-[#575049]">
              {lang === 'bn' ? item.descriptionBn : item.descriptionEn}
            </p>

            <div className="mt-4 font-mono-num text-2xl font-semibold text-[#171412]">
              {formatPrice(unitPrice, lang)}
            </div>

            {item.variants && item.variants.length > 0 && (
              <div className="mt-5">
                <div className="text-xs font-semibold text-[#575049]">
                  {lang === 'bn' ? 'সাইজ / ফ্লেভার বেছে নিন' : 'Select Option'}
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {item.variants.map((variant) => {
                    const isSelected = variant.id === selectedVariantId;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        onClick={() => setSelectedVariantId(variant.id)}
                        className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] ${
                          isSelected
                            ? 'border-[#171412] bg-[#171412] text-[#FFFFFF]'
                            : 'border-[#E2DCD2] bg-[#F9F8F6] text-[#171412] hover:border-[#171412]'
                        }`}
                      >
                        <span>{variant.label}</span>
                        <span className="font-mono-num opacity-85">
                          {formatPrice(variant.price, lang)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {showAddonsPairing && (
              <div className="mt-5 border-t border-[#ECE7DF] pt-4">
                <div className="text-xs font-semibold text-[#575049]">
                  {lang === 'bn'
                    ? 'অতিরিক্ত ডিপ ও অ্যাড-অনস (ঐচ্ছিক)'
                    : 'Pair with Add-ons (Optional)'}
                </div>
                <div className="mt-2.5 space-y-2">
                  {addons.map((addon) => {
                    const checked = selectedAddonIds.includes(addon.id);
                    return (
                      <button
                        key={addon.id}
                        type="button"
                        onClick={() => toggleAddon(addon.id)}
                        className={`flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-left text-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] ${
                          checked
                            ? 'border-[#D9480F] bg-[#FDF4EF] text-[#171412]'
                            : 'border-[#E7E2DA] bg-[#FFFFFF] text-[#575049] hover:border-[#C8BFB3]'
                        }`}
                      >
                        <span className="font-medium text-[#171412]">
                          {addon.name}
                        </span>
                        <span className="font-mono-num font-semibold text-[#171412]">
                          +{formatPrice(addon.price, lang)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="mt-6 flex items-center gap-3 border-t border-[#ECE7DF] pt-4">
            <div className="inline-flex h-11 items-center rounded-lg border border-[#E2DCD2] bg-[#F9F8F6]">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label={lang === 'bn' ? 'সংখ্যা কমান' : 'Decrease quantity'}
                className="inline-flex h-full w-10 items-center justify-center text-[#171412] hover:bg-[#ECE7DF] rounded-l-lg cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span className="w-8 text-center font-mono-num text-sm font-semibold">
                {lang === 'bn' ? toBanglaDigits(quantity) : quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => q + 1)}
                aria-label={lang === 'bn' ? 'সংখ্যা বাড়ান' : 'Increase quantity'}
                className="inline-flex h-full w-10 items-center justify-center text-[#171412] hover:bg-[#ECE7DF] rounded-r-lg cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleConfirmAdd}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[#D9480F] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#B83B0B] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] focus-visible:ring-offset-2"
            >
              <span>{lang === 'bn' ? 'ব্যাগে যোগ করুন' : 'Add to Bag'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">
                {formatPrice(lineTotal, lang)}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
