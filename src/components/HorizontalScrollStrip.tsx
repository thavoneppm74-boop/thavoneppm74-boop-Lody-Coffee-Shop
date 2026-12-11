import React, { useEffect, useRef } from 'react';

interface Props {
  children: React.ReactNode;
  className?: string;
  /** Scroll multiplier for vertical wheel -> horizontal scroll translation */
  speed?: number;
}

/**
 * Horizontal scrollable container that attaches a non-passive `wheel` listener
 * so rolling the mouse wheel while hovering scrolls this strip horizontally FIRST
 * without triggering outer vertical page scrolling or passive-listener warnings.
 */
export const HorizontalScrollStrip: React.FC<Props> = ({
  children,
  className = '',
  speed = 1.15,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      const canScrollX = el.scrollWidth > el.clientWidth + 1;
      if (!canScrollX) return;

      // Normalize deltaMode (lines/pages -> pixels)
      const scale = e.deltaMode === 1 ? 28 : e.deltaMode === 2 ? el.clientWidth * 0.8 : 1;
      const dy = e.deltaY * scale;
      const dx = e.deltaX * scale;

      if (Math.abs(dy) >= Math.abs(dx) && dy !== 0) {
        e.preventDefault();
        e.stopPropagation();
        el.scrollLeft += dy * speed;
      } else if (dx !== 0) {
        e.stopPropagation();
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, [speed]);

  return (
    <div
      ref={ref}
      className={`overflow-x-auto no-scrollbar overscroll-x-contain touch-pan-x ${className}`}
    >
      {children}
    </div>
  );
};
