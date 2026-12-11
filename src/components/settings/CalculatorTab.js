import { useAuth } from '../../auth/AuthContext';
import useCalculatorEnabled from '../../hooks/useCalculator';
import { Toggle } from './ui';

// Shows or hides the Calculator button on the Ledger page. A personal display preference saved in this browser.
export default function CalculatorTab() {
  const { account } = useAuth();
  const [on, setOn] = useCalculatorEnabled(account?.id);
  return (
    <div className="max-w-xl">
      <div className="space-y-3 rounded-xl border border-border bg-card p-4">
        <h3 className="font-medium">Calculator</h3>
        <Toggle label="Calculator button" hint="On: the Ledger page gets a Calculator button that opens a calculator (+, −, ×, ÷, %, brackets). Off: the button is hidden." checked={on} onChange={setOn} />
        <p className="text-xs text-muted-foreground">Saved in this browser for your account. Anyone who can open Settings can set it.</p>
      </div>
    </div>
  );
}
