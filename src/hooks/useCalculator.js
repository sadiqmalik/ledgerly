import { useCallback, useEffect, useState } from 'react';

// Whether the Ledger page shows the Calculator button. Chosen in Settings > Calculator, kept in this browser for the
// signed-in account. Off by default.
const storageKey = accountId => `ledger.calculator.${accountId}`;
const EVENT = 'ledger:calculator';
const read = accountId => { try { return localStorage.getItem(storageKey(accountId)) === '1'; } catch { return false; } };

export default function useCalculatorEnabled(accountId) {
  const [on, setOn] = useState(() => read(accountId));
  useEffect(() => {
    setOn(read(accountId));
    const sync = () => setOn(read(accountId));
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener(EVENT, sync); window.removeEventListener('storage', sync); };
  }, [accountId]);
  const set = useCallback(next => {
    try { localStorage.setItem(storageKey(accountId), next ? '1' : '0'); } catch { /* storage unavailable */ }
    setOn(Boolean(next));
    window.dispatchEvent(new Event(EVENT));
  }, [accountId]);
  return [on, set];
}
