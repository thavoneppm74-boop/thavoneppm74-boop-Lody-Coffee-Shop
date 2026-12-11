import React from 'react';
import { Coffee } from 'lucide-react';
import { useCafeOptional } from '../context/CafeContext';

export const BrandLogo: React.FC<{ size?: 'sm' | 'md' | 'lg'; subtitle?: string; title?: string }> = ({
  size = 'md',
  subtitle,
  title,
}) => {
  const cafe = useCafeOptional();
  const displayName =
    title ||
    (cafe?.settings
      ? cafe.language === 'lo'
        ? cafe.settings.businessNameLo || cafe.settings.businessName
        : cafe.settings.businessName || cafe.settings.businessNameLo
      : 'SabaiBistro & Café');

  const boxCls =
    size === 'sm' ? 'w-9 h-9 rounded-xl' : size === 'lg' ? 'w-12 h-12 rounded-2xl' : 'w-10 h-10 rounded-xl';
  const iconCls = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-5 h-5';
  const titleCls = size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-xl' : 'text-base';

  return (
    <div className="flex items-center gap-3 min-w-0">
      <div
        className={`${boxCls} bg-[#14532D] text-[#FAF7F2] flex items-center justify-center shrink-0 shadow-sm`}
      >
        <Coffee className={iconCls} />
      </div>
      <div className="min-w-0">
        <div className={`${titleCls} font-bold tracking-tight text-[#1A241E] truncate`}>
          {displayName}
        </div>
        {subtitle && <div className="text-xs text-[#6B756D] truncate">{subtitle}</div>}
      </div>
    </div>
  );
};
