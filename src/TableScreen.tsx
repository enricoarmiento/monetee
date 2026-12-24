import qrcode from "qrcode-generator";
import { useEffect, useMemo, useRef, useState } from "react";
import { Coin, MoneyInput, Sheet } from "./bits";
import { chipValues, euro, formatNumber, parseMoney, sum, type Action, type LogEntry, type PublicPlayer, type PublicTable } from "./shared";
import type { useTable } from "./useTable";

type Props = { table: ReturnType<typeof useTable>; state: PublicTable; me: PublicPlayer };
type Open = "invite" | "win" | "wallet" | "log" | null;

export const list = (names: string[]) =>
  names.length < 2 ? (names[0] ?? "") : names.slice(0, -1).join(", ") + " e " + names[names.length - 1];

export function TableScreen({ table, state, me }: Props) {
  const [open, setOpen] = useState<Open>(null);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");

  const pot = sum(state.players.flatMap((p) => p.bets));
  const mine = sum(me.bets);
  const highest = Math.max(0, ...state.players.map((p) => sum(p.bets)));
  const toCall = Math.min(highest - mine, me.balance);
  const typed = parseMoney(amount) ?? 0;
  const seated = state.players.filter((p) => !p.left || p.bets.length > 0);
  const alone = state.players.filter((p) => !p.left).length < 2;

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  async function run(action: Action): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    const res = await table.act(action);
    setBusy(false);
    if (!res.ok) setToast(res.message);
    return res.ok;
  }

  async function bet() {
    if (!typed) return setToast("Scrivi quanto vuoi puntare.");
    if (typed > me.balance) return setToast("Non hai abbastanza soldi nel portafogli.");
    if (await run({ type: "bet", hand: state.hand, amount: typed })) setAmount("");
  }

  const hand = state.hand;
  return (
    <main className="table">
      <section className="felt" aria-label="Tavolo">
        <header className="bar">
          <span className="brand"><Coin size={24} /> Tavolo {state.code}</span>
          <button className="pill" onClick={() => setOpen("invite")}>Invita</button>
        </header>
        {!table.live && <p className="offline" role="status">Connessione debole: mi sto ricollegando…</p>}

        <div className="pot" aria-live="polite">
          {pot > 0 || !state.lastWin ? (
            <>
              <span className="pot-label">Sul tavolo</span>
              <strong key={pot} className="pot-amount">{euro(pot)}</strong>
              {pot === 0 && <span className="pot-hint">{alone ? "Invita gli altri con il codice o il QR" : "Aspetto la prima puntata"}</span>}
            </>
          ) : (
            <>
              <span className="pot-label">
                {state.lastWin.names.length > 1 ? `${list(state.lastWin.names)} dividono` : `${state.lastWin.names[0]} vince`}
              </span>
              <strong key={"w" + hand} className="pot-amount won">{euro(state.lastWin.amount)}</strong>
              <button className="link" disabled={busy} onClick={() => run({ type: "undoWin", hand })}>
                C'è un errore? Annulla
              </button>
            </>
          )}
        </div>

        <ul className="players">
          {seated.map((p) => <PlayerRow key={p.id} p={p} isMe={p.id === me.id} />)}
        </ul>
        {state.log[0] && (
          <button className="last" onClick={() => setOpen("log")}>
            <span>{describe(state.log[0])}</span> <u>Movimenti</u>
          </button>
        )}
      </section>

      <section className="hand" aria-label="Il tuo portafogli">
        <div className="wallet">
          <div>
            <span className="label">Il tuo portafogli</span>
            <strong className="wallet-amount">{euro(me.balance)}</strong>
          </div>
          <button className="pill light" onClick={() => setOpen("wallet")}>Modifica</button>
        </div>

        {me.out ? (
          <div className="out-box">
            <p>Hai perso questa mano. Aspetta che chi ha vinto prenda il piatto.</p>
            <button className="btn quiet" disabled={busy} onClick={() => run({ type: "unlose", hand })}>
              Ho sbagliato, sono ancora in gioco
            </button>
          </div>
        ) : (
          <>
            <form
              className="bet"
              onSubmit={(e) => {
                e.preventDefault();
                void bet();
              }}
            >
              <div className="chips">
                {toCall > 0 && (
                  <button type="button" className="chip call" onClick={() => setAmount(formatNumber(toCall))}>
                    Pareggia {formatNumber(toCall)}
                  </button>
                )}
                {chipValues(me.put).slice(0, toCall > 0 ? 3 : 4).map((v) => (
                  <button
                    key={v} type="button" className="chip" disabled={typed + v > me.balance}
                    onClick={() => setAmount(formatNumber(typed + v))}
                  >
                    +{formatNumber(v)}
                  </button>
                ))}
                <button type="button" className="chip" disabled={!me.balance} onClick={() => setAmount(formatNumber(me.balance))}>
                  Tutto
                </button>
              </div>
              <div className="row">
                <div className="clearable">
                  <MoneyInput id="bet" label="Quanto punti" value={amount} onChange={setAmount} />
                  {amount && <button type="button" className="clear" onClick={() => setAmount("")} aria-label="Azzera importo">×</button>}
                </div>
                <button className="btn dark" disabled={busy}>Punta</button>
              </div>
              {mine > 0 && (
                <p className="mine">
                  In questa mano hai puntato {euro(mine)}.{" "}
                  <button type="button" className="link" disabled={busy} onClick={() => run({ type: "unbet", hand })}>
                    Riprendi {euro(me.bets[me.bets.length - 1])}
                  </button>
                </p>
              )}
            </form>
            <div className="outcome">
              <button className="btn lose" disabled={busy || pot === 0} onClick={() => run({ type: "lose", hand })}>Ho perso</button>
              <button className="btn win" disabled={busy || pot === 0} onClick={() => setOpen("win")}>Ho vinto</button>
            </div>
          </>
        )}
      </section>

      {toast && <p className="toast" role="alert">{toast}</p>}
      {open === "invite" && <Invite code={state.code} onClose={() => setOpen(null)} />}
      {open === "win" && (
        <Win
          pot={pot} me={me} others={state.players.filter((p) => p.id !== me.id && !p.left)} busy={busy}
          onClose={() => setOpen(null)}
          onTake={async (ids) => {
            await run({ type: "win", hand, with: ids });
            setOpen(null);
          }}
        />
      )}
      {open === "wallet" && (
        <Wallet
          me={me} busy={busy} onClose={() => setOpen(null)}
          onChange={async (delta) => {
            if (await run({ type: "wallet", delta })) setOpen(null);
          }}
          onLeave={async () => {
            if (await run({ type: "leave" })) {
              table.leaveSeat();
              location.assign("/");
            }
          }}
        />
      )}
      {open === "log" && (
        <Sheet title="Movimenti" onClose={() => setOpen(null)}>
          <ol className="log">
            {state.log.map((e, i) => (
              <li key={state.log.length - i}>
                <time>{new Date(e.t).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}</time>
                {describe(e)}
              </li>
            ))}
          </ol>
        </Sheet>
      )}
    </main>
  );
}

function PlayerRow({ p, isMe }: { p: PublicPlayer; isMe: boolean }) {
  const bet = sum(p.bets);
  const net = p.balance + bet - p.put;
  const status = p.left ? "ha lasciato il tavolo" : p.out ? "ha perso la mano" : !p.online && !isMe ? "non collegato" : "";
  return (
    <li className={p.out || p.left ? "player is-out" : "player"}>
      <span className="who">
        <b>{p.name}{isMe && " (tu)"}</b>
        <small>
          {euro(p.balance)}
          {net !== 0 && <em className={net > 0 ? "up" : "down"}> {net > 0 ? "+" : ""}{formatNumber(net)}</em>}
          {status && ` · ${status}`}
        </small>
      </span>
      {bet > 0 && <span className="stake"><Coin size={18} /> {euro(bet)}</span>}
    </li>
  );
}

function describe(e: LogEntry): string {
  const amount = euro(Math.abs(e.amount ?? 0));
  switch (e.type) {
    case "join": return `${e.who} si siede con ${amount}`;
    case "back": return `${e.who} è di nuovo al tavolo`;
    case "bet": return `${e.who} punta ${amount}`;
    case "unbet": return `${e.who} riprende ${amount}`;
    case "lose": return `${e.who} ha perso la mano`;
    case "unlose": return `${e.who} è ancora in gioco`;
    case "win": return e.names ? `${list(e.names)} dividono ${amount}` : `${e.who} vince ${amount}`;
    case "undoWin": return `${e.who} annulla la vincita di ${amount}`;
    case "wallet": return `${e.who} ${(e.amount ?? 0) > 0 ? "aggiunge" : "toglie"} ${amount} ${(e.amount ?? 0) > 0 ? "al" : "dal"} portafogli`;
    case "leave": return `${e.who} lascia il tavolo con ${amount}`;
  }
}

function Win(props: {
  pot: number; me: PublicPlayer; others: PublicPlayer[]; busy: boolean; onClose: () => void; onTake: (ids: string[]) => void;
}) {
  const [shared, setShared] = useState<string[]>([]);
  const ids = shared.filter((id) => props.others.some((p) => p.id === id));
  const share = Math.floor(props.pot / (ids.length + 1));
  return (
    <Sheet title="Hai vinto?" onClose={props.onClose}>
      <p>Tutto quello che è sul tavolo passa nel portafogli di chi vince e si comincia una nuova mano.</p>
      <button className="btn win big" disabled={props.busy} onClick={() => props.onTake(ids)}>
        {ids.length ? `Dividi: circa ${euro(share)} a testa` : `Prendi ${euro(props.pot)}`}
      </button>
      {props.others.length > 0 && (
        <div className="stack">
          <span className="label">Pareggio? Tocca con chi dividi</span>
          <div className="chips wrap">
            {props.others.map((p) => {
              const on = ids.includes(p.id);
              return (
                <button
                  key={p.id} className={on ? "chip on" : "chip"} aria-pressed={on}
                  onClick={() => setShared(on ? ids.filter((x) => x !== p.id) : [...ids, p.id])}
                >
                  {p.name}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </Sheet>
  );
}

function Wallet(props: {
  me: PublicPlayer; busy: boolean; onClose: () => void; onChange: (delta: number) => void; onLeave: () => void;
}) {
  const { me } = props;
  const [value, setValue] = useState("");
  const [leaving, setLeaving] = useState(false);
  const cents = parseMoney(value) ?? 0;
  const net = me.balance + sum(me.bets) - me.put;
  return (
    <Sheet title="Il tuo portafogli" onClose={props.onClose}>
      <dl className="facts">
        <div><dt>Hai adesso</dt><dd>{euro(me.balance)}</dd></div>
        <div><dt>Hai messo in tutto</dt><dd>{euro(me.put)}</dd></div>
        <div><dt>Bilancio</dt><dd className={net < 0 ? "down" : "up"}>{net > 0 ? "+" : ""}{euro(net)}</dd></div>
      </dl>
      <MoneyInput id="delta" label="Importo da aggiungere o togliere" value={value} onChange={setValue} />
      <div className="outcome">
        <button className="btn lose" disabled={props.busy || !cents || cents > me.balance} onClick={() => props.onChange(-cents)}>Togli</button>
        <button className="btn dark" disabled={props.busy || !cents} onClick={() => props.onChange(cents)}>Aggiungi</button>
      </div>
      {leaving ? (
        <div className="stack">
          <p>
            Esci con {euro(me.balance)}.{me.bets.length > 0 && " Quello che hai puntato resta sul tavolo."} Puoi rientrare quando vuoi con lo stesso nome.
          </p>
          <button className="btn danger" disabled={props.busy} onClick={props.onLeave}>Lascia il tavolo</button>
        </div>
      ) : (
        <button className="link center" onClick={() => setLeaving(true)}>Lascia il tavolo</button>
      )}
    </Sheet>
  );
}

function Invite({ code, onClose }: { code: string; onClose: () => void }) {
  const url = `${location.origin}/t/${code}`;
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const { path, size } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(url);
    qr.make();
    const n = qr.getModuleCount();
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return { path: d, size: n };
  }, [url]);

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: "Monetee", text: `Vieni al tavolo ${code}`, url });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      field.current?.select();
    }
  }

  return (
    <Sheet title="Invita al tavolo" onClose={onClose}>
      <p className="big-code">{code}</p>
      <svg className="qr" viewBox={`-2 -2 ${size + 4} ${size + 4}`} role="img" aria-label="Codice QR per entrare" shapeRendering="crispEdges">
        <path d={path} />
      </svg>
      <p className="center">Inquadrate il QR, aprite il link o scrivete il codice nella pagina iniziale.</p>
      <input ref={field} className="field url" readOnly value={url} aria-label="Link del tavolo" onFocus={(e) => e.target.select()} />
      <button className="btn dark" onClick={share}>{copied ? "Link copiato" : "Condividi il link"}</button>
    </Sheet>
  );
}
