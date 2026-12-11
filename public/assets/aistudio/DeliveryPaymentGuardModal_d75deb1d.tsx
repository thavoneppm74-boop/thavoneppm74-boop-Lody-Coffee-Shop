import React from 'react';
import { AlertTriangle, CheckCircle2, CreditCard, ShieldAlert, Truck, X } from 'lucide-react';
import type { LanguageCode, OnlineOrder, OnlineOrderStatus } from '../types/cafe';
import { formatMoney } from '../utils/cafeMath';

interface DeliveryPaymentGuardModalProps {
  lang: LanguageCode;
  order: OnlineOrder;
  targetStatus: OnlineOrderStatus;
  onConfirmPaidAndProceed: () => void;
  onProceedUnpaidCod?: () => void;
  onCancel: () => void;
}

export function DeliveryPaymentGuardModal({
  lang,
  order,
  targetStatus,
  onConfirmPaidAndProceed,
  onProceedUnpaidCod,
  onCancel,
}: DeliveryPaymentGuardModalProps) {
  const isFinalCompleted = targetStatus === 'completed';
  const isCash = order.paymentMethod === 'cash';
  const methodLabel =
    order.paymentMethod === 'cash'
      ? lang === 'lo'
        ? 'ເກັບເງິນປາຍທາງ (COD)'
        : 'Cash on Delivery (COD)'
      : order.paymentMethod === 'qr'
        ? lang === 'lo'
          ? 'ສະແກນ QR / OnePay'
          : 'QR Scan'
        : lang === 'lo'
          ? 'ໂອນຜ່ານທະນາຄານ'
          : 'Bank Transfer';

  const payStatusLabel =
    order.paymentStatus === 'pending_verification'
      ? lang === 'lo'
        ? 'ລໍຖ້າກວດສອບຍອດໂອນ'
        : 'Pending Transfer Verification'
      : lang === 'lo'
        ? 'ຍັງບໍ່ທັນໄດ້ຊຳລະເງິນ'
        : 'Unpaid';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-md rounded-2xl border border-amber-200 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-gradient-to-r from-amber-500 to-orange-500 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-6 h-6 shrink-0" />
            <div>
              <h3 className="font-bold text-base">
                {lang === 'lo' ? 'ແຈ້ງເຕືອນ: ກວດສອບການຊຳລະເງິນກ່ອນຈັດສົ່ງ' : 'Payment Check Before Dispatch'}
              </h3>
              <p className="text-xs text-amber-50">{order.orderNumber} · {order.customerName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg hover:bg-white/20 text-white"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-sm text-amber-950 space-y-1">
              <p className="font-bold">
                {lang === 'lo'
                  ? 'ຈ່າຍເງິນແລ້ວບໍຈຶ່ງຈັດສົ່ງອາຫານ?'
                  : 'Has payment been received before delivering this food?'}
              </p>
              <p className="text-xs text-amber-800 leading-relaxed">
                {isFinalCompleted
                  ? lang === 'lo'
                    ? 'ບິນນີ້ຍັງບໍ່ໄດ້ຢືນຢັນການຮັບເງິນເທື່ອ. ກະລຸນາກວດສອບວ່າລູກຄ້າຊຳລະເງິນແລ້ວບໍ ກ່ອນປິດບິນສຳເລັດ.'
                    : 'This order is not marked paid yet. Please confirm payment before marking completed.'
                  : isCash
                    ? lang === 'lo'
                      ? 'ລູກຄ້າເລືອກຊຳລະຕອນໄປສົ່ງ (COD). ກະລຸນາແຈ້ງຄົນຂັບລົດເກັບເງິນປາຍທາງ ຫຼື ຢືນຢັນຖ້າລູກຄ້າໂອນຊຳລະກ່ອນສົ່ງແລ້ວ.'
                      : 'Customer chose Cash on Delivery. Remind the rider to collect cash on delivery, or confirm if paid upfront.'
                    : lang === 'lo'
                      ? 'ລູກຄ້າເລືອກໂອນ / QR ແຕ່ຍັງບໍ່ທັນໄດ້ຢືນຢັນຍອດເງິນເຂົ້າບັນຊີເທື່ອ! ກະລຸນາກວດສອບສະລິບ/ຍອດເງິນກ່ອນປ່ອຍສິນຄ້າ.'
                      : 'Customer selected Transfer / QR, which is not verified yet. Please verify payment receipt before releasing food.'}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 text-xs">{lang === 'lo' ? 'ຍອດຕ້ອງຊຳລະ' : 'Order Total'}</span>
              <span className="font-bold text-slate-900">{formatMoney(order.netTotal, order.currency)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 text-xs">{lang === 'lo' ? 'ວິທີຊຳລະ' : 'Payment Method'}</span>
              <span className="font-semibold text-slate-800 flex items-center gap-1">
                <CreditCard className="w-3.5 h-3.5 text-slate-500" />
                {methodLabel}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 text-xs">{lang === 'lo' ? 'ສະຖານະການຊຳລະ' : 'Payment Status'}</span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700">
                {payStatusLabel}
              </span>
            </div>
            {order.paymentReference && (
              <div className="flex items-center justify-between">
                <span className="text-slate-500 text-xs">{lang === 'lo' ? 'ເລກອ້າງອີງ / ສະລິບ' : 'Reference'}</span>
                <span className="font-mono text-xs text-slate-700">{order.paymentReference}</span>
              </div>
            )}
          </div>

          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={onConfirmPaidAndProceed}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm"
            >
              <CheckCircle2 className="w-4 h-4" />
              {isFinalCompleted
                ? lang === 'lo'
                  ? 'ຢືນຢັນໄດ້ຮັບເງິນແລ້ວ · ປິດບິນສຳເລັດ'
                  : 'Confirm Paid · Complete Delivery'
                : lang === 'lo'
                  ? 'ຢືນຢັນຈ່າຍເງິນແລ້ວ · ເລີ່ມຈັດສົ່ງ'
                  : 'Confirm Paid · Start Delivery'}
            </button>

            {!isFinalCompleted && isCash && onProceedUnpaidCod && (
              <button
                type="button"
                onClick={onProceedUnpaidCod}
                className="w-full py-2.5 px-4 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 font-semibold text-sm flex items-center justify-center gap-2 border border-amber-300"
              >
                <Truck className="w-4 h-4" />
                {lang === 'lo'
                  ? 'ຈັດສົ່ງຕອນນີ້ (ເກັບເງິນປາຍທາງ COD)'
                  : 'Dispatch Now (Collect Cash on Delivery)'}
              </button>
            )}

            <button
              type="button"
              onClick={onCancel}
              className="w-full py-2.5 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-sm"
            >
              {lang === 'lo' ? 'ກັບໄປກວດສອບການຊຳລະເງິນກ່ອນ' : 'Go Back & Re-check Payment'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
