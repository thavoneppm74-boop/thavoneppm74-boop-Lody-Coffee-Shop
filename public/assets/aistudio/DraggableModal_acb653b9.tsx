import React, { useEffect, useRef, useState } from 'react';
import { GripHorizontal, X } from 'lucide-react';

interface DraggableModalProps {
  open?: boolean;
  onClose?: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  headerActions?: React.ReactNode;
  maxWidthClass?: string;
  zIndexClass?: string;
  backdropClassName?: string;
  cardClassName?: string;
  contentClassName?: string;
  backdropDismiss?: boolean;
  hideCloseButton?: boolean;
  children: React.ReactNode;
}

export function DraggableModal({
  open = true,
  onClose,
  title,
  subtitle,
  headerActions,
  maxWidthClass = 'max-w-lg',
  zIndexClass = 'z-50',
  backdropClassName = '',
  cardClassName = '',
  contentClassName = 'p-6',
  backdropDismiss = false,
  hideCloseButton = false,
  children,
}: DraggableModalProps) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    if (open) {
      setOffset({ x: 0, y: 0 });
    }
  }, [open]);

  useEffect(() => {
    if (!dragging) return;
    const handleMove = (e: PointerEvent) => {
      if (!dragOrigin.current) return;
      const dx = e.clientX - dragOrigin.current.startX;
      const dy = e.clientY - dragOrigin.current.startY;
      const maxX = Math.max(200, Math.round(window.innerWidth * 0.45));
      const maxY = Math.max(150, Math.round(window.innerHeight * 0.42));
      const nextX = Math.max(-maxX, Math.min(maxX, dragOrigin.current.origX + dx));
      const nextY = Math.max(-maxY, Math.min(maxY, dragOrigin.current.origY + dy));
      setOffset({ x: nextX, y: nextY });
    };
    const handleUp = () => {
      dragOrigin.current = null;
      setDragging(false);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [dragging]);

  if (!open) return null;

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, label, [data-no-drag]')) {
      return;
    }
    e.preventDefault();
    dragOrigin.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
    setDragging(true);
  };

  return (
    <div
      className={`fixed inset-0 ${zIndexClass} bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-hidden ${backdropClassName}`}
      onClick={() => {
        if (backdropDismiss && onClose) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
        className={`bg-white border border-slate-200 rounded-2xl ${maxWidthClass} w-full shadow-2xl flex flex-col max-h-[92vh] transition-shadow ${
          dragging ? 'shadow-[0_25px_60px_-15px_rgba(15,23,42,0.35)]' : ''
        } ${cardClassName}`}
      >
        {/* Draggable Header Bar */}
        <div
          onPointerDown={handleHeaderPointerDown}
          onDoubleClick={() => setOffset({ x: 0, y: 0 })}
          title="ກົດຄ້າງແລ້ວລາກເພື່ອຍ້າຍຟອມ (ກົດສອງເທື່ອເພື່ອກັບສູນກາງ)"
          className={`flex items-center justify-between gap-3 px-6 py-3.5 border-b border-slate-200 shrink-0 select-none ${
            dragging ? 'cursor-grabbing bg-slate-50' : 'cursor-grab hover:bg-slate-50/70'
          } rounded-t-2xl`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <GripHorizontal className="w-4 h-4 text-slate-400 shrink-0" />
            <div className="min-w-0">
              {title && <div className="text-base font-bold text-slate-900 truncate">{title}</div>}
              {subtitle && <div className="text-xs text-slate-500 truncate mt-0.5">{subtitle}</div>}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0" data-no-drag>
            {headerActions}
            {onClose && !hideCloseButton && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
                aria-label="ປິດ"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className={`overflow-y-auto flex-1 ${contentClassName}`}>{children}</div>
      </div>
    </div>
  );
}
