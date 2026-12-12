import React, { useMemo, useState } from 'react';
import {
  CalendarCheck,
  Check,
  ChefHat,
  Clock,
  Edit3,
  ExternalLink,
  Monitor,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { DiningTable, ReservationStatus, TableReservation } from '../types/cafe';
import { formatMoney } from '../utils/cafeMath';
import { tr } from '../constants/i18n';
import { DraggableModal } from './DraggableModal';
import { ConfirmModal } from './ConfirmModal';
import { CustomerDisplayLauncherModal } from './CustomerDisplayLauncherModal';
import { FormattedNumberInput } from './FormattedNumberInput';
import { ReservationEditModal } from './ReservationEditModal';
import { syncEnFromLo } from '../utils/laoAutoFill';

interface Props {
  onOpenTableInPos: (tableId: string) => void;
}

export const TablesView: React.FC<Props> = ({ onOpenTableInPos }) => {
  const {
    language,
    activeBranchId,
    branches,
    settings,
    tables,
    reservations,
    orders,
    hasPermission,
    saveTable,
    deleteTable,
    updateTableStatus,
    updateTableGuests,
    createStaffReservation,
    updateReservationStatus,
    updateReservationDetails,
    fireReservationPreOrderToKitchen,
  } = useCafe();

  const [tab, setTab] = useState<'floor' | 'reservations'>('floor');
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [notice, setNotice] = useState<string | null>(null);

  // Table modal
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<DiningTable | null>(null);
  const [tCode, setTCode] = useState('');
  const [tNameLo, setTNameLo] = useState('');
  const [tName, setTName] = useState('');
  const [tZoneLo, setTZoneLo] = useState('ໃນຮ້ານ');
  const [tZone, setTZone] = useState('Indoor');
  const [tSeats, setTSeats] = useState(4);
  const [deleteTarget, setDeleteTarget] = useState<DiningTable | null>(null);

  // Reservation modal
  const [resModalOpen, setResModalOpen] = useState(false);
  const [resTableId, setResTableId] = useState('');
  const [resGuestName, setResGuestName] = useState('');
  const [resGuestPhone, setResGuestPhone] = useState('');
  const [resDate, setResDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [resTime, setResTime] = useState('12:00');
  const [resGuests, setResGuests] = useState(2);
  const [resNote, setResNote] = useState('');
  const [editingRes, setEditingRes] = useState<TableReservation | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [tableScreenLauncherOpen, setTableScreenLauncherOpen] = useState(false);

  const canCreateTable = hasPermission('tables', 'create');
  const canEditTable = hasPermission('tables', 'edit');
  const canDeleteTable = hasPermission('tables', 'delete');
  const canOpenPos = hasPermission('pos', 'view');

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3200);
  };

  const branchTables = useMemo(
    () =>
      tables
        .filter((t) => !activeBranchId || t.branchId === activeBranchId)
        .slice()
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [tables, activeBranchId]
  );

  const zones = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of branchTables) {
      map.set(t.zone, language === 'lo' ? t.zoneLo || t.zone : t.zone);
    }
    return Array.from(map.entries());
  }, [branchTables, language]);

  const filteredTables = useMemo(
    () =>
      zoneFilter === 'all'
        ? branchTables
        : branchTables.filter((t) => t.zone === zoneFilter),
    [branchTables, zoneFilter]
  );

  const branchReservations = useMemo(
    () =>
      reservations
        .filter((r) => !activeBranchId || r.branchId === activeBranchId)
        .slice()
        .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)),
    [reservations, activeBranchId]
  );

  const openNewTable = () => {
    setEditingTable(null);
    const nextNum = branchTables.length + 1;
    setTCode(`T${nextNum}`);
    setTNameLo(`ໂຕະ ${nextNum}`);
    setTName(`Table ${nextNum}`);
    setTZoneLo('ໃນຮ້ານ');
    setTZone('Indoor');
    setTSeats(4);
    setTableModalOpen(true);
  };

  const openEditTable = (t: DiningTable) => {
    setEditingTable(t);
    setTCode(t.code);
    setTNameLo(t.nameLo || t.name);
    setTName(t.name);
    setTZoneLo(t.zoneLo || t.zone);
    setTZone(t.zone);
    setTSeats(t.seats);
    setTableModalOpen(true);
  };

  const handleSaveTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tCode.trim()) return;
    await saveTable({
      id: editingTable?.id,
      branchId: editingTable?.branchId || activeBranchId || branches[0]?.id || 'branch_main',
      code: tCode.trim(),
      nameLo: tNameLo.trim() || tName.trim() || tCode.trim(),
      name: tName.trim() || tNameLo.trim() || tCode.trim(),
      zoneLo: tZoneLo.trim() || tZone.trim() || 'ໃນຮ້ານ',
      zone: tZone.trim() || tZoneLo.trim() || 'Indoor',
      seats: tSeats,
    });
    setTableModalOpen(false);
    showNotice(tr(language, 'ບັນທຶກຂໍ້ມູນໂຕະສຳເລັດ!', 'Table saved!'));
  };

  const handleCreateReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    const tbl = branchTables.find((t) => t.id === resTableId) || branchTables[0];
    if (!tbl || !resGuestName.trim() || resGuestPhone.trim().length < 4) return;
    await createStaffReservation({
      branchId: tbl.branchId,
      tableId: tbl.id,
      tableCode: tbl.code,
      tableName: language === 'lo' ? tbl.nameLo || tbl.name : tbl.name,
      zone: language === 'lo' ? tbl.zoneLo || tbl.zone : tbl.zone,
      guestName: resGuestName.trim(),
      guestPhone: resGuestPhone.trim(),
      date: resDate,
      time: resTime,
      guests: resGuests,
      note: resNote.trim() || undefined,
      status: 'confirmed',
    });
    setResModalOpen(false);
    setResGuestName('');
    setResGuestPhone('');
    setResNote('');
    showNotice(tr(language, 'ສ້າງການຈອງໂຕະສຳເລັດ!', 'Reservation created!'));
  };

  const activeOrderForTable = (t: DiningTable) => {
    if (t.currentOrderId) {
      const found = orders.find((o) => o.id === t.currentOrderId && o.status !== 'cancelled');
      if (found) return found;
    }
    return orders.find(
      (o) =>
        o.tableId === t.id &&
        o.status !== 'completed' &&
        o.status !== 'cancelled'
    );
  };

  return (
    <div className="space-y-4">
      {notice && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-[#E5DFD3]">
        <div>
          <h1 className="text-lg font-extrabold text-[#1A241E] flex items-center gap-2">
            <UtensilsCrossed className="w-5 h-5 text-[#14532D]" />
            {tr(language, 'ຜັງໂຕະ & ການຈອງລ່ວງໜ້າ', 'Floor Plan & Reservations')}
          </h1>
          <p className="text-xs text-[#6B756D]">
            {tr(
              language,
              'ກົດເປີດໂຕະເພື່ອສັ່ງອາຫານໃນ POS, ກວດສອບອໍເດີລ່ວງໜ້າ ຫຼື ຈັດການໂຕະ',
              'Click any table to open POS, manage reservations, or configure floor layout'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-[#FAF7F2] p-1 border border-[#E5DFD3]">
            <button
              type="button"
              onClick={() => setTab('floor')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                tab === 'floor' ? 'bg-[#14532D] text-white' : 'text-[#5C665E]'
              }`}
            >
              {tr(language, 'ຜັງໂຕະ', 'Floor')} ({branchTables.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('reservations')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                tab === 'reservations' ? 'bg-[#14532D] text-white' : 'text-[#5C665E]'
              }`}
            >
              {tr(language, 'ການຈອງ', 'Bookings')} (
              {
                branchReservations.filter(
                  (r) => r.status === 'pending' || r.status === 'confirmed'
                ).length
              }
              )
            </button>
          </div>

          <button
            type="button"
            onClick={() => setTableScreenLauncherOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-[#14532D] text-xs font-bold hover:bg-emerald-100 cursor-pointer"
          >
            <Monitor className="w-3.5 h-3.5" />
            {tr(language, 'ຈໍໂຕະໜ້າຮ້ານ (HDMI / USB / ໄຮ້ສາຍ)', 'Lobby Screen (HDMI / USB / QR)')}
          </button>

          {canCreateTable && (
            <>
              <button
                type="button"
                onClick={() => {
                  setResTableId(branchTables[0]?.id || '');
                  setResModalOpen(true);
                }}
                disabled={branchTables.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-violet-300 bg-violet-50 text-violet-800 text-xs font-bold hover:bg-violet-100 disabled:opacity-50 cursor-pointer"
              >
                <CalendarCheck className="w-3.5 h-3.5" />
                {tr(language, 'ຈອງໂຕະໃໝ່', 'New Booking')}
              </button>
              <button
                type="button"
                onClick={openNewTable}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#166534] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {tr(language, 'ເພີ່ມໂຕະ', 'Add Table')}
              </button>
            </>
          )}
        </div>
      </div>

      {tab === 'floor' && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoneFilter('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                zoneFilter === 'all'
                  ? 'bg-[#241712] text-white border-[#241712]'
                  : 'bg-white text-[#5C665E] border-[#E5DFD3]'
              }`}
            >
              {tr(language, 'ທຸກໂຊນ', 'All Zones')} ({branchTables.length})
            </button>
            {zones.map(([zKey, zLabel]) => (
              <button
                key={zKey}
                type="button"
                onClick={() => setZoneFilter(zKey)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                  zoneFilter === zKey
                    ? 'bg-[#241712] text-white border-[#241712]'
                    : 'bg-white text-[#5C665E] border-[#E5DFD3]'
                }`}
              >
                {zLabel}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {filteredTables.map((t) => {
              const ord = activeOrderForTable(t);
              const statusStyle =
                t.status === 'available'
                  ? 'border-emerald-300 bg-white'
                  : t.status === 'occupied'
                  ? 'border-amber-400 bg-amber-50/50'
                  : t.status === 'billing'
                  ? 'border-rose-400 bg-rose-50/50'
                  : t.status === 'reserved'
                  ? 'border-violet-400 bg-violet-50/50'
                  : 'border-sky-400 bg-sky-50/50';

              const statusBadge =
                t.status === 'available'
                  ? 'bg-emerald-100 text-emerald-800'
                  : t.status === 'occupied'
                  ? 'bg-amber-100 text-amber-900'
                  : t.status === 'billing'
                  ? 'bg-rose-100 text-rose-800'
                  : t.status === 'reserved'
                  ? 'bg-violet-100 text-violet-800'
                  : 'bg-sky-100 text-sky-800';

              const statusLabel =
                t.status === 'available'
                  ? tr(language, 'ວ່າງ', 'Available')
                  : t.status === 'occupied'
                  ? tr(language, 'ມີລູກຄ້າ', 'Occupied')
                  : t.status === 'billing'
                  ? tr(language, 'ລໍຖ້າເກັບເງິນ', 'Billing')
                  : t.status === 'reserved'
                  ? tr(language, 'ຈອງແລ້ວ', 'Reserved')
                  : tr(language, 'ກຳລັງອະນາໄມ', 'Cleaning');

              return (
                <div
                  key={t.id}
                  className={`p-4 rounded-2xl border-2 flex flex-col justify-between gap-3 ${statusStyle}`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-lg font-extrabold font-mono-num text-[#1A241E]">
                            {t.code}
                          </span>
                          <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${statusBadge}`}>
                            {statusLabel}
                          </span>
                        </div>
                        <div className="text-sm font-bold text-[#241712] mt-0.5">
                          {language === 'lo' ? t.nameLo || t.name : t.name}
                        </div>
                        <div className="text-[11px] text-[#6B756D]">
                          {language === 'lo' ? t.zoneLo || t.zone : t.zone} · {t.seats}{' '}
                          {tr(language, 'ບ່ອນນັ່ງ', 'seats')}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        {canEditTable && (
                          <button
                            type="button"
                            onClick={() => openEditTable(t)}
                            className="p-1.5 rounded-lg border border-[#E5DFD3] bg-white text-[#5C665E] hover:text-[#1A241E] cursor-pointer"
                            title={tr(language, 'ແກ້ໄຂໂຕະ', 'Edit table')}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDeleteTable && t.status === 'available' && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(t)}
                            className="p-1.5 rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50 cursor-pointer"
                            title={tr(language, 'ລົບໂຕະ', 'Delete table')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {ord && (
                      <div className="mt-2.5 p-2.5 rounded-xl bg-white/90 border border-[#E5DFD3] text-xs space-y-1">
                        <div className="flex items-center justify-between font-bold">
                          <span className="font-mono-num text-[#14532D]">{ord.orderNumber}</span>
                          <span className="font-mono-num text-[#1A241E]">
                            {formatMoney(ord.dueAmount ?? ord.netTotal, settings.baseCurrency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-[#6B756D]">
                          <span>
                            {ord.items.filter((i) => !i.voided).reduce((s, i) => s + i.qty, 0)}{' '}
                            {tr(language, 'ລາຍການ', 'items')}
                          </span>
                          {canEditTable && (
                            <div className="flex items-center gap-1">
                              <Users className="w-3 h-3" />
                              <button
                                type="button"
                                onClick={() =>
                                  void updateTableGuests(t.id, Math.max(1, (t.actualGuests || 1) - 1))
                                }
                                className="px-1.5 rounded bg-[#FAF7F2] border border-[#E5DFD3] cursor-pointer"
                              >
                                -
                              </button>
                              <span className="font-mono-num font-bold">{t.actualGuests || 1}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  void updateTableGuests(t.id, (t.actualGuests || 1) + 1)
                                }
                                className="px-1.5 rounded bg-[#FAF7F2] border border-[#E5DFD3] cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#E5DFD3]/70">
                    {t.status === 'cleaning' && canEditTable ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await updateTableStatus(t.id, 'available');
                          showNotice(tr(language, `${t.code} ພ້ອມຮັບລູກຄ້າແລ້ວ`, `${t.code} is now ready`));
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-sky-600 text-white text-xs font-bold hover:bg-sky-700 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {tr(language, 'ອະນາໄມແລ້ວ (ວ່າງ)', 'Mark Clean')}
                      </button>
                    ) : (
                      canOpenPos && (
                        <button
                          type="button"
                          onClick={() => onOpenTableInPos(t.id)}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#166534] cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          {ord
                            ? tr(language, 'ເປີດບິນ POS', 'Open Bill')
                            : tr(language, 'ເປີດໂຕະສັ່ງ', 'Open in POS')}
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {tab === 'reservations' && (
        <div className="bg-white rounded-2xl border border-[#E5DFD3] divide-y divide-[#F0EAE0]">
          {branchReservations.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6B756D]">
              {tr(language, 'ຍັງບໍ່ມີລາຍການຈອງໂຕະ', 'No reservations yet')}
            </div>
          ) : (
            branchReservations.map((r) => {
              const badgeCls =
                r.status === 'confirmed'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : r.status === 'pending'
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : r.status === 'seated'
                  ? 'bg-sky-50 text-sky-700 border-sky-200'
                  : r.status === 'completed'
                  ? 'bg-gray-100 text-gray-700 border-gray-200'
                  : 'bg-red-50 text-red-700 border-red-200';
              return (
                <div
                  key={r.id}
                  className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-num font-bold text-[#14532D]">
                        {r.reservationNumber}
                      </span>
                      <span className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold ${badgeCls}`}>
                        {r.status.toUpperCase()}
                      </span>
                      <span className="font-bold text-[#1A241E]">
                        {r.tableCode} · {r.tableName}
                      </span>
                    </div>
                    <div className="text-[#5C665E] flex flex-wrap items-center gap-3">
                      <span className="font-semibold text-[#1A241E]">
                        {r.guestName} ({r.guestPhone})
                      </span>
                      <span className="font-mono-num inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {r.date} {r.time}
                      </span>
                      <span>
                        {r.guests} {tr(language, 'ຄົນ', 'guests')}
                      </span>
                    </div>
                    {r.preOrderItems && r.preOrderItems.length > 0 && (
                      <div className="text-[11px] font-semibold text-violet-700">
                        {tr(language, 'ສັ່ງອາຫານລ່ວງໜ້າ', 'Pre-order')}: {r.preOrderItems.length}{' '}
                        {tr(language, 'ລາຍການ', 'items')} ·{' '}
                        {formatMoney(r.preOrderTotal || 0, settings.baseCurrency)}
                      </div>
                    )}
                    {r.note && <div className="text-[11px] text-[#8C8476]">{r.note}</div>}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {canEditTable && (
                      <button
                        type="button"
                        onClick={() => setEditingRes(r)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] font-semibold hover:bg-white cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        {tr(language, 'ແກ້ໄຂ', 'Edit')}
                      </button>
                    )}
                    {r.status === 'pending' && canEditTable && (
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={async () => {
                          setBusyId(r.id);
                          try {
                            await updateReservationStatus(r.id, 'confirmed');
                            showNotice(tr(language, 'ຢືນຢັນການຈອງແລ້ວ', 'Confirmed booking'));
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 text-white font-bold hover:bg-emerald-800 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {tr(language, 'ຢືນຢັນ', 'Confirm')}
                      </button>
                    )}
                    {(r.status === 'pending' || r.status === 'confirmed') &&
                      (r.preOrderItems?.length || 0) > 0 &&
                      canEditTable && (
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={async () => {
                            setBusyId(r.id);
                            try {
                              await fireReservationPreOrderToKitchen(r.id);
                              showNotice(tr(language, 'ສົ່ງອໍເດີລ່ວງໜ້າເຂົ້າຄົວ/ບາ KDS ແລ້ວ', 'Pre-order fired to KDS'));
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600 text-white font-bold hover:bg-amber-700 cursor-pointer"
                        >
                          <ChefHat className="w-3.5 h-3.5" />
                          {tr(language, 'ສົ່ງຄົວ KDS', 'Fire to KDS')}
                        </button>
                      )}
                    {(r.status === 'pending' || r.status === 'confirmed') && canEditTable && (
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={async () => {
                          setBusyId(r.id);
                          try {
                            await updateReservationStatus(r.id, 'seated');
                            onOpenTableInPos(r.tableId);
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#14532D] text-white font-bold hover:bg-[#166534] cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        {tr(language, 'ລູກຄ້າມາແລ້ວ / ເປີດ POS', 'Seat & POS')}
                      </button>
                    )}
                    {r.status !== 'cancelled' && r.status !== 'completed' && canEditTable && (
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={async () => {
                          setBusyId(r.id);
                          try {
                            await updateReservationStatus(r.id, 'cancelled');
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 font-semibold cursor-pointer"
                      >
                        {tr(language, 'ຍົກເລີກ', 'Cancel')}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Add/Edit Table Modal */}
      <DraggableModal
        open={tableModalOpen}
        onClose={() => setTableModalOpen(false)}
        storageKey="table_edit_modal"
        maxWidthClass="max-w-md"
        title={
          editingTable
            ? tr(language, 'ແກ້ໄຂຂໍ້ມູນໂຕະ', 'Edit Table')
            : tr(language, 'ເພີ່ມໂຕະໃໝ່', 'Add New Table')
        }
      >
        <form onSubmit={handleSaveTable} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold mb-1">
                {tr(language, 'ລະຫັດໂຕະ *', 'Table Code *')}
              </label>
              <input
                type="text"
                required
                maxLength={20}
                value={tCode}
                onChange={(e) => setTCode(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num font-bold"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">
                {tr(language, 'ຈຳນວນບ່ອນນັ່ງ *', 'Seats *')}
              </label>
              <FormattedNumberInput
                min={1}
                max={40}
                allowDecimal={false}
                value={tSeats}
                onChange={(v) => setTSeats(Math.max(1, Math.min(40, Math.round(v || 1))))}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold mb-1">
                {tr(language, 'ຊື່ໂຕະ (ລາວ) *', 'Table Name (Lao) *')}
              </label>
              <input
                type="text"
                required
                value={tNameLo}
                onChange={(e) => {
                  const next = e.target.value;
                  setTName(syncEnFromLo(tNameLo, next, tName));
                  setTNameLo(next);
                }}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">
                {tr(language, 'ຊື່ໂຕະ (ENG)', 'Table Name (EN)')}
              </label>
              <input
                type="text"
                value={tName}
                onChange={(e) => setTName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold mb-1">
                {tr(language, 'ໂຊນ (ລາວ) *', 'Zone (Lao) *')}
              </label>
              <input
                type="text"
                required
                value={tZoneLo}
                onChange={(e) => {
                  const next = e.target.value;
                  setTZone(syncEnFromLo(tZoneLo, next, tZone));
                  setTZoneLo(next);
                }}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">
                {tr(language, 'ໂຊນ (ENG)', 'Zone (EN)')}
              </label>
              <input
                type="text"
                value={tZone}
                onChange={(e) => setTZone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#F0EAE0]">
            <button
              type="button"
              onClick={() => setTableModalOpen(false)}
              className="px-3.5 py-2 rounded-xl border border-[#E5DFD3] font-semibold cursor-pointer"
            >
              {tr(language, 'ຍົກເລີກ', 'Cancel')}
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#14532D] text-white font-bold hover:bg-[#166534] cursor-pointer"
            >
              {tr(language, 'ບັນທຶກ', 'Save')}
            </button>
          </div>
        </form>
      </DraggableModal>

      {/* Staff Reservation Create Modal */}
      <DraggableModal
        open={resModalOpen}
        onClose={() => setResModalOpen(false)}
        storageKey="staff_res_modal"
        maxWidthClass="max-w-md"
        title={tr(language, 'ຈອງໂຕະໃຫ້ລູກຄ້າ', 'Create Table Reservation')}
      >
        <form onSubmit={handleCreateReservation} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">{tr(language, 'ໂຕະ *', 'Table *')}</label>
            <select
              value={resTableId}
              onChange={(e) => setResTableId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-semibold"
            >
              {branchTables.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.code} · {language === 'lo' ? t.nameLo || t.name : t.name} ({t.seats}{' '}
                  {tr(language, 'ບ່ອນ', 'seats')})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold mb-1">
                {tr(language, 'ຊື່ລູກຄ້າ *', 'Guest Name *')}
              </label>
              <input
                type="text"
                required
                value={resGuestName}
                onChange={(e) => setResGuestName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">
                {tr(language, 'ເບີໂທ *', 'Phone *')}
              </label>
              <input
                type="tel"
                required
                minLength={4}
                value={resGuestPhone}
                onChange={(e) => setResGuestPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ວັນທີ', 'Date')}</label>
              <input
                type="date"
                required
                value={resDate}
                onChange={(e) => setResDate(e.target.value)}
                className="w-full px-2 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ເວລາ', 'Time')}</label>
              <input
                type="time"
                required
                value={resTime}
                onChange={(e) => setResTime(e.target.value)}
                className="w-full px-2 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ຈຳນວນຄົນ', 'Guests')}</label>
              <FormattedNumberInput
                min={1}
                max={40}
                allowDecimal={false}
                value={resGuests}
                onChange={(v) => setResGuests(Math.max(1, Math.min(40, Math.round(v || 1))))}
                className="w-full px-2 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num text-center"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">{tr(language, 'ໝາຍເຫດ', 'Note')}</label>
            <input
              type="text"
              value={resNote}
              onChange={(e) => setResNote(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#F0EAE0]">
            <button
              type="button"
              onClick={() => setResModalOpen(false)}
              className="px-3.5 py-2 rounded-xl border border-[#E5DFD3] font-semibold cursor-pointer"
            >
              {tr(language, 'ຍົກເລີກ', 'Cancel')}
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-violet-700 text-white font-bold hover:bg-violet-800 cursor-pointer"
            >
              {tr(language, 'ບັນທຶກການຈອງ', 'Save Reservation')}
            </button>
          </div>
        </form>
      </DraggableModal>

      <ReservationEditModal
        reservation={editingRes}
        branchTables={branchTables}
        language={language}
        onClose={() => setEditingRes(null)}
        onSave={async (id, patch) => {
          const tbl = branchTables.find((t) => t.id === patch.tableId);
          await updateReservationDetails(id, {
            tableId: patch.tableId,
            tableCode: tbl?.code || editingRes?.tableCode || 'T',
            tableName: tbl ? (language === 'lo' ? tbl.nameLo || tbl.name : tbl.name) : editingRes?.tableName || 'Table',
            zone: tbl ? (language === 'lo' ? tbl.zoneLo || tbl.zone : tbl.zone) : editingRes?.zone || 'Indoor',
            guestName: patch.guestName,
            guestPhone: patch.guestPhone,
            date: patch.date,
            time: patch.time,
            guests: patch.guests,
            note: patch.note,
          });
        }}
        onSaved={(msg) => showNotice(msg)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            void deleteTable(deleteTarget.id);
            setDeleteTarget(null);
            showNotice(tr(language, 'ລົບໂຕະແລ້ວ', 'Table deleted'));
          }
        }}
        danger
        title={tr(language, 'ລົບໂຕະນີ້?', 'Delete Table?')}
        message={
          deleteTarget
            ? tr(
                language,
                `ຕ້ອງການລົບໂຕະ ${deleteTarget.code} ແທ້ບໍ່?`,
                `Delete table ${deleteTarget.code}?`
              )
            : ''
        }
      />

      <CustomerDisplayLauncherModal
        open={tableScreenLauncherOpen}
        onClose={() => setTableScreenLauncherOpen(false)}
        initialPreset="tables_display"
      />
    </div>
  );
};
