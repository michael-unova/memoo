import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  icon?: IconName;
}

type Confirm = (o: ConfirmOptions) => Promise<boolean>;

const Ctx = createContext<Confirm | null>(null);

/** Memoo's own confirmation dialog, used everywhere instead of the browser's pop-up. */
export function DialogProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);
  const confirmBtn = useRef<HTMLButtonElement>(null);

  const confirm = useCallback<Confirm>((o) => {
    resolver.current?.(false);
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
    confirmBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <Ctx.Provider value={confirm}>
      {children}
      {open && (
        <div className="dialog-backdrop" onClick={() => close(false)}>
          <div className="dialog" role="alertdialog" aria-modal="true" aria-label={open.title} onClick={(e) => e.stopPropagation()}>
            <span className="dialog-icon" style={open.danger ? { background: '#FDE2E2', color: '#A11D1D' } : undefined}>
              <Icon name={open.icon ?? (open.danger ? 'trash' : 'info')} size={26} />
            </span>
            <strong className="dialog-title">{open.title}</strong>
            {open.body && <p className="dialog-body">{open.body}</p>}
            <div className="stack" style={{ width: '100%', gap: 8, marginTop: 6 }}>
              <button ref={confirmBtn} className={`btn btn-lg btn-block ${open.danger ? 'btn-danger-solid' : 'btn-primary'}`} onClick={() => close(true)}>
                {open.confirmLabel ?? 'OK'}
              </button>
              <button className="btn btn-soft btn-block" onClick={() => close(false)}>
                {open.cancelLabel ?? 'Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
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
