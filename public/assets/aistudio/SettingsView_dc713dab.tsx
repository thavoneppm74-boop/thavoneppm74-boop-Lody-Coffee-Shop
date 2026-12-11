import { useState } from 'react';
import { Building2, Download, Printer, Save, Shield, Upload, Users } from 'lucide-react';
import { NAV_ITEMS, ROLE_DEFAULT_PERMISSIONS, ROLE_LABELS } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type { Branch, CurrencyCode, ModuleKey, PermissionAction, PermissionsMap, UserRole } from '../types/cafe';
import { makeId } from '../utils/cafeMath';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';

export function SettingsView() {
  const {
    lang,
    isOwner,
    settings,
    branches,
    users,
    staffInvites,
    auditLogs,
    saveBusinessSettings,
    saveBranch,
    saveStaffInvite,
    updateUserProfileAdmin,
    exportFullBackup,
    restoreFullBackup,
    setPrintModal,
    showToast,
  } = useCafe();

  const [tab, setTab] = useState<'general' | 'branches' | 'users' | 'backup' | 'audit'>('general');

  // Business form state
  const [bizName, setBizName] = useState(settings.businessName);
  const [bizNameLo, setBizNameLo] = useState(settings.businessNameLo);
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>(settings.baseCurrency);
  const [rateThb, setRateThb] = useState(settings.exchangeRates.THB);
  const [rateUsd, setRateUsd] = useState(settings.exchangeRates.USD);
  const [taxRate, setTaxRate] = useState(settings.taxRate);
  const [svcRate, setSvcRate] = useState(settings.serviceChargeRate);
  const [receiptFooter, setReceiptFooter] = useState(settings.receiptFooter || '');
  const [receiptWidth, setReceiptWidth] = useState<'80mm' | '58mm'>(settings.printerConfig?.receiptWidth || '80mm');

  // Branch modal
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);

  // Invite modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invEmail, setInvEmail] = useState('');
  const [invName, setInvName] = useState('');
  const [invRole, setInvRole] = useState<UserRole>('cashier');
  const [invBranchId, setInvBranchId] = useState(branches[0]?.id || 'branch_vte');
  const [invPerms, setInvPerms] = useState<PermissionsMap>(ROLE_DEFAULT_PERMISSIONS.cashier);

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveBusinessSettings({
      businessName: bizName,
      businessNameLo: bizNameLo,
      baseCurrency,
      exchangeRates: { LAK: 1, THB: Number(rateThb) || 650, USD: Number(rateUsd) || 22000 },
      taxRate: Number(taxRate) || 0,
      serviceChargeRate: Number(svcRate) || 0,
      receiptFooter,
      printerConfig: {
        receiptWidth,
        autoPrintKitchen: settings.printerConfig?.autoPrintKitchen ?? true,
        cashDrawerPulse: settings.printerConfig?.cashDrawerPulse ?? true,
      },
    });
  };

  const handleDownloadBackup = () => {
    const data = exportFullBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sabaibistro-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt) as Record<string, unknown>;
      await restoreFullBackup(parsed);
    } catch {
      showToast(lang === 'lo' ? 'ໄຟລ໌ Backup ບໍ່ຖືກຕ້ອງ' : 'Invalid JSON backup file', 'error');
    }
    e.target.value = '';
  };

  const togglePerm = (mod: ModuleKey, act: PermissionAction) => {
    setInvPerms((prev) => ({
      ...prev,
      [mod]: {
        ...(prev[mod] || {}),
        [act]: !prev[mod]?.[act],
      },
    }));
  };

  return (
    <div className="space-y-5">
      <div className="inline-flex flex-wrap bg-white border border-[#E5DFD3] rounded-xl p-1">
        {[
          { id: 'general', lo: 'ທົ່ວໄປ · ສະກຸນເງິນ · ເຄື່ອງພິມ', en: 'Business, Currency & Printer' },
          { id: 'branches', lo: 'ສາຂາ', en: 'Branches' },
          { id: 'users', lo: 'ຜູ້ໃຊ້ ແລະ ສິດການນຳໃຊ້', en: 'Users & Permissions' },
          { id: 'backup', lo: 'ສຳຮອງ ແລະ ກູ້ຄືນຂໍ້ມູນ', en: 'Backup & Restore' },
          { id: 'audit', lo: 'ປະຫວັດການນຳໃຊ້', en: 'Audit Log' },
        ].map((tItem) => (
          <button
            key={tItem.id}
            type="button"
            onClick={() => setTab(tItem.id as typeof tab)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === tItem.id ? 'bg-[#14532D] text-white' : 'text-[#526056]'
            }`}
          >
            {lang === 'lo' ? tItem.lo : tItem.en}
          </button>
        ))}
      </div>

      {/* General & Currency & Printer */}
      {tab === 'general' && (
        <form onSubmit={handleSaveGeneral} className="bg-white border border-[#E5DFD3] rounded-xl p-6 max-w-2xl space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຊື່ທຸລະກິດ (ອັງກິດ)' : 'Business Name (EN)'}
              </label>
              <input
                type="text"
                value={bizName}
                onChange={(e) => setBizName(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຊື່ທຸລະກິດ (ລາວ)' : 'Business Name (Lao)'}
              </label>
              <input
                type="text"
                value={bizNameLo}
                onChange={(e) => setBizNameLo(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ສະກຸນເງິນຫຼັກ' : 'Base Currency'}
              </label>
              <select
                value={baseCurrency}
                onChange={(e) => setBaseCurrency(e.target.value as CurrencyCode)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                <option value="LAK">LAK (₭)</option>
                <option value="THB">THB (฿)</option>
                <option value="USD">USD ($)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ອັດຕາ 1 THB (ກີບ)' : '1 THB = ? LAK'}
              </label>
              <FormattedNumberInput
                value={rateThb}
                onValueChange={(v) => setRateThb(Number(v) || 650)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ອັດຕາ 1 USD (ກີບ)' : '1 USD = ? LAK'}
              </label>
              <FormattedNumberInput
                value={rateUsd}
                onValueChange={(v) => setRateUsd(Number(v) || 22000)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ອາກອນ VAT (%)' : 'Tax / VAT (%)'}
              </label>
              <FormattedNumberInput
                allowDecimal
                value={taxRate}
                onValueChange={(v) => setTaxRate(Number(v) || 0)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຄ່າບໍລິການ (%)' : 'Service Charge (%)'}
              </label>
              <FormattedNumberInput
                allowDecimal
                value={svcRate}
                onValueChange={(v) => setSvcRate(Number(v) || 0)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຂະໜາດເຈ້ຍພິມບິນ' : 'Thermal Printer'}
              </label>
              <select
                value={receiptWidth}
                onChange={(e) => setReceiptWidth(e.target.value as '80mm' | '58mm')}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                <option value="80mm">{lang === 'lo' ? '80mm ຄວາມຮ້ອນ' : '80mm Thermal'}</option>
                <option value="58mm">{lang === 'lo' ? '58mm ຄວາມຮ້ອນ' : '58mm Thermal'}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#526056] mb-1">
              {lang === 'lo' ? 'ຂໍ້ຄວາມທ້າຍໃບບິນ' : 'Receipt Footer'}
            </label>
            <input
              type="text"
              value={receiptFooter}
              onChange={(e) => setReceiptFooter(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
            />
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-[#E5DFD3]">
            <button
              type="button"
              onClick={() =>
                setPrintModal({
                  kind: 'kitchen_ticket',
                  title: lang === 'lo' ? 'ທົດສອບພິມໃບອໍເດີ' : 'Test Thermal Printer',
                  ticket: {
                    id: 'test',
                    ticketNumber: 'TEST-01',
                    branchId: branches[0]?.id || 'branch_vte',
                    orderId: 'test',
                    orderNumber: 'POS-TEST',
                    source: 'pos',
                    tableName: 'Table A1',
                    station: 'bar',
                    items: [{ name: 'Iced Caramel Oat Latte', nameLo: 'ລາເຕ້ຄາຣາເມລເຢັນ', qty: 1, modifiersText: 'Oat Milk' }],
                    status: 'pending',
                    printed: true,
                    createdAtMs: Date.now(),
                  },
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              {lang === 'lo' ? 'ທົດສອບພິມ' : 'Test Print'}
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {lang === 'lo' ? 'ບັນທຶກການຕັ້ງຄ່າ' : 'Save Settings'}
            </button>
          </div>
        </form>
      )}

      {/* Branches Tab */}
      {tab === 'branches' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                setEditingBranch({
                  id: makeId('branch'),
                  code: `BR${branches.length + 1}`,
                  name: '',
                  nameLo: '',
                  address: '',
                  phone: '',
                  openHours: '07:00 - 22:00',
                  isActive: true,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
            >
              <Building2 className="w-4 h-4" />
              {lang === 'lo' ? 'ເພີ່ມສາຂາໃໝ່' : 'New Branch'}
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {branches.map((b) => (
              <div key={b.id} className="bg-white border border-[#E5DFD3] rounded-xl p-5 flex justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs font-mono-num font-bold text-[#14532D]">{b.code}</div>
                  <div className="text-base font-bold text-[#1A241E]">{lang === 'lo' ? b.nameLo : b.name}</div>
                  <div className="text-xs text-[#526056]">{b.address}</div>
                  <div className="text-xs text-[#526056] font-mono-num">
                    {b.phone} · {b.openHours}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingBranch(b)}
                  className="self-start px-3 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                >
                  {lang === 'lo' ? 'ແກ້ໄຂ' : 'Edit'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Users & Permissions Tab */}
      {tab === 'users' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-xs text-[#526056]">
              {lang === 'lo'
                ? 'ແຍກສິດລະດັບ Firebase Project ຕໍ່ທຸລະກິດ ແລະ ສິດລະດັບສາຂາພາຍໃນທຸລະກິດ.'
                : 'Each business runs in its own Firebase Project; staff permissions are scoped by role & branch.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setInvEmail('');
                setInvName('');
                setInvRole('cashier');
                setInvBranchId(branches[0]?.id || 'branch_vte');
                setInvPerms(ROLE_DEFAULT_PERMISSIONS.cashier);
                setInviteOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
            >
              <Users className="w-4 h-4" />
              {lang === 'lo' ? 'ເຊີນພະນັກງານ' : 'Invite Staff'}
            </button>
          </div>

          <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs font-bold">
              {lang === 'lo' ? 'ບັນຊີທີ່ເຂົ້າໃຊ້ງານແລ້ວ' : 'Active Users'}
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5DFD3] text-xs text-[#526056]">
                  <th className="text-left px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ຜູ້ໃຊ້' : 'User'}</th>
                  <th className="text-left px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ຕຳແໜ່ງ' : 'Role'}</th>
                  <th className="text-left px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ສາຂາ' : 'Branch'}</th>
                  <th className="text-center px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ເປີດໃຊ້' : 'Active'}</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.uid} className="border-b border-[#E5DFD3] last:border-0 text-xs">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#1A241E]">{u.displayName}</div>
                      <div className="text-[#526056] font-mono-num">{u.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        disabled={!isOwner || u.role === 'owner'}
                        value={u.role}
                        onChange={(e) => {
                          const r = e.target.value as UserRole;
                          void updateUserProfileAdmin(u.uid, { role: r, permissions: ROLE_DEFAULT_PERMISSIONS[r] });
                        }}
                        className="h-8 px-2 rounded border border-[#E5DFD3] bg-white text-xs"
                      >
                        {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r][lang]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        disabled={!isOwner || u.role === 'owner'}
                        value={u.branchId}
                        onChange={(e) => void updateUserProfileAdmin(u.uid, { branchId: e.target.value })}
                        className="h-8 px-2 rounded border border-[#E5DFD3] bg-white text-xs"
                      >
                        <option value="all">{lang === 'lo' ? 'ທຸກສາຂາ' : 'All Branches'}</option>
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {lang === 'lo' ? b.nameLo : b.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <input
                        type="checkbox"
                        disabled={!isOwner || u.role === 'owner'}
                        checked={u.isActive}
                        onChange={(e) => void updateUserProfileAdmin(u.uid, { isActive: e.target.checked })}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs font-bold">
              {lang === 'lo' ? 'ຄຳເຊີນພະນັກງານ' : 'Staff Invitations'}
            </div>
            <table className="w-full text-sm">
              <tbody>
                {staffInvites.map((inv) => {
                  const br = branches.find((b) => b.id === inv.branchId);
                  return (
                    <tr key={inv.id} className="border-b border-[#E5DFD3] last:border-0 text-xs">
                      <td className="px-4 py-3 font-semibold">{inv.displayName}</td>
                      <td className="px-4 py-3 font-mono-num text-[#526056]">{inv.email}</td>
                      <td className="px-4 py-3">{ROLE_LABELS[inv.role]?.[lang] || inv.role}</td>
                      <td className="px-4 py-3">
                        {inv.branchId === 'all'
                          ? lang === 'lo'
                            ? 'ທຸກສາຂາ'
                            : 'All Branches'
                          : br
                            ? lang === 'lo'
                              ? br.nameLo
                              : br.name
                            : inv.branchId}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {inv.isActive ? (lang === 'lo' ? 'ເປີດໃຊ້' : 'Active') : lang === 'lo' ? 'ປິດ' : 'Disabled'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Backup & Restore */}
      {tab === 'backup' && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl p-6 max-w-xl space-y-4">
          <div className="flex items-start gap-3">
            <Shield className="w-5 h-5 text-[#14532D] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-[#1A241E]">
                {lang === 'lo' ? 'ສຳຮອງຂໍ້ມູນທັງລະບົບ (JSON Backup & Restore)' : 'Full Business Snapshot Backup & Restore'}
              </h2>
              <p className="text-xs text-[#526056] mt-1">
                {lang === 'lo'
                  ? 'ດາວໂຫຼດຂໍ້ມູນສາຂາ, ເມນູ, ສູດອາຫານ, ສາງ, ໂຕະ ແລະ ບັນຊີເປັນໄຟລ໌ JSON ຫຼື ກູ້ຄືນໃນກໍລະນີສຸກເສີນ.'
                  : 'Export branches, menu, recipes, inventory, tables, and accounts as JSON, or restore from a saved snapshot.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {lang === 'lo' ? 'ດາວໂຫຼດ Backup JSON' : 'Download Backup JSON'}
            </button>

            {isOwner && (
              <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold cursor-pointer hover:bg-[#F3EDE2]">
                <Upload className="w-4 h-4 text-[#14532D]" />
                {lang === 'lo' ? 'ກູ້ຄືນຈາກໄຟລ໌ JSON' : 'Restore from JSON'}
                <input type="file" accept=".json,application/json" onChange={handleRestoreFile} className="hidden" />
              </label>
            )}
          </div>
        </div>
      )}

      {/* Audit Log */}
      {tab === 'audit' && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ເວລາ' : 'Time'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ຜູ້ປະຕິບັດ' : 'Actor'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ການກະທຳ' : 'Action'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ລາຍລະອຽດ' : 'Details'}</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((log) => (
                <tr key={log.id} className="border-b border-[#E5DFD3] last:border-0 text-xs">
                  <td className="px-4 py-2.5 font-mono-num text-[#526056]">{new Date(log.createdAtMs).toLocaleString()}</td>
                  <td className="px-4 py-2.5 font-mono-num">{log.actorEmail}</td>
                  <td className="px-4 py-2.5 font-mono-num font-bold text-[#14532D]">{log.action}</td>
                  <td className="px-4 py-2.5 text-[#526056]">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Branch Modal */}
      <DraggableModal
        open={Boolean(editingBranch)}
        onClose={() => setEditingBranch(null)}
        maxWidthClass="max-w-md"
        title={lang === 'lo' ? 'ຂໍ້ມູນສາຂາ' : 'Branch Details'}
      >
        {editingBranch && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await saveBranch(editingBranch);
                setEditingBranch(null);
              } catch (err) {
                showToast(err instanceof Error ? err.message : 'Failed to save branch', 'error');
              }
            }}
            className="space-y-3"
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ລະຫັດສາຂາ' : 'Code'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={32}
                  value={editingBranch.code}
                  onChange={(e) => setEditingBranch({ ...editingBranch, code: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ເວລາເປີດ-ປິດ' : 'Open Hours'}
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={editingBranch.openHours || ''}
                  onChange={(e) => setEditingBranch({ ...editingBranch, openHours: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຊື່ສາຂາ (ລາວ)' : 'Lao Name'}
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={editingBranch.nameLo}
                onChange={(e) => setEditingBranch({ ...editingBranch, nameLo: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຊື່ສາຂາ (ອັງກິດ)' : 'English Name'}
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={editingBranch.name}
                onChange={(e) => setEditingBranch({ ...editingBranch, name: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ເບີໂທ' : 'Phone'}
              </label>
              <input
                type="text"
                maxLength={40}
                value={editingBranch.phone || ''}
                onChange={(e) => setEditingBranch({ ...editingBranch, phone: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ທີ່ຢູ່' : 'Address'}
              </label>
              <input
                type="text"
                maxLength={250}
                value={editingBranch.address || ''}
                onChange={(e) => setEditingBranch({ ...editingBranch, address: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1A241E] cursor-pointer">
              <input
                type="checkbox"
                checked={editingBranch.isActive}
                onChange={(e) => setEditingBranch({ ...editingBranch, isActive: e.target.checked })}
              />
              {lang === 'lo' ? 'ເປີດໃຊ້ງານສາຂານີ້' : 'Branch Active'}
            </label>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setEditingBranch(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold cursor-pointer">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer">
                {lang === 'lo' ? 'ບັນທຶກ' : 'Save'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Invite Staff Modal */}
      <DraggableModal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        maxWidthClass="max-w-2xl"
        title={lang === 'lo' ? 'ເຊີນພະນັກງານ & ກຳນົດສິດລະອຽດ' : 'Invite Staff & Configure Permissions'}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await saveStaffInvite({
              id: invEmail.trim().toLowerCase(),
              email: invEmail.trim().toLowerCase(),
              displayName: invName.trim() || invEmail,
              role: invRole,
              branchId: invRole === 'owner' ? 'all' : invBranchId,
              isActive: true,
              permissions: invPerms,
            });
            setInviteOpen(false);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ອີເມວ Google' : 'Google Email'}
              </label>
              <input
                type="email"
                required
                value={invEmail}
                onChange={(e) => setInvEmail(e.target.value)}
                placeholder="staff@gmail.com"
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຊື່ສະແດງ' : 'Display Name'}
              </label>
              <input
                type="text"
                required
                value={invName}
                onChange={(e) => setInvName(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຕຳແໜ່ງ' : 'Role'}
              </label>
              <select
                value={invRole}
                onChange={(e) => {
                  const r = e.target.value as UserRole;
                  setInvRole(r);
                  setInvPerms(ROLE_DEFAULT_PERMISSIONS[r]);
                }}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r][lang]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ສາຂາທີ່ຮັບຜິດຊອບ' : 'Assigned Branch'}
              </label>
              <select
                value={invBranchId}
                onChange={(e) => setInvBranchId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                <option value="all">{lang === 'lo' ? 'ທຸກສາຂາ' : 'All Branches'}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {lang === 'lo' ? b.nameLo : b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Granular Permissions Matrix */}
          <div className="border border-[#E5DFD3] rounded-xl overflow-hidden max-h-60 overflow-y-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3]">
                  <th className="text-left px-3 py-2">{lang === 'lo' ? 'ໝວດລະບົບ' : 'Module'}</th>
                  <th className="px-2 py-2">{lang === 'lo' ? 'ເບິ່ງ' : 'View'}</th>
                  <th className="px-2 py-2">{lang === 'lo' ? 'ສ້າງ' : 'Create'}</th>
                  <th className="px-2 py-2">{lang === 'lo' ? 'ແກ້ໄຂ' : 'Edit'}</th>
                  <th className="px-2 py-2">{lang === 'lo' ? 'ອະນຸມັດ' : 'Approve'}</th>
                </tr>
              </thead>
              <tbody>
                {NAV_ITEMS.map((m) => (
                  <tr key={m.key} className="border-b border-[#E5DFD3] last:border-0">
                    <td className="px-3 py-1.5 font-medium">{lang === 'lo' ? m.lo : m.en}</td>
                    {(['view', 'create', 'edit', 'approve'] as PermissionAction[]).map((act) => (
                      <td key={act} className="text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(invPerms[m.key]?.[act])}
                          onChange={() => togglePerm(m.key, act)}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E5DFD3]">
            <button type="button" onClick={() => setInviteOpen(false)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold">
              {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold">
              {lang === 'lo' ? 'ບັນທຶກຄຳເຊີນ' : 'Save Invitation'}
            </button>
          </div>
        </form>
      </DraggableModal>
    </div>
  );
}
