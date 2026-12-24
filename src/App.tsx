import { useEffect, useState } from "react";
import { Coin, MoneyInput } from "./bits";
import { CODE_LENGTH, isCode, normalizeCode, parseMoney, NAME_MAX } from "./shared";
import { TableScreen } from "./TableScreen";
import { createTable, lastName, recentTables, useTable } from "./useTable";

const go = (path: string) => location.assign(path);

export function App({ code }: { code?: string }) {
  if (!code) return <Home />;
  const clean = normalizeCode(code);
  return isCode(clean) ? <Room code={clean} /> : <Missing code={code} />;
}

function Home() {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    setRecent(recentTables());
    // Tornando indietro dal browser la pagina può riapparire com'era.
    const back = () => setBusy(false);
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);

  async function create() {
    setBusy(true);
    setError("");
    const res = await createTable();
    if (res.ok) return go(`/t/${res.code}`);
    setError(res.message);
    setBusy(false);
  }

  return (
    <main className="gate">
      <header className="gate-head">
        <Coin size={72} />
        <h1>Monetee</h1>
        <p>I soldi del tavolo, senza contanti. Tu giochi, lui tiene i conti.</p>
      </header>
      <div className="card">
        <button className="btn primary" onClick={create} disabled={busy}>
          {busy ? "Preparo il tavolo…" : "Crea un tavolo"}
        </button>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (isCode(code)) go(`/t/${code}`);
            else setError(`Il codice ha ${CODE_LENGTH} caratteri: controllalo.`);
          }}
        >
          <label htmlFor="code">Hai un codice?</label>
          <div className="row">
            <input
              id="code" className="field code-field" value={code} placeholder="ABCDE" autoComplete="off"
              autoCapitalize="characters" autoCorrect="off" spellCheck={false}
              onChange={(e) => {
                setError("");
                setCode(normalizeCode(e.target.value));
              }}
            />
            <button className="btn dark" type="submit">Entra</button>
          </div>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
        {recent.length > 0 && (
          <div className="stack">
            <span className="label">I tuoi tavoli</span>
            <div className="chips">
              {recent.map((c) => <a key={c} className="chip" href={`/t/${c}`}>{c}</a>)}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

function Missing({ code }: { code: string }) {
  return (
    <main className="gate">
      <header className="gate-head">
        <Coin size={56} />
        <h1>Tavolo non trovato</h1>
        <p>Il codice {code.slice(0, 12)} non corrisponde a nessun tavolo. Fattelo ripetere da chi l'ha creato.</p>
      </header>
      <a className="btn gold" href="/">Torna all'inizio</a>
    </main>
  );
}

function Room({ code }: { code: string }) {
  const table = useTable(code);
  const { state, seat, problem } = table;
  if (problem === "not_found") return <Missing code={code} />;
  if (!state) {
    return (
      <main className="gate">
        <header className="gate-head" role="status">
          <Coin size={56} spin />
          <p>{problem === "offline" ? "Connessione assente. Riprovo…" : "Apro il tavolo…"}</p>
        </header>
      </main>
    );
  }
  const me = seat && state.players.find((p) => p.id === seat.id && !p.left);
  return me ? <TableScreen table={table} state={state} me={me} /> : <JoinForm table={table} code={code} />;
}

function JoinForm({ table, code }: { table: ReturnType<typeof useTable>; code: string }) {
  const [name, setName] = useState(lastName);
  const [wallet, setWallet] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reclaim, setReclaim] = useState(false);
  const here = table.state!.players.filter((p) => !p.left);

  async function submit(again: boolean) {
    const amount = parseMoney(wallet);
    if (!name.trim()) return setError("Scrivi il tuo nome.");
    if (!again && !amount) return setError("Scrivi quanto metti nel portafogli.");
    setBusy(true);
    setError("");
    const res = await table.join(name, amount || 1, again);
    setBusy(false);
    if (res.ok) return;
    if (res.code === "reclaim") setReclaim(true);
    else setError(res.message);
  }

  return (
    <main className="gate">
      <header className="gate-head">
        <Coin size={56} />
        <h1>Tavolo {code}</h1>
        <p>
          {here.length ? `Al tavolo: ${here.map((p) => p.name).join(", ")}` : "Il tavolo è pronto. Siediti per primo, poi inviti gli altri."}
        </p>
      </header>
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(false);
        }}
      >
        <div className="stack">
          <label htmlFor="name">Come ti chiami?</label>
          <input
            id="name" className="field" value={name} maxLength={NAME_MAX} autoComplete="given-name" enterKeyHint="next"
            onChange={(e) => {
              setName(e.target.value);
              setReclaim(false);
              setError("");
            }}
          />
        </div>
        {reclaim ? (
          <div className="stack">
            <p>{name.trim()} è già stato a questo tavolo. Se sei tu, ritrovi il tuo portafogli com'era.</p>
            <button type="button" className="btn primary" disabled={busy} onClick={() => submit(true)}>
              Sono io, rientro
            </button>
            <button type="button" className="btn quiet" onClick={() => setReclaim(false)}>
              No, cambio nome
            </button>
          </div>
        ) : (
          <>
            <div className="stack">
              <label htmlFor="wallet">Quanto metti nel portafogli?</label>
              <MoneyInput id="wallet" value={wallet} onChange={(v) => { setWallet(v); setError(""); }} />
              <div className="chips">
                {["10", "20", "50", "100"].map((v) => (
                  <button key={v} type="button" className="chip" onClick={() => { setWallet(v); setError(""); }}>
                    {v} €
                  </button>
                ))}
              </div>
            </div>
            <button className="btn primary" disabled={busy}>{busy ? "Ti siedi…" : "Siediti al tavolo"}</button>
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </form>
    </main>
  );
}
