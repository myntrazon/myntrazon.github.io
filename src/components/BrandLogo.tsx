import React from 'react';

interface BrandLogoProps {
  compact?: boolean;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false, className = '' }) => {
  return (
    <span className={`inline-flex items-center gap-1.5 select-none whitespace-nowrap shrink-0 ${className}`}>
      <svg
        width={compact ? 26 : 32}
        height={compact ? 26 : 32}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Original Myntrazon geometric ribbon-M emblem */}
        <path
          d="M4 27L9.5 9L18 21L26.5 9L32 27"
          stroke="#FF3F6C"
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M12.5 27L18 19.5L23.5 27"
          stroke="#FF905A"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span
        className={`font-sans font-extrabold tracking-tight uppercase text-[#282C3F] whitespace-nowrap ${
          compact ? 'text-[14px]' : 'text-[16px]'
        }`}
      >
        Myntra<span className="text-[#FF3F6C]">zon</span>
      </span>
    </span>
  );
};
