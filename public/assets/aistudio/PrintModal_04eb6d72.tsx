import { Printer } from 'lucide-react';
import { labelExpenseCategory, labelOrderType, labelPayrollStatus, labelStation, labelTableName } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import { formatDateDMY, formatDateTime, formatMoney } from '../utils/cafeMath';
import { DraggableModal } from './DraggableModal';

export function PrintModal() {
  const { printModal, setPrintModal, settings, branches, lang } = useCafe();
  if (!printModal) return null;

  const branch =
    printModal.branch ||
    branches.find(
      (b) =>
        b.id ===
        (printModal.order?.branchId ||
          printModal.ticket?.branchId ||
          printModal.payroll?.branchId ||
          printModal.expense?.branchId),
    );
  const bizName = lang === 'lo' ? settings.businessNameLo || settings.businessName : settings.businessName;
  const branchName = lang === 'lo' ? branch?.nameLo || branch?.name : branch?.name || branch?.nameLo;

  return (
    <DraggableModal
      open={Boolean(printModal)}
      onClose={() => setPrintModal(null)}
      maxWidthClass="max-w-md"
      zIndexClass="z-[75]"
      title={printModal.title}
      headerActions={
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-semibold hover:bg-[#166534] cursor-pointer no-print"
        >
          <Printer className="w-3.5 h-3.5" />
          {lang === 'lo' ? 'ພິມອອກ' : 'Print'}
        </button>
      }
    >
      <div className="print-only-container font-mono-num text-xs text-black space-y-3">
        {/* Thermal Receipt */}
        {printModal.kind === 'receipt' && printModal.order && (
          <div className="max-w-[300px] mx-auto space-y-2.5">
            <div className="text-center border-b border-dashed border-neutral-400 pb-2">
              <div className="text-sm font-bold">{bizName}</div>
              <div className="text-[11px]">{branchName}</div>
              {branch?.phone && (
                <div className="text-[11px]">
                  {lang === 'lo' ? 'ໂທ:' : 'Tel:'} {branch.phone}
                </div>
              )}
            </div>

            <div className="flex justify-between text-[11px]">
              <span>#{printModal.order.orderNumber}</span>
              <span>{new Date(printModal.order.createdAtMs).toLocaleString()}</span>
            </div>
            <div className="flex justify-between text-[11px] border-b border-dashed border-neutral-400 pb-2">
              <span>
                {printModal.order.tableName
                  ? labelTableName(lang, printModal.order.tableName)
                  : labelOrderType(lang, printModal.order.orderType)}
              </span>
              <span>{printModal.order.currency}</span>
            </div>

            {printModal.order.paidByTableName && (
              <div className="text-[11px] font-bold text-center border border-dashed border-neutral-500 rounded px-2 py-1">
                {lang === 'lo'
                  ? `🎁 ກິນຟຣີ · ຈ່າຍໂດຍ: ${labelTableName(lang, printModal.order.paidByTableName)}`
                  : `🎁 Sponsored · Paid by: ${labelTableName(lang, printModal.order.paidByTableName)}`}
              </div>
            )}

            <div className="space-y-1.5 border-b border-dashed border-neutral-400 pb-2">
              {printModal.order.items
                .filter((i) => !i.voided)
                .map((item) => (
                  <div key={item.lineId}>
                    <div className="flex justify-between">
                      <span>
                        {item.qty}x {lang === 'lo' ? item.nameLo : item.name}
                        {item.isAddOn ? ` (${lang === 'lo' ? 'ສັ່ງເພີ່ມ' : 'Add-on'})` : ''}
                      </span>
                      <span>
                        {formatMoney(item.qty * (item.unitPrice + item.modifierDelta), printModal.order!.currency)}
                      </span>
                    </div>
                    {item.modifiers.length > 0 && (
                      <div className="text-[10px] text-neutral-600 pl-3">
                        + {item.modifiers.map((m) => m.optionName).join(', ')}
                      </div>
                    )}
                    {item.giftedToTableNames && item.giftedToTableNames.length > 0 && (
                      <div className="text-[10px] font-semibold pl-3">
                        🎁 {lang === 'lo' ? 'ມອບໃຫ້:' : 'Gift to:'} {item.giftedToTableNames.join(', ')}
                      </div>
                    )}
                    {item.note && <div className="text-[10px] text-neutral-600 pl-3">* {item.note}</div>}
                  </div>
                ))}
            </div>

            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between">
                <span>{lang === 'lo' ? 'ລວມຍ່ອຍ' : 'Subtotal'}</span>
                <span>{formatMoney(printModal.order.subtotal, printModal.order.currency)}</span>
              </div>
              {printModal.order.discountAmount > 0 && (
                <div className="flex justify-between">
                  <span>{lang === 'lo' ? 'ສ່ວນຫຼຸດ' : 'Discount'}</span>
                  <span>-{formatMoney(printModal.order.discountAmount, printModal.order.currency)}</span>
                </div>
              )}
              {printModal.order.serviceChargeAmount > 0 && (
                <div className="flex justify-between">
                  <span>{lang === 'lo' ? 'ຄ່າບໍລິການ' : 'Service Charge'}</span>
                  <span>{formatMoney(printModal.order.serviceChargeAmount, printModal.order.currency)}</span>
                </div>
              )}
              {printModal.order.taxAmount > 0 && (
                <div className="flex justify-between">
                  <span>{lang === 'lo' ? 'ອາກອນ VAT' : 'VAT / Tax'}</span>
                  <span>{formatMoney(printModal.order.taxAmount, printModal.order.currency)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold border-t border-neutral-400 pt-1">
                <span>{lang === 'lo' ? 'ຍອດສຸດທິ' : 'Net Total'}</span>
                <span>{formatMoney(printModal.order.netTotal, printModal.order.currency)}</span>
              </div>
              <div className="flex justify-between">
                <span>{lang === 'lo' ? 'ຮັບເງິນແລ້ວ' : 'Paid'}</span>
                <span>{formatMoney(printModal.order.paidAmount, printModal.order.currency)}</span>
              </div>
              {printModal.order.dueAmount > 0 && (
                <div className="flex justify-between font-bold">
                  <span>{lang === 'lo' ? 'ຍອດຄ້າງ' : 'Balance Due'}</span>
                  <span>{formatMoney(printModal.order.dueAmount, printModal.order.currency)}</span>
                </div>
              )}
            </div>

            <div className="text-center border-t border-dashed border-neutral-400 pt-2 text-[10px]">
              {settings.receiptFooter}
            </div>
          </div>
        )}

        {/* Kitchen / Bar Ticket */}
        {printModal.kind === 'kitchen_ticket' && printModal.ticket && (
          <div className="max-w-[300px] mx-auto space-y-2.5">
            <div className="text-center border-b-2 border-black pb-2">
              <div className="text-base font-bold uppercase">
                {lang === 'lo'
                  ? `ໃບອໍເດີ · ${labelStation(lang, printModal.ticket.station)}`
                  : `${labelStation(lang, printModal.ticket.station)} TICKET`}
                {printModal.ticket.items.some((i) => i.isAddOn)
                  ? ` · ${lang === 'lo' ? 'ສັ່ງເພີ່ມ' : 'ADD-ON'}`
                  : ''}
              </div>
              <div className="text-xs">
                {printModal.ticket.ticketNumber} · {printModal.ticket.orderNumber}
              </div>
            </div>
            <div className="flex justify-between font-bold text-sm border-b border-dashed border-neutral-400 pb-2">
              <span>{labelTableName(lang, printModal.ticket.tableName)}</span>
              <span>{new Date(printModal.ticket.createdAtMs).toLocaleTimeString()}</span>
            </div>
            <div className="space-y-2">
              {printModal.ticket.items.map((it, idx) => (
                <div key={idx} className="border-b border-neutral-200 pb-1.5">
                  <div className="text-sm font-bold">
                    {it.qty}x {lang === 'lo' ? it.nameLo || it.name : it.name}
                    {it.isAddOn ? ` [${lang === 'lo' ? 'ສັ່ງເພີ່ມ' : 'ADD-ON'}]` : ''}
                  </div>
                  {it.modifiersText && <div className="text-xs pl-3">+ {it.modifiersText}</div>}
                  {it.note && (
                    <div className="text-xs pl-3 font-semibold">
                      {lang === 'lo' ? 'ໝາຍເຫດ:' : 'NOTE:'} {it.note}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Payslip */}
        {printModal.kind === 'payslip' && printModal.payroll && (
          <div className="space-y-3 p-2">
            <div className="text-center border-b border-neutral-400 pb-2">
              <div className="text-sm font-bold">
                {bizName} — {lang === 'lo' ? 'ໃບເບີກເງິນເດືອນ' : 'PAYSLIP'}
              </div>
              <div className="text-xs">
                {branchName} · {lang === 'lo' ? 'ງວດເດືອນ:' : 'Period:'} {printModal.payroll.period}
                {printModal.payroll.paidDate ? ` · ${lang === 'lo' ? 'ວັນທີຈ່າຍ:' : 'Date:'} ${formatDateDMY(printModal.payroll.paidDate)}` : ''}
              </div>
            </div>
            <div className="flex justify-between text-xs">
              <span>
                {lang === 'lo' ? 'ພະນັກງານ:' : 'Employee:'} {printModal.payroll.employeeName}
              </span>
              <span>
                {lang === 'lo' ? 'ສະຖານະ:' : 'Status:'} {labelPayrollStatus(lang, printModal.payroll.status)}
              </span>
            </div>
            <div className="space-y-1 border-t border-b border-neutral-300 py-2">
              <div className="flex justify-between">
                <span>{lang === 'lo' ? 'ເງິນເດືອນພື້ນຖານ' : 'Base Salary'}</span>
                <span>{formatMoney(printModal.payroll.baseSalary, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between">
                <span>
                  {lang === 'lo' ? 'ຄ່າລ່ວງເວລາ (OT)' : 'OT Pay'}
                  {printModal.payroll.otHours ? ` (${printModal.payroll.otHours} ${lang === 'lo' ? 'ຊມ' : 'hrs'})` : ''}
                </span>
                <span>+{formatMoney(printModal.payroll.otPay, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between">
                <span>{lang === 'lo' ? 'ໂບນັດ' : 'Bonus'}</span>
                <span>+{formatMoney(printModal.payroll.bonus, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between">
                <span>{lang === 'lo' ? 'ຫັກເງິນລ່ວງໜ້າ' : 'Advance Deducted'}</span>
                <span>-{formatMoney(printModal.payroll.advanceDeducted, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between">
                <span>{lang === 'lo' ? 'ຫັກອື່ນໆ' : 'Other Deductions'}</span>
                <span>-{formatMoney(printModal.payroll.otherDeductions, settings.baseCurrency)}</span>
              </div>
            </div>
            <div className="flex justify-between text-sm font-bold">
              <span>{lang === 'lo' ? 'ຮັບສຸດທິ' : 'Net Pay'}</span>
              <span>{formatMoney(printModal.payroll.netPay, settings.baseCurrency)}</span>
            </div>
          </div>
        )}

        {/* Expense Voucher / Receipt */}
        {printModal.kind === 'expense_receipt' && printModal.expense && (
          <div className="max-w-[320px] mx-auto space-y-2.5 p-1">
            <div className="text-center border-b border-dashed border-neutral-400 pb-2">
              <div className="text-sm font-bold">{bizName}</div>
              <div className="text-[11px] font-bold uppercase tracking-wide mt-0.5">
                {lang === 'lo' ? 'ໃບບິນບັນທຶກລາຍຈ່າຍ' : 'EXPENSE VOUCHER'}
              </div>
              {branchName && <div className="text-[11px]">{branchName}</div>}
              {branch?.phone && (
                <div className="text-[11px]">
                  {lang === 'lo' ? 'ໂທ:' : 'Tel:'} {branch.phone}
                </div>
              )}
            </div>

            <div className="space-y-1 text-[11px] border-b border-dashed border-neutral-400 pb-2">
              <div className="flex justify-between">
                <span>{lang === 'lo' ? 'ລະຫັດບິນ:' : 'Voucher ID:'}</span>
                <span className="font-bold">{printModal.expense.id}</span>
              </div>
              <div className="flex justify-between">
                <span>{lang === 'lo' ? 'ວັນທີຈ່າຍຈິງ:' : 'Paid Date:'}</span>
                <span>
                  {printModal.expense.paidDate
                    ? formatDateDMY(printModal.expense.paidDate)
                    : formatDateTime(printModal.expense.createdAtMs, lang)}
                </span>
              </div>
              {printModal.expense.expenseMonth && (
                <div className="flex justify-between">
                  <span>{lang === 'lo' ? 'ຈ່າຍຂອງເດືອນ:' : 'Billing Month:'}</span>
                  <span className="font-bold">{printModal.expense.expenseMonth}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>{lang === 'lo' ? 'ໝວດໝູ່:' : 'Category:'}</span>
                <span className="font-bold">{labelExpenseCategory(lang, printModal.expense.category)}</span>
              </div>
              {printModal.accountName && (
                <div className="flex justify-between">
                  <span>{lang === 'lo' ? 'ຈ່າຍຈາກບັນຊີ:' : 'Paid Account:'}</span>
                  <span>{printModal.accountName}</span>
                </div>
              )}
            </div>

            <div className="space-y-1 border-b border-dashed border-neutral-400 pb-2">
              <div className="text-[11px] text-neutral-600">
                {lang === 'lo' ? 'ລາຍລະອຽດລາຍຈ່າຍ:' : 'Description:'}
              </div>
              <div className="text-xs font-bold">{printModal.expense.description}</div>
            </div>

            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between">
                <span>{lang === 'lo' ? 'ຈຳນວນເງິນທີ່ຈ່າຍ:' : 'Paid Amount:'}</span>
                <span className="font-bold">
                  {formatMoney(printModal.expense.amount, printModal.expense.currency)}
                </span>
              </div>
              <div className="flex justify-between text-sm font-bold border-t border-neutral-400 pt-1">
                <span>{lang === 'lo' ? 'ມູນຄ່າລວມ (' + settings.baseCurrency + ')' : 'Total (' + settings.baseCurrency + ')'}</span>
                <span>{formatMoney(printModal.expense.baseAmount, settings.baseCurrency)}</span>
              </div>
            </div>

            <div className="pt-4 grid grid-cols-2 gap-4 text-center text-[10px] text-neutral-600">
              <div className="border-t border-neutral-400 pt-1">
                {lang === 'lo' ? 'ຜູ້ບັນທຶກ / ຜູ້ຈ່າຍ' : 'Prepared By'}
              </div>
              <div className="border-t border-neutral-400 pt-1">
                {lang === 'lo' ? 'ຜູ້ອະນຸມັດ' : 'Approved By'}
              </div>
            </div>
          </div>
        )}
      </div>
    </DraggableModal>
  );
}
