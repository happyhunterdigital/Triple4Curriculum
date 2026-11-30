import React from 'react';
import { SCHOOL_NAME, SCHOOL_TAGLINE } from '../lib/brand';

interface BrandWordmarkProps {
  /** light = on the green header; dark = on a light/white surface. */
  tone?: 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const NAME_SIZE: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'text-[10px] xs:text-[11px] sm:text-[13px]',
  md: 'text-xs sm:text-sm',
  lg: 'text-sm sm:text-base md:text-lg',
};

const TAGLINE_SIZE: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'text-[7px] xs:text-[8px] sm:text-[9px]',
  md: 'text-[8px] xs:text-[9px] sm:text-[10px]',
  lg: 'text-[9px] xs:text-[10px] sm:text-xs',
};

/**
 * The wordmark: a spaced "Triple 4 Curriculum" over an "– Online School –"
 * line whose letters are distributed across exactly the same width as the
 * name above it (flex justify-between inside a width-from-name container).
 *
 * The name defines the container width, so the tagline stays optically aligned
 * from phone (360px) through desktop without fixed pixel tracking hacks.
 */
export const BrandWordmark: React.FC<BrandWordmarkProps> = ({
  tone = 'light',
  size = 'md',
  className = '',
}) => {
  const nameColour = tone === 'light' ? 'text-white' : 'text-[var(--color-t4c-black)]';
  const tagColour = tone === 'light'
    ? 'text-[var(--color-t4c-yellow)]'
    : 'text-[var(--color-t4c-green)]';

  return (
    <span className={`inline-flex w-max max-w-[46vw] min-w-0 flex-col text-left sm:max-w-none ${className}`}>
      <span
        className={`block truncate font-extrabold uppercase leading-none tracking-tight ${NAME_SIZE[size]} ${nameColour}`}
      >
        {SCHOOL_NAME}
      </span>
      <span
        aria-hidden="true"
        className={`mt-0.5 flex w-full items-center justify-between gap-px font-mono font-bold uppercase leading-none ${TAGLINE_SIZE[size]} ${tagColour}`}
      >
        <span>–</span>
        {SCHOOL_TAGLINE.toUpperCase().split('').map((letter, index) => (
          <span key={`${letter}-${index}`}>{letter === ' ' ? '\u00A0' : letter}</span>
        ))}
        <span>–</span>
      </span>
      <span className="sr-only">{SCHOOL_TAGLINE}</span>
    </span>
  );
};
