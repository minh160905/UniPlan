import { useEffect, useRef, useState } from 'react';
import type { GoogleSignInConfig, Profile } from '@uniplan/contracts';
import { api, errorMessage } from '../../client';

interface GoogleIdentity {
  initialize(options: { client_id: string; nonce: string; auto_select: boolean; callback: (response: { credential: string }) => void }): void;
  renderButton(parent: HTMLElement, options: { type: string; theme: string; size: string; text: string; locale: string; width: number }): void;
}
declare global { interface Window { google?: { accounts: { id: GoogleIdentity } } } }
let sdk: Promise<GoogleIdentity> | null = null;
function loadGoogle(): Promise<GoogleIdentity> {
  if (window.google) return Promise.resolve(window.google.accounts.id);
  if (sdk) return sdk;
  sdk = new Promise<GoogleIdentity>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client?hl=vi';
    script.referrerPolicy = 'no-referrer-when-downgrade';
    script.async = true;
    const timeout = window.setTimeout(() => fail(), 15_000);
    const fail = () => { window.clearTimeout(timeout); script.remove(); reject(new Error('Không tải được đăng nhập Google. Vui lòng kiểm tra kết nối và thử lại.')); };
    script.onload = () => {
      window.clearTimeout(timeout);
      if (window.google) resolve(window.google.accounts.id);
      else fail();
    };
    script.onerror = fail;
    document.head.append(script);
  }).catch(error => { sdk = null; throw error; });
  return sdk;
}

export function GoogleSignIn({ onSuccess, linking = false, remember = false, disabled = false, onBusy }: {
  onSuccess: (profile: Profile) => void | Promise<void>;
  linking?: boolean;
  remember?: boolean;
  disabled?: boolean;
  onBusy?: (busy: boolean) => void;
}) {
  const target = useRef<HTMLDivElement>(null);
  const latest = useRef({ onSuccess, remember, disabled, onBusy });
  latest.current = { onSuccess, remember, disabled, onBusy };
  const [state, setState] = useState<'loading' | 'ready' | 'disabled' | 'error'>('loading');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    let active = true;
    setState('loading');
    if (target.current) target.current.replaceChildren();
    void (async () => {
      try {
        const config = await api<GoogleSignInConfig>('/auth/google/config', { signal: abort.signal });
        if (!active) return;
        if (!config.enabled) { setState('disabled'); return; }
        const identity = await loadGoogle();
        if (!active || !target.current) return;
        identity.initialize({
          client_id: config.clientId,
          nonce: config.nonce,
          auto_select: false,
          callback: ({ credential }) => {
            if (!active || latest.current.disabled || inFlight.current) return;
            inFlight.current = true; setBusy(true); setError(''); latest.current.onBusy?.(true);
            void (async () => {
              try {
                const profile = await api<Profile>(linking ? '/users/me/google' : '/auth/google', {
                  method: 'POST', data: { credential, remember: latest.current.remember }, signal: abort.signal,
                });
                if (active) await latest.current.onSuccess(profile);
              } catch (err) {
                if (active && !(err instanceof Error && err.name === 'AbortError')) {
                  setError(errorMessage(err));
                  setAttempt(value => value + 1); // Obtain a fresh challenge if expired/consumed.
                }
              } finally {
                inFlight.current = false;
                if (active) { setBusy(false); latest.current.onBusy?.(false); }
              }
            })();
          },
        });
        identity.renderButton(target.current, { type: 'standard', theme: 'outline', size: 'large', text: linking ? 'continue_with' : 'signin_with', locale: 'vi', width: 300 });
        setState('ready');
      } catch (err) {
        if (active && !(err instanceof Error && err.name === 'AbortError')) { setError(errorMessage(err)); setState('error'); }
      }
    })();
    return () => { active = false; abort.abort(); };
  }, [attempt, linking]);
  return <div className="google-sign-in">
    <div ref={target} inert={disabled || busy} aria-busy={busy} />
    {state !== 'ready' && <button type="button" className="secondary-btn" disabled={state !== 'error'} onClick={() => { setError(''); setAttempt(value => value + 1); }}>
      {state === 'loading' ? 'Đang tải Google…' : state === 'error' ? 'Thử lại đăng nhập Google' : 'Tiếp tục với Google'}
    </button>}
    {state === 'disabled' && <p className="muted">Đăng nhập Google hiện chưa sẵn sàng.</p>}
    {busy && <p role="status">Đang xác thực Google…</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}
