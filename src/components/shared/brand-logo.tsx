import { useId } from 'react';
import { cn } from '@/lib/utils';

type BrandSize = 'sm' | 'md' | 'lg';

const MARK_SIZE_PX: Record<BrandSize, number> = {
  sm: 28,
  md: 32,
  lg: 44,
};

const WORDMARK_SIZE_CLASSES: Record<BrandSize, string> = {
  sm: 'text-[1.125rem] leading-none',
  md: 'text-[1.275rem] leading-none',
  lg: 'text-[1.85rem] leading-none',
};

const GAP_CLASSES: Record<BrandSize, string> = {
  sm: 'gap-2',
  md: 'gap-2.5',
  lg: 'gap-3.5',
};

export function BrandMark({
  size = 32,
  className,
}: {
  size?: number;
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const bgId = `gt-bg-${uid}`;
  const glowId = `gt-glow-${uid}`;
  const dotId = `gt-dot-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0 select-none', className)}
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0d9488" />
          <stop offset="52%" stopColor="#0f766e" />
          <stop offset="100%" stopColor="#064e3b" />
        </linearGradient>
        <radialGradient id={glowId} cx="46.5" cy="19.5" r="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5eead4" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#5eead4" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={dotId} x1="42" y1="15" x2="51" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ecfdf5" />
          <stop offset="55%" stopColor="#99f6e4" />
          <stop offset="100%" stopColor="#5eead4" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${bgId})`} />
      <rect width="64" height="64" rx="16" fill={`url(#${glowId})`} />
      <rect
        x="0.3"
        y="0.3"
        width="63.4"
        height="63.4"
        rx="15.7"
        stroke="#ffffff"
        strokeOpacity="0.18"
        strokeWidth="0.6"
      />
      <circle cx="31" cy="32" r="15.5" stroke="#ffffff" strokeOpacity="0.14" strokeWidth="5.6" />
      <path
        d="M 38.28 18.31 A 15.5 15.5 0 1 0 46.46 33.08 L 32.8 33.08"
        stroke="#ffffff"
        strokeWidth="5.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="46.6" cy="20.2" r="3.9" fill={`url(#${dotId})`} />
    </svg>
  );
}

export function BrandWordmark({
  size = 'md',
  tone = 'default',
  className,
}: {
  size?: BrandSize;
  tone?: 'default' | 'inverted';
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-baseline whitespace-nowrap select-none font-brand tracking-[-0.025em]',
        WORDMARK_SIZE_CLASSES[size],
        className,
      )}
    >
      <span
        className={cn(
          'font-semibold',
          tone === 'inverted' ? 'text-white' : 'text-foreground',
        )}
      >
        Go
      </span>
      <span
        className={cn(
          'ml-[0.18em] font-medium italic tracking-[-0.015em]',
          tone === 'inverted' ? 'text-teal-200' : 'text-primary',
        )}
      >
        Tracky
      </span>
    </span>
  );
}

export function BrandLogo({
  size = 'md',
  tone = 'default',
  showText = true,
  className,
}: {
  size?: BrandSize;
  tone?: 'default' | 'inverted';
  showText?: boolean;
  className?: string;
}) {
  return (
    <span className={cn('inline-flex items-center', GAP_CLASSES[size], className)}>
      <BrandMark size={MARK_SIZE_PX[size]} className="shadow-xs rounded-[25%]" />
      {showText && <BrandWordmark size={size} tone={tone} />}
    </span>
  );
}
