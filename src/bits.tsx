import { useEffect, useRef, type ReactNode } from "react";
import { picture, sizeOf } from "./money";
import { COINS, formatNumber, MAX_AMOUNT, NOTES, parseMoney } from "./shared";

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
  clearable?: boolean;
}) {
  return (
    <div className="money">
      <input
        id={props.id} className="field" inputMode="decimal" autoComplete="off" placeholder="0" maxLength={14}
        aria-label={props.label} value={props.value}
        onChange={(e) => props.onChange(e.target.value.replace(/[^\d.,]/g, ""))}
      />
      <span aria-hidden="true">€</span>
      {props.clearable && props.value && (
        <button type="button" className="clear" onClick={() => props.onChange("")} aria-label="Azzera importo">×</button>
      )}
    </div>
  );
}

/** Monete e banconote: ogni tocco aggiunge quel taglio all'importo. */
export function Cash({ value, max = MAX_AMOUNT, onChange }: { value: string; max?: number; onChange: (v: string) => void }) {
  const total = parseMoney(value) ?? 0;
  const piece = (cents: number, kind: string) => {
    const small = cents < 100;
    const n = small ? cents : cents / 100;
    const [w, h] = sizeOf(cents);
    return (
      <button
        key={cents} type="button" className={kind} disabled={total + cents > max}
        aria-label={`Aggiungi ${n} ${small ? (n === 1 ? "centesimo" : "centesimi") : "euro"}`}
        onClick={(e) => {
          e.currentTarget.firstElementChild!.animate(
            [{ transform: "none" }, { transform: "translateY(-16px) scale(1.14) rotate(-4deg)" }, { transform: "none" }], { duration: 260, easing: "ease-out" },
          );
          onChange(formatNumber(total + cents));
        }}
      >
        <img src={picture(cents)} alt="" draggable={false} style={{ width: `calc(${w}px * var(--k))`, height: `calc(${h}px * var(--k))` }} />
      </button>
    );
  };
  return (
    <div className="cash" role="group" aria-label="Monete e banconote">
      <div className="notes">{NOTES.map((v) => piece(v, "note"))}</div>
      <div className="coins">{COINS.map((v) => piece(v, "eurocoin"))}</div>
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
