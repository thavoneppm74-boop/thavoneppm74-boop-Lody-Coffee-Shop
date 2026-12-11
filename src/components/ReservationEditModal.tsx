import React, { useEffect, useState } from 'react';
import { Calendar, Check, Users } from 'lucide-react';
import { DiningTable, TableReservation } from '../types/cafe';
import { tr } from '../constants/i18n';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';

interface Props {
  reservation: TableReservation | null;
  branchTables: DiningTable[];
  language: 'lo' | 'en';
  onClose: () => void;
  onSave: (
    id: string,
    patch: {
      tableId: string;
      guestName: string;
      guestPhone: string;
      date: string;
      time: string;
      guests: number;
      note?: string;
    }
  ) => Promise<void>;
  onSaved?: (msg: string) => void;
}

export const ReservationEditModal: React.FC<Props> = ({
  reservation,
  branchTables,
  language,
  onClose,
  onSave,
  onSaved,
}) => {
  const [tableId, setTableId] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [guests, setGuests] = useState(2);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!reservation) return;
    setTableId(reservation.tableId);
    setGuestName(reservation.guestName || '');
    setGuestPhone(reservation.guestPhone || '');
    setDate(reservation.date || '');
    setTime(reservation.time || '12:00');
    setGuests(reservation.guests || 2);
    setNote(reservation.note || '');
    setError(null);
  }, [reservation]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reservation) return;
    const cleanName = guestName.trim();
    const cleanPhone = guestPhone.trim();
    if (!cleanName) {
      setError(tr(language, 'ກະລຸນາໃສ່ຊື່ຜູ້ຈອງ', 'Please enter guest name'));
      return;
    }
    if (cleanPhone.length < 4) {
      setError(tr(language, 'ກະລຸນາໃສ່ເບີໂທຢ່າງໜ້ອຍ 4 ໂຕ', 'Please enter phone (min 4 chars)'));
      return;
    }
    if (!date || !time) {
      setError(tr(language, 'ກະລຸນາເລືອກວັນທີ ແລະ ເວລາເຂົ້າຮ້ານ', 'Please choose visit date & time'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(reservation.id, {
        tableId: tableId || reservation.tableId,
        guestName: cleanName,
        guestPhone: cleanPhone,
        date,
        time,
        guests: Math.max(1, Math.min(40, Math.round(guests || 1))),
        note: note.trim(),
      });
      onSaved?.(
        tr(
          language,
          `ອັບເດດການຈອງ ${reservation.reservationNumber} ແລ້ວ`,
          `Updated booking ${reservation.reservationNumber}`
        )
      );
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('permission')) {
        setError(
          tr(
            language,
            'ບໍ່ມີສິດແກ້ໄຂຂໍ້ມູນການຈອງ (ກະລຸນາໃຊ້ບັນຊີເຈົ້າຂອງຮ້ານ ຫຼື ອັບເດດສິດ)',
            'Insufficient permission to edit this booking.'
          )
        );
      } else {
        setError(tr(language, 'ບັນທຶກບໍ່ສຳເລັດ — ກະລຸນາລອງໃໝ່', 'Failed to save changes'));
      }
    } finally {
      setSaving(false);
    }
  };

  const sortedTables = branchTables
    .slice()
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));

  return (
    <DraggableModal
      open={Boolean(reservation)}
      onClose={onClose}
      storageKey="edit_reservation_modal"
      maxWidthClass="max-w-md"
      title={tr(
        language,
        `ແກ້ໄຂການຈອງ ${reservation?.reservationNumber || ''}`,
        `Edit Booking ${reservation?.reservationNumber || ''}`
      )}
      subtitle={tr(
        language,
        'ປັບປຸງຊື່, ເບີໂທ, ໂຕະ, ຈຳນວນຄົນ ຫຼື ວັນທີເຂົ້າຮ້ານ',
        'Update guest info, table, party size, or visit date/time'
      )}
    >
      {reservation && (
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-[#1A241E] mb-1">
                {tr(language, 'ຊື່ຜູ້ຈອງ *', 'Guest Name *')}
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] focus:outline-none focus:border-violet-600"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1A241E] mb-1">
                {tr(language, 'ເບີໂທ *', 'Phone *')}
              </label>
              <input
                type="tel"
                required
                maxLength={40}
                value={guestPhone}
                onChange={(e) => setGuestPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num focus:outline-none focus:border-violet-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-semibold text-[#1A241E] mb-1">
                <Calendar className="w-3 h-3 inline mr-0.5 text-violet-700" />
                {tr(language, 'ວັນທີເຂົ້າ *', 'Visit Date *')}
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-2 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num focus:outline-none focus:border-violet-600"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1A241E] mb-1">
                {tr(language, 'ເວລາເຂົ້າ *', 'Visit Time *')}
              </label>
              <input
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full px-2 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num focus:outline-none focus:border-violet-600"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#1A241E] mb-1">
                <Users className="w-3 h-3 inline mr-0.5 text-violet-700" />
                {tr(language, 'ຈຳນວນຄົນ *', 'Guests *')}
              </label>
              <FormattedNumberInput
                min={1}
                max={40}
                allowDecimal={false}
                required
                value={guests}
                onChange={(v) => setGuests(Math.max(1, Math.min(40, Math.round(v || 1))))}
                className="w-full px-2 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-center font-mono-num focus:outline-none focus:border-violet-600"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#1A241E] mb-1">
              {tr(language, 'ໂຕະທີ່ຈອງ', 'Table')}
            </label>
            <select
              value={tableId}
              onChange={(e) => setTableId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-semibold focus:outline-none focus:border-violet-600 cursor-pointer"
            >
              {sortedTables.map((t) => {
                const tName = language === 'lo' ? t.nameLo || t.name : t.name;
                const zName = language === 'lo' ? t.zoneLo || t.zone : t.zone;
                return (
                  <option key={t.id} value={t.id}>
                    {t.code} · {tName} ({zName} · {t.seats} {tr(language, 'ບ່ອນ', 'seats')})
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-[#1A241E] mb-1">
              {tr(language, 'ໝາຍເຫດ', 'Note')}
            </label>
            <input
              type="text"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={tr(language, 'ຕົວຢ່າງ: ຂໍບ່ອນງຽບ, ວັນເກີດ...', 'e.g. Window seat, birthday...')}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] focus:outline-none focus:border-violet-600"
            />
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 font-semibold text-[11px]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#F0EAE0]">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-[#E5DFD3] font-semibold text-[#5C665E] hover:bg-[#FAF7F2] cursor-pointer"
            >
              {tr(language, 'ຍົກເລີກ', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-700 text-white font-bold hover:bg-violet-800 disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              {saving
                ? tr(language, 'ກຳລັງບັນທຶກ...', 'Saving...')
                : tr(language, 'ບັນທຶກການແກ້ໄຂ', 'Save Changes')}
            </button>
          </div>
        </form>
      )}
    </DraggableModal>
  );
};
