import { AlertTriangle } from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { DraggableModal } from './DraggableModal';

export function ConfirmModal() {
  const { pendingConfirm, resolveConfirm, lang } = useCafe();
  if (!pendingConfirm) return null;

  return (
    <DraggableModal
      open={Boolean(pendingConfirm)}
      onClose={() => resolveConfirm(false)}
      maxWidthClass="max-w-md"
      zIndexClass="z-[70]"
      backdropClassName="no-print"
      title={
        <div className="flex items-center gap-2.5">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              pendingConfirm.danger ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-700'
            }`}
          >
            <AlertTriangle className="w-4 h-4" />
          </div>
          <span>{pendingConfirm.title}</span>
        </div>
      }
    >
      <p className="text-sm text-[#526056] leading-relaxed">{pendingConfirm.message}</p>

      <div className="mt-6 flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={() => resolveConfirm(false)}
          className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-[#1A241E] text-sm font-semibold hover:bg-[#FAF7F2] cursor-pointer"
        >
          {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
        </button>
        <button
          type="button"
          onClick={() => resolveConfirm(true)}
          className={`px-4 py-2 rounded-lg text-white text-sm font-semibold cursor-pointer ${
            pendingConfirm.danger ? 'bg-red-600 hover:bg-red-700' : 'bg-[#14532D] hover:bg-[#166534]'
          }`}
        >
          {pendingConfirm.confirmLabel || (lang === 'lo' ? 'ຢືນຢັນ' : 'Confirm')}
        </button>
      </div>
    </DraggableModal>
  );
}
