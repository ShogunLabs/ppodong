import { WalletReadyState, type WalletName } from '@solana/wallet-adapter-base';
import { ConnectionProvider, useWallet, WalletProvider } from '@solana/wallet-adapter-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { CopyButton, shortAddress } from './bits';

const OpenWallet = createContext<() => void>(() => {});
export const useOpenWallet = () => useContext(OpenWallet);

/** Wallet Standard wallets register themselves, so the adapter list starts empty. */
export function Wallets({ children }: { children: ReactNode }) {
  const [error, setError] = useState('');
  const onError = useCallback((e: Error) => setError(e.message || 'Could not connect.'), []);
  return (
    <ConnectionProvider endpoint={CLUSTER}>
      <WalletProvider wallets={NONE} autoConnect onError={onError}>
        <Picker error={error} clearError={() => setError('')}>
          {children}
        </Picker>
      </WalletProvider>
    </ConnectionProvider>
  );
}

const NONE: never[] = [];

/**
 * Only tells the adapter which cluster to ask mobile wallets for, which it infers from the
 * URL. Fixed to devnet so a custom VITE_RPC_URL cannot read as mainnet.
 */
const CLUSTER = 'https://api.devnet.solana.com';

/** Our own picker: a native dialog listing whatever wallets are installed. */
function Picker({ children, error, clearError }: { children: ReactNode; error: string; clearError(): void }) {
  const { wallets, wallet, publicKey, select, connect, disconnect, connecting } = useWallet();
  const ref = useRef<HTMLDialogElement>(null);
  const [picked, setPicked] = useState(false);

  const available = wallets.filter(
    (w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable,
  );
  const close = () => ref.current?.close();

  useEffect(() => {
    if (picked && publicKey) {
      setPicked(false);
      close();
    }
  }, [picked, publicKey]);

  const open = () => {
    clearError();
    ref.current?.showModal();
  };

  const pick = (name: WalletName) => {
    clearError();
    setPicked(true);
    // Selecting a new wallet connects it; the already selected one needs an explicit call.
    if (wallet?.adapter.name === name) connect().catch(() => {}); // onError reports it
    else select(name);
  };

  return (
    <OpenWallet.Provider value={open}>
      {children}
      <dialog ref={ref} className="dialog" aria-labelledby="wallet-title">
        <div className="dialog-head">
          <h2 id="wallet-title">{publicKey ? 'Your wallet' : 'Connect a wallet'}</h2>
          <button type="button" className="btn btn-quiet" onClick={close}>
            Close
          </button>
        </div>
        {publicKey ? (
          <div className="stack">
            <p className="address">{publicKey.toBase58()}</p>
            <div className="row">
              <CopyButton text={publicKey.toBase58()}>Copy address</CopyButton>
              <button type="button" className="btn" onClick={() => void disconnect().then(close)}>
                Disconnect
              </button>
            </div>
          </div>
        ) : available.length === 0 ? (
          <p className="muted">
            No Solana wallet found in this browser. Install a wallet extension such as Phantom or Solflare, set it to
            devnet, then reload. You can also pay a Share with its QR code.
          </p>
        ) : (
          <ul className="stack">
            {available.map((w) => (
              <li key={w.adapter.name}>
                <button type="button" className="btn btn-block wallet-option" onClick={() => pick(w.adapter.name)}>
                  <img src={w.adapter.icon} alt="" width={24} height={24} />
                  {w.adapter.name}
                </button>
              </li>
            ))}
          </ul>
        )}
        {connecting && <p role="status">Waiting for your wallet…</p>}
        {error && (
          <p role="alert" className="error-text">
            {error}
          </p>
        )}
      </dialog>
    </OpenWallet.Provider>
  );
}

export function WalletButton() {
  const { publicKey, connecting } = useWallet();
  const open = useOpenWallet();
  const address = publicKey?.toBase58();
  return (
    <button type="button" className="btn" onClick={open} aria-label={address ? `Wallet ${address}` : undefined}>
      {address ? <span className="mono">{shortAddress(address)}</span> : connecting ? 'Connecting…' : 'Connect'}
    </button>
  );
}
