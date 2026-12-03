import { useEffect } from 'react';
import { ExternalLink, MapPin, Star, X } from 'lucide-react';
import { STORE_INFO } from '../data/menuData';

interface ReviewsModalProps {
  open: boolean;
  lang: 'bn' | 'en';
  onClose: () => void;
}

export function ReviewsModal({ open, lang, onClose }: ReviewsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#171412]/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reviews-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[#E7E2DA] bg-[#FFFFFF] p-6 text-[#171412] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#6B645C]">
              Google Maps · Oxygen Moor
            </p>
            <h2
              id="reviews-modal-title"
              className="mt-1 font-display text-xl font-bold text-[#171412]"
            >
              {lang === 'bn'
                ? 'FoodHive-Oxyzen গুগল রিভিউ'
                : 'FoodHive-Oxyzen on Google'}
            </h2>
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

        <div className="mt-4 rounded-xl border border-[#ECE7DF] bg-[#F9F8F6] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#171412]">
            <Star className="h-4 w-4 fill-[#D9480F] text-[#D9480F]" aria-hidden="true" />
            <span>
              {lang === 'bn'
                ? 'অতিথিদের রিভিউ ও লোকেশন দেখুন'
                : 'See Verified Guest Reviews & Photos'}
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-[#575049]">
            {lang === 'bn'
              ? 'M Jahangir Center, Oxygen Moor, Chattogram শাখার সর্বশেষ গুগল ম্যাপস রেটিং, খাবারের ছবি এবং রিভিউ দেখতে সরাসরি গুগলে যান।'
              : 'Open Google Search or Google Maps to inspect live ratings, customer photos, and recent diner reviews for our M Jahangir Center, Oxygen Moor branch.'}
          </p>
          <div className="mt-3 flex items-center gap-2 text-xs text-[#6B645C]">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{STORE_INFO.address}</span>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
          <a
            href={STORE_INFO.googleReviewsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[#171412] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#D9480F]"
          >
            <span>
              {lang === 'bn' ? 'গুগলে রিভিউ খুলুন' : 'Open Google Reviews'}
            </span>
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
          <a
            href={STORE_INFO.googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-[#E2DCD2] bg-[#F9F8F6] px-4 py-2 text-sm font-semibold text-[#171412] transition-colors hover:border-[#171412]"
          >
            <span>{lang === 'bn' ? 'ম্যাপে দেখুন' : 'View Map'}</span>
          </a>
        </div>
      </div>
    </div>
  );
}
