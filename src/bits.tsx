import { useEffect, useRef, type ReactNode } from "react";

/** L'asso di denari: è il logo e anche il segno dei soldi sul tavolo. */
export function Coin({ size, spin }: { size: number; spin?: boolean }) {
  return (
    <svg className={spin ? "coin spin" : "coin"} width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="23" fill="#f5b82e" />
      <circle cx="24" cy="24" r="18.5" fill="none" stroke="#9a5b00" strokeWidth="2" />
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <ellipse key={a} cx="24" cy="14" rx="3.4" ry="6" fill="#c8321f" transform={`rotate(${a} 24 24)`} />
      ))}
      <circle cx="24" cy="24" r="4.5" fill="#9a5b00" />
    </svg>
  );
}

export function MoneyInput(props: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <div className="money">
      <input
        id={props.id} className="field" inputMode="decimal" autoComplete="off" placeholder="0" maxLength={14}
        aria-label={props.label} value={props.value} disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.value.replace(/[^\d.,]/g, ""))}
      />
      <span aria-hidden="true">€</span>
    </div>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref} className="sheet" aria-label={title} onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
    >
      <div className="sheet-body">
        <header>
          <h2>{title}</h2>
          <button className="close" onClick={() => ref.current?.close()} aria-label="Chiudi">×</button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
