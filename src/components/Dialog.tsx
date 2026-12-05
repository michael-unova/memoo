import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  icon?: IconName;
  /** Shows a text box; read the typed value with usePrompt. */
  input?: { placeholder: string; value?: string; maxLength?: number };
}

type Confirm = (o: ConfirmOptions) => Promise<boolean>;

const Ctx = createContext<Confirm | null>(null);
const TextCtx = createContext<{ current: string }>({ current: '' });

/** Memoo's own confirmation dialog, used everywhere instead of the browser's pop-up. */
export function DialogProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);
  const confirmBtn = useRef<HTMLButtonElement>(null);
  const inputEl = useRef<HTMLInputElement>(null);
  const typed = useRef({ current: '' }).current;
  const [text, setText] = useState('');

  const confirm = useCallback<Confirm>((o) => {
    resolver.current?.(false);
    setText(o.input?.value ?? '');
    typed.current = o.input?.value ?? '';
    setOpen(o);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const close = (v: boolean) => {
    resolver.current?.(v);
    resolver.current = null;
    setOpen(null);
  };

  useEffect(() => {
    if (!open) return;
    if (open.input) inputEl.current?.focus();
    else confirmBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <Ctx.Provider value={confirm}>
      <TextCtx.Provider value={typed}>
      {children}
      {open && (
        <div className="dialog-backdrop" onClick={() => close(false)}>
          <div className="dialog" role="alertdialog" aria-modal="true" aria-label={open.title} onClick={(e) => e.stopPropagation()}>
            <span className="dialog-icon" style={open.danger ? { background: '#FDE2E2', color: '#A11D1D' } : undefined}>
              <Icon name={open.icon ?? (open.danger ? 'trash' : 'info')} size={26} />
            </span>
            <strong className="dialog-title">{open.title}</strong>
            {open.body && <p className="dialog-body">{open.body}</p>}
            {open.input && (
              <input
                ref={inputEl}
                className="input"
                placeholder={open.input.placeholder}
                aria-label={open.input.placeholder}
                maxLength={open.input.maxLength ?? 60}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  typed.current = e.target.value;
                }}
                onKeyDown={(e) => e.key === 'Enter' && text.trim() && close(true)}
              />
            )}
            <div className="stack" style={{ width: '100%', gap: 8, marginTop: 6 }}>
              <button ref={confirmBtn} className={`btn btn-lg btn-block ${open.danger ? 'btn-danger-solid' : 'btn-primary'}`} disabled={!!open.input && !text.trim()} onClick={() => close(true)}>
                {open.confirmLabel ?? 'OK'}
              </button>
              <button className="btn btn-soft btn-block" onClick={() => close(false)}>
                {open.cancelLabel ?? 'Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
      </TextCtx.Provider>
    </Ctx.Provider>
  );
}

export function useConfirm(): Confirm {
  const c = useContext(Ctx);
  if (!c) throw new Error('useConfirm must be used inside DialogProvider');
  return c;
}

/** Short form: ask('Delete this post?', 'Delete', 'It disappears for everyone.') */
export function useAsk() {
  const confirm = useConfirm();
  return useCallback(
    (title: string, confirmLabel = 'Yes', body?: string, danger = true) => confirm({ title, confirmLabel, body, danger, cancelLabel: 'Cancel' }),
    [confirm],
  );
}

/** In-app text question: const name = await prompt('New list', 'Name of the list'). Null when cancelled. */
export function usePrompt() {
  const confirm = useConfirm();
  const typed = useContext(TextCtx);
  return useCallback(
    async (title: string, placeholder: string, value = '', confirmLabel = 'Save'): Promise<string | null> => {
      const ok = await confirm({ title, confirmLabel, cancelLabel: 'Cancel', icon: 'edit', input: { placeholder, value } });
      const v = typed.current.trim();
      return ok && v ? v : null;
    },
    [confirm, typed],
  );
}
