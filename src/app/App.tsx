import { useEffect, useState, useSyncExternalStore } from 'react';
import { BillScreen } from '../ui/BillBoard';
import { Home } from '../ui/Home';
import { NewBill } from '../ui/NewBill';
import { WalletButton, Wallets } from '../ui/Wallet';
import { useRoute } from './route';
import { saveTheme } from './storage';

export function App() {
  const route = useRoute();
  const screen = route.name === 'bill' ? route.payload : route.name;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  const skip = () => document.getElementById('main')?.focus();

  return (
    <Wallets>
      <button type="button" className="skip btn" onClick={skip}>
        Skip to content
      </button>
      <header className="header">
        <a className="brand" href="#/">
          ppodong
        </a>
        <span className="badge">Devnet</span>
        <span className="grow" />
        <ThemeToggle />
        <WalletButton />
      </header>
      <main key={screen} id="main" className="screen-enter" tabIndex={-1}>
        {route.name === 'new' ? <NewBill /> : route.name === 'bill' ? <BillScreen payload={route.payload} /> : <Home />}
      </main>
    </Wallets>
  );
}

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
const watchSystem = (listener: () => void) => {
  darkQuery.addEventListener('change', listener);
  return () => darkQuery.removeEventListener('change', listener);
};

function ThemeToggle() {
  const systemDark = useSyncExternalStore(watchSystem, () => darkQuery.matches);
  const [chosen, setChosen] = useState(() => document.documentElement.dataset.theme);
  const theme = chosen ?? (systemDark ? 'dark' : 'light');
  const next = theme === 'dark' ? 'light' : 'dark';
  const toggle = () => {
    document.documentElement.dataset.theme = next;
    saveTheme(next);
    setChosen(next);
  };
  return (
    <button type="button" className="btn btn-quiet btn-icon" aria-label={`Use ${next} theme`} onClick={toggle}>
      {theme === 'dark' ? '☀' : '☾'}
    </button>
  );
}
