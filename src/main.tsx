import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Tier 1 Google Maps Platform quota & auth error listeners (Demo Key defense)
(window as unknown as Record<string, unknown>).gm_authFailure = () => {
  (window as unknown as Record<string, unknown>).__gmpMapsUnavailable = true;
  window.dispatchEvent(new CustomEvent('gmp-maps-unavailable'));
};

const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    (window as unknown as Record<string, unknown>).__gmpMapsUnavailable = true;
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    window.dispatchEvent(new CustomEvent('gmp-maps-unavailable'));
  } else if (msg.includes('InvalidKeyMapError') || msg.includes('ApiNotActivatedMapError')) {
    (window as unknown as Record<string, unknown>).__gmpMapsUnavailable = true;
    window.dispatchEvent(new CustomEvent('gmp-maps-unavailable'));
  }
};

createRoot(document.getElementById('root')!).render(<App />);
