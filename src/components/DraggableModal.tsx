import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GripHorizontal, Maximize2, Minimize2, RotateCcw, X } from 'lucide-react';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: React.ReactNode;
  maxWidthClass?: string;
  storageKey?: string;
  children: React.ReactNode;
}

interface SavedModalGeom {
  width?: number;
  height?: number;
  maximized?: boolean;
}

function defaultWidthFromClass(cls: string): number {
  if (cls.includes('max-w-5xl')) return 1024;
  if (cls.includes('max-w-4xl')) return 896;
  if (cls.includes('max-w-3xl')) return 768;
  if (cls.includes('max-w-2xl')) return 672;
  if (cls.includes('max-w-xl')) return 576;
  if (cls.includes('max-w-md')) return 448;
  if (cls.includes('max-w-sm')) return 384;
  return 512;
}

export const DraggableModal: React.FC<Props> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-lg',
  storageKey,
  children,
}) => {
  const key = useMemo(
    () => `sabaibistro_modal_geom_${encodeURIComponent((storageKey || title || 'dialog').slice(0, 80))}`,
    [storageKey, title]
  );

  const panelRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ width?: number; height?: number }>({});
  const [maximized, setMaximized] = useState(false);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragStateRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const resizeStateRef = useRef<{ startX: number; startY: number; origW: number; origH: number } | null>(null);
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const maxRef = useRef(maximized);
  maxRef.current = maximized;

  const persistGeom = useCallback(
    (next: SavedModalGeom) => {
      try {
        if (!next.width && !next.height && !next.maximized) {
          window.localStorage.removeItem(key);
        } else {
          window.localStorage.setItem(key, JSON.stringify(next));
        }
      } catch {
        // Ignore storage quota errors
      }
    },
    [key]
  );

  useEffect(() => {
    if (!open) return;
    setOffset({ x: 0, y: 0 });
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedModalGeom;
        const maxW = Math.max(320, window.innerWidth - 24);
        const maxH = Math.max(240, window.innerHeight - 24);
        setSize({
          width: parsed.width ? Math.min(maxW, Math.max(320, parsed.width)) : undefined,
          height: parsed.height ? Math.min(maxH, Math.max(240, parsed.height)) : undefined,
        });
        setMaximized(Boolean(parsed.maximized));
        return;
      }
    } catch {
      // Ignore parse error
    }
    setSize({});
    setMaximized(false);
  }, [open, key]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const onPointerMove = (e: PointerEvent) => {
      if (dragStateRef.current) {
        const dx = e.clientX - dragStateRef.current.startX;
        const dy = e.clientY - dragStateRef.current.startY;
        const limitX = Math.max(120, Math.floor(window.innerWidth * 0.45));
        const limitY = Math.max(100, Math.floor(window.innerHeight * 0.42));
        setOffset({
          x: Math.min(limitX, Math.max(-limitX, dragStateRef.current.origX + dx)),
          y: Math.min(limitY, Math.max(-limitY, dragStateRef.current.origY + dy)),
        });
      } else if (resizeStateRef.current) {
        const dx = e.clientX - resizeStateRef.current.startX;
        const dy = e.clientY - resizeStateRef.current.startY;
        const maxW = Math.max(340, window.innerWidth - 24);
        const maxH = Math.max(240, window.innerHeight - 24);
        const nextW = Math.round(Math.min(maxW, Math.max(340, resizeStateRef.current.origW + dx)));
        const nextH = Math.round(Math.min(maxH, Math.max(240, resizeStateRef.current.origH + dy)));
        setSize({ width: nextW, height: nextH });
      }
    };
    const onPointerUp = () => {
      if (resizeStateRef.current) {
        resizeStateRef.current = null;
        persistGeom({ ...sizeRef.current, maximized: maxRef.current });
      }
      if (dragStateRef.current) {
        dragStateRef.current = null;
      }
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [open, persistGeom]);

  if (!open) return null;

  const isCustomized = Boolean(size.width || size.height || maximized || offset.x !== 0 || offset.y !== 0);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (maximized) return;
    if ((e.target as HTMLElement).closest('button')) return;
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (maximized) setMaximized(false);
    const rect = panelRef.current?.getBoundingClientRect();
    resizeStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origW: rect ? rect.width : defaultWidthFromClass(maxWidthClass),
      origH: rect ? rect.height : 480,
    };
  };

  const toggleMaximize = () => {
    const nextMax = !maximized;
    setMaximized(nextMax);
    if (nextMax) setOffset({ x: 0, y: 0 });
    persistGeom({ ...size, maximized: nextMax });
  };

  const handleReset = () => {
    setSize({});
    setMaximized(false);
    setOffset({ x: 0, y: 0 });
    persistGeom({});
  };

  const panelStyle: React.CSSProperties = maximized
    ? { width: 'calc(100vw - 24px)', height: 'calc(100vh - 24px)', maxWidth: 'none', maxHeight: 'none' }
    : {
        width: size.width ? `${size.width}px` : undefined,
        height: size.height ? `${size.height}px` : undefined,
        maxWidth: size.width ? 'calc(100vw - 24px)' : undefined,
        maxHeight: 'calc(100vh - 24px)',
        transform: offset.x || offset.y ? `translate3d(${offset.x}px, ${offset.y}px, 0)` : undefined,
      };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1A241E]/40 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        style={panelStyle}
        className={`relative w-full ${!maximized && !size.width ? maxWidthClass : ''} bg-white border border-[#E5DFD3] rounded-2xl shadow-xl overflow-hidden flex flex-col`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          onPointerDown={handleHeaderPointerDown}
          onDoubleClick={toggleMaximize}
          className={`px-4 sm:px-5 py-3.5 border-b border-[#E5DFD3] flex items-start justify-between gap-3 bg-[#FAF7F2] select-none shrink-0 ${
            maximized ? 'cursor-default' : 'cursor-move'
          }`}
        >
          <div className="min-w-0 flex items-start gap-2">
            {!maximized && <GripHorizontal className="w-4 h-4 text-[#A3ABA4] mt-1 shrink-0 hidden sm:block" />}
            <div className="min-w-0">
              <h3 className="text-base font-bold text-[#1A241E] truncate">{title}</h3>
              {subtitle && <div className="text-xs text-[#6B756D] mt-0.5 truncate">{subtitle}</div>}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {isCustomized && (
              <button
                type="button"
                onClick={handleReset}
                title="ຣີເຊັດຂະໜາດ / Reset size"
                className="p-1.5 rounded-lg text-[#6B756D] hover:text-[#1A241E] hover:bg-[#EFE9DD] transition cursor-pointer"
                aria-label="Reset size"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={toggleMaximize}
              title={maximized ? 'ຫຍໍ້ຂະໜາດ / Restore' : 'ຂະຫຍາຍເຕັມຈໍ / Maximize'}
              className="p-1.5 rounded-lg text-[#6B756D] hover:text-[#1A241E] hover:bg-[#EFE9DD] transition cursor-pointer"
              aria-label={maximized ? 'Restore' : 'Maximize'}
            >
              {maximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="ປິດ / Close"
              className="p-1.5 rounded-lg text-[#6B756D] hover:text-red-700 hover:bg-red-50 transition cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain flex-1 min-h-0">{children}</div>

        {/* Bottom-right resize handle */}
        {!maximized && (
          <div
            onPointerDown={handleResizePointerDown}
            title="ລາກເພື່ອປັບຂະໜາດ (ບັນທຶກອັດຕະໂນມັດ)"
            className="absolute bottom-0 right-0 w-5 h-5 cursor-nwse-resize flex items-end justify-end p-1 text-[#A3ABA4] hover:text-[#14532D] touch-none select-none"
          >
            <svg viewBox="0 0 12 12" className="w-3 h-3" fill="currentColor" aria-hidden="true">
              <circle cx="10" cy="10" r="1.2" />
              <circle cx="6" cy="10" r="1.2" />
              <circle cx="10" cy="6" r="1.2" />
            </svg>
          </div>
        )}
      </div>
    </div>
  );
};
