interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function BrandLogo({ size = 'md', className = '' }: BrandLogoProps) {
  const boxCls =
    size === 'sm'
      ? 'w-8 h-8 rounded-lg'
      : size === 'lg'
        ? 'w-11 h-11 rounded-xl'
        : 'w-9 h-9 rounded-xl';

  return (
    <div
      className={`${boxCls} bg-[#14532D] text-white flex items-center justify-center shrink-0 shadow-xs ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={size === 'sm' ? 'w-5 h-5' : size === 'lg' ? 'w-7 h-7' : 'w-6 h-6'}
      >
        {/* Restaurant Bowl / Plate (Left & Bottom) */}
        <path
          d="M5.5 22.5C5.5 27.2 9.4 30.8 14.5 30.8C17.2 30.8 19.6 29.8 21.2 28.2"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M4.5 22.5H20.8"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M11 32.8H17.5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        {/* Spoon beside bowl */}
        <ellipse cx="10.2" cy="11.5" rx="2.3" ry="3.4" stroke="currentColor" strokeWidth="1.9" />
        <path
          d="M10.2 14.9V21.5"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        {/* Chopstick / Fork accent on plate */}
        <path
          d="M15.4 10.5V21.5M14 10.5V14.2M16.8 10.5V14.2"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />

        {/* Coffee Cup & Steam (Right) */}
        <path
          d="M25.2 11.2C25.2 9.9 26.4 9.5 26.4 8.2M29.4 11.2C29.4 9.9 30.6 9.5 30.6 8.2"
          stroke="#FDE68A"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path
          d="M21.5 16.5H32.5V24.5C32.5 27.6 30 30 27 30C24 30 21.5 27.6 21.5 24.5V16.5Z"
          fill="#14532D"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        <path
          d="M32.5 18.2H34.2C35.6 18.2 36.6 19.2 36.6 20.6C36.6 22 35.6 23 34.2 23H32.5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M21 32.8H33.5"
          stroke="#FDE68A"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
