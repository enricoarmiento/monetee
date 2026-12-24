import { useState } from "react";
import { MoneyInput, Sheet } from "./bits";
import { GAMES, gameById } from "./games";
import { euro, formatNumber, parseMoney, sum, type Action, type PublicPlayer, type PublicTable } from "./shared";

/** Scelta del gioco, della quota e di chi tiene il banco. */
export function GameSheet(props: {
  state: PublicTable; me: PublicPlayer; busy: boolean; run: (a: Action) => Promise<boolean>; onClose: () => void;
}) {
  const { state, me, busy, run } = props;
  const [picked, setPicked] = useState(state.game);
  const [stake, setStake] = useState(state.stake ? formatNumber(state.stake) : "");
  const [dealer, setDealer] = useState<string | null>(state.dealer);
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
  // Se nessuno tiene il banco, propone chi sta scegliendo.
  const holder = players.find((p) => p.id === dealer)?.id ?? (game.engine === "bank" ? me.id : null);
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
          if (await run({ type: "setup", hand: state.hand, game: game.id, stake: cents, dealer: game.dealer ? holder : null })) props.onClose();
        }}
      >
        {game.dealer && (
          <div className="stack">
            <span className="label">{game.dealer}{game.engine !== "bank" && " (facoltativo)"}</span>
            <div className="chips">
              {players.map((p) => (
                <button
                  key={p.id} type="button" className={p.id === holder ? "chip on" : "chip"} aria-pressed={p.id === holder}
                  onClick={() => setDealer(p.id === holder && game.engine !== "bank" ? null : p.id)}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>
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
