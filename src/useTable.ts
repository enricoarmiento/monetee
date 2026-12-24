import { useCallback, useEffect, useRef, useState } from "react";
import type { Action, PublicTable, Result } from "./shared";

export type Seat = { id: string; token: string; name: string };

const seatKey = (code: string) => `monetee:seat:${code}`;
const RECENT = "monetee:recent";
const NAME = "monetee:name";

function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // navigazione privata: si gioca lo stesso, ma il posto non viene ricordato
  }
}

export const recentTables = () => read<string[]>(RECENT, []);
export const lastName = () => read<string>(NAME, "");
export const forgetTable = (code: string) => write(RECENT, recentTables().filter((c) => c !== code));

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const OFFLINE = { ok: false, code: "offline", message: "Connessione assente. Controlla la rete e riprova." } as const;

/** Riprova da sola se la rete cade: il server riconosce i doppioni. */
async function request<T>(path: string, body?: unknown, tries = 4): Promise<T | typeof OFFLINE> {
  for (let i = 0; i < tries; i++) {
    if (i) await wait(400 * 2 ** i);
    try {
      const res = await fetch(path, {
        method: body === undefined ? "GET" : "POST",
        headers: body === undefined ? undefined : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      });
      const isJson = res.headers.get("content-type")?.includes("application/json");
      if (isJson && res.status !== 503) return (await res.json()) as T;
    } catch {
      // si riprova
    }
  }
  return OFFLINE;
}

export const createTable = () =>
  request<{ ok: true; code: string } | { ok: false; message: string }>("/api/tables", {}, 2);

export function useTable(code: string) {
  const [state, setState] = useState<PublicTable | null>(null);
  const [seat, setSeat] = useState<Seat | null>(null);
  const [problem, setProblem] = useState<"not_found" | "offline" | null>(null);
  const [live, setLive] = useState(true);
  const socket = useRef<WebSocket | null>(null);
  const seatRef = useRef<Seat | null>(null);
  const draftToken = useRef("");

  const accept = useCallback((next: PublicTable) => {
    setProblem(null);
    setState((old) => (old && old.v > next.v ? old : next));
  }, []);

  const keepSeat = useCallback(
    (next: Seat | null) => {
      seatRef.current = next;
      setSeat(next);
      write(seatKey(code), next);
      if (next) {
        write(NAME, next.name);
        write(RECENT, [code, ...recentTables().filter((c) => c !== code)].slice(0, 4));
      }
    },
    [code],
  );

  const hello = useCallback(() => {
    const ws = socket.current;
    if (ws?.readyState === WebSocket.OPEN && seatRef.current) {
      ws.send(JSON.stringify({ id: seatRef.current.id, token: seatRef.current.token }));
    }
  }, []);

  const refresh = useCallback(async () => {
    const res = await request<Result>(`/api/tables/${code}`, undefined, 2);
    if (res.ok) accept(res.state);
    else setProblem(res.code === "not_found" ? "not_found" : "offline");
    return res.ok || res.code !== "not_found";
  }, [code, accept]);

  useEffect(() => {
    let stopped = false;
    let retry: ReturnType<typeof setTimeout>;
    let lastPong = 0;
    let failures = 0;
    const saved = read<Seat | null>(seatKey(code), null);
    seatRef.current = saved;
    setSeat(saved);

    function connect() {
      clearTimeout(retry);
      if (stopped) return;
      const ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/api/tables/${code}/ws`);
      socket.current = ws;
      ws.onopen = () => {
        failures = 0;
        lastPong = Date.now();
        setLive(true);
        hello();
      };
      ws.onmessage = (e) => {
        lastPong = Date.now();
        if (e.data !== "pong") accept(JSON.parse(e.data));
      };
      ws.onclose = () => {
        if (stopped || socket.current !== ws) return;
        socket.current = null;
        if (failures++ > 0) setLive(false);
        retry = setTimeout(connect, Math.min(500 * 2 ** failures, 8000));
      };
    }
    function drop() {
      const ws = socket.current;
      socket.current = null;
      ws?.close();
      connect();
    }

    void refresh().then((exists) => exists && connect());

    // Battito: scopre le connessioni "morte" che il telefono crede ancora aperte.
    const beat = setInterval(() => {
      const ws = socket.current;
      if (ws?.readyState === WebSocket.OPEN) {
        if (Date.now() - lastPong > 25_000) drop();
        else ws.send("ping");
      } else if (!document.hidden) void refresh(); // finché il canale è giù si aggiorna così
    }, 8000);

    // Telefono sbloccato o rete tornata: ci si riallinea subito.
    const wake = () => {
      if (document.hidden) return;
      void refresh();
      if (socket.current?.readyState !== WebSocket.OPEN || Date.now() - lastPong > 12_000) drop();
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    return () => {
      stopped = true;
      clearTimeout(retry);
      clearInterval(beat);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      socket.current?.close();
      socket.current = null;
    };
  }, [code, accept, hello, refresh]);

  const join = useCallback(
    async (name: string, wallet: number, reclaim: boolean) => {
      draftToken.current ||= seatRef.current?.token ?? crypto.randomUUID();
      const token = draftToken.current;
      const res = await request<Result>(`/api/tables/${code}/join`, { name, wallet, token, reclaim });
      if (res.ok) {
        const me = res.state.players.find((p) => p.id === res.id)!;
        accept(res.state);
        keepSeat({ id: me.id, token, name: me.name });
        hello();
      }
      return res;
    },
    [code, accept, keepSeat, hello],
  );

  const act = useCallback(
    async (action: Action) => {
      const me = seatRef.current;
      if (!me) return OFFLINE;
      const res = await request<Result>(`/api/tables/${code}/act`, {
        id: me.id, token: me.token, op: crypto.randomUUID(), action,
      });
      if (res.ok) accept(res.state);
      else {
        if (res.code === "no_seat") {
          draftToken.current = "";
          keepSeat(null);
        }
        void refresh();
      }
      return res;
    },
    [code, accept, keepSeat, refresh],
  );

  const leaveSeat = useCallback(() => {
    forgetTable(code);
    write(seatKey(code), null);
  }, [code]);

  return { state, seat, problem, live, join, act, leaveSeat };
}
