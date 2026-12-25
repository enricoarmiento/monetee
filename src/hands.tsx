import { useState, type ReactNode } from "react";
import { Cash, MoneyInput, Sheet } from "./bits";
import { prizeAmount, type Game } from "./games";
import { euro, formatNumber, parseMoney, sum, type Action, type PublicPlayer, type PublicTable } from "./shared";

export type HandProps = {
  state: PublicTable;
  me: PublicPlayer;
  game: Game;
  busy: boolean;
  run: (a: Action) => Promise<boolean>;
  say: (message: string) => void;
  onChangeGame: () => void;
};

const total = (p: PublicPlayer) => sum(p.bets);
const present = (s: PublicTable) => s.players.filter((p) => !p.left);

/** Importo + monete: la parte comune a tutti i giochi. */
function Amount(props: {
  me: PublicPlayer;
  value: string;
  onChange: (v: string) => void;
  max?: number;
  submit?: { label: string; disabled: boolean };
  onSubmit: () => void;
  chips: ReactNode;
  children?: ReactNode;
}) {
  return (
    <form className="bet" onSubmit={(e) => { e.preventDefault(); props.onSubmit(); }}>
      <Cash value={props.value} max={props.max ?? props.me.balance} onChange={props.onChange} />
      <div className="row">
        <MoneyInput id="bet" label="Quanto punti" value={props.value} clearable onChange={props.onChange} />
        {props.submit && <button className="btn dark" disabled={props.submit.disabled}>{props.submit.label}</button>}
      </div>
      <div className="shortcuts">{props.chips}</div>
      {props.children}
    </form>
  );
}

function useAmount({ me, say }: HandProps) {
  const [value, setValue] = useState("");
  const cents = parseMoney(value) ?? 0;
  /** Controlla l'importo prima di mandarlo; false se non va bene. */
  const check = (max = me.balance, tooMuch = "Non hai abbastanza soldi nel portafogli.") => {
    if (!cents) say("Scegli un importo con le monete o scrivilo.");
    else if (cents > me.balance) say("Non hai abbastanza soldi nel portafogli.");
    else if (cents > max) say(tooMuch);
    else return true;
    return false;
  };
  return { value, setValue, cents, check };
}

function Chip(props: { label: string; amount: number; onPick: (v: string) => void; strong?: boolean; max: number }) {
  return (
    <button
      type="button" className={props.strong ? "chip call" : "chip"} disabled={!props.amount || props.amount > props.max}
      onClick={() => props.onPick(formatNumber(props.amount))}
    >
      {props.label}
    </button>
  );
}

function TakeBack({ state, me, busy, run }: HandProps) {
  const last = me.bets.at(-1) ?? me.fed.at(-1);
  if (!last) return null;
  return (
    <button type="button" className="link" disabled={busy} onClick={() => run({ type: "unbet", hand: state.hand })}>
      Riprendi {euro(last)}
    </button>
  );
}

/** Scelta di altri giocatori con cui dividere. */
function Sharers(props: { others: PublicPlayer[]; ids: string[]; onChange: (ids: string[]) => void }) {
  if (!props.others.length) return null;
  return (
    <div className="stack">
      <span className="label">Pareggio o siete in coppia? Tocca con chi dividi</span>
      <div className="chips">
        {props.others.map((p) => {
          const on = props.ids.includes(p.id);
          return (
            <button
              key={p.id} type="button" className={on ? "chip on" : "chip"} aria-pressed={on}
              onClick={() => props.onChange(on ? props.ids.filter((x) => x !== p.id) : [...props.ids, p.id])}
            >
              {p.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Hand(props: HandProps) {
  switch (props.game.engine) {
    case "pot": return <PotHand {...props} />;
    case "bank": return props.state.dealer === props.me.id ? <DealerHand {...props} /> : <BankHand {...props} />;
    case "plate": return <PlateHand {...props} />;
    case "race": return <RaceHand {...props} />;
    case "common": return <CommonHand {...props} />;
    default: return <CollectHand {...props} />;
  }
}

// --- Chi vince prende tutto -------------------------------------------------

function PotHand(props: HandProps) {
  const { state, me, game, busy, run } = props;
  const { hand } = state;
  const a = useAmount(props);
  const [winning, setWinning] = useState(false);
  const pot = sum(state.players.map(total));
  const toCall = Math.min(Math.max(0, ...state.players.map(total)) - total(me), me.balance);

  if (me.out) {
    return (
      <div className="out-box">
        <p>Sei fuori da questa mano. Aspetta che chi ha vinto prenda il piatto.</p>
        <button className="btn quiet" disabled={busy} onClick={() => run({ type: "unlose", hand })}>Ho sbagliato, sono ancora in gioco</button>
      </div>
    );
  }
  return (
    <>
      <Amount
        me={me} value={a.value} onChange={a.setValue} submit={{ label: game.bet!, disabled: busy }}
        onSubmit={async () => a.check() && (await run({ type: "bet", hand, amount: a.cents })) && a.setValue("")}
        chips={
          <>
            {toCall > 0 && <Chip strong label={`${game.call} ${formatNumber(toCall)}`} amount={toCall} max={me.balance} onPick={a.setValue} />}
            {state.stake > 0 && !me.bets.length && toCall !== state.stake && (
              <Chip label={`${game.stakeChip} ${formatNumber(state.stake)}`} amount={state.stake} max={me.balance} onPick={a.setValue} />
            )}
            <Chip label="Tutto" amount={me.balance} max={me.balance} onPick={a.setValue} />
            <TakeBack {...props} />
          </>
        }
      />
      <div className="outcome">
        <button className="btn lose" disabled={busy || pot === 0} onClick={() => run({ type: "lose", hand })}>{game.lose}</button>
        <button className="btn win" disabled={busy || pot === 0} onClick={() => setWinning(true)}>Ho vinto</button>
      </div>
      {winning && <WinPot {...props} pot={pot} onClose={() => setWinning(false)} />}
    </>
  );
}

function WinPot(props: HandProps & { pot: number; onClose: () => void }) {
  const [shared, setShared] = useState<string[]>([]);
  const others = present(props.state).filter((p) => p.id !== props.me.id);
  const ids = shared.filter((id) => others.some((p) => p.id === id));
  return (
    <Sheet title="Hai vinto?" onClose={props.onClose}>
      <p>Tutto quello che è sul tavolo passa nel portafogli di chi vince e si comincia una nuova mano.</p>
      <button
        className="btn win big" disabled={props.busy}
        onClick={async () => {
          await props.run({ type: "win", hand: props.state.hand, with: ids });
          props.onClose();
        }}
      >
        {ids.length ? `Dividi: circa ${euro(Math.floor(props.pot / (ids.length + 1)))} a testa` : `Prendi ${euro(props.pot)}`}
      </button>
      <Sharers others={others} ids={ids} onChange={setShared} />
    </Sheet>
  );
}

// --- Contro il mazziere -----------------------------------------------------

function PayoutSheet(props: HandProps & { player: PublicPlayer; onClose: () => void }) {
  const { player, game, state } = props;
  const bet = total(player);
  const mine = player.id === props.me.id;
  return (
    <Sheet title={mine ? "Come hai vinto?" : `Come ha vinto ${player.name}?`} onClose={props.onClose}>
      {game.payouts!.map((x) => (
        <button
          key={x.pct} className={x.pct === 100 ? "btn win payout" : "btn quiet payout"} disabled={props.busy || !bet}
          onClick={async () => {
            await props.run({ type: "settle", hand: state.hand, seats: [{ id: player.id, bet }], result: "win", pct: x.pct });
            props.onClose();
          }}
        >
          <span>{x.label}</span> <span>+{euro(Math.floor((bet * x.pct) / 100))}</span>
        </button>
      ))}
      <p className="fine">Oltre alla vincita {mine ? "riprendi" : "riprende"} la puntata di {euro(bet)}.</p>
    </Sheet>
  );
}

function BankHand(props: HandProps) {
  const { state, me, game, busy, run } = props;
  const { hand } = state;
  const a = useAmount(props);
  const [winning, setWinning] = useState(false);
  const bet = total(me);
  const dealer = present(state).find((p) => p.id === state.dealer);
  const card = game.bet === "Carta";

  if (!dealer) {
    return (
      <div className="out-box">
        <p>Manca chi tiene il banco. Sceglietelo per cominciare a puntare.</p>
        <button className="btn dark" onClick={props.onChangeGame}>Scegli il {game.dealer!.toLowerCase()}</button>
      </div>
    );
  }
  const settle = (result: "lose" | "push" | "win") => run({ type: "settle", hand, seats: [{ id: me.id, bet }], result });
  return (
    <>
      {me.out ? (
        <div className="out-box">
          <p>Stai con {euro(bet)}. Quando {dealer.name} scopre le carte, segna com'è andata.</p>
          <button className="link" disabled={busy} onClick={() => run({ type: "unlose", hand })}>
            {card ? "Voglio un'altra carta" : "Voglio puntare ancora"}
          </button>
        </div>
      ) : (
        <Amount
          me={me} value={a.value} onChange={a.setValue}
          submit={{ label: card && a.cents ? `Carta da ${formatNumber(a.cents)}` : game.bet!, disabled: busy }}
          onSubmit={async () => a.check() && (await run({ type: "bet", hand, amount: a.cents })) && a.setValue("")}
          chips={
            <>
              {state.stake > 0 && <Chip label={`${game.stakeChip} ${formatNumber(state.stake)}`} amount={state.stake} max={me.balance} onPick={a.setValue} />}
              {game.stand && bet > 0 && (
                <button type="button" className="chip call" disabled={busy} onClick={() => run({ type: "stand", hand })}>Sto</button>
              )}
              <TakeBack {...props} />
            </>
          }
        />
      )}
      <div className="outcome three">
        <button className="btn lose" disabled={busy || !bet} onClick={() => settle("lose")}>Ho perso</button>
        <button className="btn quiet" disabled={busy || !bet} onClick={() => settle("push")}>Pari</button>
        <button className="btn win" disabled={busy || !bet} onClick={() => (game.payouts!.length > 1 ? setWinning(true) : settle("win"))}>Ho vinto</button>
      </div>
      {winning && <PayoutSheet {...props} player={me} onClose={() => setWinning(false)} />}
    </>
  );
}

function DealerHand(props: HandProps) {
  const { state, game, busy, run } = props;
  const [paying, setPaying] = useState<string | null>(null);
  const open = state.players.filter((p) => total(p) > 0);
  const settle = (ps: PublicPlayer[], result: "win" | "lose" | "push") =>
    run({ type: "settle", hand: state.hand, seats: ps.map((p) => ({ id: p.id, bet: total(p) })), result });
  const payee = open.find((p) => p.id === paying);
  return (
    <div className="dealer">
      {open.length === 0 ? (
        <p>Tieni il banco: qui compaiono le puntate degli altri, e decidi se incassare o pagare.</p>
      ) : (
        <ul>
          {open.map((p) => (
            <li key={p.id}>
              <span><b>{p.name}</b> <small>{euro(total(p))}{p.out && ", sta"}</small></span>
              <button className="chip take" disabled={busy} aria-label={`Incassa da ${p.name}`} onClick={() => settle([p], "lose")}>Incassa</button>
              <button className="chip" disabled={busy} aria-label={`Pari con ${p.name}`} onClick={() => settle([p], "push")}>Pari</button>
              <button
                className="chip pay" disabled={busy} aria-label={`Paga ${p.name}`}
                onClick={() => (game.payouts!.length > 1 ? setPaying(p.id) : settle([p], "win"))}
              >
                Paga
              </button>
            </li>
          ))}
        </ul>
      )}
      {open.length > 1 && (
        <div className="outcome">
          <button className="btn lose" disabled={busy} onClick={() => settle(open, "win")}>Paga tutti</button>
          <button className="btn win" disabled={busy} onClick={() => settle(open, "lose")}>Incassa tutto</button>
        </div>
      )}
      {open.length === 0 && <button className="btn quiet" onClick={props.onChangeGame}>Passa il banco</button>}
      {payee && <PayoutSheet {...props} player={payee} onClose={() => setPaying(null)} />}
    </div>
  );
}

// --- "Carta da…" contro il piatto -------------------------------------------

function PlateHand(props: HandProps) {
  const { state, me, game, busy, run } = props;
  const { hand } = state;
  const a = useAmount(props);
  const asked = total(me);
  const free = state.plate - sum(state.players.map(total));

  if (asked > 0) {
    return (
      <>
        <div className="asked">
          <p>Hai chiesto carta da <b>{euro(asked)}</b></p>
          <TakeBack {...props} />
        </div>
        <div className="outcome">
          <button className="btn lose big" disabled={busy} onClick={() => run({ type: "answer", hand, won: false })}>Ho perso</button>
          <button className="btn win big" disabled={busy} onClick={() => run({ type: "answer", hand, won: true })}>Ho vinto</button>
          <button className="btn quiet" disabled={busy} onClick={() => run({ type: "answer", hand, won: false, double: true })}>Asso: doppio</button>
          <button className="btn quiet" disabled={busy} onClick={() => run({ type: "answer", hand, won: true, double: true })}>Re: doppio</button>
        </div>
      </>
    );
  }
  const feed = async () => a.check() && (await run({ type: "feed", hand, amount: a.cents })) && a.setValue("");
  const ask = async () => a.check(free, `Nel piatto ci sono solo ${euro(free)}.`) && (await run({ type: "bet", hand, amount: a.cents })) && a.setValue("");
  return (
    <>
      <Amount
        me={me} value={a.value} onChange={a.setValue} onSubmit={free > 0 ? ask : feed}
        chips={
          <>
            {state.stake > 0 && <Chip strong={free === 0} label={`${game.stakeChip} ${formatNumber(state.stake)}`} amount={state.stake} max={me.balance} onPick={a.setValue} />}
            {free > 0 && <Chip label="Piattino (tutto)" amount={Math.min(free, me.balance)} max={me.balance} onPick={a.setValue} />}
            <TakeBack {...props} />
          </>
        }
      />
      <div className="outcome">
        <button className={free > 0 ? "btn quiet" : "btn win"} disabled={busy} onClick={feed}>Metti nel piatto</button>
        <button className="btn dark" disabled={busy || free <= 0} onClick={ask}>{a.cents ? `Carta da ${formatNumber(a.cents)}` : "Carta da…"}</button>
      </div>
    </>
  );
}

// --- Corsa di cavalli -------------------------------------------------------

/** Quanto c'è su ogni cavallo. */
export const onHorse = (p: PublicPlayer, horse: number) => sum(p.bets.filter((_, i) => p.on[i] === horse));

function RaceHand(props: HandProps) {
  const { state, me, busy, run } = props;
  const { hand, race } = state;
  const a = useAmount(props);
  const [horse, setHorse] = useState<number | null>(null);
  const [order, setOrder] = useState<number[]>([]);
  const judge = present(state).find((p) => p.id === state.dealer);
  const judging = judge?.id === me.id;
  const pot = sum(state.players.map(total));

  const grid = (picked: (h: number) => string | null, onPick: (h: number) => void) => (
    <div className="horses" role="group" aria-label="Cavalli">
      {Array.from({ length: race.horses }, (_, i) => i + 1).map((h) => {
        const money = sum(state.players.map((p) => onHorse(p, h)));
        const mark = picked(h);
        return (
          <button
            key={h} type="button" className={mark !== null ? "on" : ""} aria-pressed={mark !== null}
            aria-label={`Cavallo ${h}${mark ? `, ${mark} posto` : ""}`} onClick={() => onPick(h)}
          >
            <b>{h}</b>
            <small>{mark || (money ? euro(money) : "libero")}</small>
          </button>
        );
      })}
    </div>
  );

  if (!judge) {
    return (
      <div className="out-box">
        <p>Manca il giudice, che segna l'arrivo. Sceglietelo per continuare.</p>
        <button className="btn dark" onClick={props.onChangeGame}>Scegli il giudice</button>
      </div>
    );
  }
  if (race.closed && !judging) {
    return (
      <div className="out-box">
        <p><b>Puntate chiuse, corsa partita!</b></p>
        <p>{me.bets.length ? `Hai puntato ${mine(me)}. ` : ""}Aspetta che {judge.name} segni l'arrivo.</p>
      </div>
    );
  }
  if (race.closed) {
    const left = race.places - order.length;
    return (
      <>
        <p>{left ? <>Corsa partita. Quando arrivano, tocca il cavallo <b>{order.length + 1}° classificato</b>.</> : "Controlla l'ordine e conferma. Per correggere, tocca di nuovo un cavallo."}</p>
        {grid(
          (h) => (order.includes(h) ? `${order.indexOf(h) + 1}°` : null),
          (h) => setOrder(order.includes(h) ? order.filter((x) => x !== h) : left ? [...order, h] : order),
        )}
        <button
          className="btn win big" disabled={busy || left > 0}
          onClick={async () => { if (await run({ type: "arrival", hand, order })) setOrder([]); }}
        >
          Conferma l'arrivo
        </button>
        <button className="link center" disabled={busy} onClick={async () => { if (await run({ type: "gate", hand, closed: false })) setOrder([]); }}>
          Riapri le puntate
        </button>
      </>
    );
  }
  const chosen = horse && horse <= race.horses ? horse : null;
  const bet = async () => {
    if (!chosen) return props.say("Prima scegli un cavallo.");
    if (a.check() && (await run({ type: "bet", hand, amount: a.cents, horse: chosen }))) a.setValue("");
  };
  return (
    <>
      {grid((h) => (h === chosen ? "" : null), (h) => setHorse(h === chosen ? null : h))}
      <Amount
        me={me} value={a.value} onChange={a.setValue} onSubmit={bet} submit={{ label: chosen ? `Punta sul ${chosen}` : "Punta", disabled: busy }}
        chips={
          <>
            {state.stake > 0 && <Chip label={`Solita ${formatNumber(state.stake)}`} amount={state.stake} max={me.balance} onPick={a.setValue} />}
            <TakeBack {...props} />
          </>
        }
      />
      {judging && (
        <button className="btn win" disabled={busy || pot === 0} onClick={() => run({ type: "gate", hand, closed: true })}>
          Partiti! Chiudi le puntate
        </button>
      )}
    </>
  );
}

/** "2 € sul 3 e 1 € sul 5" */
export function mine(p: PublicPlayer): string {
  return [...new Set(p.on)].sort((x, y) => x - y).map((h) => `${euro(onHorse(p, h))} sul ${h}`).join(" e ");
}

// --- Piatto comune: cucù, saltacavallo, stoppa ------------------------------

function CommonHand(props: HandProps) {
  const { state, me, game, busy, run } = props;
  const { hand, stake } = state;
  const a = useAmount(props);
  const [open, setOpen] = useState<"give" | "win" | null>(null);
  const [shared, setShared] = useState<string[]>([]);
  const others = present(state).filter((p) => p.id !== me.id);
  const ids = shared.filter((id) => others.some((p) => p.id === id));
  // Senza un importo scritto vale la quota concordata.
  const amount = a.value ? a.cents : stake;
  const tag = amount ? ` (${formatNumber(amount)})` : "";
  const ready = () => {
    if (amount) return true;
    a.check();
    return false;
  };
  const done = (ok: boolean) => {
    if (ok) {
      a.setValue("");
      setOpen(null);
    }
  };
  return (
    <>
      <Amount
        me={me} value={a.value} onChange={a.setValue}
        onSubmit={async () => ready() && done(await run({ type: "feed", hand, amount }))}
        chips={
          <>
            {stake > 0 && <Chip label={`${game.stakeChip} ${formatNumber(stake)}`} amount={stake} max={me.balance} onPick={a.setValue} />}
            <TakeBack {...props} />
          </>
        }
      />
      <div className="outcome common">
        <button className="btn lose" disabled={busy} onClick={async () => ready() && done(await run({ type: "feed", hand, amount }))}>{game.feed}{tag}</button>
        {game.take && (
          <button className="btn quiet" disabled={busy || !state.plate} onClick={async () => ready() && done(await run({ type: "take", hand, amount }))}>{game.take}{tag}</button>
        )}
        {game.give && <button className="btn quiet" disabled={busy || !others.length} onClick={() => ready() && setOpen("give")}>{game.give}</button>}
        <button className="btn win" disabled={busy || !state.plate} onClick={() => setOpen("win")}>{game.win}</button>
      </div>
      {open === "give" && (
        <Sheet title={`A chi vanno ${euro(amount)}?`} onClose={() => setOpen(null)}>
          {others.map((p) => (
            <button key={p.id} className="btn quiet" disabled={busy} onClick={async () => done(await run({ type: "give", hand, amount, to: p.id }))}>{p.name}</button>
          ))}
        </Sheet>
      )}
      {open === "win" && (
        <Sheet title="Hai vinto?" onClose={() => setOpen(null)}>
          <button className="btn win big" disabled={busy || !state.plate} onClick={async () => done(await run({ type: "sweep", hand, with: ids }))}>
            {ids.length ? `Dividi: circa ${euro(Math.floor(state.plate / (ids.length + 1)))} a testa` : `Prendi ${euro(state.plate)}`}
          </button>
          <Sharers others={others} ids={ids} onChange={setShared} />
        </Sheet>
      )}
    </>
  );
}

// --- Tombola, mercante in fiera, bestia -------------------------------------

function CollectHand(props: HandProps) {
  const { state, me, game, busy, run } = props;
  const a = useAmount(props);
  const [open, setOpen] = useState(false);
  const isBestia = game.engine === "bestia";
  const stake = state.stake;
  return (
    <>
      <Amount
        me={me} value={a.value} onChange={a.setValue} submit={{ label: "Metti", disabled: busy }}
        onSubmit={async () => a.check() && (await run({ type: "feed", hand: state.hand, amount: a.cents })) && a.setValue("")}
        chips={
          <>
            {stake > 0 && (
              <button
                type="button" className="chip call" disabled={(isBestia ? 0 : a.cents) + stake > me.balance}
                onClick={() => a.setValue(formatNumber((isBestia ? 0 : a.cents) + stake))}
              >
                {game.stakeChip} {formatNumber(stake)}
              </button>
            )}
            <TakeBack {...props} />
          </>
        }
      />
      <button className="btn win" disabled={busy || state.plate === 0} onClick={() => setOpen(true)}>
        {isBestia ? "Fine mano: segna le prese" : "Ho vinto un premio"}
      </button>
      {open && (isBestia ? <BestiaSheet {...props} onClose={() => setOpen(false)} /> : <PrizeSheet {...props} onClose={() => setOpen(false)} />)}
    </>
  );
}

function PrizeSheet(props: HandProps & { onClose: () => void }) {
  const { state, game } = props;
  const [shared, setShared] = useState<string[]>([]);
  const others = present(state).filter((p) => p.id !== props.me.id);
  const ids = shared.filter((id) => others.some((p) => p.id === id));
  const claimed = state.round?.claimed ?? [];
  const base = state.round?.base ?? state.plate;
  return (
    <Sheet title="Cosa hai vinto?" onClose={props.onClose}>
      <div className="stack">
        {game.prizes!.map((p) => {
          const taken = claimed.includes(p.key);
          const amount = prizeAmount(p, state.plate, base, claimed.length === game.prizes!.length - 1);
          return (
            <button
              key={p.key} className={p.pct === 0 ? "btn win payout" : "btn quiet payout"} disabled={props.busy || taken || amount === 0}
              onClick={async () => {
                await props.run({ type: "prize", hand: state.hand, key: p.key, with: ids });
                props.onClose();
              }}
            >
              <span>{p.label}</span> <span>{taken ? "già vinto" : euro(amount)}</span>
            </button>
          );
        })}
      </div>
      <Sharers others={others} ids={ids} onChange={setShared} />
    </Sheet>
  );
}

function BestiaSheet(props: HandProps & { onClose: () => void }) {
  const { state } = props;
  const [tricks, setTricks] = useState<Record<string, number>>({});
  const players = present(state);
  const chosen = Object.fromEntries(Object.entries(tricks).filter(([id]) => players.some((p) => p.id === id)));
  const count = sum(Object.values(chosen));
  const beasts = Object.values(chosen).filter((n) => n === 0).length;
  const options: [string, number | null][] = [["Passa", null], ["Bestia", 0], ["1", 1], ["2", 2], ["3", 3]];
  return (
    <Sheet title="Com'è finita la mano?" onClose={props.onClose}>
      <p>Segna le prese di ognuno: ogni presa vale {euro(Math.floor(state.plate / 3))}. Chi va in bestia rimette {euro(state.plate)}.</p>
      <ul className="tricks">
        {players.map((p) => (
          <li key={p.id} role="group" aria-label={p.name}>
            <b>{p.name}</b>
            <div className="segments">
              {options.map(([label, n]) => {
                const on = (tricks[p.id] ?? null) === n;
                return (
                  <button
                    key={label} type="button" className={on ? "on" : ""} aria-pressed={on}
                    onClick={() => setTricks(({ [p.id]: _, ...rest }) => (n === null ? rest : { ...rest, [p.id]: n }))}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
      <button
        className="btn win big" disabled={props.busy || count !== 3}
        onClick={async () => {
          if (await props.run({ type: "bestia", hand: state.hand, tricks: chosen })) props.onClose();
        }}
      >
        {count === 3 ? `Conferma, nuovo piatto ${euro(beasts * state.plate)}` : `Prese segnate: ${count} su 3`}
      </button>
    </Sheet>
  );
}
