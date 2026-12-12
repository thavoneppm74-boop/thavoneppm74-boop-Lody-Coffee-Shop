import React from 'react';
import { Printer } from 'lucide-react';
import { DraggableModal } from './DraggableModal';
import { OnlineOrder, Order, TableReservation } from '../types/cafe';
import { useCafe } from '../context/CafeContext';
import { formatMoney } from '../utils/cafeMath';
import { tr } from '../constants/i18n';

interface Props {
  open: boolean;
  onClose: () => void;
  order?: Order | null;
  onlineOrder?: OnlineOrder | null;
  reservation?: TableReservation | null;
}

export const PrintModal: React.FC<Props> = ({
  open,
  onClose,
  order,
  onlineOrder,
  reservation,
}) => {
  const { settings, language, members } = useCafe();
  if (!open || (!order && !onlineOrder && !reservation)) return null;

  const linkedMember =
    order?.memberId ? members.find((m) => m.id === order.memberId) : undefined;
  const receiptCustomerName =
    order?.customerName || order?.memberName || linkedMember?.name || '';
  const receiptCustomerPhone =
    order?.customerPhone || linkedMember?.phone || '';
  const isReceiptMember = Boolean(order?.memberId || order?.memberName || linkedMember);
  const receiptMemberTier = order?.memberTier || linkedMember?.tier || 'bronze';

  const baseCurrency = settings?.baseCurrency || 'LAK';
  const storeName =
    language === 'lo'
      ? settings?.businessNameLo || 'Lody Coffee Shop'
      : settings?.businessName || 'Lody Coffee Shop';

  const isPaidOrder = Boolean(
    order && order.status === 'completed' && order.paymentStatus === 'paid'
  );
  const isVoidOrder = Boolean(order && order.status === 'cancelled');
  const isCreditOrder = Boolean(
    order &&
      order.status === 'completed' &&
      (order.paymentStatus === 'credit' || order.paymentStatus === 'partial') &&
      order.dueAmount > 0
  );

  const modalTitle = order
    ? isVoidOrder
      ? tr(language, `ໃບບິນຍົກເລີກ (VOID) ${order.orderNumber}`, `VOID Bill ${order.orderNumber}`)
      : isCreditOrder
        ? tr(language, `ໃບແຈ້ງໜີ້ / ຕິດໜີ້ ${order.orderNumber}`, `Credit Invoice ${order.orderNumber}`)
        : isPaidOrder
          ? tr(language, `ໃບຮັບເງິນ ${order.orderNumber}`, `Receipt ${order.orderNumber}`)
          : tr(
              language,
              `ໃບບິນຕົວຢ່າງ ${order.orderNumber}`,
              `Pre-Check Bill ${order.orderNumber}`
            )
    : onlineOrder
    ? tr(language, `ໃບອໍເດີ້ ${onlineOrder.orderNumber}`, `Online Order ${onlineOrder.orderNumber}`)
    : reservation
    ? tr(language, `ໃບຈອງໂຕະ ${reservation.reservationNumber}`, `Booking ${reservation.reservationNumber}`)
    : '';

  return (
    <DraggableModal
      open={open}
      onClose={onClose}
      storageKey="print_receipt_modal"
      title={modalTitle}
      maxWidthClass="max-w-sm"
    >
      {order && (
        <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-4 text-xs font-mono-num space-y-3">
          <div className="text-center border-b border-dashed border-[#D6CFC2] pb-3">
            <div className="font-bold text-sm text-[#1A241E]">{storeName}</div>
            <div className="mt-1.5">
              {isVoidOrder ? (
                <span className="inline-block px-2 py-0.5 rounded bg-red-100 border border-red-400 text-red-800 text-[10px] font-bold">
                  {tr(language, 'ຍົກເລີກແລ້ວ · VOIDED', 'CANCELLED · VOIDED')}
                </span>
              ) : isCreditOrder ? (
                <span className="inline-block px-2 py-0.5 rounded bg-rose-100 border border-rose-300 text-rose-800 text-[10px] font-bold">
                  {tr(language, 'ໃບແຈ້ງໜີ້ · ຄ້າງຊຳລະ / ຕິດໜີ້', 'CREDIT BILL · BALANCE DUE')}
                </span>
              ) : isPaidOrder ? (
                <span className="inline-block px-2 py-0.5 rounded bg-emerald-100 border border-emerald-300 text-[#14532D] text-[10px] font-bold">
                  {tr(language, 'ໃບຮັບເງິນ · ຊຳລະແລ້ວ ✓', 'OFFICIAL RECEIPT · PAID ✓')}
                </span>
              ) : (
                <span className="inline-block px-2 py-0.5 rounded bg-amber-100 border border-amber-400 text-[#92400E] text-[10px] font-bold">
                  {tr(
                    language,
                    'ໃບບິນຕົວຢ່າງ · ຍັງບໍ່ແມ່ນໃບຮັບເງິນ',
                    'PRE-CHECK BILL · NOT A RECEIPT'
                  )}
                </span>
              )}
            </div>
            <div className="text-[#6B756D] mt-1">
              {order.orderNumber} · {order.tableName || order.orderType.toUpperCase()}
              {order.guestCount && order.orderType === 'dine_in'
                ? ` · ${order.guestCount} ${tr(language, 'ຄົນ', 'g')}`
                : ''}
            </div>
            {(receiptCustomerName || receiptCustomerPhone) && (
              <div className="text-[#1A241E] font-semibold mt-1.5 space-y-0.5">
                {receiptCustomerName && (
                  <div>
                    {isReceiptMember ? '★ ' : ''}
                    {tr(language, 'ຊື່:', 'Name:')} {receiptCustomerName}
                    {isReceiptMember && (
                      <span className="text-[#14532D] font-bold">
                        {' '}
                        ({receiptMemberTier.toUpperCase()})
                      </span>
                    )}
                  </div>
                )}
                {receiptCustomerPhone && (
                  <div className="text-[#14532D] font-mono-num">
                    {tr(language, 'ໂທ:', 'Tel:')} {receiptCustomerPhone}
                  </div>
                )}
              </div>
            )}
            {order.deliveryAddress && (
              <div className="text-[11px] text-[#5C665E] mt-0.5">{order.deliveryAddress}</div>
            )}
          </div>

          <div className="space-y-1.5 border-b border-dashed border-[#D6CFC2] pb-3">
            {order.items.map((item) => (
              <div key={item.lineId} className="flex justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[#1A241E] font-medium">
                    {item.qty}× {language === 'lo' ? item.nameLo : item.name}
                  </div>
                  {item.note ? (
                    <div className="text-[11px] text-[#6B756D]">{item.note}</div>
                  ) : item.modifiers && item.modifiers.length > 0 ? (
                    <div className="text-[11px] text-[#6B756D]">
                      {item.modifiers.map((m) => m.optionName).join(', ')}
                    </div>
                  ) : null}
                </div>
                <div className="shrink-0 font-semibold">{formatMoney(item.lineTotal, order.currency)}</div>
              </div>
            ))}
          </div>

          <div className="space-y-1 text-[#4B554E]">
            <div className="flex justify-between">
              <span>{tr(language, 'ລວມຍ່ອຍ', 'Subtotal')}</span>
              <span>{formatMoney(order.subtotal, order.currency)}</span>
            </div>
            {(order.memberDiscountAmount || 0) > 0 && (
              <div className="flex justify-between text-[#14532D]">
                <span>{tr(language, 'ສ່ວນຫຼຸດສະມາຊິກ', 'Member Discount')}</span>
                <span>-{formatMoney(order.memberDiscountAmount || 0, order.currency)}</span>
              </div>
            )}
            {(order.pointsDiscountAmount || 0) > 0 && (
              <div className="flex justify-between text-[#B45309]">
                <span>
                  {tr(language, `ໃຊ້ຄະແນນ (${order.pointsRedeemed || 0})`, `Points (${order.pointsRedeemed || 0})`)}
                </span>
                <span>-{formatMoney(order.pointsDiscountAmount || 0, order.currency)}</span>
              </div>
            )}
            {(order.promoDiscountAmount || 0) > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span className="truncate pr-2">
                  {tr(language, 'ໂປຣໂມຊັ້ນ', 'Promo')}
                  {order.promoCode
                    ? ` (${order.promoCode})`
                    : order.promoName
                      ? `: ${order.promoName}`
                      : ''}
                </span>
                <span className="shrink-0">
                  -{formatMoney(order.promoDiscountAmount || 0, order.currency)}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span>
                {tr(
                  language,
                  `ຄ່າບໍລິການ (${settings?.serviceChargeRate || 0}%)`,
                  `Service (${settings?.serviceChargeRate || 0}%)`
                )}
              </span>
              <span>{formatMoney(order.serviceChargeAmount || 0, order.currency)}</span>
            </div>
            <div className="flex justify-between">
              <span>
                {tr(
                  language,
                  `ອາກອນ VAT (${settings?.taxRate || 0}%)`,
                  `VAT / Tax (${settings?.taxRate || 0}%)`
                )}
              </span>
              <span>{formatMoney(order.taxAmount || 0, order.currency)}</span>
            </div>
            {order.discountAmount > 0 && (
              <>
                <div className="flex justify-between font-semibold text-[#1A241E] pt-1 border-t border-dashed border-[#E5DFD3]">
                  <span>{tr(language, 'ຍອດຕ້ອງຊຳລະ', 'Total Due')}</span>
                  <span>{formatMoney(order.netTotal + order.discountAmount, order.currency)}</span>
                </div>
                <div className="flex justify-between text-[#B45309]">
                  <span>{tr(language, 'ສ່ວນຫຼຸດເພີ່ມ', 'Extra Discount')}</span>
                  <span>-{formatMoney(order.discountAmount, order.currency)}</span>
                </div>
              </>
            )}
            <div className="flex justify-between text-sm font-bold text-[#1A241E] pt-1.5 border-t border-[#E5DFD3]">
              <span>
                {order.discountAmount > 0
                  ? tr(language, 'ຍອດຈ່າຍຈິງ', 'Actual Payable')
                  : tr(language, 'ຍອດສຸດທິ', 'Total')}
              </span>
              <span>{formatMoney(order.netTotal, order.currency)}</span>
            </div>
            {(isCreditOrder || (order.paidAmount > 0 && order.dueAmount > 0)) && (
              <>
                <div className="flex justify-between text-xs text-[#14532D] pt-1">
                  <span>{tr(language, 'ຊຳລະແລ້ວ', 'Paid')}</span>
                  <span>{formatMoney(order.paidAmount, order.currency)}</span>
                </div>
                <div className="flex justify-between text-xs font-bold text-rose-700">
                  <span>{tr(language, 'ຍອດຄ້າງຊຳລະ (ໜີ້)', 'Balance Due')}</span>
                  <span>{formatMoney(order.dueAmount, order.currency)}</span>
                </div>
                {order.creditDueDate && (
                  <div className="flex justify-between text-[11px] text-rose-700">
                    <span>{tr(language, 'ກຳນົດຊຳລະ', 'Due Date')}</span>
                    <span>{order.creditDueDate}</span>
                  </div>
                )}
              </>
            )}
            {(order.pointsEarned || 0) > 0 && (
              <div className="flex justify-between text-xs text-[#14532D] pt-1 font-semibold">
                <span>{tr(language, 'ຄະແນນທີ່ໄດ້ຮັບ', 'Points Earned')}</span>
                <span>+{order.pointsEarned} pts</span>
              </div>
            )}
          </div>

          {(order.note || order.creditNote || order.paidForTableNames || order.voidReason) && (
            <div className="text-[11px] text-[#5C665E] pt-2 border-t border-dashed border-[#D6CFC2] space-y-0.5">
              {order.paidForTableNames && (
                <div>
                  <span className="font-bold">{tr(language, 'ໂຕະຮ່ວມຈ່າຍ:', 'Includes tables:')}</span>{' '}
                  {order.paidForTableNames}
                </div>
              )}
              {order.note && (
                <div>
                  <span className="font-bold">{tr(language, 'ໝາຍເຫດ:', 'Note:')}</span> {order.note}
                </div>
              )}
              {order.creditNote && (
                <div className="text-rose-700">
                  <span className="font-bold">{tr(language, 'ບັນທຶກໜີ້:', 'Credit note:')}</span>{' '}
                  {order.creditNote}
                </div>
              )}
              {isVoidOrder && order.voidReason && (
                <div className="text-red-700">
                  <span className="font-bold">{tr(language, 'ເຫດຜົນ VOID:', 'VOID reason:')}</span>{' '}
                  {order.voidReason}
                </div>
              )}
            </div>
          )}

          <div className="text-center text-[11px] text-[#6B756D] pt-2 border-t border-dashed border-[#D6CFC2] space-y-1">
            {!isPaidOrder && !isVoidOrder && !isCreditOrder && (
              <div className="text-[10px] font-bold text-[#92400E]">
                {tr(
                  language,
                  '*** ກະລຸນາກວດສອບລາຍການກ່ອນຊຳລະເງິນ (ຍັງບໍ່ທັນຊຳລະ) ***',
                  '*** Please review items before payment (UNPAID) ***'
                )}
              </div>
            )}
            {isCreditOrder && (
              <div className="text-[10px] font-bold text-rose-700">
                {tr(
                  language,
                  '*** ໃບແຈ້ງໜີ້ຄ້າງຊຳລະ — ກະລຸນາເກັບໄວ້ເປັນຫຼັກຖານ ***',
                  '*** OUTSTANDING CREDIT INVOICE ***'
                )}
              </div>
            )}
            <div>{settings?.receiptFooter || 'Thank you for visiting Lody Coffee Shop!'}</div>
          </div>
        </div>
      )}

      {!order && onlineOrder && (
        <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-4 text-xs font-mono-num space-y-3">
          <div className="text-center border-b border-dashed border-[#D6CFC2] pb-3">
            <div className="font-bold text-sm text-[#1A241E]">{storeName}</div>
            <div className="text-[#14532D] font-bold mt-0.5">
              {onlineOrder.orderNumber} ·{' '}
              {onlineOrder.orderType === 'pickup'
                ? tr(language, 'ມາຮັບເອງ (ONLINE)', 'ONLINE PICKUP')
                : tr(language, 'ຈັດສົ່ງ (ONLINE)', 'ONLINE DELIVERY')}
            </div>
            <div className="text-[#1A241E] font-semibold mt-1">
              {onlineOrder.customerName} · {onlineOrder.customerPhone}
            </div>
            {onlineOrder.deliveryAddress && (
              <div className="text-[11px] text-[#5C665E] mt-0.5">{onlineOrder.deliveryAddress}</div>
            )}
          </div>

          <div className="space-y-1.5 border-b border-dashed border-[#D6CFC2] pb-3">
            {onlineOrder.items.map((item) => (
              <div key={item.lineId} className="flex justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[#1A241E] font-medium">
                    {item.qty}× {language === 'lo' ? item.nameLo : item.name}
                  </div>
                  {item.note && <div className="text-[11px] text-[#6B756D]">{item.note}</div>}
                </div>
                <div className="shrink-0 font-semibold">
                  {formatMoney(item.lineTotal, onlineOrder.currency || baseCurrency)}
                </div>
              </div>
            ))}
          </div>

          {onlineOrder.note && (
            <div className="text-[11px] text-[#B45309] border-b border-dashed border-[#D6CFC2] pb-2">
              {tr(language, 'ໝາຍເຫດ:', 'Note:')} {onlineOrder.note}
            </div>
          )}

          <div className="space-y-1">
            {(onlineOrder.promoDiscountAmount || 0) > 0 && (
              <>
                <div className="flex justify-between text-[11px] text-[#5C665E]">
                  <span>{tr(language, 'ລວມຍ່ອຍ', 'Subtotal')}</span>
                  <span>{formatMoney(onlineOrder.subtotal, onlineOrder.currency || baseCurrency)}</span>
                </div>
                <div className="flex justify-between text-[11px] text-emerald-700 font-semibold">
                  <span>
                    {tr(language, 'ໂປຣໂມຊັ້ນ', 'Promo')}
                    {onlineOrder.promoCode
                      ? ` (${onlineOrder.promoCode})`
                      : onlineOrder.promoName
                        ? `: ${onlineOrder.promoName}`
                        : ''}
                  </span>
                  <span>
                    -{formatMoney(onlineOrder.promoDiscountAmount || 0, onlineOrder.currency || baseCurrency)}
                  </span>
                </div>
              </>
            )}
            <div className="flex justify-between text-sm font-bold text-[#1A241E]">
              <span>{tr(language, 'ຍອດລວມ', 'Total')}</span>
              <span>{formatMoney(onlineOrder.netTotal, onlineOrder.currency || baseCurrency)}</span>
            </div>
            <div className="flex justify-between text-[11px] text-[#5C665E]">
              <span>{tr(language, 'ຊຳລະເງິນ', 'Payment')}</span>
              <span>
                {onlineOrder.paymentMethod.toUpperCase()} ·{' '}
                {onlineOrder.paymentStatus === 'verified'
                  ? tr(language, 'ຊຳລະແລ້ວ ✓', 'PAID ✓')
                  : tr(language, 'ຍັງບໍ່ຊຳລະ', 'UNPAID')}
              </span>
            </div>
            {onlineOrder.paymentReference && (
              <div className="text-[11px] text-[#5C665E]">Ref: {onlineOrder.paymentReference}</div>
            )}
          </div>

          <div className="text-center text-[11px] text-[#6B756D] pt-2 border-t border-dashed border-[#D6CFC2]">
            {settings?.receiptFooter || 'Thank you for visiting Lody Coffee Shop!'}
          </div>
        </div>
      )}

      {!order && !onlineOrder && reservation && (
        <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-4 text-xs font-mono-num space-y-3">
          <div className="text-center border-b border-dashed border-[#D6CFC2] pb-3">
            <div className="font-bold text-sm text-[#1A241E]">{storeName}</div>
            <div className="text-violet-700 font-bold mt-1">
              {tr(language, 'ໃບຈອງໂຕະ & ເມນູສັ່ງລ່ວງໜ້າ', 'TABLE BOOKING & PRE-ORDER SLIP')}
            </div>
            <div className="text-[#1A241E] font-bold text-sm mt-0.5">
              {reservation.reservationNumber}
            </div>
          </div>

          <div className="space-y-1.5 border-b border-dashed border-[#D6CFC2] pb-3 text-[#1A241E]">
            <div className="flex justify-between gap-2">
              <span className="text-[#6B756D]">{tr(language, 'ໂຕະ / ໂຊນ:', 'Table:')}</span>
              <span className="font-bold text-right">
                {reservation.tableCode} ({reservation.tableName} · {reservation.zone})
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#6B756D]">{tr(language, 'ວັນທີ / ເວລາ:', 'Date / Time:')}</span>
              <span className="font-bold text-[#B45309]">
                {reservation.date} · {reservation.time}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#6B756D]">{tr(language, 'ຈຳນວນແຂກ:', 'Guests:')}</span>
              <span className="font-bold">
                {reservation.guests} {tr(language, 'ຄົນ', 'guests')}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#6B756D]">{tr(language, 'ຊື່ຜູ້ຈອງ:', 'Guest:')}</span>
              <span className="font-bold">{reservation.guestName}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#6B756D]">{tr(language, 'ເບີໂທ:', 'Phone:')}</span>
              <span className="font-bold text-[#14532D]">{reservation.guestPhone}</span>
            </div>
            {reservation.note && (
              <div className="pt-1 text-[11px] text-[#5C665E]">
                {tr(language, 'ໝາຍເຫດ:', 'Note:')} {reservation.note}
              </div>
            )}
          </div>

          {reservation.preOrderItems && reservation.preOrderItems.length > 0 ? (
            <div className="space-y-1.5 border-b border-dashed border-[#D6CFC2] pb-3">
              <div className="font-bold text-[11px] uppercase text-[#14532D]">
                {tr(
                  language,
                  `ເມນູທີ່ສັ່ງຈອງລ່ວງໜ້າ (${reservation.preOrderItems.reduce((s, i) => s + i.qty, 0)})`,
                  `Pre-Ordered Items (${reservation.preOrderItems.reduce((s, i) => s + i.qty, 0)})`
                )}
              </div>
              {reservation.preOrderItems.map((item) => (
                <div key={item.lineId} className="flex justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[#1A241E] font-medium">
                      {item.qty}× {language === 'lo' ? item.nameLo : item.name}
                    </div>
                    {item.note && <div className="text-[11px] text-[#6B756D]">{item.note}</div>}
                  </div>
                  <div className="shrink-0 font-semibold">
                    {formatMoney(item.lineTotal, baseCurrency)}
                  </div>
                </div>
              ))}
              <div className="flex justify-between text-sm font-bold text-[#14532D] pt-1.5 border-t border-[#E5DFD3]">
                <span>{tr(language, 'ຍອດລວມເມນູຈອງ', 'Pre-Order Total')}</span>
                <span>
                  {formatMoney(
                    reservation.preOrderTotal ??
                      reservation.preOrderItems.reduce((s, i) => s + i.lineTotal, 0),
                    baseCurrency
                  )}
                </span>
              </div>
            </div>
          ) : (
            <div className="text-center text-[11px] text-[#6B756D] pb-2 border-b border-dashed border-[#D6CFC2]">
              {tr(language, '— ຈອງສະເພາະໂຕະ (ຍັງບໍ່ໄດ້ສັ່ງເມນູລ່ວງໜ້າ) —', '— Table only (no pre-order items) —')}
            </div>
          )}

          <div className="text-center text-[11px] text-[#6B756D]">
            {settings?.receiptFooter || 'Thank you for visiting Lody Coffee Shop!'}
          </div>
        </div>
      )}

      <div className="mt-4 flex justify-end gap-2 no-print">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-xl border border-[#E5DFD3] text-sm font-medium text-[#4B554E] cursor-pointer"
        >
          {tr(language, 'ປິດ', 'Close')}
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#114224] cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          {tr(language, 'ພິມໃບບິນ', 'Print Slip')}
        </button>
      </div>
    </DraggableModal>
  );
};
