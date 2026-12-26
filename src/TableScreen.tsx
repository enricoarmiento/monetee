import qrcode from "qrcode-generator";
import { useEffect, useMemo, useRef, useState } from "react";
import { Cash, Coin, MoneyInput, Sheet } from "./bits";
import { GameSheet } from "./GameSheet";
import { gameById, type Game } from "./games";
import { Hand, mine } from "./hands";
import { Plate } from "./Plate";
import { euro, formatNumber, parseMoney, sum, type Action, type LogEntry, type PublicPlayer, type PublicTable } from "./shared";
import type { useTable } from "./useTable";

type Props = { table: ReturnType<typeof useTable>; state: PublicTable; me: PublicPlayer };
type Open = "invite" | "game" | "wallet" | "log" | null;

export const list = (names: string[]) =>
  names.length < 2 ? (names[0] ?? "") : names.slice(0, -1).join(", ") + " e " + names[names.length - 1];

export function TableScreen({ table, state, me }: Props) {
  // Chi apre il tavolo sceglie subito il gioco.
  const [open, setOpen] = useState<Open>(() => (!state.game && state.v < 4 && state.players[0].id === me.id ? "game" : null));
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");

  const game = gameById(state.game);
  const seated = state.players.filter((p) => !p.left || p.bets.length > 0);
  const dealer = state.players.find((p) => p.id === state.dealer && !p.left);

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

  return (
    <main className="table">
      <section className="felt" aria-label="Tavolo">
        <header className="bar">
          <button className="game-name" onClick={() => setOpen("game")}>
            <Coin size={32} />
            <span>
              <b>{state.game ? game.name : "Scegli il gioco"}</b>
              <small>Tavolo {state.code}</small>
            </span>
          </button>
          <button className="pill" onClick={() => setOpen("invite")}>Invita</button>
        </header>
        {!table.live && <p className="offline" role="status">Connessione debole: mi sto ricollegando…</p>}

        <div className="centre">
          <Plate state={state} me={me.id} />
          <Centre state={state} game={game} dealer={dealer} busy={busy} onUndo={() => run({ type: "undoWin", hand: state.hand })} />
        </div>

        <ul className="players">
          {seated.map((p) => <PlayerRow key={p.id} p={p} game={game} isMe={p.id === me.id} isDealer={p === dealer} />)}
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
        <Hand key={game.id} state={state} me={me} game={game} busy={busy} run={run} say={setToast} onChangeGame={() => setOpen("game")} />
      </section>

      {open === "invite" && <Invite code={state.code} onClose={() => setOpen(null)} />}
      {open === "game" && <GameSheet state={state} me={me} busy={busy} run={run} onClose={() => setOpen(null)} />}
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
      <Toast text={toast} />
    </main>
  );
}

/** I fogli sono sopra a tutto: l'avviso è un popover, così si legge anche lì. */
function Toast({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el?.showPopover) {
      el.hidePopover();
      if (text) el.showPopover();
    }
  }, [text]);
  return <p ref={ref} className="toast" role="alert" popover="manual">{text}</p>;
}

function result(w: NonNullable<PublicTable["lastWin"]>): string {
  const many = w.names.length > 1;
  const who = list(w.names);
  switch (w.kind) {
    case "win": return `${who} ${many ? "vincono" : "vince"}`;
    case "lose": return `${who} ${many ? "perdono" : "perde"}`;
    case "push": return `${who}: pari`;
    case "prize": return `${w.label} per ${who}`;
    case "give": return `${w.names[0]} paga a ${w.names[1]}`;
    case "bestia": return `${who} ${many ? "si dividono" : "prende"}`;
    case "share": return "Piatto diviso fra tutti";
    case "race": return w.label ?? "";
  }
}

function Centre(props: { state: PublicTable; game: Game; dealer?: PublicPlayer; busy: boolean; onUndo: () => void }) {
  const { state, game, dealer } = props;
  const bets = sum(state.players.flatMap((p) => p.bets));
  const w = state.lastWin;
  const isPot = game.engine === "pot";
  const isRace = game.engine === "race";
  const amount = isPot || isRace || game.engine === "bank" ? bets : state.plate;
  const undo = (
    <button className="link" disabled={props.busy} onClick={props.onUndo}>{isPot ? "C'è un errore? Annulla" : "Annulla"}</button>
  );

  if (isPot && w && bets === 0) {
    return (
      <div className="pot" aria-live="polite">
        <span className="pot-label">{w.names.length > 1 ? `${list(w.names)} dividono` : `${w.names[0]} vince`}</span>
        <strong key={"w" + state.hand} className="pot-amount won">{euro(w.amount)}</strong>
        {undo}
      </div>
    );
  }
  if (isRace && w && bets === 0) {
    return (
      <div className="pot" aria-live="polite">
        <span className="pot-label">Arrivo</span>
        <strong key={"r" + state.hand} className="arrival won">{w.label!.split(", ").map((x) => <span key={x}>{x}</span>)}</strong>
        <span className="gains">
          {w.kind === "push" ? "Nessuno aveva puntato sui piazzati: puntate restituite" : w.gains!.map((g) => (
            <span key={g.name}>{g.name} <b className={g.amount < 0 ? "down" : "up"}>{g.amount > 0 ? "+" : ""}{formatNumber(g.amount)}</b></span>
          ))}
        </span>
        {undo}
      </div>
    );
  }
  const alone = state.players.filter((p) => !p.left).length < 2;
  const hint = alone ? "Invita gli altri con il codice o il QR"
    : game.engine === "bank" ? (dealer ? "Aspetto le puntate" : "Manca chi tiene il banco")
    : isRace ? (dealer ? "Scegliete il cavallo e puntate" : "Manca il giudice")
    : isPot ? "Aspetto la prima puntata" : "Mettete la quota per cominciare";
  return (
    <div className="pot" aria-live="polite">
      <span className="pot-label">
        {isRace ? (state.race.closed ? "Corsa partita, in gioco" : `${state.race.horses} cavalli, in gioco`) : isPot ? "Sul tavolo" : game.engine === "bank" ? (dealer ? `Puntate contro ${dealer.name}` : "Puntate") : "Nel piatto"}
      </span>
      <strong key={amount} className="pot-amount">{euro(amount)}</strong>
      {!isPot && w ? <span className="result"><b>{result(w)} {euro(w.amount)}</b> {undo}</span> : amount === 0 && <span className="pot-hint">{hint}</span>}
    </div>
  );
}

function PlayerRow({ p, game, isMe, isDealer }: { p: PublicPlayer; game: Game; isMe: boolean; isDealer: boolean }) {
  const bet = sum(p.bets);
  const fed = sum(p.fed);
  const net = p.balance + bet + fed - p.put;
  const bank = game.engine === "bank";
  const status = p.left ? "ha lasciato il tavolo"
    : p.out ? (bank ? "sta" : game.lose === "Passo" ? "ha passato" : "ha perso la mano")
    : !p.online && !isMe ? "non collegato" : "";
  return (
    <li data-player={p.id} className={(p.out && !bank) || p.left ? "player is-out" : "player"}>
      <span className="who">
        <b>{p.name}{isMe && " (tu)"}</b>
        <small>
          {euro(p.balance)}
          {net !== 0 && <em className={net > 0 ? "up" : "down"}> {net > 0 ? "+" : ""}{formatNumber(net)}</em>}
          {status && ` · ${status}`}
        </small>
      </span>
      {isDealer && <span className="badge">{game.dealer}</span>}
      {bet > 0 ? (
        <span className="stake"><Coin size={18} /> {game.engine === "race" ? mine(p) : <>{game.engine === "plate" && "carta da "}{euro(bet)}</>}</span>
      ) : (
        fed > 0 && <span className="stake soft">ha messo {euro(fed)}</span>
      )}
    </li>
  );
}

function describe(e: LogEntry): string {
  const amount = euro(Math.abs(e.amount ?? 0));
  switch (e.type) {
    case "join": return `${e.who} si siede con ${amount}`;
    case "back": return `${e.who} è di nuovo al tavolo`;
    case "bet": return `${e.who} punta ${amount}${e.label ? ` sul ${e.label}` : ""}`;
    case "unbet": return `${e.who} riprende ${amount}`;
    case "lose": return `${e.who} ha perso la mano`;
    case "unlose": return `${e.who} è ancora in gioco`;
    case "win": return e.names ? `${list(e.names)} dividono ${amount}` : `${e.who} vince ${amount}`;
    case "undoWin": return `${e.who} annulla l'ultimo risultato (${amount})`;
    case "gate": return "Corsa partita, puntate chiuse";
    case "ungate": return `${e.who} riapre le puntate`;
    case "arrival": return `Arrivo: ${e.label}`;
    case "stand": return `${e.who} sta`;
    case "ask": return `${e.who} chiede carta da ${amount}`;
    case "feed": return `${e.who} mette ${amount} nel piatto`;
    case "wins": return `${e.names ? `${list(e.names)} vincono` : `${e.who} vince`} ${amount}`;
    case "loses": return `${e.names ? `${list(e.names)} perdono` : `${e.who} perde`} ${amount}`;
    case "push": return `${e.names ? list(e.names) : e.who}: pari, ${amount} restituiti`;
    case "prize": return `${e.label} per ${list(e.names ?? [e.who])}: ${amount}`;
    case "bestia": return `In bestia: ${list(e.names ?? [])}, ${amount} a testa`;
    case "share": return `Piatto diviso fra tutti: ${amount}`;
    case "give": return `${e.who} paga ${amount} a ${list(e.names ?? [])}`;
    case "game": return `Si gioca a ${e.label}`;
    case "dealer": return `${e.label}: ${e.who}`;
    case "stake": return `${e.label}: ${amount}`;
    case "wallet": return `${e.who} ${(e.amount ?? 0) > 0 ? "aggiunge" : "toglie"} ${amount} ${(e.amount ?? 0) > 0 ? "al" : "dal"} portafogli`;
    case "leave": return `${e.who} lascia il tavolo con ${amount}`;
  }
}

function Wallet(props: {
  me: PublicPlayer; busy: boolean; onClose: () => void; onChange: (delta: number) => void; onLeave: () => void;
}) {
  const { me } = props;
  const [value, setValue] = useState("");
  const [leaving, setLeaving] = useState(false);
  const cents = parseMoney(value) ?? 0;
  const net = me.balance + sum(me.bets) + sum(me.fed) - me.put;
  return (
    <Sheet title="Il tuo portafogli" onClose={props.onClose}>
      <dl className="facts">
        <div><dt>Hai adesso</dt><dd>{euro(me.balance)}</dd></div>
        <div><dt>Hai messo in tutto</dt><dd>{euro(me.put)}</dd></div>
        <div><dt>Bilancio</dt><dd className={net < 0 ? "down" : "up"}>{net > 0 ? "+" : ""}{euro(net)}</dd></div>
      </dl>
      <MoneyInput id="delta" label="Importo da aggiungere o togliere" value={value} clearable onChange={setValue} />
      <Cash value={value} onChange={setValue} />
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
        await navigator.share({ title: "Spiccy", text: `Vieni al tavolo ${code}`, url });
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
