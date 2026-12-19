import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  Database,
  Download,
  FileClock,
  Lock,
  Mic,
  Plus,
  Settings,
  Store,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { Branch, CurrencyCode, VoiceAssistantConfig } from '../types/cafe';
import { DEFAULT_EXCHANGE_RATES, DEFAULT_LOYALTY_CONFIG } from '../utils/cafeMath';
import { compressImageFile } from '../utils/imageHelper';
import { hashManagerPin } from '../utils/pinHash';
import { formatDateTimeShort } from '../utils/csvHelper';
import { tr } from '../constants/i18n';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';
import { ConfirmModal } from './ConfirmModal';

type SettingsTab = 'general' | 'branches' | 'audit' | 'backup';

export const SettingsView: React.FC = () => {
  const {
    language,
    userProfile,
    settings,
    branches,
    auditLogs,
    hasPermission,
    saveBusinessSettings,
    saveBranch,
    deleteBranch,
    exportFullBackup,
    restoreFullBackup,
  } = useCafe();

  const [tab, setTab] = useState<SettingsTab>('general');
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // General form
  const [businessNameLo, setBusinessNameLo] = useState(settings.businessNameLo);
  const [businessName, setBusinessName] = useState(settings.businessName);
  const [taglineLo, setTaglineLo] = useState(settings.taglineLo || '');
  const [tagline, setTagline] = useState(settings.tagline || '');
  const [heroSubtitleLo, setHeroSubtitleLo] = useState(settings.heroSubtitleLo || '');
  const [heroSubtitle, setHeroSubtitle] = useState(settings.heroSubtitle || '');
  const [heroImageUrl, setHeroImageUrl] = useState(settings.heroImageUrl || '');
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>(settings.baseCurrency);
  const [thbRate, setThbRate] = useState(settings.exchangeRates?.THB || DEFAULT_EXCHANGE_RATES.THB);
  const [usdRate, setUsdRate] = useState(settings.exchangeRates?.USD || DEFAULT_EXCHANGE_RATES.USD);
  const [taxRate, setTaxRate] = useState(settings.taxRate || 0);
  const [serviceRate, setServiceRate] = useState(settings.serviceChargeRate || 0);
  const [autoHideMin, setAutoHideMin] = useState(settings.posBillAutoHideMinutes ?? 30);
  const [receiptFooter, setReceiptFooter] = useState(settings.receiptFooter || '');

  // Loyalty form
  const [loyaltyEnabled, setLoyaltyEnabled] = useState(settings.loyaltyConfig?.enabled ?? true);
  const [earnPerAmount, setEarnPerAmount] = useState(
    settings.loyaltyConfig?.earnPerBaseAmount ??
      settings.loyaltyConfig?.earnPerAmount ??
      DEFAULT_LOYALTY_CONFIG.earnPerBaseAmount
  );
  const [pointValueBase, setPointValueBase] = useState(
    settings.loyaltyConfig?.pointValueBase ?? DEFAULT_LOYALTY_CONFIG.pointValueBase
  );
  const [welcomeBonus, setWelcomeBonus] = useState(
    settings.loyaltyConfig?.welcomeBonusPoints ?? DEFAULT_LOYALTY_CONFIG.welcomeBonusPoints
  );

  // Manager PIN
  const [pinEnabled, setPinEnabled] = useState(settings.managerPinConfig?.enabled ?? false);
  const [newPin, setNewPin] = useState('');
  const [requireForVoid, setRequireForVoid] = useState(
    settings.managerPinConfig?.requireForVoid ?? true
  );
  const [requireForDiscount, setRequireForDiscount] = useState(
    settings.managerPinConfig?.requireForDiscount ?? true
  );
  const [requireForCredit, setRequireForCredit] = useState(
    settings.managerPinConfig?.requireForCredit ?? true
  );

  // Voice Assistant Config
  const [voiceNameLabel, setVoiceNameLabel] = useState(
    settings.voiceAssistantConfig?.assistantName || 'ເຄົາເຕີ້'
  );
  const [voiceGender, setVoiceGender] = useState<'female' | 'male'>(
    settings.voiceAssistantConfig?.voiceGender || 'female'
  );
  const [voiceModelVoice, setVoiceModelVoice] = useState<VoiceAssistantConfig['voiceName']>(
    settings.voiceAssistantConfig?.voiceName || 'Zephyr'
  );
  const [micDistance, setMicDistance] = useState<VoiceAssistantConfig['micDistance']>(
    settings.voiceAssistantConfig?.micDistance || 'medium'
  );
  const [quotaSaverMode, setQuotaSaverMode] = useState<boolean>(
    settings.voiceAssistantConfig?.quotaSaverMode ?? false
  );

  // Branch modal
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [bCode, setBCode] = useState('');
  const [bNameLo, setBNameLo] = useState('');
  const [bName, setBName] = useState('');
  const [bPhone, setBPhone] = useState('');
  const [bAddress, setBAddress] = useState('');
  const [bHours, setBHours] = useState('07:00 - 21:00');
  const [deleteBranchTarget, setDeleteBranchTarget] = useState<Branch | null>(null);

  const heroInputRef = useRef<HTMLInputElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setBusinessNameLo(settings.businessNameLo);
    setBusinessName(settings.businessName);
    setTaglineLo(settings.taglineLo || '');
    setTagline(settings.tagline || '');
    setHeroSubtitleLo(settings.heroSubtitleLo || '');
    setHeroSubtitle(settings.heroSubtitle || '');
    setHeroImageUrl(settings.heroImageUrl || '');
    setBaseCurrency(settings.baseCurrency);
    setThbRate(settings.exchangeRates?.THB || DEFAULT_EXCHANGE_RATES.THB);
    setUsdRate(settings.exchangeRates?.USD || DEFAULT_EXCHANGE_RATES.USD);
    setTaxRate(settings.taxRate || 0);
    setServiceRate(settings.serviceChargeRate || 0);
    setAutoHideMin(settings.posBillAutoHideMinutes ?? 30);
    setReceiptFooter(settings.receiptFooter || '');
    setLoyaltyEnabled(settings.loyaltyConfig?.enabled ?? true);
    setEarnPerAmount(
      settings.loyaltyConfig?.earnPerBaseAmount ??
        settings.loyaltyConfig?.earnPerAmount ??
        DEFAULT_LOYALTY_CONFIG.earnPerBaseAmount
    );
    setPointValueBase(settings.loyaltyConfig?.pointValueBase ?? DEFAULT_LOYALTY_CONFIG.pointValueBase);
    setWelcomeBonus(settings.loyaltyConfig?.welcomeBonusPoints ?? DEFAULT_LOYALTY_CONFIG.welcomeBonusPoints);
    setPinEnabled(settings.managerPinConfig?.enabled ?? false);
    setRequireForVoid(settings.managerPinConfig?.requireForVoid ?? true);
    setRequireForDiscount(settings.managerPinConfig?.requireForDiscount ?? true);
    setRequireForCredit(settings.managerPinConfig?.requireForCredit ?? true);
    if (settings.voiceAssistantConfig) {
      setVoiceNameLabel(settings.voiceAssistantConfig.assistantName || 'ເຄົາເຕີ້');
      setVoiceGender(settings.voiceAssistantConfig.voiceGender || 'female');
      setVoiceModelVoice(settings.voiceAssistantConfig.voiceName || 'Zephyr');
      setMicDistance(settings.voiceAssistantConfig.micDistance || 'medium');
      setQuotaSaverMode(settings.voiceAssistantConfig.quotaSaverMode ?? false);
    }
  }, [settings]);

  const canEdit = userProfile?.role === 'owner' || hasPermission('settings', 'edit');

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setSaving(true);
    try {
      let nextPinHash = settings.managerPinConfig?.pinHash;
      if (newPin.trim()) {
        nextPinHash = await hashManagerPin(newPin.trim());
      }
      await saveBusinessSettings({
        businessNameLo: businessNameLo.trim() || settings.businessNameLo,
        businessName: businessName.trim() || settings.businessName,
        taglineLo: taglineLo.trim(),
        tagline: tagline.trim(),
        heroSubtitleLo: heroSubtitleLo.trim(),
        heroSubtitle: heroSubtitle.trim(),
        heroImageUrl: heroImageUrl || settings.heroImageUrl,
        baseCurrency,
        exchangeRates: {
          LAK: 1,
          THB: Math.max(1, thbRate),
          USD: Math.max(1, usdRate),
        },
        taxRate: Math.max(0, Math.min(50, taxRate)),
        serviceChargeRate: Math.max(0, Math.min(50, serviceRate)),
        posBillAutoHideMinutes: Math.max(0, Math.min(120, autoHideMin)),
        receiptFooter: receiptFooter.trim(),
        loyaltyConfig: {
          ...(settings.loyaltyConfig || DEFAULT_LOYALTY_CONFIG),
          enabled: loyaltyEnabled,
          earnPerBaseAmount: Math.max(100, earnPerAmount),
          earnPerAmount: Math.max(100, earnPerAmount),
          pointValueBase: Math.max(0, pointValueBase),
          welcomeBonusPoints: Math.max(0, welcomeBonus),
        },
        managerPinConfig: {
          enabled: pinEnabled,
          pinHash: nextPinHash,
          requireForVoid,
          requireForDiscount,
          requireForCredit,
          discountThresholdPct: settings.managerPinConfig?.discountThresholdPct ?? 15,
        },
        voiceAssistantConfig: {
          assistantName: voiceNameLabel.trim() || 'ເຄົາເຕີ້',
          voiceGender,
          voiceName: voiceModelVoice,
          micDistance,
          quotaSaverMode,
        },
      });
      setNewPin('');
      showNotice(tr(language, 'ບັນທຶກການຕັ້ງຄ່າສຳເລັດແລ້ວ!', 'Settings saved!'));
    } catch (err) {
      let msg = err instanceof Error ? err.message : String(err);
      try {
        const parsed = JSON.parse(msg);
        if (parsed?.error) msg = parsed.error;
      } catch {
        // plain message
      }
      showNotice(
        tr(
          language,
          `ບັນທຶກບໍ່ສຳເລັດ: ${msg}`,
          `Failed to save settings: ${msg}`
        )
      );
    } finally {
      setSaving(false);
    }
  };

  const handleHeroUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await compressImageFile(file, 720, 0.78);
    setHeroImageUrl(dataUrl);
  };

  const handleSaveBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bCode.trim() || !bNameLo.trim()) return;
    await saveBranch({
      id: editingBranch?.id,
      code: bCode.trim(),
      nameLo: bNameLo.trim(),
      name: bName.trim() || bNameLo.trim(),
      phone: bPhone.trim() || undefined,
      address: bAddress.trim() || undefined,
      openHours: bHours.trim() || undefined,
      isActive: editingBranch?.isActive ?? true,
    });
    setBranchModalOpen(false);
    showNotice(tr(language, 'ບັນທຶກຂໍ້ມູນສາຂາແລ້ວ!', 'Branch saved!'));
  };

  const handleDownloadBackup = () => {
    const payload = exportFullBackup();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sabaidee-cafe-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const count = await restoreFullBackup(parsed);
      showNotice(
        tr(language, `ກູ້ຄືນຂໍ້ມູນສຳເລັດ ${count} ລາຍການ!`, `Restored ${count} records!`)
      );
    } catch {
      showNotice(tr(language, 'ໄຟລ໌ Backup ບໍ່ຖືກຕ້ອງ', 'Invalid backup JSON file'));
    }
  };

  return (
    <div className="space-y-4">
      {notice && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold">
          {notice}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-[#E5DFD3]">
        <div>
          <h1 className="text-lg font-extrabold text-[#1A241E] flex items-center gap-2">
            <Settings className="w-5 h-5 text-[#14532D]" />
            {tr(language, 'ຕັ້ງຄ່າລະບົບ & ສາຂາ', 'System Settings & Branches')}
          </h1>
          <p className="text-xs text-[#6B756D]">
            {tr(
              language,
              'ຈັດການຂໍ້ມູນຮ້ານ, ອັດຕາແລກປ່ຽນ, ລະບົບຄະແນນສະມາຊິກ, PIN ຜູ້ຈັດການ ແລະ ສຳຮອງຂໍ້ມູນ',
              'Configure store branding, exchange rates, loyalty rules, manager PIN, and backups'
            )}
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-xl bg-[#FAF7F2] p-1 border border-[#E5DFD3] gap-1">
          {(
            [
              ['general', Store, tr(language, 'ທົ່ວໄປ & ອັດຕາ', 'General')],
              ['branches', Building2, tr(language, 'ສາຂາ', 'Branches')],
              ['audit', FileClock, tr(language, 'ປະຫວັດລະບົບ', 'Audit Logs')],
              ['backup', Database, tr(language, 'ສຳຮອງຂໍ້ມູນ', 'Backup')],
            ] as const
          ).map(([id, Icon, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                tab === id ? 'bg-[#14532D] text-white' : 'text-[#5C665E] hover:text-[#1A241E]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'general' && (
        <form onSubmit={handleSaveGeneral} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Store Info */}
            <div className="bg-white p-4 rounded-2xl border border-[#E5DFD3] space-y-3">
              <div className="text-sm font-extrabold text-[#1A241E]">
                {tr(language, 'ຂໍ້ມູນຮ້ານ & ໜ້າຮ້ານອອນລາຍ', 'Store Identity & Storefront')}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold mb-1">
                    {tr(language, 'ຊື່ຮ້ານ (ລາວ)', 'Business Name (LAO)')}
                  </label>
                  <input
                    type="text"
                    required
                    value={businessNameLo}
                    onChange={(e) => setBusinessNameLo(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    {tr(language, 'ຊື່ຮ້ານ (ENG)', 'Business Name (EN)')}
                  </label>
                  <input
                    type="text"
                    required
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold mb-1">
                    {tr(language, 'ຄຳຂວັນ (ລາວ)', 'Tagline (LAO)')}
                  </label>
                  <input
                    type="text"
                    value={taglineLo}
                    onChange={(e) => setTaglineLo(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    {tr(language, 'ຄຳຂວັນ (ENG)', 'Tagline (EN)')}
                  </label>
                  <input
                    type="text"
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold mb-1">
                    {tr(language, 'ຂໍ້ຄວາມໜ້າແຮກ (ລາວ)', 'Hero Subtitle (LAO)')}
                  </label>
                  <input
                    type="text"
                    value={heroSubtitleLo}
                    onChange={(e) => setHeroSubtitleLo(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    {tr(language, 'ຂໍ້ຄວາມໜ້າແຮກ (ENG)', 'Hero Subtitle (EN)')}
                  </label>
                  <input
                    type="text"
                    value={heroSubtitle}
                    onChange={(e) => setHeroSubtitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2]"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  {tr(language, 'ຮູບໜ້າປົກຮ້ານ (Hero Banner)', 'Storefront Hero Banner')}
                </label>
                <div className="flex items-center gap-3">
                  {heroImageUrl && (
                    <img
                      src={heroImageUrl}
                      alt="Hero"
                      className="w-24 h-14 object-cover rounded-xl border border-[#E5DFD3]"
                    />
                  )}
                  <input
                    ref={heroInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleHeroUpload}
                  />
                  <button
                    type="button"
                    onClick={() => heroInputRef.current?.click()}
                    className="px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-bold hover:bg-white cursor-pointer"
                  >
                    {tr(language, 'ອັບໂຫຼດຮູບໃໝ່', 'Upload Hero Image')}
                  </button>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  {tr(language, 'ຂໍ້ຄວາມທ້າຍໃບບິນ', 'Receipt Footer Note')}
                </label>
                <input
                  type="text"
                  value={receiptFooter}
                  onChange={(e) => setReceiptFooter(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2]"
                />
              </div>
            </div>

            {/* Currency, Tax, Loyalty, PIN */}
            <div className="space-y-4">
              <div className="bg-white p-4 rounded-2xl border border-[#E5DFD3] space-y-3">
                <div className="text-sm font-extrabold text-[#1A241E]">
                  {tr(language, 'ສະກຸນເງິນ, ພາສີ & POS', 'Currency, Tax & POS')}
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-semibold mb-1">
                      {tr(language, 'ສະກຸນຫຼັກ', 'Base Currency')}
                    </label>
                    <select
                      value={baseCurrency}
                      onChange={(e) => setBaseCurrency(e.target.value as CurrencyCode)}
                      className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-bold"
                    >
                      <option value="LAK">LAK (₭)</option>
                      <option value="THB">THB (฿)</option>
                      <option value="USD">USD ($)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">1 THB = LAK</label>
                    <FormattedNumberInput
                      min={1}
                      value={thbRate}
                      onChange={setThbRate}
                      className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">1 USD = LAK</label>
                    <FormattedNumberInput
                      min={1}
                      value={usdRate}
                      onChange={setUsdRate}
                      className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-semibold mb-1">
                      {tr(language, 'ຄ່າບໍລິການ (%)', 'Service (%)')}
                    </label>
                    <FormattedNumberInput
                      min={0}
                      max={50}
                      value={serviceRate}
                      onChange={setServiceRate}
                      className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">
                      {tr(language, 'ອາກອນ VAT (%)', 'Tax (%)')}
                    </label>
                    <FormattedNumberInput
                      min={0}
                      max={50}
                      value={taxRate}
                      onChange={setTaxRate}
                      className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">
                      {tr(language, 'ເຊື່ອງບິນສຳເລັດ (ນາທີ)', 'Hide Paid (min)')}
                    </label>
                    <FormattedNumberInput
                      min={0}
                      max={120}
                      allowDecimal={false}
                      value={autoHideMin}
                      onChange={setAutoHideMin}
                      className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-[#E5DFD3] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold text-[#1A241E]">
                    {tr(language, 'ລະບົບຄະແນນສະມາຊິກ (Loyalty)', 'Loyalty Program')}
                  </span>
                  <label className="inline-flex items-center gap-1.5 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={loyaltyEnabled}
                      onChange={(e) => setLoyaltyEnabled(e.target.checked)}
                    />
                    {tr(language, 'ເປີດໃຊ້ງານ', 'Enabled')}
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-semibold mb-1">
                      {tr(language, 'ຊື້ຄົບ / 1 ຄະແນນ', 'Spend / 1 pt')}
                    </label>
                    <FormattedNumberInput
                      min={100}
                      value={earnPerAmount}
                      onChange={setEarnPerAmount}
                      className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">
                      {tr(language, 'ມູນຄ່າ 1 ຄະແນນ', '1 pt Value')}
                    </label>
                    <FormattedNumberInput
                      min={0}
                      value={pointValueBase}
                      onChange={setPointValueBase}
                      className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">
                      {tr(language, 'ໂບນັດສະໝັກໃໝ່', 'Welcome Pts')}
                    </label>
                    <FormattedNumberInput
                      min={0}
                      allowDecimal={false}
                      value={welcomeBonus}
                      onChange={setWelcomeBonus}
                      className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-[#E5DFD3] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold text-[#1A241E] flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-amber-700" />
                    {tr(language, 'ລະຫັດ PIN ຜູ້ຈັດການ', 'Manager Approval PIN')}
                  </span>
                  <label className="inline-flex items-center gap-1.5 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pinEnabled}
                      onChange={(e) => setPinEnabled(e.target.checked)}
                    />
                    {tr(language, 'ເປີດໃຊ້ PIN', 'Require PIN')}
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold mb-1">
                      {tr(language, 'ຕັ້ງ PIN ໃໝ່ (ປະຫວ່າງໄວ້ຖ້າບໍ່ປ່ຽນ)', 'New PIN (leave blank to keep)')}
                    </label>
                    <input
                      type="password"
                      maxLength={12}
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value)}
                      placeholder="••••"
                      className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num"
                    />
                  </div>
                  <div className="flex flex-col justify-center gap-1 text-[11px] font-semibold">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={requireForVoid}
                        onChange={(e) => setRequireForVoid(e.target.checked)}
                      />
                      {tr(language, 'ຕ້ອງການ PIN ເມື່ອ Void ບິນ', 'Require for Void')}
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={requireForDiscount}
                        onChange={(e) => setRequireForDiscount(e.target.checked)}
                      />
                      {tr(language, 'ຕ້ອງການ PIN ເມື່ອຫຼຸດລາຄາສູງ', 'Require for High Discount')}
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={requireForCredit}
                        onChange={(e) => setRequireForCredit(e.target.checked)}
                      />
                      {tr(language, 'ຕ້ອງການ PIN ເມື່ອຂາຍຕິດໜີ້', 'Require for Credit Sale')}
                    </label>
                  </div>
                </div>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-[#E5DFD3] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-extrabold text-[#1A241E] flex items-center gap-1.5">
                    <Volume2 className="w-4 h-4 text-[#14532D]" />
                    {tr(language, 'ຮ້ານ & ສຽງສັ່ງ (ຜູ້ຊ່ວຍເຄົາເຕີ້)', 'Shop & Voice Assistant')}
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-[#14532D] border border-emerald-200">
                    {tr(language, 'ລະບົບຟຣີ (AI Counter)', 'Free Tier')}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <label className="block font-semibold">
                    {tr(language, 'ຊື່ເອີ້ນຜູ້ຊ່ວຍເຄົາເຕີ້ (ປຸກ & ສົນທະນາ)', 'Assistant Wake Name')}
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {(['ເຄົາເຕີ້', 'ຄົນຫຼໍ່', 'ຄົນງາມ'] as const).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setVoiceNameLabel(preset)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          voiceNameLabel.trim() === preset
                            ? 'bg-[#14532D] text-white border-[#14532D]'
                            : 'bg-[#FAF7F2] text-[#4B554E] border-[#E5DFD3] hover:bg-white'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    maxLength={24}
                    value={voiceNameLabel}
                    onChange={(e) => setVoiceNameLabel(e.target.value)}
                    placeholder="ເຄົາເຕີ້"
                    className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold mb-1">
                      {tr(language, 'ເພດ & ສຽງເວົ້າ', 'Voice Gender & Tone')}
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setVoiceGender('female');
                          if (voiceModelVoice === 'Puck' || voiceModelVoice === 'Charon' || voiceModelVoice === 'Fenrir') {
                            setVoiceModelVoice('Zephyr');
                          }
                        }}
                        className={`py-2 rounded-xl border font-bold cursor-pointer ${
                          voiceGender === 'female'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-[#FAF7F2] text-[#4B554E] border-[#E5DFD3]'
                        }`}
                      >
                        {tr(language, 'ສຽງຜູ້ຍິງ', 'Female')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setVoiceGender('male');
                          if (voiceModelVoice === 'Zephyr' || voiceModelVoice === 'Kore') {
                            setVoiceModelVoice('Puck');
                          }
                        }}
                        className={`py-2 rounded-xl border font-bold cursor-pointer ${
                          voiceGender === 'male'
                            ? 'bg-sky-700 text-white border-sky-700'
                            : 'bg-[#FAF7F2] text-[#4B554E] border-[#E5DFD3]'
                        }`}
                      >
                        {tr(language, 'ສຽງຜູ້ຊາຍ', 'Male')}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">
                      {tr(language, 'ສຽງຫຼັກ (Preset Voice)', 'Voice Preset')}
                    </label>
                    <select
                      value={voiceModelVoice}
                      onChange={(e) =>
                        setVoiceModelVoice(e.target.value as VoiceAssistantConfig['voiceName'])
                      }
                      className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-semibold"
                    >
                      {voiceGender === 'female' ? (
                        <>
                          <option value="Zephyr">Zephyr ({tr(language, 'ອ່ອນຫວານ · ເປັນກັນເອງ', 'Warm')})</option>
                          <option value="Kore">Kore ({tr(language, 'ຊັດເຈນ · ຄ່ອງແຄ້ວ', 'Crisp')})</option>
                        </>
                      ) : (
                        <>
                          <option value="Puck">Puck ({tr(language, 'ເປັນກັນເອງ · ຄ່ອງແຄ້ວ', 'Friendly')})</option>
                          <option value="Charon">Charon ({tr(language, 'ສຸຂຸມ · ຊັດເຈນ', 'Calm')})</option>
                          <option value="Fenrir">Fenrir ({tr(language, 'ໜັກແໜ້ນ', 'Deep')})</option>
                        </>
                      )}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center pt-1">
                  <div>
                    <label className="block font-semibold mb-1 flex items-center gap-1">
                      <Mic className="w-3.5 h-3.5 text-[#14532D]" />
                      {tr(language, 'ລະດັບໄມໂຄຣໂຟນ', 'Mic Range Preset')}
                    </label>
                    <select
                      value={micDistance}
                      onChange={(e) =>
                        setMicDistance(e.target.value as VoiceAssistantConfig['micDistance'])
                      }
                      className="w-full px-2.5 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-semibold"
                    >
                      <option value="close">{tr(language, 'ໃກ້ (ໜ້າຄອມ)', 'Close')}</option>
                      <option value="medium">{tr(language, 'ປານກາງ (ໜ້າເຄົາເຕີ້)', 'Medium')}</option>
                      <option value="far">{tr(language, 'ເວົ້າໄກ (ໃນຮ້ານ)', 'Far')}</option>
                    </select>
                  </div>

                  <label className="inline-flex items-center gap-2 font-semibold cursor-pointer pt-4">
                    <input
                      type="checkbox"
                      checked={quotaSaverMode}
                      onChange={(e) => setQuotaSaverMode(e.target.checked)}
                    />
                    <span>
                      {tr(
                        language,
                        'ໂໝດປະຢັດໂຄຕ້າ + ກອງສຽງລົບກວນ',
                        'Quota-Saver + Noise Gate'
                      )}
                    </span>
                  </label>
                </div>
              </div>
            </div>
          </div>

          {canEdit && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#14532D] text-white font-bold hover:bg-[#166534] disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                {saving
                  ? tr(language, 'ກຳລັງບັນທຶກ...', 'Saving...')
                  : tr(language, 'ບັນທຶກການຕັ້ງຄ່າທັງໝົດ', 'Save All Settings')}
              </button>
            </div>
          )}
        </form>
      )}

      {tab === 'branches' && (
        <div className="space-y-3 text-xs">
          {canEdit && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setEditingBranch(null);
                  setBCode(`BR-${String(branches.length + 1).padStart(2, '0')}`);
                  setBNameLo('');
                  setBName('');
                  setBPhone('');
                  setBAddress('');
                  setBHours('07:00 - 21:00');
                  setBranchModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#14532D] text-white font-bold hover:bg-[#166534] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {tr(language, 'ເພີ່ມສາຂາ', 'Add Branch')}
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {branches.map((b) => (
              <div
                key={b.id}
                className="p-4 rounded-2xl bg-white border border-[#E5DFD3] flex items-start justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-lg bg-[#FAF7F2] border border-[#E5DFD3] font-mono-num font-bold text-[#14532D]">
                      {b.code}
                    </span>
                    <span className="text-sm font-extrabold text-[#1A241E]">
                      {language === 'lo' ? b.nameLo : b.name}
                    </span>
                  </div>
                  {b.address && <div className="text-[#5C665E]">{b.address}</div>}
                  <div className="text-[#6B756D] font-mono-num">
                    {b.phone || '-'} · {b.openHours || '07:00 - 21:00'}
                  </div>
                </div>
                {canEdit && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingBranch(b);
                        setBCode(b.code);
                        setBNameLo(b.nameLo);
                        setBName(b.name);
                        setBPhone(b.phone || '');
                        setBAddress(b.address || '');
                        setBHours(b.openHours || '07:00 - 21:00');
                        setBranchModalOpen(true);
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                    >
                      {tr(language, 'ແກ້ໄຂ', 'Edit')}
                    </button>
                    {branches.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setDeleteBranchTarget(b)}
                        className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white rounded-2xl border border-[#E5DFD3] divide-y divide-[#F0EAE0] text-xs">
          {auditLogs.length === 0 ? (
            <div className="p-8 text-center text-[#6B756D]">
              {tr(language, 'ຍັງບໍ່ມີປະຫວັດການເຮັດວຽກ', 'No audit logs recorded yet')}
            </div>
          ) : (
            auditLogs.slice(0, 80).map((log) => (
              <div key={log.id} className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-[#14532D] mr-2">{log.action}</span>
                  <span className="text-[#1A241E]">{log.details}</span>
                </div>
                <div className="text-[11px] text-[#6B756D] font-mono-num">
                  {log.actorEmail} · {formatDateTimeShort(log.createdAt)}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'backup' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-5 rounded-2xl bg-white border border-[#E5DFD3] space-y-3">
            <div className="text-sm font-extrabold text-[#1A241E]">
              {tr(language, 'ສົ່ງອອກຂໍ້ມູນສຳຮອງ (Export JSON)', 'Export Full Backup (JSON)')}
            </div>
            <p className="text-[#6B756D]">
              {tr(
                language,
                'ດາວໂຫຼດຂໍ້ມູນສາຂາ, ເມນູ, ສູດ, ວັດຖຸດິບ, ໂຕະ, ສະມາຊິກ ແລະ ໂປຣໂມຊັ່ນ ເປັນໄຟລ໌ JSON',
                'Download branches, menu, recipes, inventory, tables, members, and promotions as JSON'
              )}
            </p>
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#14532D] text-white font-bold hover:bg-[#166534] cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {tr(language, 'ດາວໂຫຼດ Backup JSON', 'Download Backup')}
            </button>
          </div>

          <div className="p-5 rounded-2xl bg-white border border-[#E5DFD3] space-y-3">
            <div className="text-sm font-extrabold text-[#1A241E]">
              {tr(language, 'ນຳເຂົ້າຂໍ້ມູນສຳຮອງ (Restore JSON)', 'Restore from Backup (JSON)')}
            </div>
            <p className="text-[#6B756D]">
              {tr(
                language,
                'ເລືອກໄຟລ໌ JSON Backup ເພື່ອກູ້ຄືນເມນູ, ວັດຖຸດິບ ແລະ ການຕັ້ງຄ່າສາຂາ',
                'Select a JSON backup file to restore menu, inventory, and branch records'
              )}
            </p>
            <input
              ref={backupInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={handleRestoreFile}
            />
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => backupInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-bold hover:bg-white disabled:opacity-50 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              {tr(language, 'ເລືອກໄຟລ໌ Backup ເພື່ອກູ້ຄືນ', 'Select JSON Backup')}
            </button>
          </div>
        </div>
      )}

      {/* Branch Modal */}
      <DraggableModal
        open={branchModalOpen}
        onClose={() => setBranchModalOpen(false)}
        storageKey="branch_edit_modal"
        maxWidthClass="max-w-md"
        title={
          editingBranch
            ? tr(language, 'ແກ້ໄຂສາຂາ', 'Edit Branch')
            : tr(language, 'ເພີ່ມສາຂາໃໝ່', 'Add Branch')
        }
      >
        <form onSubmit={handleSaveBranch} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ລະຫັດສາຂາ *', 'Code *')}</label>
              <input
                type="text"
                required
                value={bCode}
                onChange={(e) => setBCode(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ເວລາເປີດ-ປິດ', 'Open Hours')}</label>
              <input
                type="text"
                value={bHours}
                onChange={(e) => setBHours(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2]"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ຊື່ສາຂາ (ລາວ) *', 'Name (LAO) *')}</label>
              <input
                type="text"
                required
                value={bNameLo}
                onChange={(e) => setBNameLo(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{tr(language, 'ຊື່ສາຂາ (ENG)', 'Name (EN)')}</label>
              <input
                type="text"
                value={bName}
                onChange={(e) => setBName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2]"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">{tr(language, 'ເບີໂທສາຂາ', 'Phone')}</label>
            <input
              type="text"
              value={bPhone}
              onChange={(e) => setBPhone(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2]"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">{tr(language, 'ທີ່ຢູ່', 'Address')}</label>
            <input
              type="text"
              value={bAddress}
              onChange={(e) => setBAddress(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#F0EAE0]">
            <button
              type="button"
              onClick={() => setBranchModalOpen(false)}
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

      <ConfirmModal
        open={Boolean(deleteBranchTarget)}
        onClose={() => setDeleteBranchTarget(null)}
        onConfirm={() => {
          if (deleteBranchTarget) {
            void deleteBranch(deleteBranchTarget.id);
            setDeleteBranchTarget(null);
          }
        }}
        danger
        title={tr(language, 'ລົບສາຂາ?', 'Delete Branch?')}
        message={
          deleteBranchTarget
            ? tr(language, `ຕ້ອງການລົບສາຂາ ${deleteBranchTarget.nameLo} ບໍ່?`, `Delete branch ${deleteBranchTarget.name}?`)
            : ''
        }
      />
    </div>
  );
};
