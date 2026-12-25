import { useState } from "react";
import { MoneyInput, Sheet } from "./bits";
import { GAMES, gameById, MAX_HORSES, MIN_HORSES, PLACES } from "./games";
import { euro, formatNumber, parseMoney, sum, type Action, type PublicPlayer, type PublicTable } from "./shared";

/** Scelta del gioco, della quota e di chi tiene il banco. */
export function GameSheet(props: {
  state: PublicTable; me: PublicPlayer; busy: boolean; run: (a: Action) => Promise<boolean>; onClose: () => void;
}) {
  const { state, me, busy, run } = props;
  const [picked, setPicked] = useState(state.game);
  const [stake, setStake] = useState(state.stake ? formatNumber(state.stake) : "");
  const [dealer, setDealer] = useState<string | null>(state.dealer);
  const [race, setRace] = useState({ horses: state.race.horses, places: state.race.places, split: state.race.split });
  const [error, setError] = useState("");
  const players = state.players.filter((p) => !p.left);
  const open = sum(state.players.flatMap((p) => p.bets)) > 0;

  if (!picked) {
    return (
      <Sheet title="A cosa giocate?" onClose={props.onClose}>
        {[true, false].map((puglia) => (
        <section className="stack" key={String(puglia)}>
        <h3>{puglia ? "Tradizione pugliese" : "Altri giochi"}</h3>
        <ul className="games">
          {GAMES.filter((g) => !!g.puglia === puglia).map((g) => (
            <li key={g.id}>
              <button onClick={() => { setPicked(g.id); setError(""); }}>
                <b>{g.name}</b>
                <small>{g.tagline}</small>
              </button>
            </li>
          ))}
        </ul>
        </section>
        ))}
      </Sheet>
    );
  }

  const game = gameById(picked);
  const isNew = picked !== state.game;
  const needsDealer = game.engine === "bank" || game.engine === "race";
  const setHorses = (horses: number) => setRace((r) => ({ ...r, horses, places: Math.min(r.places, horses - 1) }));
  // Se nessuno tiene il banco, propone chi sta scegliendo.
  const holder = players.find((p) => p.id === dealer)?.id ?? (needsDealer ? me.id : null);
  return (
    <Sheet title={game.name} onClose={props.onClose}>
      <p>{game.how}</p>
      {isNew && (open || state.plate > 0) && (
        <p className="error">Prima di cambiare gioco {open ? "chiudete le puntate aperte." : "vincete o dividete il piatto."}</p>
      )}
      <form
        className="sheet-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const cents = stake ? parseMoney(stake) : 0;
          if (cents === null) return setError("Scrivi un importo valido, oppure lascia vuoto.");
          if (await run({ type: "setup", hand: state.hand, game: game.id, stake: cents, dealer: game.dealer ? holder : null, ...(game.engine === "race" ? { race } : {}) })) props.onClose();
        }}
      >
        {game.dealer && (
          <div className="stack">
            <span className="label">{game.dealer}{!needsDealer && " (facoltativo)"}</span>
            <div className="chips">
              {players.map((p) => (
                <button
                  key={p.id} type="button" className={p.id === holder ? "chip on" : "chip"} aria-pressed={p.id === holder}
                  onClick={() => setDealer(p.id === holder && !needsDealer ? null : p.id)}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        )}
        {game.engine === "race" && (
          <>
            {!isNew && open && <p className="fine">Ci sono puntate aperte: cavalli e posti si cambiano dopo l'arrivo.</p>}
            <div className="stepper" role="group" aria-label="Quanti cavalli">
              <span className="label">Quanti cavalli</span>
              <button type="button" className="btn quiet" aria-label="Un cavallo in meno" disabled={open || race.horses <= MIN_HORSES} onClick={() => setHorses(race.horses - 1)}>−</button>
              <output>{race.horses}</output>
              <button type="button" className="btn quiet" aria-label="Un cavallo in più" disabled={open || race.horses >= MAX_HORSES} onClick={() => setHorses(race.horses + 1)}>+</button>
            </div>
            <div className="stack">
              <span className="label">Chi vince</span>
              <div className="chips">
                {Object.entries(PLACES).map(([n, pct]) => (
                  <button
                    key={n} type="button" className={race.places === +n ? "chip on" : "chip"} aria-pressed={race.places === +n}
                    disabled={open || +n >= race.horses} onClick={() => setRace({ ...race, places: +n })}
                  >
                    {+n === 1 ? "Solo il primo" : `Primi ${n}`}
                  </button>
                ))}
              </div>
              {race.places > 1 && <span className="fine">I soldi persi si dividono così: {PLACES[race.places].map((p, i) => `${i + 1}° ${p}%`).join(", ")}.</span>}
            </div>
            <div className="stack">
              <span className="label">Se in più persone scelgono lo stesso cavallo</span>
              <div className="chips">
                {([["equal", "Parti uguali"], ["stake", "In base alla puntata"]] as const).map(([key, label]) => (
                  <button
                    key={key} type="button" className={race.split === key ? "chip on" : "chip"} aria-pressed={race.split === key}
                    disabled={open} onClick={() => setRace({ ...race, split: key })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
        <div className="stack">
          <label htmlFor="stake">{game.stakeLabel} (facoltativo)</label>
          <MoneyInput id="stake" value={stake} clearable onChange={(v) => { setStake(v); setError(""); }} />
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>{isNew ? `Giochiamo a ${game.name}` : "Salva"}</button>
      </form>
      {state.plate > 0 && !open && (
        <button
          className="btn quiet" disabled={busy}
          onClick={async () => (await run({ type: "share", hand: state.hand })) && props.onClose()}
        >
          Smettiamo: dividi {euro(state.plate)} fra tutti
        </button>
      )}
      <button className="link center" onClick={() => { setPicked(null); setError(""); }}>Scegli un altro gioco</button>
    </Sheet>
  );
}
