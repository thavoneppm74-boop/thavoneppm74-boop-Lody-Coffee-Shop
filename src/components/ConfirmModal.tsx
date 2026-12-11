import React from 'react';
import { DraggableModal } from './DraggableModal';

interface Props {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export const ConfirmModal: React.FC<Props> = ({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'ຢືນຢັນ · Confirm',
  cancelLabel = 'ຍົກເລີກ · Cancel',
  danger = false,
}) => {
  return (
    <DraggableModal open={open} onClose={onClose} title={title} maxWidthClass="max-w-md">
      <p className="text-sm text-[#4B554E] leading-relaxed mb-5">{message}</p>
      <div className="flex justify-end gap-2.5">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-xl border border-[#E5DFD3] text-sm font-medium text-[#4B554E] hover:bg-[#FAF7F2] transition"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={() => {
            onConfirm();
            onClose();
          }}
          className={`px-4 py-2 rounded-xl text-sm font-semibold text-white transition ${
            danger ? 'bg-red-600 hover:bg-red-700' : 'bg-[#14532D] hover:bg-[#114224]'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </DraggableModal>
  );
};
