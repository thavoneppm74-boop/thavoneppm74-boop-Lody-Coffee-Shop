import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  CalendarCheck,
  CheckCircle2,
  Clock,
  Globe,
  ShoppingBag,
  Sparkles,
  UserCog,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { tr } from '../constants/i18n';
import { BrandLogo } from './BrandLogo';
import {
  resolveShareOrigin,
  useLocalLanInfo,
  useVerifiedPublicOrigin,
} from '../utils/shareLinks';

interface Props {
  initialBranchId?: string | null;
  onOpenStaffPortal?: () => void;
}

export const PublicTableMonitorView: React.FC<Props> = ({
  initialBranchId,
  onOpenStaffPortal,
}) => {
  const {
    language,
    setLanguage,
    settings,
    branches,
    activeBranchId,
    setActiveBranchId,
    publicTables,
    publicTableSlots,
  } = useCafe();

  const [clock, setClock] = useState(() => new Date());
  const [menuQrUrl, setMenuQrUrl] = useState('');

  useEffect(() => {
    if (initialBranchId && branches.some((b) => b.id === initialBranchId)) {
      setActiveBranchId(initialBranchId);
    }
  }, [initialBranchId, branches, setActiveBranchId]);

  useEffect(() => {
    const t = window.setInterval(() => setClock(new Date()), 15000);
    return () => window.clearInterval(t);
  }, []);

  const branchTables = useMemo(
    () =>
      publicTables
        .filter((t) => !activeBranchId || t.branchId === activeBranchId)
        .slice()
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [publicTables, activeBranchId]
  );

  const todayIso = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  }, []);

  const upcomingSlots = useMemo(
    () =>
      publicTableSlots
        .filter(
          (s) =>
            (!activeBranchId || s.branchId === activeBranchId) &&
            s.date >= todayIso &&
            (s.status === 'pending' || s.status === 'confirmed')
        )
        .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
        .slice(0, 8),
    [publicTableSlots, activeBranchId, todayIso]
  );

  const { lanUrls } = useLocalLanInfo(true);
  const { verifiedPublicOrigin } = useVerifiedPublicOrigin(settings, true);

  const storefrontUrl = useMemo(() => {
    const origin = resolveShareOrigin({
      mode: 'auto',
      settings,
      lanUrls,
      verifiedPublicOrigin,
    });
    return `${origin}/?order=1${activeBranchId ? `&branch=${encodeURIComponent(activeBranchId)}` : ''}`;
  }, [activeBranchId, settings, lanUrls, verifiedPublicOrigin]);

  useEffect(() => {
    QRCode.toDataURL(storefrontUrl, {
      width: 220,
      margin: 1,
      color: { dark: '#1A241E', light: '#FFFFFF' },
    })
      .then(setMenuQrUrl)
      .catch(() => setMenuQrUrl(''));
  }, [storefrontUrl]);

  const counts = useMemo(() => {
    let available = 0;
    let occupied = 0;
    let reserved = 0;
    let cleaning = 0;
    for (const t of branchTables) {
      if (t.status === 'available') available++;
      else if (t.status === 'occupied' || t.status === 'billing') occupied++;
      else if (t.status === 'reserved') reserved++;
      else if (t.status === 'cleaning') cleaning++;
    }
    return { available, occupied, reserved, cleaning };
  }, [branchTables]);

  const curBranch = branches.find((b) => b.id === activeBranchId) || branches[0];

  return (
    <div className="min-h-screen bg-[#F4EFE6] text-[#1A241E] flex flex-col">
      <header className="bg-[#241712] text-[#F4EFE6] px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-[#3A261E]">
        <div className="flex items-center gap-3">
          <div className="bg-white/95 px-2.5 py-1.5 rounded-xl">
            <BrandLogo size="sm" />
          </div>
          <div className="hidden sm:block pl-3 border-l border-white/15">
            <div className="text-xs font-bold text-[#E6D8C5]">
              {tr(language, 'ກະດານສະຖານະໂຕະໜ້າຮ້ານ Real-time', 'Live Lobby Table Availability')}
            </div>
            {curBranch && (
              <div className="text-[11px] text-[#C8BCA8]">
                {curBranch.code} · {language === 'lo' ? curBranch.nameLo : curBranch.name}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="px-3 py-1.5 rounded-xl bg-white/10 text-xs font-mono-num font-bold flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#D9A441]" />
            {clock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </div>
          {branches.length > 1 && (
            <select
              value={activeBranchId}
              onChange={(e) => setActiveBranchId(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl bg-white/10 border border-white/15 text-xs font-semibold text-white focus:outline-none"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id} className="text-[#1A241E]">
                  {language === 'lo' ? b.nameLo : b.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setLanguage(language === 'lo' ? 'en' : 'lo')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5" />
            {language === 'lo' ? 'LAO' : 'ENG'}
          </button>
          {onOpenStaffPortal && (
            <button
              type="button"
              onClick={onOpenStaffPortal}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer"
            >
              <UserCog className="w-3.5 h-3.5" />
              {tr(language, 'ພະນັກງານ', 'Staff')}
            </button>
          )}
        </div>
      </header>

      <main className="tables-split-12 flex-1 max-w-[1400px] w-full mx-auto p-3 sm:p-6 grid grid-cols-12 gap-3 sm:gap-5">
        <div className="tables-col-9 col-span-9 space-y-3 sm:space-y-4 min-w-0">
          <div className="tables-kpi-4 grid grid-cols-4 gap-2 sm:gap-3">
            <div className="p-2.5 sm:p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-1">
              <div className="min-w-0">
                <div className="text-[10px] sm:text-[11px] font-bold text-emerald-700 truncate">
                  {tr(language, 'ໂຕະວ່າງພ້ອມນັ່ງ', 'Available Now')}
                </div>
                <div className="text-lg sm:text-2xl font-extrabold font-mono-num text-emerald-900">
                  {counts.available}
                </div>
              </div>
              <CheckCircle2 className="w-5 h-5 sm:w-7 sm:h-7 text-emerald-600 shrink-0" />
            </div>
            <div className="p-2.5 sm:p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-1">
              <div className="min-w-0">
                <div className="text-[10px] sm:text-[11px] font-bold text-amber-800 truncate">
                  {tr(language, 'ກຳລັງໃຊ້ບໍລິການ', 'Occupied')}
                </div>
                <div className="text-lg sm:text-2xl font-extrabold font-mono-num text-amber-950">
                  {counts.occupied}
                </div>
              </div>
              <Users className="w-5 h-5 sm:w-7 sm:h-7 text-amber-700 shrink-0" />
            </div>
            <div className="p-2.5 sm:p-3.5 rounded-2xl bg-violet-50 border border-violet-200 flex items-center justify-between gap-1">
              <div className="min-w-0">
                <div className="text-[10px] sm:text-[11px] font-bold text-violet-700 truncate">
                  {tr(language, 'ຈອງແລ້ວ', 'Reserved')}
                </div>
                <div className="text-lg sm:text-2xl font-extrabold font-mono-num text-violet-950">
                  {counts.reserved}
                </div>
              </div>
              <CalendarCheck className="w-5 h-5 sm:w-7 sm:h-7 text-violet-600 shrink-0" />
            </div>
            <div className="p-2.5 sm:p-3.5 rounded-2xl bg-sky-50 border border-sky-200 flex items-center justify-between gap-1">
              <div className="min-w-0">
                <div className="text-[10px] sm:text-[11px] font-bold text-sky-700 truncate">
                  {tr(language, 'ກຳລັງອະນາໄມ', 'Preparing')}
                </div>
                <div className="text-lg sm:text-2xl font-extrabold font-mono-num text-sky-950">
                  {counts.cleaning}
                </div>
              </div>
              <Sparkles className="w-5 h-5 sm:w-7 sm:h-7 text-sky-600 shrink-0" />
            </div>
          </div>

          <div className="tables-card-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-3">
            {branchTables.map((t) => {
              const statusMeta =
                t.status === 'available'
                  ? {
                      card: 'bg-white border-emerald-300 shadow-sm',
                      badge: 'bg-emerald-100 text-emerald-800',
                      label: tr(language, 'ວ່າງ', 'Available'),
                    }
                  : t.status === 'reserved'
                  ? {
                      card: 'bg-violet-50/70 border-violet-300',
                      badge: 'bg-violet-100 text-violet-800',
                      label: tr(language, 'ຈອງແລ້ວ', 'Reserved'),
                    }
                  : t.status === 'cleaning'
                  ? {
                      card: 'bg-sky-50/70 border-sky-300',
                      badge: 'bg-sky-100 text-sky-800',
                      label: tr(language, 'ກຳລັງຈັດໂຕະ', 'Cleaning'),
                    }
                  : {
                      card: 'bg-amber-50/70 border-amber-300',
                      badge: 'bg-amber-100 text-amber-900',
                      label: tr(language, 'ມີລູກຄ້າ', 'Occupied'),
                    };

              return (
                <div
                  key={t.id}
                  className={`p-3 sm:p-4 rounded-2xl border-2 transition ${statusMeta.card}`}
                >
                  <div className="flex items-center justify-between gap-1.5 mb-1.5 sm:mb-2">
                    <span className="text-base sm:text-lg font-extrabold font-mono-num text-[#1A241E]">
                      {t.code}
                    </span>
                    <span className={`px-2 py-0.5 rounded-lg text-[10px] sm:text-[11px] font-bold ${statusMeta.badge}`}>
                      {statusMeta.label}
                    </span>
                  </div>
                  <div className="text-xs sm:text-sm font-bold text-[#241712] truncate">
                    {language === 'lo' ? t.nameLo || t.name : t.name}
                  </div>
                  <div className="text-[11px] text-[#6B756D] mt-0.5 flex items-center justify-between">
                    <span className="truncate">{language === 'lo' ? t.zoneLo || t.zone : t.zone}</span>
                    <span className="font-mono-num font-semibold shrink-0">
                      {t.seats} {tr(language, 'ບ່ອນ', 'seats')}
                    </span>
                  </div>
                </div>
              );
            })}
            {branchTables.length === 0 && (
              <div className="col-span-full p-10 text-center bg-white rounded-2xl border border-[#E5DFD3] text-[#6B756D] text-sm">
                <UtensilsCrossed className="w-8 h-8 mx-auto mb-2 opacity-40" />
                {tr(language, 'ຍັງບໍ່ມີຂໍ້ມູນໂຕະໃນສາຂານີ້', 'No tables configured for this branch')}
              </div>
            )}
          </div>
        </div>

        <aside className="tables-col-3 col-span-3 space-y-3 sm:space-y-4 min-w-0">
          <div className="p-3 sm:p-4 rounded-2xl bg-white border border-[#E5DFD3] shadow-sm text-center space-y-2.5 sm:space-y-3">
            <div className="text-xs sm:text-sm font-extrabold text-[#1A241E]">
              {tr(language, 'ສະແກນເພື່ອສັ່ງອອນລາຍ / ຈອງໂຕະ', 'Scan to Order & Reserve')}
            </div>
            {menuQrUrl && (
              <img
                src={menuQrUrl}
                alt="Menu QR"
                className="w-28 h-28 sm:w-40 sm:h-40 mx-auto rounded-xl border border-[#E5DFD3] p-1.5 bg-white"
              />
            )}
            <a
              href={storefrontUrl}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#166534]"
            >
              <ShoppingBag className="w-4 h-4" />
              {tr(language, 'ເປີດໜ້າເມນູ & ຈອງໂຕະ', 'Open Menu & Booking')}
            </a>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-[#E5DFD3] shadow-sm space-y-2.5">
            <div className="text-xs font-extrabold text-[#1A241E] flex items-center gap-1.5">
              <CalendarCheck className="w-4 h-4 text-violet-700" />
              {tr(language, 'ຄິວຈອງໂຕະທີ່ຈະມາເຖິງ', 'Upcoming Reserved Slots')}
            </div>
            {upcomingSlots.length === 0 ? (
              <div className="text-[11px] text-[#6B756D] py-2">
                {tr(language, 'ຍັງບໍ່ມີຄິວຈອງເພີ່ມເຕີມ', 'No upcoming bookings yet')}
              </div>
            ) : (
              <div className="space-y-1.5">
                {upcomingSlots.map((slot) => {
                  const tbl = branchTables.find((t) => t.id === slot.tableId);
                  return (
                    <div
                      key={slot.id}
                      className="px-2.5 py-2 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] flex items-center justify-between text-[11px]"
                    >
                      <span className="font-bold text-[#1A241E]">
                        {tbl ? tbl.code : slot.tableId} · {slot.guests}{' '}
                        {tr(language, 'ຄົນ', 'pax')}
                      </span>
                      <span className="font-mono-num font-semibold text-violet-700">
                        {slot.date === todayIso ? tr(language, 'ມື້ນີ້', 'Today') : slot.date}{' '}
                        {slot.time}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="text-[10px] text-[#8C8476] pt-1 border-t border-[#F0EAE0]">
              {language === 'lo' ? settings.taglineLo : settings.tagline}
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
};
