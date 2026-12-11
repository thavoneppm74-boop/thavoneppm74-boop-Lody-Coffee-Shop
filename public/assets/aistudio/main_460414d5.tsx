import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  const recoverFromStaleAssets = async () => {
    try {
      if (sessionStorage.getItem('sabaibistro_sw_recovered') === '1') return;
      sessionStorage.setItem('sabaibistro_sw_recovered', '1');
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // ignore storage/SW errors
    }
    window.location.reload();
  };

  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    void recoverFromStaleAssets();
  });
}

createRoot(document.getElementById('root')!).render(<App />);
