import React, { useState } from 'react';
import { Car } from 'lucide-react';

interface SmartImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  loading?: 'lazy' | 'eager';
}

export function SmartImage({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackLabel,
  loading = 'lazy',
}: SmartImageProps) {
  const [failed, setFailed] = useState(false);

  const safeSrc =
    src && (src.startsWith('/') || src.startsWith('https://') || src.startsWith('http://'))
      ? src
      : '';

  if (!safeSrc || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#101114] text-[#A1A1AA] border border-[#292C34] ${className}`}
        role="img"
        aria-label={alt}
      >
        <Car className="w-8 h-8 text-[#0755FF]/70 mb-2" />
        <span className="text-xs tracking-wide text-[#A1A1AA] px-4 text-center">
          {fallbackLabel || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
