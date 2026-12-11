import React, { useMemo, useState } from 'react';
import { Award, Download, Gift, History, Phone, Plus, Search, Sparkles, UserCheck } from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { Member, MemberTier } from '../types/cafe';
import {
  DEFAULT_LOYALTY_CONFIG,
  formatMoney,
  getNextTierInfo,
} from '../utils/cafeMath';
import { downloadCsv, formatDateYYYYMMDD, timestampToMs } from '../utils/csvHelper';
import { tr } from '../constants/i18n';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';
import {
  applyMemberTitle,
  getMemberTitleBadgeClass,
  hasMemberGenderTitle,
  isGenderCompatible,
  MEMBER_TITLE_OPTIONS,
  MemberTitle,
  normalizeMemberFullName,
  parseMemberName,
} from '../utils/memberName';

const TIER_COLORS: Record<MemberTier, string> = {
  bronze: 'bg-amber-50 border-amber-200 text-amber-800',
  silver: 'bg-slate-100 border-slate-300 text-slate-800',
  gold: 'bg-yellow-50 border-yellow-300 text-yellow-900',
  vip: 'bg-[#14532D] border-[#14532D] text-white',
};

export const MembersView: React.FC = () => {
  const {
    language,
    settings,
    members,
    pointTransactions,
    hasPermission,
    createMember,
    updateMember,
    adjustMemberPoints,
  } = useCafe();

  const [tierFilter, setTierFilter] = useState<'all' | MemberTier>('all');
  const [visitTypeFilter, setVisitTypeFilter] = useState<'all' | 'new' | 'returning'>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>(members[0]?.id || '');

  const isReturningMember = (m: Member): boolean => (m.visitCount || 0) >= 2;

  // Register / Edit Member Modal
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [mName, setMName] = useState('');
  const [mPhone, setMPhone] = useState('');
  const [mEmail, setMEmail] = useState('');
  const [mBirthday, setMBirthday] = useState('');
  const [mFavNote, setMFavNote] = useState('');

  // Adjust / Bonus Points Modal
  const [ptsModalOpen, setPtsModalOpen] = useState(false);
  const [ptsType, setPtsType] = useState<'bonus' | 'redeem' | 'adjust'>('bonus');
  const [ptsAmount, setPtsAmount] = useState<number>(20);
  const [ptsNote, setPtsNote] = useState('');
  const [busy, setBusy] = useState(false);

  const loyalty = settings?.loyaltyConfig || DEFAULT_LOYALTY_CONFIG;
  const baseCurrency = settings?.baseCurrency || 'LAK';
  const canCreate = hasPermission('members', 'create') || hasPermission('members', 'edit');
  const canEdit = hasPermission('members', 'edit');

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members
      .filter((m) => (tierFilter === 'all' ? true : m.tier === tierFilter))
      .filter((m) => {
        if (visitTypeFilter === 'new') return (m.visitCount || 0) <= 1;
        if (visitTypeFilter === 'returning') return (m.visitCount || 0) >= 2;
        return true;
      })
      .filter((m) => {
        if (!q) return true;
        const parsedQ = parseMemberName(search);
        const parsedM = parseMemberName(m.name);
        const qCore = parsedQ.coreName.toLowerCase();
        const mCore = parsedM.coreName.toLowerCase();
        const nameHit = qCore
          ? (mCore.includes(qCore) || m.name.toLowerCase().includes(q)) &&
            isGenderCompatible(parsedQ.gender, parsedM.gender)
          : m.name.toLowerCase().includes(q);
        return (
          nameHit ||
          m.phone.toLowerCase().includes(q) ||
          m.memberCode.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.lifetimePoints - a.lifetimePoints);
  }, [members, tierFilter, visitTypeFilter, search]);

  const newMemberCount = useMemo(
    () => members.filter((m) => (m.visitCount || 0) <= 1).length,
    [members]
  );
  const returningMemberCount = members.length - newMemberCount;

  const selectedMember =
    members.find((m) => m.id === selectedId) || filteredMembers[0] || null;

  const memberTransactions = useMemo(() => {
    if (!selectedMember) return [];
    return pointTransactions
      .filter((tx) => tx.memberId === selectedMember.id)
      .slice()
      .reverse();
  }, [pointTransactions, selectedMember]);

  const totalPoolPoints = members.reduce((s, m) => s + m.points, 0);
  const premiumCount = members.filter((m) => m.tier === 'gold' || m.tier === 'vip').length;
  const totalMemberSpend = members.reduce((s, m) => s + m.totalSpent, 0);

  const openNewMember = () => {
    setEditingMember(null);
    setMName('');
    setMPhone('');
    setMEmail('');
    setMBirthday('');
    setMFavNote('');
    setMemberModalOpen(true);
  };

  const openEditMember = (m: Member) => {
    setEditingMember(m);
    setMName(m.name);
    setMPhone(m.phone);
    setMEmail(m.email || '');
    setMBirthday(m.birthday || '');
    setMFavNote(m.favoriteNote || '');
    setMemberModalOpen(true);
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedName = normalizeMemberFullName(mName) || mName.trim();
    const parsedSave = parseMemberName(normalizedName);
    if (!parsedSave.coreName || !hasMemberGenderTitle(normalizedName) || mPhone.trim().length < 4) {
      return;
    }
    if (editingMember && !canEdit) return;
    if (!editingMember && !canCreate) return;
    setBusy(true);
    try {
      if (editingMember) {
        await updateMember(editingMember.id, {
          name: normalizedName,
          phone: mPhone.trim(),
          email: mEmail.trim(),
          birthday: mBirthday.trim(),
          favoriteNote: mFavNote.trim(),
        });
      } else {
        const created = await createMember({
          name: normalizedName,
          phone: mPhone.trim(),
          email: mEmail.trim() || undefined,
          birthday: mBirthday.trim() || undefined,
          favoriteNote: mFavNote.trim() || undefined,
        });
        setSelectedId(created.id);
      }
      setMemberModalOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const handleQuickAssignTitle = async (member: Member, title: MemberTitle) => {
    if (!canEdit || busy) return;
    const nextName = applyMemberTitle(member.name, title).trim();
    if (!nextName || nextName === member.name) return;
    setBusy(true);
    try {
      await updateMember(member.id, { name: nextName });
    } finally {
      setBusy(false);
    }
  };

  const handleAdjustPoints = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !selectedMember || ptsAmount <= 0) return;
    setBusy(true);
    try {
      await adjustMemberPoints({
        memberId: selectedMember.id,
        type: ptsType,
        pointsDelta: ptsAmount,
        note: ptsNote.trim() || (ptsType === 'bonus' ? 'Staff Bonus' : 'Manual Adjustment'),
      });
      setPtsModalOpen(false);
      setPtsNote('');
    } finally {
      setBusy(false);
    }
  };

  const handleExportMembersCsv = () => {
    const headers = [
      '#',
      tr(language, 'ລະຫັດສະມາຊິກ', 'Member Code'),
      tr(language, 'ຊື່ ແລະ ນາມສະກຸນ', 'Name'),
      tr(language, 'ເບີໂທ', 'Phone'),
      tr(language, 'ອີເມວ', 'Email'),
      tr(language, 'ລະດັບ', 'Tier'),
      tr(language, 'ປະເພດສະມາຊິກ', 'Member Type'),
      tr(language, 'ຄະແນນຄົງເຫຼືອ', 'Active Points'),
      tr(language, 'ຄະແນນສະສົມລວມ', 'Lifetime Points'),
      `${tr(language, 'ມູນຄ່າຄະແນນ', 'Points Value')} (${baseCurrency})`,
      `${tr(language, 'ຍອດໃຊ້ຈ່າຍລວມ', 'Total Spent')} (${baseCurrency})`,
      tr(language, 'ຈຳນວນຄັ້ງມາ', 'Visits'),
      tr(language, 'ວັນເກີດ', 'Birthday'),
      tr(language, 'ເມນູ/ໝາຍເຫດ', 'Favorite Note'),
      tr(language, 'ມາລ່າສຸດ', 'Last Visit'),
      tr(language, 'ສະຖານະ', 'Status'),
    ];
    const rows = filteredMembers.map((m, idx) => [
      idx + 1,
      m.memberCode,
      m.name,
      m.phone,
      m.email || '',
      m.tier.toUpperCase(),
      isReturningMember(m)
        ? tr(language, 'ສະມາຊິກເກົ່າ', 'Returning Member')
        : tr(language, 'ສະມາຊິກໃໝ່', 'New Member'),
      m.points,
      m.lifetimePoints,
      Math.round(m.points * loyalty.pointValueBase),
      Math.round(m.totalSpent),
      m.visitCount,
      m.birthday || '',
      m.favoriteNote || '',
      m.lastVisitAtMs ? formatDateYYYYMMDD(m.lastVisitAtMs) : '',
      m.isActive ? tr(language, 'ໃຊ້ງານ', 'Active') : tr(language, 'ປິດໃຊ້ງານ', 'Inactive'),
    ]);
    downloadCsv(`members_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  const handleExportMemberHistoryCsv = () => {
    if (!selectedMember) return;
    const headers = [
      '#',
      tr(language, 'ວັນທີ', 'Date'),
      tr(language, 'ລະຫັດສະມາຊິກ', 'Member Code'),
      tr(language, 'ຊື່ສະມາຊິກ', 'Member Name'),
      tr(language, 'ປະເພດ', 'Type'),
      tr(language, 'ຄະແນນ (+/-)', 'Points Delta'),
      tr(language, 'ຄົງເຫຼືອ', 'Balance After'),
      tr(language, 'ເລກບິນ', 'Order No.'),
      tr(language, 'ໝາຍເຫດ', 'Note'),
    ];
    const rows = memberTransactions.map((tx, idx) => [
      idx + 1,
      formatDateYYYYMMDD(timestampToMs(tx.createdAt)),
      selectedMember.memberCode,
      selectedMember.name,
      tx.type.toUpperCase(),
      tx.pointsDelta,
      tx.balanceAfter,
      tx.orderNumber || '',
      tx.note || '',
    ]);
    downloadCsv(
      `member_points_${selectedMember.memberCode}_${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      rows
    );
  };

  return (
    <div className="space-y-5">
      {/* Summary KPI Strip */}
      <div className="grid grid-cols-4 gap-3">
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4">
          <div className="text-xs text-[#6B756D]">{tr(language, 'ສະມາຊິກທັງໝົດ', 'Total Members')}</div>
          <div className="font-mono-num text-2xl font-bold text-[#1A241E] mt-1">{members.length}</div>
        </div>
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4">
          <div className="text-xs text-[#6B756D]">{tr(language, 'ຄະແນນສະສົມຄົງເຫຼືອ', 'Active Points Pool')}</div>
          <div className="font-mono-num text-2xl font-bold text-[#14532D] mt-1">
            {totalPoolPoints.toLocaleString('en-US')}
          </div>
        </div>
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4">
          <div className="text-xs text-[#6B756D]">{tr(language, 'ສະມາຊິກ Gold & VIP', 'Gold & VIP Tiers')}</div>
          <div className="font-mono-num text-2xl font-bold text-[#B45309] mt-1">{premiumCount}</div>
        </div>
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-4">
          <div className="text-xs text-[#6B756D]">{tr(language, 'ຍອດໃຊ້ຈ່າຍສະມາຊິກລວມ', 'Member Spend')}</div>
          <div className="font-mono-num text-xl sm:text-2xl font-bold text-[#1A241E] mt-1">
            {formatMoney(totalMemberSpend, baseCurrency)}
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="bg-white border border-[#E5DFD3] rounded-2xl p-3.5 flex flex-nowrap items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1.5 shrink-0">
          {(['all', 'bronze', 'silver', 'gold', 'vip'] as const).map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => setTierFilter(tier)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border uppercase whitespace-nowrap shrink-0 cursor-pointer ${
                tierFilter === tier
                  ? 'bg-[#14532D] text-white border-[#14532D]'
                  : 'bg-[#FAF7F2] text-[#4B554E] border-[#E5DFD3]'
              }`}
            >
              {tier === 'all' ? tr(language, 'ທຸກລະດັບ', 'All Tiers') : tier}
            </button>
          ))}
          <span className="h-5 w-px bg-[#E5DFD3] mx-0.5 inline-block shrink-0" />
          {(
            [
              { id: 'all', label: tr(language, `ທັງໝົດ (${members.length})`, `All (${members.length})`) },
              { id: 'new', label: tr(language, `ສະມາຊິກໃໝ່ (${newMemberCount})`, `New (${newMemberCount})`) },
              {
                id: 'returning',
                label: tr(
                  language,
                  `ສະມາຊິກເກົ່າ (${returningMemberCount})`,
                  `Returning (${returningMemberCount})`
                ),
              },
            ] as const
          ).map((vt) => (
            <button
              key={vt.id}
              type="button"
              onClick={() => setVisitTypeFilter(vt.id)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 cursor-pointer ${
                visitTypeFilter === vt.id
                  ? vt.id === 'new'
                    ? 'bg-sky-700 text-white border-sky-700'
                    : vt.id === 'returning'
                      ? 'bg-[#14532D] text-white border-[#14532D]'
                      : 'bg-[#1A241E] text-white border-[#1A241E]'
                  : 'bg-white text-[#4B554E] border-[#E5DFD3] hover:bg-[#FAF7F2]'
              }`}
            >
              {vt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0 justify-end">
          <div className="relative w-44 shrink-0">
            <Search className="w-4 h-4 text-[#6B756D] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr(language, 'ຊອກຊື່, ເບີໂທ, ລະຫັດ...', 'Search name, phone, code...')}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-xs"
            />
          </div>

          <button
            type="button"
            onClick={handleExportMembersCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#3E4740] hover:bg-[#FAF7F2] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {tr(language, 'ສົ່ງອອກ CSV', 'Export CSV')}
          </button>

          {canCreate && (
            <button
              type="button"
              onClick={openNewMember}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {tr(language, 'ເພີ່ມສະມາຊິກ', 'New Member')}
            </button>
          )}
        </div>
      </div>

      {/* Directory + Detail Split */}
      <div className="grid grid-cols-12 gap-4 items-start">
        {/* Directory */}
        <div className="col-span-7 bg-white border border-[#E5DFD3] rounded-2xl overflow-hidden">
          {filteredMembers.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#6B756D]">
              <Sparkles className="w-8 h-8 mx-auto mb-2 text-[#B8AF9E]" />
              {tr(language, 'ຍັງບໍ່ພົບສະມາຊິກທີ່ຄົ້ນຫາ', 'No members match your filter')}
            </div>
          ) : (
            <div className="divide-y divide-[#F0EAE0]">
              {filteredMembers.map((m) => {
                const active = selectedMember?.id === m.id;
                const parsedM = parseMemberName(m.name);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedId(m.id)}
                    className={`w-full p-4 flex items-center justify-between gap-3 text-left transition cursor-pointer ${
                      active ? 'bg-[#14532D]/5' : 'hover:bg-[#FAF7F2]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-nowrap overflow-hidden">
                        {parsedM.prefix ? (
                          <span
                            className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${getMemberTitleBadgeClass(parsedM.gender)}`}
                          >
                            {parsedM.prefix}
                          </span>
                        ) : (
                          <span
                            className="px-1.5 py-0.5 rounded-md border text-[10px] font-bold shrink-0 bg-amber-50 border-amber-300 text-[#92400E] whitespace-nowrap"
                            title={tr(language, 'ຍັງບໍ່ໄດ້ລະບຸຄຳນຳໜ້າ ທ້າວ/ນາງ/Mr/Ms', 'Missing Mr/Ms title')}
                          >
                            {tr(language, 'ບໍ່ລະບຸເພດ', 'No title')}
                          </span>
                        )}
                        <span className="font-bold text-sm text-[#1A241E] truncate">
                          {parsedM.coreName || m.name}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap shrink-0 ${
                            isReturningMember(m)
                              ? 'bg-emerald-50 border-emerald-300 text-[#14532D]'
                              : 'bg-sky-50 border-sky-300 text-sky-900'
                          }`}
                        >
                          {isReturningMember(m)
                            ? tr(language, 'ສະມາຊິກເກົ່າ', 'Returning')
                            : tr(language, 'ສະມາຊິກໃໝ່', 'New')}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase shrink-0 ${TIER_COLORS[m.tier]}`}
                        >
                          {m.tier}
                        </span>
                      </div>
                      <div className="text-xs text-[#6B756D] font-mono-num mt-0.5 flex items-center gap-2">
                        <span>{m.memberCode}</span>
                        <span>·</span>
                        <span>{m.phone}</span>
                        <span>·</span>
                        <span>
                          {m.visitCount} {tr(language, 'ຄັ້ງ', 'visits')}
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono-num text-base font-bold text-[#14532D]">
                        {m.points} pts
                      </div>
                      <div className="font-mono-num text-[11px] text-[#6B756D]">
                        {formatMoney(m.totalSpent, baseCurrency)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Member Detail & Points Ledger */}
        <div className="col-span-5 bg-white border border-[#E5DFD3] rounded-2xl p-5 space-y-5">
          {!selectedMember ? (
            <div className="py-12 text-center text-sm text-[#6B756D]">
              {tr(language, 'ເລືອກສະມາຊິກເພື່ອເບິ່ງລາຍລະອຽດ', 'Select a member to inspect details')}
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-mono-num text-xs font-bold text-[#B45309]">
                    {selectedMember.memberCode}
                  </div>
                  {(() => {
                    const pm = parseMemberName(selectedMember.name);
                    return (
                      <div className="flex items-center gap-2 flex-wrap mt-0.5">
                        {pm.prefix ? (
                          <span
                            className={`px-2 py-0.5 rounded-lg border text-xs font-bold ${getMemberTitleBadgeClass(pm.gender)}`}
                          >
                            {pm.prefix}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-lg border text-[11px] font-bold bg-amber-50 border-amber-300 text-[#92400E]">
                            {tr(language, 'ຍັງບໍ່ລະບຸເພດ', 'No title')}
                          </span>
                        )}
                        <h2 className="text-lg font-bold text-[#1A241E]">
                          {pm.coreName || selectedMember.name}
                        </h2>
                      </div>
                    );
                  })()}
                  <div className="text-xs text-[#5C665E] font-mono-num flex items-center gap-1.5 mt-1">
                    <Phone className="w-3.5 h-3.5" />
                    {selectedMember.phone}
                  </div>
                  {canEdit && !hasMemberGenderTitle(selectedMember.name) && (
                    <div className="mt-2 p-2 rounded-xl bg-amber-50 border border-amber-300 flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] font-bold text-[#92400E]">
                        {tr(language, 'ກົດເພີ່ມຄຳນຳໜ້າ:', 'Set title:')}
                      </span>
                      {MEMBER_TITLE_OPTIONS.map((title) => (
                        <button
                          key={title}
                          type="button"
                          disabled={busy}
                          onClick={() => void handleQuickAssignTitle(selectedMember, title)}
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-bold cursor-pointer transition disabled:opacity-40 ${
                            title === 'ນາງ' || title === 'Ms'
                              ? 'bg-white border-rose-300 text-rose-800 hover:bg-rose-600 hover:text-white'
                              : 'bg-white border-sky-300 text-sky-900 hover:bg-sky-700 hover:text-white'
                          }`}
                        >
                          + {title}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <span
                    className={`px-3 py-1 rounded-xl border text-xs font-bold uppercase ${TIER_COLORS[selectedMember.tier]}`}
                  >
                    {selectedMember.tier}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold whitespace-nowrap ${
                      isReturningMember(selectedMember)
                        ? 'bg-emerald-50 border-emerald-300 text-[#14532D]'
                        : 'bg-sky-50 border-sky-300 text-sky-900'
                    }`}
                  >
                    {isReturningMember(selectedMember)
                      ? tr(language, 'ສະມາຊິກເກົ່າ', 'Returning Member')
                      : tr(language, 'ສະມາຊິກໃໝ່', 'New Member')}
                  </span>
                </div>
              </div>

              {/* Tier Progress */}
              {(() => {
                const prog = getNextTierInfo(selectedMember.lifetimePoints, loyalty);
                const tierRule = loyalty.tiers[selectedMember.tier];
                return (
                  <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#1A241E]">
                        {tr(
                          language,
                          `ສິດທິປະໂຫຍດ: ຫຼຸດ ${tierRule.discountPct}% · ສະສົມ ×${tierRule.earnMultiplier}`,
                          `Perks: ${tierRule.discountPct}% Off · Earn ×${tierRule.earnMultiplier}`
                        )}
                      </span>
                      <span className="font-mono-num font-bold text-[#14532D]">
                        {selectedMember.lifetimePoints} lifetime pts
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#E5DFD3] overflow-hidden">
                      <div
                        className="h-full bg-[#14532D] transition-all"
                        style={{ width: `${prog.progressPct}%` }}
                      />
                    </div>
                    <div className="text-[11px] text-[#6B756D]">
                      {prog.nextTier
                        ? tr(
                            language,
                            `ອີກ ${prog.remaining} ຄະແນນ ຈະເລື່ອນລະດັບເປັນ ${prog.nextTier.toUpperCase()}`,
                            `${prog.remaining} pts to reach ${prog.nextTier.toUpperCase()}`
                          )
                        : tr(language, 'ລະດັບສູງສຸດ VIP ແລ້ວ!', 'Maximum VIP Tier reached!')}
                    </div>
                  </div>
                );
              })()}

              {/* Stats Grid */}
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="p-3 rounded-xl border border-[#E5DFD3]">
                  <div className="text-[11px] text-[#6B756D]">{tr(language, 'ຄະແນນໃຊ້ໄດ້', 'Points')}</div>
                  <div className="font-mono-num text-lg font-bold text-[#14532D]">{selectedMember.points}</div>
                </div>
                <div className="p-3 rounded-xl border border-[#E5DFD3]">
                  <div className="text-[11px] text-[#6B756D]">{tr(language, 'ຈຳນວນຄັ້ງມາ', 'Visits')}</div>
                  <div className="font-mono-num text-lg font-bold text-[#1A241E]">{selectedMember.visitCount}</div>
                </div>
                <div className="p-3 rounded-xl border border-[#E5DFD3]">
                  <div className="text-[11px] text-[#6B756D]">{tr(language, 'ມູນຄ່າຄະແນນ', 'Value')}</div>
                  <div className="font-mono-num text-sm font-bold text-[#B45309] mt-0.5">
                    {formatMoney(selectedMember.points * loyalty.pointValueBase, baseCurrency)}
                  </div>
                </div>
              </div>

              {selectedMember.favoriteNote && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  <strong className="font-bold">{tr(language, 'ເມນູປະຈຳ:', 'Favorite:')}</strong>{' '}
                  {selectedMember.favoriteNote}
                </div>
              )}

              {canEdit && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPtsType('bonus');
                      setPtsAmount(20);
                      setPtsNote('');
                      setPtsModalOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224] cursor-pointer"
                  >
                    <Gift className="w-3.5 h-3.5" />
                    {tr(language, 'ເພີ່ມ / ແລກຄະແນນ', 'Bonus / Redeem')}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditMember(selectedMember)}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-[#E5DFD3] text-xs font-bold hover:bg-[#FAF7F2] cursor-pointer"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    {tr(language, 'ແກ້ໄຂຂໍ້ມູນ', 'Edit Profile')}
                  </button>
                </div>
              )}

              {/* Points History Ledger */}
              <div className="space-y-2.5 pt-2 border-t border-[#E5DFD3]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#1A241E]">
                    <History className="w-3.5 h-3.5 text-[#14532D]" />
                    {tr(language, 'ປະຫວັດຄະແນນສະມາຊິກ', 'Points History')}
                  </div>
                  {memberTransactions.length > 0 && (
                    <button
                      type="button"
                      onClick={handleExportMemberHistoryCsv}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E5DFD3] bg-white text-[11px] font-bold text-[#3E4740] hover:bg-[#FAF7F2] cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      CSV
                    </button>
                  )}
                </div>
                {memberTransactions.length === 0 ? (
                  <p className="text-xs text-[#6B756D]">{tr(language, 'ຍັງບໍ່ມີລາຍການເຄື່ອນໄຫວ', 'No point activity yet')}</p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {memberTransactions.map((tx) => (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#1A241E] truncate">
                            {tx.note || tx.type.toUpperCase()}
                          </div>
                          {tx.orderNumber && (
                            <div className="font-mono-num text-[11px] text-[#6B756D]">{tx.orderNumber}</div>
                          )}
                        </div>
                        <div className="text-right font-mono-num shrink-0">
                          <div
                            className={`font-bold ${
                              tx.pointsDelta >= 0 ? 'text-[#14532D]' : 'text-[#B45309]'
                            }`}
                          >
                            {tx.pointsDelta >= 0 ? `+${tx.pointsDelta}` : tx.pointsDelta} pts
                          </div>
                          <div className="text-[10px] text-[#6B756D]">Bal: {tx.balanceAfter}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Create / Edit Member Modal */}
      <DraggableModal
        open={memberModalOpen}
        onClose={() => setMemberModalOpen(false)}
        title={
          editingMember
            ? tr(language, 'ແກ້ໄຂຂໍ້ມູນສະມາຊິກ', 'Edit Member Profile')
            : tr(language, 'ສະໝັກສະມາຊິກໃໝ່', 'Register New Member')
        }
      >
        <form onSubmit={handleSaveMember} className="space-y-3.5">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
              <label className="text-xs font-semibold">
                {tr(language, 'ຄຳນຳໜ້າ * (ບັງຄັບ) & ຊື່ສະມາຊິກ *', 'Title * (required) & Name *')}
              </label>
              <div className="inline-flex items-center gap-1">
                {MEMBER_TITLE_OPTIONS.map((title) => {
                  const active = parseMemberName(mName).prefix.toLowerCase() === title.toLowerCase();
                  return (
                    <button
                      key={title}
                      type="button"
                      onClick={() => setMName((prev) => applyMemberTitle(prev, title))}
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-bold cursor-pointer transition ${
                        active
                          ? title === 'ນາງ' || title === 'Ms'
                            ? 'bg-rose-600 border-rose-600 text-white'
                            : 'bg-sky-700 border-sky-700 text-white'
                          : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#4B554E] hover:bg-[#EFE9DD]'
                      }`}
                    >
                      {title}
                    </button>
                  );
                })}
              </div>
            </div>
            <input
              required
              value={mName}
              onChange={(e) => setMName(e.target.value)}
              placeholder={tr(language, 'ເຊັ່ນ: ທ້າວ ນ້ອຍ ຫຼື ນາງ ນ້ອຍ', 'e.g. Mr Noy or Ms Noy')}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
            />
            {!hasMemberGenderTitle(mName) && (
              <p className="text-[11px] font-semibold text-amber-700 mt-1">
                {tr(
                  language,
                  '⚠️ ກະລຸນາກົດເລືອກ ຫຼື ພິມຄຳນຳໜ້າ (ທ້າວ / ນາງ / Mr / Ms) ເພື່ອແຍກເພດ',
                  '⚠️ Please select or type a title (ທ້າວ / ນາງ / Mr / Ms) to identify gender'
                )}
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ເບີໂທ *', 'Phone *')}</label>
              <input
                required
                minLength={4}
                value={mPhone}
                onChange={(e) => setMPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ວັນເດືອນປີເກີດ', 'Birthday')}</label>
              <input
                type="date"
                value={mBirthday}
                onChange={(e) => setMBirthday(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{tr(language, 'ອີເມວ (ຖ້າມີ)', 'Email (Optional)')}</label>
            <input
              type="email"
              value={mEmail}
              onChange={(e) => setMEmail(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{tr(language, 'ເມນູທີ່ລູກຄ້າມັກ', 'Favorite Order Note')}</label>
            <input
              value={mFavNote}
              onChange={(e) => setMFavNote(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
            />
          </div>
          {!editingMember && loyalty.welcomeBonusPoints > 0 && (
            <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] text-xs text-[#14532D] flex items-center gap-2">
              <Award className="w-4 h-4 text-[#B45309] shrink-0" />
              {tr(
                language,
                `ສະມາຊິກໃໝ່ຈະໄດ້ຮັບຄະແນນຕ້ອນຮັບທັນທີ +${loyalty.welcomeBonusPoints} ຄະແນນ`,
                `New members automatically receive +${loyalty.welcomeBonusPoints} welcome bonus points`
              )}
            </div>
          )}
          <button
            type="submit"
            disabled={
              busy ||
              !hasMemberGenderTitle(mName) ||
              !parseMemberName(mName).coreName ||
              mPhone.trim().length < 4
            }
            className="w-full py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {tr(language, 'ບັນທຶກສະມາຊິກ', 'Save Member')}
          </button>
        </form>
      </DraggableModal>

      {/* Adjust / Bonus Points Modal */}
      <DraggableModal
        open={ptsModalOpen}
        onClose={() => setPtsModalOpen(false)}
        title={tr(language, 'ຈັດການຄະແນນສະມາຊິກ', 'Adjust Member Points')}
        subtitle={selectedMember?.name}
      >
        <form onSubmit={handleAdjustPoints} className="space-y-3.5">
          <div className="grid grid-cols-3 gap-2">
            {(['bonus', 'redeem', 'adjust'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setPtsType(t)}
                className={`py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                  ptsType === t ? 'bg-[#14532D] text-white border-[#14532D]' : 'border-[#E5DFD3]'
                }`}
              >
                {t === 'bonus'
                  ? tr(language, '+ ໂບນັດ', '+ Bonus')
                  : t === 'redeem'
                  ? tr(language, '- ແລກລາງວັນ', '- Redeem')
                  : tr(language, 'ປັບຍອດ', 'Adjust')}
              </button>
            ))}
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{tr(language, 'ຈຳນວນຄະແນນ', 'Points Amount')}</label>
            <FormattedNumberInput
              value={ptsAmount}
              onChange={setPtsAmount}
              min={1}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{tr(language, 'ເຫດຜົນ / ໝາຍເຫດ *', 'Reason / Note *')}</label>
            <input
              required
              value={ptsNote}
              onChange={(e) => setPtsNote(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
              placeholder={tr(language, 'ຕົວຢ່າງ: ແລກຈອກຟຣີ ຫຼື ໂບນັດວັນເກີດ', 'e.g. Free drink redemption or Birthday bonus')}
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold"
          >
            {tr(language, 'ຢືນຢັນ', 'Confirm Points Update')}
          </button>
        </form>
      </DraggableModal>
    </div>
  );
};
