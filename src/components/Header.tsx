import { ShoppingBag } from 'lucide-react';
import { formatPrice, toBanglaDigits } from '../data/menuData';

interface HeaderProps {
  lang: 'bn' | 'en';
  logoUrl?: string;
  cartCount: number;
  cartTotal: number;
  onOpenCart: () => void;
}

export function Header({
  lang,
  logoUrl,
  cartCount,
  cartTotal,
  onOpenCart,
}: HeaderProps) {
  const navLinks =
    lang === 'bn'
      ? [
          { href: '#categories', label: 'ক্যাটাগরি' },
          { href: '#menu', label: 'মেনু' },
          { href: '#bkash-pay', label: 'বিকাশ পেমেন্ট' },
          { href: '#location', label: 'লোকেশন' },
        ]
      : [
          { href: '#categories', label: 'Categories' },
          { href: '#menu', label: 'Menu' },
          { href: '#bkash-pay', label: 'bKash Pay' },
          { href: '#location', label: 'Location' },
        ];

  const countLabel =
    cartCount > 0
      ? lang === 'bn'
        ? `(${toBanglaDigits(cartCount)}) · ${formatPrice(cartTotal, lang)}`
        : `(${cartCount}) · ${formatPrice(cartTotal, lang)}`
      : '';

  return (
    <header className="sticky top-0 z-40 h-14 border-b border-[#E7E2DA] bg-[#F9F8F6]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
        <a
          href="#top"
          className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-[#171412] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] rounded"
        >
          {logoUrl && (
            <img
              src={logoUrl}
              alt="FoodHive-Oxyzen logo"
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded-lg border border-[#E7E2DA] object-cover shrink-0"
            />
          )}
          <span>FoodHive-Oxyzen</span>
        </a>

        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-[#575049]"
        >
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="whitespace-nowrap shrink-0 py-1 hover:text-[#171412] hover:underline underline-offset-4 decoration-[#D9480F]/60 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] rounded"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#171412] px-4 py-2 text-xs font-semibold text-[#F9F8F6] transition-colors duration-150 hover:bg-[#D9480F] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] focus-visible:ring-offset-2"
          >
            <ShoppingBag className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {lang === 'bn' ? 'অর্ডার ব্যাগ' : 'Order Bag'}
              {countLabel ? ` ${countLabel}` : ''}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
