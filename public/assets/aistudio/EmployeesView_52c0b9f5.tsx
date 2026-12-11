import { useMemo, useState } from 'react';
import { Banknote, CalendarCheck, Clock, History, Pencil, Plus, Printer, RefreshCw, Users, Wallet } from 'lucide-react';
import { labelAttendanceStatus, labelEmployeePosition, labelPayrollStatus } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type { Attendance, Employee, Payroll } from '../types/cafe';
import { computePayrollNet, formatDateDMY, formatMoney, makeId, toLocalYMD } from '../utils/cafeMath';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';

export function EmployeesView() {
  const {
    lang,
    can,
    selectedBranchId,
    effectiveBranchId,
    branches,
    employees,
    attendance,
    payroll,
    expenses,
    accounts,
    settings,
    saveEmployee,
    recordAttendance,
    giveEmployeeAdvance,
    saveAndPayPayroll,
    updatePayroll,
    setPrintModal,
  } = useCafe();

  const canCreate = can('employees', 'create') || can('employees', 'edit');
  const canApprove = can('employees', 'approve');
  const [tab, setTab] = useState<'directory' | 'attendance' | 'payroll'>('directory');

  const branchFilter = (bId: string) => selectedBranchId === 'all' || bId === selectedBranchId;
  const activeBranchId = selectedBranchId === 'all' ? effectiveBranchId : selectedBranchId;

  const visibleEmployees = useMemo(() => employees.filter((e) => branchFilter(e.branchId)), [employees, selectedBranchId]);
  const visibleAttendance = useMemo(
    () => attendance.filter((a) => branchFilter(a.branchId)).sort((a, b) => b.date.localeCompare(a.date)),
    [attendance, selectedBranchId],
  );
  const visiblePayroll = useMemo(
    () => payroll.filter((p) => branchFilter(p.branchId)).sort((a, b) => b.createdAtMs - a.createdAtMs),
    [payroll, selectedBranchId],
  );

  // Auto-calculate OT hours and OT pay (26 days x 8h x 1.5x OT multiplier) for an employee in a YYYY-MM period
  const computeAutoOtForPeriod = (emp: Employee | undefined, period: string) => {
    if (!emp || !period) return { otHours: 0, otPay: 0, logCount: 0 };
    const matched = attendance.filter((a) => a.employeeId === emp.id && a.date.startsWith(period));
    const otHours = Math.round(matched.reduce((s, a) => s + (Number(a.otHours) || 0), 0) * 100) / 100;
    const hourlyRate = emp.baseSalary > 0 ? emp.baseSalary / (26 * 8) : 0;
    const otPay = Math.round(hourlyRate * 1.5 * otHours);
    return { otHours, otPay, logCount: matched.length };
  };

  // Helper to list individual salary advance payouts for a given employee
  const getAdvancesForEmployee = (empId: string) =>
    expenses
      .filter((e) => e.category === 'payroll' && e.referenceId === empId && e.description.startsWith('Salary Advance:'))
      .sort((a, b) => (b.paidDate || '').localeCompare(a.paidDate || '') || b.createdAtMs - a.createdAtMs);

  // Modals
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);

  const [attModal, setAttModal] = useState(false);
  const [editingAttId, setEditingAttId] = useState<string | null>(null);
  const [attEmpId, setAttEmpId] = useState('');
  const [attDate, setAttDate] = useState(() => toLocalYMD());
  const [attStatus, setAttStatus] = useState<Attendance['status']>('present');
  const [attClockIn, setAttClockIn] = useState('07:30');
  const [attClockOut, setAttClockOut] = useState('17:00');
  const [attOt, setAttOt] = useState(0);

  const [advEmp, setAdvEmp] = useState<Employee | null>(null);
  const [advAmount, setAdvAmount] = useState(300000);
  const [advAccountId, setAdvAccountId] = useState('');
  const [advPaidDate, setAdvPaidDate] = useState(() => toLocalYMD());
  const [advMonth, setAdvMonth] = useState(() => toLocalYMD().slice(0, 7));
  const [advNote, setAdvNote] = useState('');

  // Attendance / OT Tab Date & Month Filter
  const [attFilterMode, setAttFilterMode] = useState<'all' | 'day' | 'month'>('all');
  const [attFilterDate, setAttFilterDate] = useState(() => toLocalYMD());
  const [attFilterMonth, setAttFilterMonth] = useState(() => toLocalYMD().slice(0, 7));

  // History Modals
  const [advHistoryEmp, setAdvHistoryEmp] = useState<Employee | null>(null);
  const [otHistoryEmp, setOtHistoryEmp] = useState<Employee | null>(null);
  const [otHistoryMonth, setOtHistoryMonth] = useState<string>('all');

  // Payroll Modal (Create + Edit)
  const [payModal, setPayModal] = useState(false);
  const [editingPayroll, setEditingPayroll] = useState<Payroll | null>(null);
  const [payEmpId, setPayEmpId] = useState('');
  const [payPeriod, setPayPeriod] = useState(() => toLocalYMD().slice(0, 7));
  const [payDate, setPayDate] = useState(() => toLocalYMD());
  const [payOtHours, setPayOtHours] = useState(0);
  const [payOt, setPayOt] = useState(0);
  const [payBonus, setPayBonus] = useState(0);
  const [payAdvDeduct, setPayAdvDeduct] = useState(0);
  const [payOtherDeduct, setPayOtherDeduct] = useState(0);
  const [payAccountId, setPayAccountId] = useState('');

  const selectedPayEmp =
    visibleEmployees.find((e) => e.id === payEmpId) ||
    employees.find((e) => e.id === payEmpId) ||
    visibleEmployees[0];

  const autoOtSummary = useMemo(
    () => computeAutoOtForPeriod(selectedPayEmp, payPeriod),
    [attendance, payPeriod, selectedPayEmp],
  );

  const baseForPay = editingPayroll ? editingPayroll.baseSalary : selectedPayEmp?.baseSalary || 0;
  const computedNetPay = selectedPayEmp
    ? computePayrollNet({
        baseSalary: baseForPay,
        otPay: payOt,
        bonus: payBonus,
        advanceDeducted: payAdvDeduct,
        otherDeductions: payOtherDeduct,
      })
    : 0;

  const openNewAttendanceModal = () => {
    setEditingAttId(null);
    setAttEmpId(visibleEmployees[0]?.id || '');
    setAttDate(toLocalYMD());
    setAttStatus('present');
    setAttClockIn('07:30');
    setAttClockOut('17:00');
    setAttOt(0);
    setAttModal(true);
  };

  const openEditAttendanceModal = (a: Attendance) => {
    setEditingAttId(a.id);
    setAttEmpId(a.employeeId);
    setAttDate(a.date);
    setAttStatus(a.status);
    setAttClockIn(a.clockIn || '');
    setAttClockOut(a.clockOut || '');
    setAttOt(Number(a.otHours) || 0);
    setAttModal(true);
  };

  const openNewPayrollModal = () => {
    const first = visibleEmployees[0];
    const currentMonth = toLocalYMD().slice(0, 7);
    const autoOt = computeAutoOtForPeriod(first, currentMonth);
    setEditingPayroll(null);
    setPayEmpId(first?.id || '');
    setPayPeriod(currentMonth);
    setPayDate(toLocalYMD());
    setPayOtHours(autoOt.otHours);
    setPayOt(autoOt.otPay);
    setPayBonus(0);
    setPayAdvDeduct(first?.advanceBalance || 0);
    setPayOtherDeduct(0);
    setPayAccountId(accounts.find((a) => a.branchId === (first?.branchId || activeBranchId))?.id || accounts[0]?.id || '');
    setPayModal(true);
  };

  const openEditPayrollModal = (p: Payroll) => {
    const emp = employees.find((e) => e.id === p.employeeId);
    const inferredAutoOt = computeAutoOtForPeriod(emp, p.period);
    setEditingPayroll(p);
    setPayEmpId(p.employeeId);
    setPayPeriod(p.period);
    setPayDate(p.paidDate || toLocalYMD(p.createdAtMs));
    setPayOtHours(p.otHours ?? inferredAutoOt.otHours);
    setPayOt(p.otPay);
    setPayBonus(p.bonus);
    setPayAdvDeduct(p.advanceDeducted);
    setPayOtherDeduct(p.otherDeductions);
    setPayAccountId(p.paidAccountId || accounts.find((a) => a.branchId === p.branchId)?.id || accounts[0]?.id || '');
    setPayModal(true);
  };

  const advHistoryList = useMemo(
    () => (advHistoryEmp ? getAdvancesForEmployee(advHistoryEmp.id) : []),
    [advHistoryEmp, expenses],
  );

  const otHistoryEntries = useMemo(() => {
    if (!otHistoryEmp) return [];
    return attendance
      .filter((a) => a.employeeId === otHistoryEmp.id)
      .filter((a) => otHistoryMonth === 'all' || a.date.startsWith(otHistoryMonth))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [attendance, otHistoryEmp, otHistoryMonth]);

  const otHistoryTotalHours = useMemo(
    () => Math.round(otHistoryEntries.reduce((s, a) => s + (Number(a.otHours) || 0), 0) * 100) / 100,
    [otHistoryEntries],
  );

  const otHistoryEstPay = useMemo(() => {
    if (!otHistoryEmp || otHistoryTotalHours <= 0) return 0;
    return Math.round((otHistoryEmp.baseSalary / (26 * 8)) * 1.5 * otHistoryTotalHours);
  }, [otHistoryEmp, otHistoryTotalHours]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-white border border-[#E5DFD3] rounded-xl p-1">
            <button
              type="button"
              onClick={() => setTab('directory')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === 'directory' ? 'bg-[#14532D] text-white' : 'text-[#526056]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              {lang === 'lo' ? `ພະນັກງານ (${visibleEmployees.length})` : `Employees (${visibleEmployees.length})`}
            </button>
            <button
              type="button"
              onClick={() => setTab('attendance')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === 'attendance' ? 'bg-[#14532D] text-white' : 'text-[#526056]'
              }`}
            >
              <CalendarCheck className="w-3.5 h-3.5" />
              {lang === 'lo' ? 'ເວລາເຂົ້າວຽກ / OT' : 'Attendance & OT'}
            </button>
            <button
              type="button"
              onClick={() => setTab('payroll')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === 'payroll' ? 'bg-[#14532D] text-white' : 'text-[#526056]'
              }`}
            >
              <Banknote className="w-3.5 h-3.5" />
              {lang === 'lo' ? 'ເງິນເດືອນ & ໃບເບີກເງິນ' : 'Payroll & Payslips'}
            </button>
          </div>

          {tab === 'attendance' && (
            <div className="flex flex-wrap items-center gap-1.5 bg-white border border-[#E5DFD3] rounded-xl p-1 text-xs">
              <button
                type="button"
                onClick={() => setAttFilterMode('all')}
                className={`px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer ${
                  attFilterMode === 'all' ? 'bg-[#14532D] text-white' : 'text-[#526056] hover:bg-[#FAF7F2]'
                }`}
              >
                {lang === 'lo' ? 'ທັງໝົດ' : 'All'}
              </button>
              <div className="flex items-center gap-1 px-1.5">
                <span className="text-[11px] font-semibold text-[#526056]">{lang === 'lo' ? 'ວັນທີ:' : 'Date:'}</span>
                <input
                  type="date"
                  value={attFilterDate}
                  onChange={(e) => {
                    setAttFilterDate(e.target.value || toLocalYMD());
                    setAttFilterMode('day');
                  }}
                  className={`h-7 px-2 rounded-lg border text-xs font-mono-num cursor-pointer ${
                    attFilterMode === 'day'
                      ? 'border-[#14532D] bg-emerald-50 font-bold text-[#14532D]'
                      : 'border-[#E5DFD3] bg-[#FAF7F2] text-[#1A241E]'
                  }`}
                />
              </div>
              <div className="flex items-center gap-1 px-1.5">
                <span className="text-[11px] font-semibold text-[#526056]">{lang === 'lo' ? 'ເດືອນ:' : 'Month:'}</span>
                <input
                  type="month"
                  value={attFilterMonth}
                  onChange={(e) => {
                    setAttFilterMonth(e.target.value || toLocalYMD().slice(0, 7));
                    setAttFilterMode('month');
                  }}
                  className={`h-7 px-2 rounded-lg border text-xs font-mono-num cursor-pointer ${
                    attFilterMode === 'month'
                      ? 'border-[#14532D] bg-emerald-50 font-bold text-[#14532D]'
                      : 'border-[#E5DFD3] bg-[#FAF7F2] text-[#1A241E]'
                  }`}
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex gap-2">
          {canCreate && tab === 'directory' && (
            <button
              type="button"
              onClick={() =>
                setEditingEmp({
                  id: makeId('emp'),
                  branchId: activeBranchId,
                  name: '',
                  position: 'Barista',
                  phone: '',
                  baseSalary: 3500000,
                  advanceBalance: 0,
                  isActive: true,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {lang === 'lo' ? 'ເພີ່ມພະນັກງານ' : 'Add Employee'}
            </button>
          )}
          {canCreate && tab === 'attendance' && (
            <button
              type="button"
              onClick={openNewAttendanceModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {lang === 'lo' ? 'ບັນທຶກການມາວຽກ' : 'Log Attendance'}
            </button>
          )}
          {(canCreate || canApprove) && tab === 'payroll' && (
            <button
              type="button"
              onClick={openNewPayrollModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {lang === 'lo' ? 'ຄິດໄລ່ & ຈ່າຍເງິນເດືອນ' : 'Run Payroll'}
            </button>
          )}
        </div>
      </div>

      {/* Directory Tab */}
      {tab === 'directory' && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ຊື່ພະນັກງານ' : 'Employee'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ຕຳແໜ່ງ / ສາຂາ' : 'Position / Branch'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ເງິນເດືອນພື້ນຖານ' : 'Base Salary'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຍອດເງິນລ່ວງໜ້າຄ້າງຫັກ' : 'Advance Balance'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຈັດການ & ປະຫວັດ' : 'Actions & History'}</th>
              </tr>
            </thead>
            <tbody>
              {visibleEmployees.map((emp) => {
                const branch = branches.find((b) => b.id === emp.branchId);
                const advCount = getAdvancesForEmployee(emp.id).length;
                const empTotalOt = Math.round(
                  attendance
                    .filter((a) => a.employeeId === emp.id)
                    .reduce((s, a) => s + (Number(a.otHours) || 0), 0) * 100,
                ) / 100;
                return (
                  <tr key={emp.id} className="border-b border-[#E5DFD3] last:border-0 hover:bg-[#FAF7F2]/60">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#1A241E]">{emp.name}</div>
                      <div className="text-xs text-[#526056] font-mono-num">{emp.phone || '—'}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium">{labelEmployeePosition(lang, emp.position)}</div>
                      <div className="text-[#526056]">{branch ? (lang === 'lo' ? branch.nameLo : branch.name) : emp.branchId}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-semibold">
                      {formatMoney(emp.baseSalary, settings.baseCurrency)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-semibold text-amber-700">
                      {formatMoney(emp.advanceBalance || 0, settings.baseCurrency)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        {canCreate && (
                          <button
                            type="button"
                            onClick={() => {
                              const today = toLocalYMD();
                              setAdvEmp(emp);
                              setAdvAmount(300000);
                              setAdvPaidDate(today);
                              setAdvMonth(today.slice(0, 7));
                              setAdvAccountId(accounts.find((a) => a.branchId === emp.branchId)?.id || accounts[0]?.id || '');
                              setAdvNote('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                          >
                            <Wallet className="w-3.5 h-3.5 text-[#14532D]" />
                            {lang === 'lo' ? 'ເບີກລ່ວງໜ້າ' : 'Advance'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setAdvHistoryEmp(emp)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50/70 text-amber-950 text-xs font-semibold hover:bg-amber-100 cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5 text-amber-700" />
                          <span>{lang === 'lo' ? 'ປະຫວັດການຈ່າຍ' : 'Advance History'}</span>
                          {advCount > 0 && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-600 text-white font-mono-num text-[10px]">
                              {advCount}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOtHistoryEmp(emp);
                            setOtHistoryMonth('all');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-sky-200 bg-sky-50/70 text-sky-950 text-xs font-semibold hover:bg-sky-100 cursor-pointer"
                        >
                          <Clock className="w-3.5 h-3.5 text-sky-700" />
                          <span>{lang === 'lo' ? 'ປະຫວັດໂອທີ' : 'OT History'}</span>
                          {empTotalOt > 0 && (
                            <span className="px-1.5 py-0.2 rounded bg-sky-700 text-white font-mono-num text-[10px]">
                              {empTotalOt}h
                            </span>
                          )}
                        </button>
                        {canCreate && (
                          <button
                            type="button"
                            onClick={() => setEditingEmp(emp)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            {lang === 'lo' ? 'ແກ້ໄຂ' : 'Edit'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Attendance Tab: 1 grouped row per employee summing OT hours for selected date/month/all */}
      {tab === 'attendance' && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-x-auto">
          <div className="px-4 py-2.5 bg-[#FAF7F2] border-b border-[#E5DFD3] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#526056]">
              {attFilterMode === 'day'
                ? lang === 'lo'
                  ? `ສະຫຼຸບການມາວຽກ & OT ລາຍຄົນ · ວັນທີ ${formatDateDMY(attFilterDate)}`
                  : `Per-Employee Summary · Date ${formatDateDMY(attFilterDate)}`
                : attFilterMode === 'month'
                  ? lang === 'lo'
                    ? `ສະຫຼຸບການມາວຽກ & OT ລາຍຄົນ · ເດືອນ ${attFilterMonth}`
                    : `Per-Employee Summary · Month ${attFilterMonth}`
                  : lang === 'lo'
                    ? 'ສະຫຼຸບການມາວຽກ & ຊົ່ວໂມງ OT ລວມລາຍຄົນ (ທັງໝົດ)'
                    : 'Per-Employee Attendance & Summed OT Summary (All Time)'}
            </span>
            <span className="font-mono-num text-[#14532D] font-bold">
              {lang === 'lo' ? `ພະນັກງານ ${visibleEmployees.length} ຄົນ` : `${visibleEmployees.length} Employees`}
            </span>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ພະນັກງານ' : 'Employee'}</th>
                <th className="text-center px-4 py-3 font-semibold">{lang === 'lo' ? 'ບັນທຶກ (ມື້)' : 'Days'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ລ່າສຸດ (ວັນທີ · ເຂົ້າ-ອອກ)' : 'Latest Log'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຊົ່ວໂມງ OT ລວມ' : 'Total OT (hrs)'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຄ່າ OT ປະມານ' : 'Est. OT Pay'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຈັດການ' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {visibleEmployees.map((emp) => {
                const branch = branches.find((b) => b.id === emp.branchId);
                const matchedLogs = visibleAttendance.filter((a) => {
                  if (a.employeeId !== emp.id) return false;
                  if (attFilterMode === 'day') return a.date === attFilterDate;
                  if (attFilterMode === 'month') return a.date.startsWith(attFilterMonth);
                  return true;
                });
                const latest = matchedLogs[0];
                const totalOt = Math.round(matchedLogs.reduce((s, a) => s + (Number(a.otHours) || 0), 0) * 100) / 100;
                const estOtPay =
                  emp.baseSalary > 0 && totalOt > 0
                    ? Math.round((emp.baseSalary / (26 * 8)) * 1.5 * totalOt)
                    : 0;

                return (
                  <tr key={emp.id} className="border-b border-[#E5DFD3] last:border-0 text-xs hover:bg-[#FAF7F2]/60">
                    <td className="px-4 py-3">
                      <div className="font-bold text-[#1A241E] text-sm">{emp.name}</div>
                      <div className="text-[11px] text-[#526056]">
                        {labelEmployeePosition(lang, emp.position)} ·{' '}
                        {branch ? (lang === 'lo' ? branch.nameLo : branch.name) : emp.branchId}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center font-mono-num font-bold text-[#1A241E]">
                      {matchedLogs.length}
                    </td>
                    <td className="px-4 py-3">
                      {latest ? (
                        <div className="space-y-0.5">
                          <div className="font-mono-num text-[#1A241E] font-semibold">
                            {formatDateDMY(latest.date)} · {latest.clockIn || '—'} → {latest.clockOut || '—'}
                          </div>
                          <div className="text-[11px] text-[#526056] font-semibold">
                            {labelAttendanceStatus(lang, latest.status)}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[#526056]">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-bold text-sm text-[#14532D]">
                      {totalOt} {lang === 'lo' ? 'ຊມ' : 'h'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-semibold text-sky-900">
                      {formatMoney(estOtPay, settings.baseCurrency)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setOtHistoryEmp(emp);
                            setOtHistoryMonth(
                              attFilterMode === 'month'
                                ? attFilterMonth
                                : attFilterMode === 'day'
                                  ? attFilterDate.slice(0, 7)
                                  : 'all',
                            );
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-sky-200 bg-sky-50/70 text-sky-950 font-semibold hover:bg-sky-100 cursor-pointer"
                        >
                          <Clock className="w-3.5 h-3.5 text-sky-700" />
                          <span>{lang === 'lo' ? 'ປະຫວັດໂອທີ / ແກ້ໄຂ' : 'OT History'}</span>
                        </button>
                        {canCreate && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingAttId(null);
                              setAttEmpId(emp.id);
                              setAttDate(attFilterMode === 'day' ? attFilterDate : toLocalYMD());
                              setAttStatus('present');
                              setAttClockIn('07:30');
                              setAttClockOut('17:00');
                              setAttOt(0);
                              setAttModal(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#14532D] text-white font-semibold hover:bg-[#166534] cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{lang === 'lo' ? 'ບັນທຶກ' : 'Log'}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Payroll Tab */}
      {tab === 'payroll' && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ວັນທີຈ່າຍ' : 'Date'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ເດືອນ' : 'Period'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ພະນັກງານ' : 'Employee'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ພື້ນຖານ + OT + ໂບນັດ' : 'Gross'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຫັກລ່ວງໜ້າ / ອື່ນໆ' : 'Deductions'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຮັບສຸດທິ' : 'Net Pay'}</th>
                <th className="text-center px-4 py-3 font-semibold">{lang === 'lo' ? 'ສະຖານະ' : 'Status'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຈັດການ' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {visiblePayroll.map((p) => (
                <tr key={p.id} className="border-b border-[#E5DFD3] last:border-0 hover:bg-[#FAF7F2]/60">
                  <td className="px-4 py-3 font-mono-num text-xs">
                    {formatDateDMY(p.paidDate || toLocalYMD(p.createdAtMs))}
                  </td>
                  <td className="px-4 py-3 font-mono-num text-xs">{p.period}</td>
                  <td className="px-4 py-3 font-semibold">{p.employeeName}</td>
                  <td className="px-4 py-3 text-right font-mono-num text-xs">
                    <div>{formatMoney(p.baseSalary + p.otPay + p.bonus, settings.baseCurrency)}</div>
                    {p.otPay > 0 && (
                      <div className="text-[10px] text-[#526056]">
                        OT {p.otHours ? `${p.otHours}h · ` : ''}
                        {formatMoney(p.otPay, settings.baseCurrency)}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num text-xs text-amber-700">
                    -{formatMoney(p.advanceDeducted + p.otherDeductions, settings.baseCurrency)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num font-bold text-[#14532D]">
                    {formatMoney(p.netPay, settings.baseCurrency)}
                  </td>
                  <td className="px-4 py-3 text-center text-xs font-semibold">{labelPayrollStatus(lang, p.status)}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {(canCreate || canApprove) && (
                        <button
                          type="button"
                          onClick={() => openEditPayrollModal(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50/70 text-amber-950 text-xs font-semibold hover:bg-amber-100 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          {lang === 'lo' ? 'ແກ້ໄຂ' : 'Edit'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setPrintModal({
                            kind: 'payslip',
                            title: `${lang === 'lo' ? 'ໃບເບີກເງິນເດືອນ' : 'Payslip'} · ${p.employeeName}`,
                            payroll: p,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        {lang === 'lo' ? 'ໃບເບີກເງິນ' : 'Payslip'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Employee Edit Modal */}
      <DraggableModal
        open={Boolean(editingEmp)}
        onClose={() => setEditingEmp(null)}
        maxWidthClass="max-w-md"
        title={lang === 'lo' ? 'ຂໍ້ມູນພະນັກງານ' : 'Employee Details'}
      >
        {editingEmp && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await saveEmployee(editingEmp);
              setEditingEmp(null);
            }}
            className="space-y-3"
          >
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ຊື່-ນາມສະກຸນ' : 'Full Name'}</label>
              <input
                type="text"
                required
                value={editingEmp.name}
                onChange={(e) => setEditingEmp({ ...editingEmp, name: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ຕຳແໜ່ງ' : 'Position'}</label>
                <input
                  type="text"
                  required
                  value={editingEmp.position}
                  onChange={(e) => setEditingEmp({ ...editingEmp, position: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ສາຂາ' : 'Branch'}</label>
                <select
                  value={editingEmp.branchId}
                  onChange={(e) => setEditingEmp({ ...editingEmp, branchId: e.target.value })}
                  className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-sm bg-white"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {lang === 'lo' ? b.nameLo : b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ເບີໂທ' : 'Phone'}</label>
                <input
                  type="text"
                  value={editingEmp.phone || ''}
                  onChange={(e) => setEditingEmp({ ...editingEmp, phone: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ເງິນເດືອນພື້ນຖານ' : 'Base Salary'}</label>
                <FormattedNumberInput
                  value={editingEmp.baseSalary}
                  onValueChange={(v) => setEditingEmp({ ...editingEmp, baseSalary: Number(v) || 0 })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setEditingEmp(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold cursor-pointer">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer">
                {lang === 'lo' ? 'ບັນທຶກ' : 'Save'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Attendance Create / Edit Modal */}
      <DraggableModal
        open={attModal}
        onClose={() => {
          setAttModal(false);
          setEditingAttId(null);
        }}
        maxWidthClass="max-w-md"
        title={
          editingAttId
            ? lang === 'lo'
              ? 'ແກ້ໄຂເວລາເຂົ້າວຽກ / OT'
              : 'Edit Attendance & OT'
            : lang === 'lo'
              ? 'ບັນທຶກເວລາເຂົ້າວຽກ / OT'
              : 'Log Attendance & OT'
        }
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const emp = visibleEmployees.find((x) => x.id === attEmpId) || employees.find((x) => x.id === attEmpId);
            if (!emp) return;
            await recordAttendance({
              id: editingAttId || makeId('att'),
              branchId: emp.branchId,
              employeeId: emp.id,
              employeeName: emp.name,
              date: attDate,
              clockIn: attClockIn,
              clockOut: attClockOut,
              status: attStatus,
              otHours: attOt,
            });
            setAttModal(false);
            setEditingAttId(null);
          }}
          className="space-y-3"
        >
          <div>
            <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ພະນັກງານ' : 'Employee'}</label>
            <select
              value={attEmpId}
              onChange={(e) => setAttEmpId(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white"
            >
              {visibleEmployees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ວັນທີ' : 'Date'}</label>
              <input
                type="date"
                value={attDate}
                onChange={(e) => setAttDate(e.target.value)}
                className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ສະຖານະ' : 'Status'}</label>
              <select
                value={attStatus}
                onChange={(e) => setAttStatus(e.target.value as Attendance['status'])}
                className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                <option value="present">{labelAttendanceStatus(lang, 'present')}</option>
                <option value="late">{labelAttendanceStatus(lang, 'late')}</option>
                <option value="absent">{labelAttendanceStatus(lang, 'absent')}</option>
                <option value="leave">{labelAttendanceStatus(lang, 'leave')}</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ເຂົ້າ' : 'In'}</label>
              <input
                type="time"
                value={attClockIn}
                onChange={(e) => setAttClockIn(e.target.value)}
                className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ອອກ' : 'Out'}</label>
              <input
                type="time"
                value={attClockOut}
                onChange={(e) => setAttClockOut(e.target.value)}
                className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-xs font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ຊົ່ວໂມງ OT' : 'OT Hours'}</label>
              <FormattedNumberInput
                allowDecimal
                value={attOt}
                onValueChange={(v) => setAttOt(Number(v) || 0)}
                className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-xs font-mono-num"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
            <button
              type="button"
              onClick={() => {
                setAttModal(false);
                setEditingAttId(null);
              }}
              className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold cursor-pointer"
            >
              {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer">
              {lang === 'lo' ? 'ບັນທຶກ' : 'Save'}
            </button>
          </div>
        </form>
      </DraggableModal>

      {/* Advance Modal */}
      <DraggableModal
        open={Boolean(advEmp)}
        onClose={() => setAdvEmp(null)}
        maxWidthClass="max-w-md"
        title={lang === 'lo' ? `ເບີກເງິນລ່ວງໜ້າ (${advEmp?.name})` : `Salary Advance (${advEmp?.name})`}
      >
        {advEmp && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await giveEmployeeAdvance({
                employee: advEmp,
                amount: advAmount,
                accountId: advAccountId,
                paidDate: advPaidDate,
                expenseMonth: advMonth,
                note: advNote,
              });
              setAdvEmp(null);
            }}
            className="space-y-3"
          >
            <p className="text-xs text-[#526056]">
              {lang === 'lo'
                ? 'ເງິນລ່ວງໜ້າຈະຖືກບັນທຶກເປັນລາຍຈ່າຍໃນມື້ເບີກ ແລະ ຈະຫັກອອກຈາກຍອດຮັບສຸດທິໃນເດືອນ (ບໍ່ນັບຊ້ຳໃນລາຍຈ່າຍ).'
                : 'Advance is expensed upon disbursement and deducted from net pay at payroll run so it is never double-counted.'}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ວັນທີຈ່າຍ' : 'Payment Date'}
                </label>
                <input
                  type="date"
                  required
                  value={advPaidDate}
                  onChange={(e) => {
                    const d = e.target.value;
                    setAdvPaidDate(d);
                    if (d.length >= 7) setAdvMonth(d.slice(0, 7));
                  }}
                  className="w-full h-9 px-2.5 rounded-lg border border-[#E5DFD3] text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ປະຈຳເດືອນ' : 'For Month'}
                </label>
                <input
                  type="month"
                  required
                  value={advMonth}
                  onChange={(e) => setAdvMonth(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-[#E5DFD3] text-xs font-mono-num"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ຈຳນວນເງິນ' : 'Amount'}</label>
              <FormattedNumberInput
                value={advAmount}
                onValueChange={(v) => setAdvAmount(Number(v) || 0)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ຈ່າຍຈາກບັນຊີ' : 'Account'}</label>
              <select
                value={advAccountId}
                onChange={(e) => setAdvAccountId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {lang === 'lo' ? a.nameLo : a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ໝາຍເຫດ' : 'Note'}</label>
              <input
                type="text"
                value={advNote}
                onChange={(e) => setAdvNote(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setAdvEmp(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold cursor-pointer">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer">
                {lang === 'lo' ? 'ບັນທຶກເບີກລ່ວງໜ້າ' : 'Confirm Advance'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Advance History Modal per Employee */}
      <DraggableModal
        open={Boolean(advHistoryEmp)}
        onClose={() => setAdvHistoryEmp(null)}
        maxWidthClass="max-w-2xl"
        title={
          advHistoryEmp
            ? lang === 'lo'
              ? `ປະຫວັດການເບີກເງິນລ່ວງໜ້າ · ${advHistoryEmp.name}`
              : `Salary Advance History · ${advHistoryEmp.name}`
            : ''
        }
      >
        {advHistoryEmp && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3">
                <div className="text-[11px] text-[#526056]">{lang === 'lo' ? 'ຍອດຄ້າງຫັກປັດຈຸບັນ' : 'Current Advance Balance'}</div>
                <div className="text-base font-bold font-mono-num text-amber-700">
                  {formatMoney(advHistoryEmp.advanceBalance || 0, settings.baseCurrency)}
                </div>
              </div>
              <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3">
                <div className="text-[11px] text-[#526056]">{lang === 'lo' ? 'ລວມເບີກທັງໝົດ' : 'Total Advances Paid'}</div>
                <div className="text-base font-bold font-mono-num text-[#14532D]">
                  {formatMoney(
                    advHistoryList.reduce((s, x) => s + x.baseAmount, 0),
                    settings.baseCurrency,
                  )}{' '}
                  <span className="text-xs font-normal text-[#526056]">({advHistoryList.length})</span>
                </div>
              </div>
            </div>

            {advHistoryList.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#526056] bg-[#FAF7F2] rounded-xl border border-[#E5DFD3]">
                {lang === 'lo' ? 'ຍັງບໍ່ມີປະຫວັດການເບີກເງິນລ່ວງໜ້າ.' : 'No advance payout history yet.'}
              </div>
            ) : (
              <div className="border border-[#E5DFD3] rounded-xl overflow-x-auto max-h-[55vh] overflow-y-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-[#526056]">
                      <th className="text-left px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ວັນທີຈ່າຍ' : 'Paid Date'}</th>
                      <th className="text-left px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ຈ່າຍຂອງເດືອນ' : 'For Month'}</th>
                      <th className="text-left px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ບັນຊີ' : 'Account'}</th>
                      <th className="text-left px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ໝາຍເຫດ' : 'Note'}</th>
                      <th className="text-right px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ຈຳນວນເງິນ' : 'Amount'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {advHistoryList.map((exp) => {
                      const acc = accounts.find((a) => a.id === exp.accountId);
                      const noteMatch = exp.description.match(/\((.*)\)$/);
                      const parsedNote = noteMatch && noteMatch[1] ? noteMatch[1] : '—';
                      return (
                        <tr key={exp.id} className="border-b border-[#E5DFD3] last:border-0">
                          <td className="px-3 py-2.5 font-mono-num">
                            {formatDateDMY(exp.paidDate || toLocalYMD(exp.createdAtMs))}
                          </td>
                          <td className="px-3 py-2.5 font-mono-num">{exp.expenseMonth || '—'}</td>
                          <td className="px-3 py-2.5">{acc ? (lang === 'lo' ? acc.nameLo : acc.name) : exp.accountId}</td>
                          <td className="px-3 py-2.5 text-[#526056]">{parsedNote}</td>
                          <td className="px-3 py-2.5 text-right font-mono-num font-bold text-amber-800">
                            {formatMoney(exp.baseAmount, settings.baseCurrency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </DraggableModal>

      {/* Individual OT History Modal per Employee */}
      <DraggableModal
        open={Boolean(otHistoryEmp)}
        onClose={() => setOtHistoryEmp(null)}
        maxWidthClass="max-w-2xl"
        title={
          otHistoryEmp
            ? lang === 'lo'
              ? `ປະຫວັດໂອທີ (OT) · ${otHistoryEmp.name}`
              : `Overtime History · ${otHistoryEmp.name}`
            : ''
        }
      >
        {otHistoryEmp && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <input
                  type="month"
                  value={otHistoryMonth === 'all' ? '' : otHistoryMonth}
                  onChange={(e) => setOtHistoryMonth(e.target.value || 'all')}
                  className="h-8 px-2.5 rounded-lg border border-[#E5DFD3] text-xs font-mono-num bg-white"
                />
                {otHistoryMonth !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setOtHistoryMonth('all')}
                    className="h-8 px-2.5 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                  >
                    {lang === 'lo' ? 'ທຸກເດືອນ' : 'All Months'}
                  </button>
                )}
              </div>
              <div className="text-xs text-[#526056] font-mono-num">
                {lang === 'lo' ? 'ອັດຕາ OT (1.5x):' : 'OT Rate (1.5x):'}{' '}
                <strong className="text-[#1A241E]">
                  {formatMoney(Math.round((otHistoryEmp.baseSalary / (26 * 8)) * 1.5), settings.baseCurrency)}/{lang === 'lo' ? 'ຊມ' : 'hr'}
                </strong>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3">
                <div className="text-[11px] text-[#526056]">{lang === 'lo' ? 'ຈຳນວນມື້ບັນທຶກ' : 'Logged Days'}</div>
                <div className="text-base font-bold font-mono-num text-[#1A241E]">{otHistoryEntries.length}</div>
              </div>
              <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3">
                <div className="text-[11px] text-[#526056]">{lang === 'lo' ? 'ຊົ່ວໂມງ OT ລວມ' : 'Total OT Hours'}</div>
                <div className="text-base font-bold font-mono-num text-sky-800">
                  {otHistoryTotalHours} {lang === 'lo' ? 'ຊມ' : 'hrs'}
                </div>
              </div>
              <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3">
                <div className="text-[11px] text-[#526056]">{lang === 'lo' ? 'ຄ່າ OT ໂດຍປະມານ' : 'Est. OT Pay'}</div>
                <div className="text-base font-bold font-mono-num text-[#14532D]">
                  {formatMoney(otHistoryEstPay, settings.baseCurrency)}
                </div>
              </div>
            </div>

            {otHistoryEntries.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#526056] bg-[#FAF7F2] rounded-xl border border-[#E5DFD3]">
                {lang === 'lo' ? 'ຍັງບໍ່ມີປະຫວັດເວລາເຮັດວຽກ / OT.' : 'No attendance or OT entries found.'}
              </div>
            ) : (
              <div className="border border-[#E5DFD3] rounded-xl overflow-x-auto max-h-[50vh] overflow-y-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-[#526056]">
                      <th className="text-left px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ວັນທີ' : 'Date'}</th>
                      <th className="text-left px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ເຂົ້າ - ອອກ' : 'In - Out'}</th>
                      <th className="text-center px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ສະຖານະ' : 'Status'}</th>
                      <th className="text-right px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ຊົ່ວໂມງ OT' : 'OT (hrs)'}</th>
                      {canCreate && <th className="text-right px-3 py-2.5 font-semibold" />}
                    </tr>
                  </thead>
                  <tbody>
                    {otHistoryEntries.map((a) => (
                      <tr key={a.id} className="border-b border-[#E5DFD3] last:border-0">
                        <td className="px-3 py-2.5 font-mono-num">{formatDateDMY(a.date)}</td>
                        <td className="px-3 py-2.5 font-mono-num">
                          {a.clockIn || '—'} → {a.clockOut || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-center font-semibold">{labelAttendanceStatus(lang, a.status)}</td>
                        <td className="px-3 py-2.5 text-right font-mono-num font-bold text-[#14532D]">{a.otHours}</td>
                        {canCreate && (
                          <td className="px-3 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => openEditAttendanceModal(a)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E5DFD3] bg-white font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              {lang === 'lo' ? 'ແກ້ໄຂ' : 'Edit'}
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </DraggableModal>

      {/* Run / Edit Payroll Modal */}
      <DraggableModal
        open={payModal}
        onClose={() => {
          setPayModal(false);
          setEditingPayroll(null);
        }}
        maxWidthClass="max-w-lg"
        title={
          editingPayroll
            ? lang === 'lo'
              ? `ແກ້ໄຂໃບເບີກເງິນເດືອນ · ${editingPayroll.employeeName}`
              : `Edit Payroll · ${editingPayroll.employeeName}`
            : lang === 'lo'
              ? 'ຄິດໄລ່ & ຈ່າຍເງິນເດືອນ'
              : 'Process Monthly Payroll'
        }
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!selectedPayEmp) return;
            if (editingPayroll) {
              await updatePayroll(editingPayroll, {
                period: payPeriod,
                paidDate: payDate,
                baseSalary: editingPayroll.baseSalary,
                otHours: payOtHours,
                otPay: payOt,
                bonus: payBonus,
                advanceDeducted: payAdvDeduct,
                otherDeductions: payOtherDeduct,
                netPay: computedNetPay,
                paidAccountId: payAccountId,
              });
            } else {
              await saveAndPayPayroll(
                {
                  branchId: selectedPayEmp.branchId,
                  employeeId: selectedPayEmp.id,
                  employeeName: selectedPayEmp.name,
                  period: payPeriod,
                  paidDate: payDate,
                  baseSalary: selectedPayEmp.baseSalary,
                  otHours: payOtHours,
                  otPay: payOt,
                  bonus: payBonus,
                  advanceDeducted: payAdvDeduct,
                  otherDeductions: payOtherDeduct,
                  netPay: computedNetPay,
                  status: 'paid',
                  paidAccountId: payAccountId,
                },
                true,
              );
            }
            setPayModal(false);
            setEditingPayroll(null);
          }}
          className="space-y-3"
        >
          <div>
            <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ພະນັກງານ' : 'Employee'}</label>
            <select
              value={payEmpId}
              disabled={Boolean(editingPayroll)}
              onChange={(e) => {
                const emp = visibleEmployees.find((x) => x.id === e.target.value);
                setPayEmpId(e.target.value);
                setPayAdvDeduct(emp?.advanceBalance || 0);
                const auto = computeAutoOtForPeriod(emp, payPeriod);
                setPayOtHours(auto.otHours);
                setPayOt(auto.otPay);
              }}
              className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white disabled:bg-[#FAF7F2] disabled:text-[#526056]"
            >
              {visibleEmployees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ວັນທີຈ່າຍ' : 'Payment Date'}</label>
              <input
                type="date"
                required
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ປະຈຳເດືອນ' : 'Period (YYYY-MM)'}</label>
              <input
                type="month"
                required
                value={payPeriod}
                onChange={(e) => {
                  const nextPeriod = e.target.value;
                  setPayPeriod(nextPeriod);
                  if (!editingPayroll) {
                    const auto = computeAutoOtForPeriod(selectedPayEmp, nextPeriod);
                    setPayOtHours(auto.otHours);
                    setPayOt(auto.otPay);
                  }
                }}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
          </div>

          {selectedPayEmp && (
            <>
              <div className="bg-sky-50 border border-sky-200 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-sky-950">
                  <span className="font-semibold">
                    {lang === 'lo' ? `OT ຈາກຕາຕະລາງເຂົ້າວຽກ (${payPeriod}):` : `Logged OT (${payPeriod}):`}
                  </span>{' '}
                  <strong className="font-mono-num">
                    {autoOtSummary.otHours} {lang === 'lo' ? 'ຊມ' : 'hrs'}
                  </strong>{' '}
                  <span className="text-[#526056] font-mono-num">
                    ({formatMoney(autoOtSummary.otPay, settings.baseCurrency)})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPayOtHours(autoOtSummary.otHours);
                    setPayOt(autoOtSummary.otPay);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-sky-300 text-sky-900 font-semibold hover:bg-sky-100 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>{lang === 'lo' ? 'ຄິດໄລ່ OT ອັດຕະໂນມັດ' : 'Auto-Calc OT'}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#526056] mb-1">
                    {lang === 'lo' ? 'ຊົ່ວໂມງ OT ລວມ' : 'OT Hours'}
                  </label>
                  <FormattedNumberInput
                    allowDecimal
                    value={payOtHours}
                    onValueChange={(v) => {
                      const hrs = Number(v) || 0;
                      setPayOtHours(hrs);
                      if (baseForPay > 0) {
                        setPayOt(Math.round((baseForPay / (26 * 8)) * 1.5 * hrs));
                      }
                    }}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#526056] mb-1">
                    {lang === 'lo' ? 'ຄ່າ OT (+)' : 'OT Pay (+)'}
                  </label>
                  <FormattedNumberInput
                    value={payOt}
                    onValueChange={(v) => setPayOt(Number(v) || 0)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#526056] mb-1">
                    {lang === 'lo' ? 'ໂບນັດ (+)' : 'Bonus (+)'}
                  </label>
                  <FormattedNumberInput
                    value={payBonus}
                    onValueChange={(v) => setPayBonus(Number(v) || 0)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#526056] mb-1">
                    {lang === 'lo'
                      ? `ຫັກເງິນລ່ວງໜ້າ (ຄ້າງ ${formatMoney(selectedPayEmp.advanceBalance || 0, settings.baseCurrency)})`
                      : `Advance Deducted (Bal ${formatMoney(selectedPayEmp.advanceBalance || 0, settings.baseCurrency)})`}
                  </label>
                  <FormattedNumberInput
                    value={payAdvDeduct}
                    onValueChange={(v) => setPayAdvDeduct(Number(v) || 0)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-[#526056] mb-1">
                    {lang === 'lo' ? 'ຫັກອື່ນໆ (-)' : 'Other Deductions (-)'}
                  </label>
                  <FormattedNumberInput
                    value={payOtherDeduct}
                    onValueChange={(v) => setPayOtherDeduct(Number(v) || 0)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ຈ່າຍຈາກບັນຊີ' : 'Pay From Account'}</label>
            <select
              value={payAccountId}
              onChange={(e) => setPayAccountId(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {lang === 'lo' ? a.nameLo : a.name}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-[#526056]">{lang === 'lo' ? 'ເງິນເດືອນຮັບສຸດທິ' : 'Net Pay (Expensed)'}</span>
            <span className="text-lg font-bold font-mono-num text-[#14532D]">
              {formatMoney(computedNetPay, settings.baseCurrency)}
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E5DFD3]">
            <button
              type="button"
              onClick={() => {
                setPayModal(false);
                setEditingPayroll(null);
              }}
              className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold cursor-pointer"
            >
              {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer">
              {editingPayroll
                ? lang === 'lo'
                  ? 'ບັນທຶກການແກ້ໄຂ'
                  : 'Save Changes'
                : lang === 'lo'
                  ? 'ຢືນຢັນຈ່າຍເງິນເດືອນ'
                  : 'Confirm & Pay'}
            </button>
          </div>
        </form>
      </DraggableModal>
    </div>
  );
}
