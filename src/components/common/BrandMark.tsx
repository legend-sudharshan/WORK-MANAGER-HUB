import React, { useState } from 'react';
import { isSafeHttpUrl } from '../../utils/workforce';

export const BrandMark: React.FC<{
  size?: number;
  logoUrl?: string;
  alt?: string;
  className?: string;
}> = ({ size = 36, logoUrl, alt = 'Business logo', className = '' }) => {
  const [imgErr, setImgErr] = useState(false);
  const validLogo = logoUrl && logoUrl.trim() && isSafeHttpUrl(logoUrl) && !imgErr;

  if (validLogo) {
    return (
      <img
        src={logoUrl}
        alt={alt}
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() => setImgErr(true)}
        style={{ width: size, height: size }}
        className={`shrink-0 rounded-lg object-cover border border-[#E2E6EC] bg-white ${className}`}
      />
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="8" fill="#1E4E79" />
      <path d="M10 11h20v4h-7.5v10H30v4H10v-4h7.5V15H10v-4z" fill="#FFFFFF" />
      <rect x="17.5" y="15" width="5" height="10" fill="#B9CFE1" />
    </svg>
  );
};
