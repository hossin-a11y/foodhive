import { useEffect, useState } from 'react';
import { CATEGORIES, CategoryId, MenuItem } from '../data/menuData';

interface MenuVisualProps {
  item: MenuItem;
  categoryImages?: Record<CategoryId, string>;
  className?: string;
}

export function MenuVisual({
  item,
  categoryImages,
  className = '',
}: MenuVisualProps) {
  const [imgError, setImgError] = useState(false);
  const categoryMeta = CATEGORIES.find((c) => c.id === item.category);
  const resolvedCategoryImage =
    categoryImages?.[item.category] || categoryMeta?.image;
  const imageSrc = item.image || (item.visualType === 'photo' ? resolvedCategoryImage : '');

  useEffect(() => {
    setImgError(false);
  }, [imageSrc]);

  if (imageSrc && !imgError) {
    return (
      <div className={`relative overflow-hidden bg-[#EFECE6] ${className}`}>
        <img
          src={imageSrc}
          alt={item.name}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  if (item.visualType === 'sauce') {
    const isSpicy = item.id === 'addon-naga';
    const isGarlic = item.id === 'addon-garlic';
    const bgTone = isSpicy
      ? 'bg-[#FDF1ED]'
      : isGarlic
      ? 'bg-[#FAF6EC]'
      : 'bg-[#F5F3EE]';
    const accentStroke = isSpicy
      ? '#C83E2B'
      : isGarlic
      ? '#A16207'
      : '#57534E';
    const bowlFill = isSpicy
      ? '#DC2626'
      : isGarlic
      ? '#F59E0B'
      : '#E7E5E4';

    return (
      <div
        className={`relative flex items-center justify-center overflow-hidden ${bgTone} ${className}`}
      >
        <svg
          viewBox="0 0 120 90"
          className="h-20 w-24"
          fill="none"
          aria-hidden="true"
        >
          <ellipse cx="60" cy="64" rx="34" ry="11" fill="#E5E0D8" />
          <path
            d="M28 45 C28 60, 42 66, 60 66 C78 66, 92 60, 92 45 Z"
            fill="#FFFFFF"
            stroke={accentStroke}
            strokeWidth="2"
          />
          <ellipse
            cx="60"
            cy="45"
            rx="32"
            ry="10"
            fill="#FFFFFF"
            stroke={accentStroke}
            strokeWidth="2"
          />
          <ellipse cx="60" cy="45" rx="25" ry="7" fill={bowlFill} opacity="0.88" />
          {isSpicy && (
            <>
              <circle cx="54" cy="44" r="2" fill="#FEF2F2" />
              <circle cx="64" cy="46" r="1.5" fill="#FEF2F2" />
              <path
                d="M72 30 C77 22, 85 24, 83 32 C81 36, 74 37, 72 30 Z"
                fill="#DC2626"
              />
            </>
          )}
          {isGarlic && (
            <path
              d="M57 38 C53 41, 55 47, 60 47 C65 47, 67 41, 63 38 Z"
              fill="#FEF3C7"
            />
          )}
        </svg>
        <span className="absolute bottom-2.5 right-3 text-[11px] font-medium text-[#6B6560]">
          Dip Portion
        </span>
      </div>
    );
  }

  if (item.visualType === 'water') {
    return (
      <div
        className={`relative flex items-center justify-center overflow-hidden bg-[#EEF5F7] ${className}`}
      >
        <svg
          viewBox="0 0 120 90"
          className="h-20 w-24"
          fill="none"
          aria-hidden="true"
        >
          <ellipse cx="60" cy="76" rx="18" ry="5" fill="#D5E4E8" />
          <rect
            x="48"
            y="24"
            width="24"
            height="48"
            rx="5"
            fill="#FFFFFF"
            stroke="#0284C7"
            strokeWidth="2"
          />
          <rect x="52" y="16" width="16" height="8" rx="2" fill="#0284C7" />
          <rect x="49" y="40" width="22" height="16" fill="#0EA5E9" opacity="0.22" />
          <path
            d="M50 56 Q60 52 70 56 L70 69 Q60 72 50 69 Z"
            fill="#38BDF8"
            opacity="0.35"
          />
        </svg>
        <span className="absolute bottom-2.5 right-3 font-mono-num text-[11px] font-medium text-[#0369A1]">
          250 ml
        </span>
      </div>
    );
  }

  return (
    <CategoryFallbackVisual
      category={item.category}
      title={item.name}
      className={className}
    />
  );
}

export function CategoryFallbackVisual({
  category,
  title,
  className = '',
}: {
  category: CategoryId;
  title: string;
  className?: string;
}) {
  const tones: Record<CategoryId, string> = {
    addons: 'bg-[#FDF1ED] text-[#9A3412]',
    pizza: 'bg-[#F8EFE7] text-[#9A3412]',
    snacks: 'bg-[#F5EFE6] text-[#78350F]',
    coffee: 'bg-[#EFECE8] text-[#44403C]',
    shake: 'bg-[#F4EEF2] text-[#701A75]',
    juice: 'bg-[#EDF5F0] text-[#166534]',
  };

  return (
    <div
      className={`flex flex-col items-center justify-center p-4 text-center ${tones[category]} ${className}`}
    >
      <span className="text-xs font-medium opacity-75 uppercase tracking-wider">
        {category}
      </span>
      <span className="mt-1 text-sm font-semibold line-clamp-2">{title}</span>
    </div>
  );
}
