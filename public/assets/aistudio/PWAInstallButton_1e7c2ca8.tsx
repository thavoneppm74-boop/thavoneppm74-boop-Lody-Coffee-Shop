import React, { useState } from 'react';
import { Download, Monitor, Share, WifiOff, X } from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar' | 'compact';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  className = '',
}) => {
  const { lang } = useCafe();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#14532D] text-white font-semibold hover:bg-[#166534] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          variant === 'sidebar'
            ? 'w-full px-3 py-2 text-xs'
            : variant === 'compact'
              ? 'px-3 py-1.5 text-xs'
              : 'px-3 py-1.5 text-xs'
        } ${className}`}
        title={lang === 'lo' ? 'ຕິດຕັ້ງແອັບ Windows / Desktop' : 'Install Windows / Desktop App'}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{lang === 'lo' ? 'ຕິດຕັ້ງແອັບ Windows' : 'Install Windows App'}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-[#14532D] font-semibold hover:bg-emerald-50 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          variant === 'sidebar' ? 'w-full px-3 py-2 text-xs' : 'px-3 py-1.5 text-xs'
        } ${className}`}
      >
        {isIOS ? <Share className="w-3.5 h-3.5 shrink-0" /> : <Monitor className="w-3.5 h-3.5 shrink-0" />}
        <span>
          {isIOS
            ? lang === 'lo'
              ? 'ຕິດຕັ້ງໃສ່ iPhone'
              : 'Install on iPhone'
            : lang === 'lo'
              ? 'ຕິດຕັ້ງແອັບ Windows'
              : 'Install Windows App'}
        </span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 no-print">
          <div className="w-full max-w-sm rounded-2xl bg-white border border-[#E5DFD3] p-6 shadow-xl">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-base font-bold text-[#1A241E]">
                {isIOS
                  ? lang === 'lo'
                    ? 'ຕິດຕັ້ງແອັບເທິງ iPhone / iPad'
                    : 'Install on iPhone / iPad'
                  : lang === 'lo'
                    ? 'ຕິດຕັ້ງເປັນແອັບ Windows / Desktop'
                    : 'Install as Windows / Desktop App'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 rounded-lg text-[#526056] hover:bg-[#FAF7F2] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              lang === 'lo' ? (
                <ol className="space-y-2 text-sm text-[#526056] list-decimal pl-5">
                  <li>ກົດປຸ່ມ Share ຢູ່ແຖບດ້ານລຸ່ມຂອງ Safari.</li>
                  <li>ເລືອກ Add to Home Screen.</li>
                  <li>ກົດ Add ເພື່ອສ້າງໄອຄ້ອນແອັບ.</li>
                </ol>
              ) : (
                <ol className="space-y-2 text-sm text-[#526056] list-decimal pl-5">
                  <li>Tap the Share button at the bottom of Safari.</li>
                  <li>Select Add to Home Screen.</li>
                  <li>Tap Add to create the app icon.</li>
                </ol>
              )
            ) : lang === 'lo' ? (
              <ol className="space-y-2 text-sm text-[#526056] list-decimal pl-5">
                <li>ເປີດເວັບນີ້ດ້ວຍ Microsoft Edge ຫຼື Google Chrome ເທິງ Windows.</li>
                <li>ກົດໄອຄ້ອນຕິດຕັ້ງແອັບຢູ່ມຸມຂວາຂອງແຖບ URL.</li>
                <li>ກົດ Install ເພື່ອຕິດຕັ້ງເປັນແອັບ Windows ທີ່ໃຊ້ງານແບບອອບໄລນ໌ໄດ້.</li>
              </ol>
            ) : (
              <ol className="space-y-2 text-sm text-[#526056] list-decimal pl-5">
                <li>Open this site in Microsoft Edge or Google Chrome on Windows.</li>
                <li>Click the Install App icon on the right side of the address bar.</li>
                <li>Click Install to run as a Windows Desktop App with offline support.</li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-lg bg-[#14532D] py-2 text-xs font-semibold text-white hover:bg-[#166534] cursor-pointer"
            >
              {lang === 'lo' ? 'ປິດ' : 'Close'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { lang } = useCafe();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white shadow-lg no-print">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {lang === 'lo' ? 'ໂໝດອອບໄລນ໌ · ອໍເດີ POS ຖືກບັນທຶກໄວ້ຊົ່ວຄາວ' : 'Offline Mode · POS Orders Queued Locally'}
      </span>
    </div>
  );
};
