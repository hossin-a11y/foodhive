import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import {
  CATEGORIES,
  CategoryId,
  MenuItem,
  formatPrice,
  toBanglaDigits,
} from '../data/menuData';
import { MenuVisual } from './MenuVisual';

interface MenuCardProps {
  item: MenuItem;
  categoryImages?: Record<CategoryId, string>;
  lang: 'bn' | 'en';
  getQtyForVariant: (itemId: string, variantLabel?: string) => number;
  onAdd: (
    item: MenuItem,
    variantLabel: string | undefined,
    unitPrice: number
  ) => void;
  onUpdateQty: (
    itemId: string,
    variantLabel: string | undefined,
    delta: number
  ) => void;
  onOpenDetail: (item: MenuItem) => void;
}

export function MenuCard({
  item,
  categoryImages,
  lang,
  getQtyForVariant,
  onAdd,
  onUpdateQty,
  onOpenDetail,
}: MenuCardProps) {
  const [selectedVariantId, setSelectedVariantId] = useState<
    string | undefined
  >(item.variants?.[0]?.id);

  const activeVariant = item.variants?.find((v) => v.id === selectedVariantId);
  const activePrice = activeVariant ? activeVariant.price : item.price;
  const activeLabel = activeVariant?.label;
  const qty = getQtyForVariant(item.id, activeLabel);
  const categoryMeta = CATEGORIES.find((c) => c.id === item.category);

  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md">
      <button
        type="button"
        onClick={() => onOpenDetail(item)}
        className="relative block w-full aspect-[4/3] overflow-hidden bg-[#F3F0EA] text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D9480F]"
      >
        <MenuVisual
          item={item}
          categoryImages={categoryImages}
          className="h-full w-full"
        />
      </button>

      <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#6B645C]">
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

          <button
            type="button"
            onClick={() => onOpenDetail(item)}
            className="mt-1 block w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] rounded"
          >
            <h3 className="font-display text-base font-semibold leading-snug text-[#171412] group-hover:text-[#D9480F] transition-colors">
              {item.name}
            </h3>
          </button>

          <p className="mt-1 text-xs leading-relaxed text-[#6B645C] line-clamp-2">
            {lang === 'bn' ? item.descriptionBn : item.descriptionEn}
          </p>

          {item.variants && item.variants.length > 0 && (
            <div
              className="mt-3 flex flex-wrap gap-1.5"
              role="group"
              aria-label={`${item.name} options`}
            >
              {item.variants.map((variant) => {
                const isSelected = variant.id === selectedVariantId;
                return (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => setSelectedVariantId(variant.id)}
                    className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] ${
                      isSelected
                        ? 'border-[#171412] bg-[#171412] text-[#FFFFFF]'
                        : 'border-[#E2DCD2] bg-[#F9F8F6] text-[#575049] hover:border-[#171412] hover:text-[#171412]'
                    }`}
                  >
                    <span>{variant.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-[#F1EDE6] pt-3.5">
          <div className="font-mono-num text-[15px] font-semibold text-[#171412]">
            {formatPrice(activePrice, lang)}
          </div>

          {qty === 0 ? (
            <button
              type="button"
              onClick={() => onAdd(item, activeLabel, activePrice)}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E2DCD2] bg-[#F9F8F6] px-4 py-2 text-xs font-semibold text-[#171412] transition-colors duration-150 hover:border-[#D9480F] hover:bg-[#D9480F] hover:text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{lang === 'bn' ? 'যোগ করুন' : 'Add'}</span>
            </button>
          ) : (
            <div className="inline-flex h-10 items-center rounded-lg bg-[#171412] text-white">
              <button
                type="button"
                onClick={() => onUpdateQty(item.id, activeLabel, -1)}
                aria-label={
                  lang === 'bn' ? 'সংখ্যা কমান' : 'Decrease quantity'
                }
                className="inline-flex h-full w-9 items-center justify-center rounded-l-lg hover:bg-[#D9480F] transition-colors cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span className="w-7 text-center font-mono-num text-xs font-semibold">
                {lang === 'bn' ? toBanglaDigits(qty) : qty}
              </span>
              <button
                type="button"
                onClick={() => onUpdateQty(item.id, activeLabel, 1)}
                aria-label={
                  lang === 'bn' ? 'সংখ্যা বাড়ান' : 'Increase quantity'
                }
                className="inline-flex h-full w-9 items-center justify-center rounded-r-lg hover:bg-[#D9480F] transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
