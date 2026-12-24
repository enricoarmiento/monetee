import { useCallback, useEffect, useState } from "react";
import { Coin } from "./bits";
import type { AdminStats } from "./shared";

const DAY = 24 * 60 * 60 * 1000;
const when = (t: number) =>
  new Date(t).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function Admin() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [view, setView] = useState<"loading" | "login" | "stats">("loading");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/stats");
      if (res.status === 401) return setView("login");
      if (!res.ok) throw new Error();
      setStats((await res.json()).stats);
      setView("stats");
      setError("");
    } catch {
      setError("Non riesco a caricare i dati. Riprovo tra poco.");
    }
  }, []);

  useEffect(() => void load(), [load]);
  useEffect(() => {
    if (view === "login") return;
    const t = setInterval(() => !document.hidden && void load(), 20_000);
    return () => clearInterval(t);
  }, [view, load]);

  if (view === "stats" && stats) {
    return (
      <Stats
        stats={stats} error={error} onRefresh={load}
        onDelete={async (code) => {
          try {
            const res = await fetch("/api/admin/delete", {
              method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }),
            });
            if (res.status === 401) return setView("login");
            if (!res.ok) throw new Error();
            setStats((await res.json()).stats);
            setError("");
          } catch {
            setError(`Non sono riuscito a eliminare il tavolo ${code}. Riprova.`);
          }
        }}
        onExit={async () => {
          await fetch("/api/admin/logout", { method: "POST" }).catch(() => null);
          location.assign("/");
        }}
      />
    );
  }
  return (
    <main className="gate">
      <header className="gate-head">
        <Coin size={56} spin={view === "loading"} />
        <h1>Admin</h1>
        {view === "loading" && <p role="status">{error || "Carico i dati…"}</p>}
      </header>
      {view === "login" && <Login onDone={(s) => { setStats(s); setView("stats"); }} />}
    </main>
  );
}

function Login({ onDone }: { onDone: (s: AdminStats) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="card"
      onSubmit={async (e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.currentTarget));
        setBusy(true);
        setError("");
        try {
          const res = await fetch("/api/admin/login", {
            method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data),
          });
          if (res.ok) return onDone((await res.json()).stats);
          setError(res.status === 401 ? "Nome utente o password sbagliati." : "Qualcosa non va. Riprova.");
        } catch {
          setError("Connessione assente. Riprova.");
        }
        setBusy(false);
      }}
    >
      <div className="stack">
        <label htmlFor="user">Nome utente</label>
        <input id="user" name="user" className="field" autoComplete="username" autoCapitalize="none" required />
      </div>
      <div className="stack">
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" className="field" autoComplete="current-password" required />
      </div>
      <button className="btn primary" disabled={busy}>{busy ? "Entro…" : "Entra"}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}

function Stats(props: { stats: AdminStats; error: string; onRefresh: () => void; onExit: () => void; onDelete: (code: string) => Promise<void> }) {
  const { tables } = props.stats;
  const [asking, setAsking] = useState("");
  const [deleting, setDeleting] = useState(false);
  const people = new Map<string, { name: string; tables: number }>();
  for (const t of tables) {
    for (const name of t.names) {
      const key = name.toLocaleLowerCase("it");
      const known = people.get(key);
      people.set(key, { name: known?.name ?? name, tables: (known?.tables ?? 0) + 1 });
    }
  }
  const names = [...people.values()].sort((a, b) => b.tables - a.tables || a.name.localeCompare(b.name, "it"));
  const numbers: [string, number][] = [
    ["Collegati ora", tables.reduce((n, t) => n + t.online, 0)],
    ["Nomi diversi", names.length],
    ["Tavoli", tables.length],
    ["Attivi in 24 ore", tables.filter((t) => Date.now() - t.last < DAY).length],
    ["Mani giocate", tables.reduce((n, t) => n + t.hands, 0)],
  ];
  return (
    <main className="admin">
      <header className="admin-head">
        <div>
          <div className="bar">
            <span className="brand"><Coin size={24} /> Admin</span>
            <span>
              <button className="pill" onClick={props.onRefresh}>Aggiorna</button>
              <button className="pill" onClick={props.onExit}>Esci</button>
            </span>
          </div>
          <dl className="numbers">
            {numbers.map(([label, n]) => <div key={label}><dt>{label}</dt><dd>{n.toLocaleString("it-IT")}</dd></div>)}
          </dl>
          {props.error && <p className="offline" role="status">{props.error}</p>}
        </div>
      </header>
      <div className="admin-list">
        {tables.length === 0 ? (
          <p>Ancora nessuno. Appena qualcuno si siede a un tavolo lo vedi qui.</p>
        ) : (
          <>
            <section>
              <h2>Nomi</h2>
              <ul className="names">
                {names.map((p) => <li key={p.name}>{p.name}{p.tables > 1 && <small> {p.tables} tavoli</small>}</li>)}
              </ul>
            </section>
            <section>
              <h2>Tavoli</h2>
              <ul className="visits">
                {tables.map((t) => (
                  <li key={t.code}>
                    <p><b>{t.code}</b>{t.online > 0 ? <em>{t.online} collegati ora</em> : <small>ultima attività {when(t.last)}</small>}</p>
                    <span>{t.names.join(", ")}</span>
                    <p>
                      <small>{t.game ? `${t.game}. ` : ""}Aperto {when(t.created)}, {t.hands === 1 ? "1 mano giocata" : `${t.hands} mani giocate`}</small>
                      {asking !== t.code && (
                        <button className="link" aria-label={`Elimina ${t.code}`} onClick={() => setAsking(t.code)}>Elimina</button>
                      )}
                    </p>
                    {asking === t.code && (
                      <div className="stack">
                        <span>
                          Il tavolo sparisce per tutti, con portafogli e puntate.
                          {t.online > 0 && " C'è ancora qualcuno collegato."} Non si può annullare.
                        </span>
                        <div className="outcome">
                          <button className="btn quiet" onClick={() => setAsking("")}>Tienilo</button>
                          <button
                            className="btn danger" disabled={deleting}
                            onClick={async () => {
                              setDeleting(true);
                              await props.onDelete(t.code);
                              setDeleting(false);
                              setAsking("");
                            }}
                          >
                            Elimina {t.code}
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
