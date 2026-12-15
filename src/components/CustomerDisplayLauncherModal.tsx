import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  CakeSlice,
  Check,
  ChefHat,
  Coffee,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  Hand,
  Monitor,
  QrCode,
  RefreshCw,
  Smartphone,
  Tablet,
  Tv,
  Usb,
  UtensilsCrossed,
  Wifi,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { tr } from '../constants/i18n';
import { DraggableModal } from './DraggableModal';
import {
  isLoopbackHostname,
  isPrivateLanHostname,
  resolveLocalScreenBaseOrigin,
  resolveShareOrigin,
  useLocalLanInfo,
  useVerifiedPublicOrigin,
} from '../utils/shareLinks';
import {
  detectExtendedMonitors,
  fetchLocalDisplayAutostartStatus,
  getAutoLaunchDisplayConfig,
  openExternalDisplayWindow,
  saveAutoLaunchDisplayConfig,
  ScreenDetailLike,
  syncLocalDisplayAutostart,
} from '../utils/displayAutoLaunch';

export type DisplayScreenPreset =
  | 'customer_display'
  | 'kds_kitchen'
  | 'kds_bar'
  | 'kds_dessert'
  | 'kds_all'
  | 'tables_display';

interface Props {
  open: boolean;
  onClose: () => void;
  initialPreset?: DisplayScreenPreset;
  initialDisplayOnly?: boolean;
}

function buildDisplayPath(
  preset: DisplayScreenPreset,
  branchId: string,
  kdsDisplayOnly: boolean
): string {
  const bParam = branchId ? `&branch=${encodeURIComponent(branchId)}` : '';
  if (preset === 'customer_display') {
    return `/?view=customer_display${bParam}`;
  }
  if (preset === 'tables_display') {
    return `/?view=tables_display${bParam}`;
  }
  const station =
    preset === 'kds_kitchen'
      ? 'kitchen'
      : preset === 'kds_bar'
      ? 'bar'
      : preset === 'kds_dessert'
      ? 'dessert'
      : 'all';
  return `/?view=kds&kiosk=1&station=${station}${kdsDisplayOnly ? '&displayOnly=1' : ''}${bParam}`;
}

export const CustomerDisplayLauncherModal: React.FC<Props> = ({
  open,
  onClose,
  initialPreset = 'customer_display',
  initialDisplayOnly = false,
}) => {
  const { language, branches, activeBranchId, settings } = useCafe();
  const [preset, setPreset] = useState<DisplayScreenPreset>(initialPreset);
  const [kdsDisplayOnly, setKdsDisplayOnly] = useState<boolean>(initialDisplayOnly);
  const [branchId, setBranchId] = useState(activeBranchId);
  const [mode, setMode] = useState<'wired' | 'wireless'>('wired');
  const [wirelessNet, setWirelessNet] = useState<'lan' | 'online'>('lan');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [usbQrDataUrl, setUsbQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [launchFeedback, setLaunchFeedback] = useState<string | null>(null);
  const [detectedScreens, setDetectedScreens] = useState<ScreenDetailLike[]>([]);
  const [selectedScreenIdx, setSelectedScreenIdx] = useState<number>(1);
  const popupRef = useRef<Window | null>(null);

  const { lanUrls, lanInterfaces } = useLocalLanInfo(open);
  const { verifiedPublicOrigin } = useVerifiedPublicOrigin(settings, open);
  const [selectedLanUrl, setSelectedLanUrl] = useState('');
  const [autoConnectScreen2, setAutoConnectScreen2] = useState<boolean>(() =>
    getAutoLaunchDisplayConfig(activeBranchId).enabled
  );
  const [localAutostartSupported, setLocalAutostartSupported] = useState(false);

  const isLoopback =
    typeof window !== 'undefined' ? isLoopbackHostname(window.location.hostname) : false;
  const isPrivateLan =
    typeof window !== 'undefined' ? isPrivateLanHostname(window.location.hostname) : false;
  const hasLocalLan = lanUrls.length > 0 || isPrivateLan;

  const usbInterfaces = useMemo(
    () => lanInterfaces.filter((i) => !i.virtual && i.usb),
    [lanInterfaces]
  );

  useEffect(() => {
    if (!open) return;
    setPreset(initialPreset);
    setKdsDisplayOnly(initialDisplayOnly);
    setBranchId(activeBranchId);
    setCopied(false);
    setLaunchFeedback(null);
    const savedAuto = getAutoLaunchDisplayConfig(activeBranchId);
    setAutoConnectScreen2(savedAuto.enabled);
    setSelectedScreenIdx(savedAuto.screenIdx);
    if (hasLocalLan) {
      setWirelessNet('lan');
    } else {
      setWirelessNet('online');
    }
    let active = true;
    void fetchLocalDisplayAutostartStatus().then((st) => {
      if (!active) return;
      setLocalAutostartSupported(st.supported);
      if (st.supported) {
        setAutoConnectScreen2(st.enabled);
        saveAutoLaunchDisplayConfig({
          enabled: st.enabled,
          preset: st.preset,
          branchId: st.branchId || activeBranchId,
          screenIdx: savedAuto.screenIdx,
        });
      }
    });
    return () => {
      active = false;
    };
  }, [open, initialPreset, initialDisplayOnly, activeBranchId, hasLocalLan]);

  useEffect(() => {
    if (lanUrls.length > 0 && (!selectedLanUrl || !lanUrls.includes(selectedLanUrl))) {
      setSelectedLanUrl(lanUrls[0]);
    }
  }, [lanUrls, selectedLanUrl]);

  const queryPath = useMemo(
    () => buildDisplayPath(preset, branchId, kdsDisplayOnly),
    [preset, branchId, kdsDisplayOnly]
  );

  const localDisplayUrl = useMemo(() => {
    const base = resolveLocalScreenBaseOrigin(settings, verifiedPublicOrigin);
    return `${base}${queryPath}`;
  }, [queryPath, settings, verifiedPublicOrigin]);

  const wirelessUrl = useMemo(() => {
    const effectiveMode = wirelessNet === 'lan' && !hasLocalLan ? 'online' : wirelessNet;
    const origin = resolveShareOrigin({
      mode: effectiveMode,
      settings,
      lanUrls,
      preferredLanUrl: selectedLanUrl,
      verifiedPublicOrigin,
    });
    const base = origin.replace(/\/+$/, '');
    return `${base}${queryPath}`;
  }, [wirelessNet, hasLocalLan, settings, lanUrls, selectedLanUrl, verifiedPublicOrigin, queryPath]);

  const usbTetherUrl = useMemo(() => {
    if (usbInterfaces.length === 0) return '';
    return `${usbInterfaces[0].url.replace(/\/+$/, '')}${queryPath}`;
  }, [usbInterfaces, queryPath]);

  useEffect(() => {
    if (!open || mode !== 'wireless' || !wirelessUrl) return;
    let active = true;
    QRCode.toDataURL(wirelessUrl, {
      width: 280,
      margin: 2,
      color: { dark: '#14532D', light: '#FFFFFF' },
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
  }, [open, mode, wirelessUrl]);

  useEffect(() => {
    if (!open || mode !== 'wired' || !usbTetherUrl) {
      setUsbQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(usbTetherUrl, {
      width: 180,
      margin: 1,
      color: { dark: '#14532D', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setUsbQrDataUrl(url);
      })
      .catch(() => {
        if (active) setUsbQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, mode, usbTetherUrl]);

  const detectConnectedScreens = async (): Promise<ScreenDetailLike[]> => {
    const { screens } = await detectExtendedMonitors();
    if (screens.length > 0) {
      setDetectedScreens(screens);
      const firstSecondaryIdx = screens.findIndex((s) => !s.isPrimary);
      setSelectedScreenIdx(firstSecondaryIdx >= 0 ? firstSecondaryIdx : screens.length > 1 ? 1 : 0);
      return screens;
    }
    return [];
  };

  const handleToggleAutoConnectScreen2 = async () => {
    const nextEnabled = !autoConnectScreen2;
    setAutoConnectScreen2(nextEnabled);
    const nextCfg = {
      enabled: nextEnabled,
      preset,
      branchId,
      screenIdx: selectedScreenIdx,
    };
    saveAutoLaunchDisplayConfig(nextCfg);
    if (nextEnabled) {
      void detectConnectedScreens();
    }
    const synced = await syncLocalDisplayAutostart({
      enabled: nextEnabled,
      preset,
      branchId,
    });
    if (synced) {
      setLocalAutostartSupported(true);
    }
  };

  useEffect(() => {
    if (!autoConnectScreen2) return;
    const nextCfg = {
      enabled: true,
      preset,
      branchId,
      screenIdx: selectedScreenIdx,
    };
    saveAutoLaunchDisplayConfig(nextCfg);
    void syncLocalDisplayAutostart({
      enabled: true,
      preset,
      branchId,
    });
  }, [autoConnectScreen2, preset, branchId, selectedScreenIdx]);

  const handleOpenWiredDisplay = async () => {
    setLaunchFeedback(null);
    const screens = detectedScreens.length > 0 ? detectedScreens : await detectConnectedScreens();
    const res = await openExternalDisplayWindow({
      url: localDisplayUrl,
      windowName: `lody_screen_${preset}`,
      preferredScreenIdx: selectedScreenIdx,
      knownScreens: screens,
    });

    if (res.status === 'blocked') {
      setLaunchFeedback(
        tr(
          language,
          'ບຣາວເຊີບລັອກໜ້າຕ່າງ Pop-up — ກະລຸນາອະນຸຍາດ Pop-up ແລ້ວກົດອີກຄັ້ງ ຫຼື ໃຊ້ປຸ່ມ "ເປີດແຖບໃໝ່".',
          'Pop-up was blocked by the browser. Please allow pop-ups or use "New Tab".'
        )
      );
      return;
    }

    if (res.popup) popupRef.current = res.popup;

    if (res.foundSecondMonitor) {
      setLaunchFeedback(
        tr(
          language,
          'ເປີດໜ້າຈໍທີ 2 ແລ້ວ! ຖ້າຍັງຢູ່ຈໍຫຼັກ ໃຫ້ລາກຂ້າມໄປຈໍ HDMI / USB ຫຼື ກົດ Win + Shift + → ແລ້ວກົດ "ເຕັມຈໍ".',
          'Second screen opened! If it appeared on Screen 1, drag it to the HDMI / USB monitor or press Win + Shift + → then click Fullscreen.'
        )
      );
    } else {
      setLaunchFeedback(
        tr(
          language,
          'ເປີດໜ້າຕ່າງຈໍແຍກແລ້ວ — ຖ້າຕໍ່ສາຍ HDMI / USB ໃຫ້ກົດ Win + P ເລືອກ "Extend (ຂະຫຍາຍໜ້າຈໍ)" ກ່ອນ ແລ້ວລາກໜ້າຕ່າງນີ້ໄປຈໍທີ 2/3.',
          'Screen window opened — on Windows press Win + P and choose "Extend", then drag this window onto your HDMI or USB screen.'
        )
      );
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const isKdsPreset = preset.startsWith('kds_');

  const presetOptions: Array<{
    id: DisplayScreenPreset;
    icon: React.ReactNode;
    lo: string;
    en: string;
  }> = [
    {
      id: 'customer_display',
      icon: <Monitor className="w-3.5 h-3.5 shrink-0" />,
      lo: 'ຈໍລູກຄ້າ (POS ບິນ)',
      en: 'Customer Display',
    },
    {
      id: 'kds_all',
      icon: <Tv className="w-3.5 h-3.5 shrink-0" />,
      lo: 'ຈໍຄົວ ທຸກສະເຕຊັນ',
      en: 'KDS All Stations',
    },
    {
      id: 'kds_kitchen',
      icon: <ChefHat className="w-3.5 h-3.5 shrink-0" />,
      lo: 'ຈໍຄົວອາຫານ',
      en: 'KDS Kitchen',
    },
    {
      id: 'kds_bar',
      icon: <Coffee className="w-3.5 h-3.5 shrink-0" />,
      lo: 'ຈໍບາກາເຟ',
      en: 'KDS Coffee Bar',
    },
    {
      id: 'kds_dessert',
      icon: <CakeSlice className="w-3.5 h-3.5 shrink-0" />,
      lo: 'ຈໍຂອງຫວານ',
      en: 'KDS Dessert',
    },
    {
      id: 'tables_display',
      icon: <UtensilsCrossed className="w-3.5 h-3.5 shrink-0" />,
      lo: 'ຈໍໂຕະວ່າງໜ້າຮ້ານ',
      en: 'Lobby Tables',
    },
  ];

  return (
    <DraggableModal
      open={open}
      onClose={onClose}
      storageKey="screen_launcher_modal"
      title={tr(
        language,
        'ຕັ້ງຄ່າຈໍສະແດງຜົນ (HDMI / USB / ໄຮ້ສາຍ)',
        'External Screen Setup (HDMI / USB / Wireless)'
      )}
      maxWidthClass="max-w-xl"
    >
      <div className="p-4 sm:p-5 space-y-4">
        {/* Screen Target Selector */}
        <div className="space-y-1.5">
          <div className="text-xs font-bold text-[#1A241E]">
            {tr(language, 'ເລືອກໜ້າຈໍທີ່ຕ້ອງການເປີດ', 'Select Screen to Display')}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {presetOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setPreset(opt.id);
                  setLaunchFeedback(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl border text-[11px] sm:text-xs font-bold transition cursor-pointer ${
                  preset === opt.id
                    ? 'bg-[#14532D] text-white border-[#14532D] shadow-sm'
                    : 'bg-[#FAF7F2] text-[#4B554E] border-[#E5DFD3] hover:bg-[#EFE9DD]'
                }`}
              >
                {opt.icon}
                <span className="truncate">{tr(language, opt.lo, opt.en)}</span>
              </button>
            ))}
          </div>

          {isKdsPreset && (
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setKdsDisplayOnly(false)}
                className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-xl border text-[11px] font-bold cursor-pointer ${
                  !kdsDisplayOnly
                    ? 'bg-emerald-50 text-[#14532D] border-emerald-400'
                    : 'bg-white text-[#5C665E] border-[#E5DFD3]'
                }`}
              >
                <Hand className="w-3.5 h-3.5" />
                {tr(language, 'ຈໍສຳຜັດ (ກົດສະຖານະໄດ້)', 'Touchscreen (Interactive)')}
              </button>
              <button
                type="button"
                onClick={() => setKdsDisplayOnly(true)}
                className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-xl border text-[11px] font-bold cursor-pointer ${
                  kdsDisplayOnly
                    ? 'bg-sky-50 text-sky-900 border-sky-400'
                    : 'bg-white text-[#5C665E] border-[#E5DFD3]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                {tr(language, 'ຈໍ TV ເບິ່ງຢ່າງດຽວ', 'TV Display-Only')}
              </button>
            </div>
          )}
        </div>

        {/* Mode Switcher: HDMI / USB Cable vs Wireless */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3]">
          <button
            type="button"
            onClick={() => setMode('wired')}
            className={`inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
              mode === 'wired'
                ? 'bg-[#14532D] text-white shadow-sm'
                : 'text-[#4B554E] hover:bg-[#EFE9DD]'
            }`}
          >
            <Monitor className="w-4 h-4 shrink-0" />
            <span>{tr(language, 'ສາຍ HDMI / ສາຍ USB', 'HDMI / USB Cable')}</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('wireless')}
            className={`inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
              mode === 'wireless'
                ? 'bg-[#14532D] text-white shadow-sm'
                : 'text-[#4B554E] hover:bg-[#EFE9DD]'
            }`}
          >
            <Tablet className="w-4 h-4 shrink-0" />
            <span>{tr(language, 'ແບບໄຮ້ສາຍ (iPad / ມືຖື)', 'Wireless (Tablet / Phone)')}</span>
          </button>
        </div>

        {branches.length > 1 && (
          <div className="text-xs">
            <label className="block font-semibold text-[#1A241E] mb-1">
              {tr(language, 'ສາຂາທີ່ສະແດງ', 'Display Branch')}
            </label>
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-semibold focus:outline-none focus:border-[#14532D]"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {language === 'lo' ? b.nameLo : b.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {mode === 'wired' ? (
          <div className="space-y-3.5">
            <div className="p-3.5 rounded-2xl bg-[#FAF7F2] border border-[#E5DFD3] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#14532D] flex items-center gap-1.5">
                  <Usb className="w-4 h-4" />
                  {tr(
                    language,
                    'ວິທີຕໍ່ສາຍ HDMI / ສາຍ USB-C / ຈໍເສີມ USB:',
                    'HDMI / USB-C / USB Display Setup:'
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void detectConnectedScreens()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#E5DFD3] text-[11px] font-bold text-[#14532D] hover:bg-emerald-50 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  {tr(language, 'ກວດຫາຈໍ HDMI / USB', 'Detect Screens')}
                </button>
              </div>

              {detectedScreens.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-semibold text-[#4B554E]">
                    {tr(language, 'ເລືອກຈໍປາຍທາງທີ່ພົບ:', 'Select detected monitor:')}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {detectedScreens.map((sc, idx) => (
                      <button
                        key={`${idx}_${sc.availLeft}_${sc.availTop}`}
                        type="button"
                        onClick={() => setSelectedScreenIdx(idx)}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          selectedScreenIdx === idx
                            ? 'bg-[#14532D] text-white border-[#14532D]'
                            : 'bg-white text-[#1A241E] border-[#E5DFD3] hover:bg-emerald-50'
                        }`}
                      >
                        {sc.label ||
                          `${tr(language, 'ຈໍທີ', 'Screen')} ${idx + 1}`}{' '}
                        {sc.isPrimary ? `(${tr(language, 'ຫຼັກ', 'Main')})` : ''} · {sc.availWidth}×{sc.availHeight}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <ol className="text-xs text-[#4B554E] space-y-1.5 list-decimal list-inside leading-relaxed">
                <li>
                  {tr(
                    language,
                    'ສຽບສາຍ HDMI, USB-C ຫຼື ຈໍເສີມ USB (ຫຼື ຕໍ່ແທັບເລັດຜ່ານ USB ດ້ວຍ Spacedesk / Duet Display), ແລ້ວກົດ Win + P ເລືອກ "Extend" (ຂະຫຍາຍໜ້າຈໍ).',
                    'Plug in HDMI, USB-C, or USB Display (or Spacedesk/Duet via USB), press Win + P and pick "Extend".'
                  )}
                </li>
                <li>
                  {tr(
                    language,
                    'ກົດປຸ່ມ "ເປີດເທິງຈໍ HDMI / USB" ດ້ານລຸ່ມ — ລະບົບຈະແຍກໜ້າຕ່າງສະເພາະຈຸດນັ້ນອອກໄປຈໍທີ 2/3 ອັດຕະໂນມັດ.',
                    'Click "Open on HDMI / USB Screen" below to pop out that screen onto Monitor 2/3.'
                  )}
                </li>
                <li>
                  {tr(
                    language,
                    'ຖ້າໜ້າຕ່າງຍັງຢູ່ຈໍຫຼັກ ໃຫ້ລາກຂ້າມໄປຈໍ HDMI/USB (ຫຼື ກົດ Win + Shift + →) ແລ້ວກົດ "ເຕັມຈໍ".',
                    'If it opens on your primary screen, drag it to your HDMI/USB monitor (or press Win + Shift + →) and click Fullscreen.'
                  )}
                </li>
              </ol>
            </div>

            {usbTetherUrl && (
              <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex items-center gap-3">
                {usbQrDataUrl && (
                  <img
                    src={usbQrDataUrl}
                    alt="USB Tether QR"
                    className="w-20 h-20 rounded-xl border border-emerald-200 bg-white p-1 shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-xs font-bold text-[#14532D] flex items-center gap-1.5">
                    <Usb className="w-3.5 h-3.5" />
                    {tr(language, 'ພົບສາຍ USB Tethering ຈາກມືຖື/ແທັບເລັດ!', 'USB-Tethered Tablet/Phone Detected!')}
                  </div>
                  <p className="text-[11px] text-[#4B554E] leading-snug">
                    {tr(
                      language,
                      'ສາມາດເປີດລິ້ງ USB ນີ້ເທິງມືຖື/ແທັບເລັດທີ່ສຽບສາຍ USB ຢູ່ໄດ້ທັນທີ (ບໍ່ຕ້ອງໃຊ້ Wi-Fi):',
                      'Open this direct USB link on your USB-tethered phone/tablet without Wi-Fi:'
                    )}
                  </p>
                  <div className="flex items-center gap-1.5">
                    <input
                      readOnly
                      value={usbTetherUrl}
                      onFocus={(e) => e.target.select()}
                      className="flex-1 px-2 py-1 rounded-lg border border-emerald-200 bg-white font-mono-num text-[11px] text-[#1A241E]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopy(usbTetherUrl)}
                      className="px-2.5 py-1 rounded-lg bg-[#14532D] text-white text-[11px] font-bold cursor-pointer shrink-0"
                    >
                      {copied ? tr(language, 'ແລ້ວ', 'Copied') : tr(language, 'ຄັດລອກ', 'Copy')}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {launchFeedback && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-[#14532D] leading-relaxed">
                {launchFeedback}
              </div>
            )}

            {/* Auto-connect Screen 2 on PC / POS startup */}
            <div className="p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="text-xs font-bold text-[#14532D]">
                  {tr(
                    language,
                    'ເຊື່ອມຕໍ່ຈໍ 2 ອັດຕະໂນມັດເມື່ອເປີດຄອມ / ເປີດ POS',
                    'Auto-open Screen 2 when PC / POS starts'
                  )}
                </div>
                <p className="text-[11px] text-[#4B554E] leading-snug">
                  {localAutostartSupported
                    ? tr(
                        language,
                        'ເປີດໄວ້ສຳລັບເຄື່ອງທີ່ສຽບສາຍຈໍ 2 ປະໄວ້ — ເວລາເປີດຄອມ ຫຼື ເປີດແອັບ, ຈໍ 2 ຈະເດັ້ງຂຶ້ນອັດຕະໂນມັດທັນທີ.',
                        'For PCs with Screen 2 left plugged in — automatically opens Screen 2 at Windows startup and POS launch.'
                      )
                    : tr(
                        language,
                        'ເມື່ອເປີດໜ້າຂາຍ POS ໃນເຄື່ອງນີ້ ລະບົບຈະກວດຫາຈໍ HDMI/USB ແລ້ວເປີດຈໍ 2 ໂອໂຕ (ຕ້ອງອະນຸຍາດ Pop-up ໃນບຣາວເຊີ 1 ຄັ້ງ).',
                        'Automatically detects your HDMI/USB screen and opens Screen 2 when POS loads (allow Pop-ups once in browser).'
                      )}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoConnectScreen2}
                onClick={() => void handleToggleAutoConnectScreen2()}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition shrink-0 cursor-pointer ${
                  autoConnectScreen2
                    ? 'bg-[#14532D] text-white border-[#14532D] shadow-sm'
                    : 'bg-white text-[#5C665E] border-[#E5DFD3] hover:bg-[#FAF7F2]'
                }`}
              >
                {autoConnectScreen2
                  ? tr(language, 'ເປີດໂອໂຕຢູ່', 'Auto ON')
                  : tr(language, 'ປິດຢູ່', 'Auto OFF')}
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => void handleOpenWiredDisplay()}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#14532D] text-white text-xs sm:text-sm font-bold hover:bg-[#114224] transition cursor-pointer"
              >
                <Monitor className="w-4 h-4" />
                {tr(language, 'ເປີດເທິງຈໍ HDMI / USB (ຈໍທີ 2)', 'Open on HDMI / USB Screen')}
              </button>
              <a
                href={localDisplayUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-3 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-bold text-[#1A241E] hover:bg-[#EFE9DD]"
              >
                <ExternalLink className="w-4 h-4 text-[#14532D]" />
                {tr(language, 'ເປີດແຖບໃໝ່', 'New Tab')}
              </a>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {hasLocalLan ? (
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3]">
                <button
                  type="button"
                  onClick={() => setWirelessNet('lan')}
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    wirelessNet === 'lan'
                      ? 'bg-[#14532D] text-white'
                      : 'text-[#4B554E] hover:bg-[#EFE9DD]'
                  }`}
                >
                  <Wifi className="w-3.5 h-3.5 shrink-0" />
                  <span>{tr(language, 'Wi-Fi / USB ຮ້ານ (LAN)', 'Shop Wi-Fi / USB (LAN)')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setWirelessNet('online')}
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    wirelessNet === 'online'
                      ? 'bg-[#14532D] text-white'
                      : 'text-[#4B554E] hover:bg-[#EFE9DD]'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5 shrink-0" />
                  <span>{tr(language, 'ຜ່ານອິນເຕີເນັດ (HTTPS)', 'Online (HTTPS)')}</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-[#14532D] font-semibold">
                <span className="inline-flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 shrink-0" />
                  {tr(
                    language,
                    'ລິ້ງອອນລາຍ HTTPS — ສະແກນໄດ້ທັງ Wi-Fi ຮ້ານ ແລະ ເນັດ 4G/5G',
                    'HTTPS Link — works over both Shop Wi-Fi and 4G/5G'
                  )}
                </span>
              </div>
            )}

            {wirelessNet === 'lan' && lanUrls.length > 1 && (
              <select
                value={selectedLanUrl}
                onChange={(e) => setSelectedLanUrl(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-mono-num font-semibold"
              >
                {lanUrls.map((u) => {
                  const info = lanInterfaces.find((x) => x.url === u);
                  return (
                    <option key={u} value={u}>
                      {info
                        ? `${info.usb ? '[USB] ' : ''}${info.name} (${info.address})`
                        : u}
                    </option>
                  );
                })}
              </select>
            )}

            <div className="flex flex-col items-center p-4 rounded-2xl bg-[#FAF7F2] border border-[#E5DFD3] text-center space-y-2.5">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="Wireless Display QR"
                  className="w-44 h-44 rounded-xl border border-[#E5DFD3] bg-white p-2 shadow-sm"
                />
              ) : (
                <div className="w-44 h-44 rounded-xl border border-[#E5DFD3] bg-white flex items-center justify-center text-[#8C8476]">
                  <QrCode className="w-10 h-10" />
                </div>
              )}
              <div className="text-xs text-[#4B554E] leading-relaxed max-w-sm flex items-start gap-2 text-left">
                <Smartphone className="w-4 h-4 text-[#14532D] shrink-0 mt-0.5" />
                <span>
                  {isKdsPreset
                    ? tr(
                        language,
                        'ເອົາແທັບເລັດ/iPad ຫຼື ຈໍຢູ່ຈຸດຄົວ / ບາ / ຂອງຫວານ ສະແກນ QR ນີ້ (ລັອກອິນພະນັກງານ 1 ຄັ້ງ) ແລ້ວກົດ "ເຕັມຈໍ". ອໍເດີ້ຈະເດັ້ງຂຶ້ນທັນທີ!',
                        'Scan on your kitchen/bar/dessert tablet (sign in once) and tap Fullscreen. New orders appear immediately!'
                      )
                    : tr(
                        language,
                        'ເອົາ iPad / ແທັບເລັດ / ມືຖືເຄື່ອງທີ 2 ສະແກນ QR ນີ້ (ບໍ່ຕ້ອງລັອກອິນ), ແລ້ວກົດ "ເຕັມຈໍ". ລະບົບຈະອັບເດດຕາມ POS ແບບ Real-time!',
                        'Scan this QR on a tablet/phone (no login required) and tap Fullscreen. Updates sync live with POS!'
                      )}
                </span>
              </div>
              {wirelessNet === 'lan' && lanUrls.length === 0 && isLoopback && (
                <p className="text-[11px] text-[#92400E] bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                  {tr(
                    language,
                    'ກຳລັງເປີດຜ່ານ localhost — ຖ້າໃຊ້ຄົນລະເຄື່ອງໃຫ້ສະຫຼັບໄປແຖບ "ຜ່ານອິນເຕີເນັດ (HTTPS)" ຫຼື ເປີດຜ່ານລິ້ງ Wi-Fi LAN / USB.',
                    'Running on localhost — switch to "Online (HTTPS)" for wireless tablets, or launch via Start-Sabaidee-Lody-Cafe-Shop-Local.bat.'
                  )}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                readOnly
                value={wirelessUrl}
                onFocus={(e) => e.target.select()}
                className="flex-1 px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num text-[11px] text-[#1A241E]"
              />
              <button
                type="button"
                onClick={() => void handleCopy(wirelessUrl)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224] cursor-pointer shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? tr(language, 'ຄັດລອກແລ້ວ', 'Copied') : tr(language, 'ຄັດລອກ', 'Copy')}
              </button>
            </div>
          </div>
        )}

        <p className="text-[11px] text-[#5C665E] text-center">
          {tr(
            language,
            'ໝາຍເຫດ: ທຸກໜ້າຈໍ (POS ລູກຄ້າ, ຄົວ, ບາ, ຂອງຫວານ, ກະດານໂຕະ) ຈະຊິ້ງຂໍ້ມູນແບບ Real-time ໂດຍອັດຕະໂນມັດ.',
            'All screens (POS Customer Display, Kitchen, Bar, Dessert, Lobby Tables) sync in real time.'
          )}
        </p>
      </div>
    </DraggableModal>
  );
};
