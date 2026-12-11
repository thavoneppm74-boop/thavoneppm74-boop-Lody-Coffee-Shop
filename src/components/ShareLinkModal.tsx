import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  ExternalLink,
  Monitor,
  QrCode,
  ShoppingBag,
  Tv,
  UtensilsCrossed,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { tr } from '../constants/i18n';
import { DraggableModal } from './DraggableModal';

interface Props {
  open: boolean;
  onClose: () => void;
}

type ShareTab = 'storefront' | 'customer_display' | 'tables_display' | 'kds';

export const ShareLinkModal: React.FC<Props> = ({ open, onClose }) => {
  const { language, branches, activeBranchId, settings } = useCafe();
  const [tab, setTab] = useState<ShareTab>('storefront');
  const [branchId, setBranchId] = useState(activeBranchId);
  const [kdsStation, setKdsStation] = useState<'all' | 'kitchen' | 'bar' | 'dessert'>('all');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setBranchId(activeBranchId);
      setCopied(false);
    }
  }, [open, activeBranchId]);

  const targetUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    const bParam = branchId ? `&branch=${encodeURIComponent(branchId)}` : '';
    if (tab === 'storefront') {
      return `${origin}/?order=1${bParam}`;
    }
    if (tab === 'customer_display') {
      return `${origin}/?view=customer_display${bParam}`;
    }
    if (tab === 'tables_display') {
      return `${origin}/?view=tables_display${bParam}`;
    }
    return `${origin}/?view=kds&station=${kdsStation}&kiosk=1${bParam}`;
  }, [tab, branchId, kdsStation]);

  useEffect(() => {
    if (!open || !targetUrl) return;
    let active = true;
    QRCode.toDataURL(targetUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#1A241E', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, targetUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const tabs: Array<{ id: ShareTab; icon: React.ReactNode; lo: string; en: string }> = [
    {
      id: 'storefront',
      icon: <ShoppingBag className="w-3.5 h-3.5" />,
      lo: 'ສັ່ງອອນລາຍ / ຈອງໂຕະ',
      en: 'Online Menu',
    },
    {
      id: 'customer_display',
      icon: <Monitor className="w-3.5 h-3.5" />,
      lo: 'ໜ້າຈໍລູກຄ້າ (Display)',
      en: 'Customer Display',
    },
    {
      id: 'tables_display',
      icon: <UtensilsCrossed className="w-3.5 h-3.5" />,
      lo: 'ກະດານໂຕະວ່າງ Lobby',
      en: 'Lobby Tables',
    },
    {
      id: 'kds',
      icon: <Tv className="w-3.5 h-3.5" />,
      lo: 'ໜ້າຈໍຄົວ KDS',
      en: 'KDS Kiosk',
    },
  ];

  return (
    <DraggableModal
      open={open}
      onClose={onClose}
      storageKey="share_links_modal"
      maxWidthClass="max-w-lg"
      title={tr(language, 'ແຊລິ້ງ & QR ລະບົບຮ້ານ', 'Share Storefront & Screen Links')}
      subtitle={
        language === 'lo' ? settings.businessNameLo : settings.businessName
      }
    >
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border font-bold transition cursor-pointer ${
                tab === t.id
                  ? 'bg-[#14532D] text-white border-[#14532D]'
                  : 'bg-[#FAF7F2] text-[#5C665E] border-[#E5DFD3] hover:bg-white'
              }`}
            >
              {t.icon}
              <span className="truncate">{tr(language, t.lo, t.en)}</span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block font-semibold text-[#1A241E] mb-1">
              {tr(language, 'ສາຂາ', 'Branch')}
            </label>
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-semibold focus:outline-none focus:border-[#14532D]"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} · {language === 'lo' ? b.nameLo : b.name}
                </option>
              ))}
            </select>
          </div>
          {tab === 'kds' && (
            <div>
              <label className="block font-semibold text-[#1A241E] mb-1">
                {tr(language, 'ສະຖານີ KDS', 'KDS Station')}
              </label>
              <select
                value={kdsStation}
                onChange={(e) =>
                  setKdsStation(e.target.value as 'all' | 'kitchen' | 'bar' | 'dessert')
                }
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-semibold focus:outline-none focus:border-[#14532D]"
              >
                <option value="all">{tr(language, 'ທຸກສະຖານີ', 'All Stations')}</option>
                <option value="bar">{tr(language, 'ບາກາເຟ', 'Coffee Bar')}</option>
                <option value="kitchen">{tr(language, 'ຄົວອາຫານ', 'Kitchen')}</option>
                <option value="dessert">{tr(language, 'ຂອງຫວານ', 'Dessert')}</option>
              </select>
            </div>
          )}
        </div>

        <div className="flex flex-col items-center justify-center p-4 rounded-2xl bg-[#FAF7F2] border border-[#E5DFD3]">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="QR Code"
              className="w-48 h-48 rounded-xl border border-[#E5DFD3] bg-white p-2 shadow-sm"
            />
          ) : (
            <div className="w-48 h-48 rounded-xl border border-[#E5DFD3] bg-white flex items-center justify-center text-[#8C8476]">
              <QrCode className="w-10 h-10" />
            </div>
          )}
          <p className="mt-2.5 text-[11px] font-semibold text-[#5C665E] text-center">
            {tab === 'storefront'
              ? tr(language, 'ໃຫ້ລູກຄ້າສະແກນເພື່ອເບິ່ງເມນູ, ສັ່ງອອນລາຍ ຫຼື ຈອງໂຕະ', 'Customers scan to browse menu, order online, or reserve tables')
              : tab === 'customer_display'
              ? tr(language, 'ເປີດເທິງຈໍແທັບເລັດ/iPad ດ້ານໜ້າເຄົາເຕີ້ສຳລັບລູກຄ້າເບິ່ງຍອດເງິນ', 'Open on a counter tablet so customers see live totals and QR')
              : tab === 'tables_display'
              ? tr(language, 'ເປີດເທິງຈໍໜ້າຮ້ານເພື່ອສະແດງໂຕະວ່າງແບບ Real-time', 'Open on a lobby monitor for real-time table availability')
              : tr(language, 'ເປີດເທິງຈໍຄົວ/ບາແບບ Kiosk ພ້ອມສຽງແຈ້ງເຕືອນ', 'Open on kitchen/bar screen in Kiosk mode with chime alerts')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            readOnly
            value={targetUrl}
            className="flex-1 px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num text-[11px] text-[#1A241E]"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#14532D] text-white font-bold hover:bg-[#166534] cursor-pointer shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? tr(language, 'ສຳເນົາແລ້ວ', 'Copied') : tr(language, 'ສຳເນົາ', 'Copy')}
          </button>
          <a
            href={targetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white text-[#1A241E] font-bold hover:bg-[#FAF7F2] shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {tr(language, 'ເປີດ', 'Open')}
          </a>
        </div>
      </div>
    </DraggableModal>
  );
};
