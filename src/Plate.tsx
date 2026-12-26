import { useLayoutEffect, useRef, useState } from "react";
import { isNote, picture, pieces, sizeOf } from "./money";
import { euro, sum, type PublicPlayer, type PublicTable } from "./shared";

type Piece = { id: number; cents: number; /** Posto nel piatto, da -1 a 1. */ x: number; y: number; turn: number; from?: string; order: number };

const MAX_SHOWN = 34;
const FLIGHT = 640;
let nextId = 1;

/** Tutto quello che è fisicamente sul tavolo. */
const onTable = (s: PublicTable) => s.plate + sum(s.players.flatMap((p) => p.bets));
const staked = (p: PublicPlayer) => sum(p.bets) + sum(p.fed);

function place(cents: number, order: number, from?: string): Piece {
  // Radice: i pezzi si spargono in modo uniforme invece di ammassarsi al centro.
  const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * (isNote(cents) ? 0.42 : 0.86);
  return { id: nextId++, cents, x: Math.cos(a) * r, y: Math.sin(a) * r, turn: isNote(cents) ? Math.random() * 70 - 35 : Math.random() * 60 - 30, from, order };
}
const heap = (cents: number, from?: string) => pieces(cents, from ? 10 : 18).map((v, i) => place(v, i, from));

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const middle = (el: Element) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

/** Il posto di un giocatore sullo schermo: il proprio portafogli, o la sua riga. */
function seat(id: string, me: string, out = false) {
  const el = id === me
    ? (!out && document.querySelector(".hand #bet")) || document.querySelector(".wallet-amount")
    : document.querySelector(`[data-player="${id}"]`);
  return el ? middle(el) : null;
}

function layer() {
  const el = document.createElement("div");
  el.className = "fx";
  el.setAttribute("aria-hidden", "true");
  document.body.append(el);
  return el;
}

function sprite(cents: number, scale: number) {
  const img = new Image();
  const [w, h] = sizeOf(cents);
  img.src = picture(cents);
  img.width = Math.round(w * scale);
  img.height = Math.round(h * scale);
  return img;
}

type Point = { x: number; y: number };

/** Lancia un pezzo da un punto all'altro, con una parabola e una giravolta. */
function fly(root: HTMLElement, cents: number, scale: number, from: Point, to: Point, turn: number, delay: number, big: number, done?: () => void) {
  const img = sprite(cents, scale);
  root.append(img);
  const at = (p: Point, t: string) => `translate(${p.x - img.width / 2}px, ${p.y - img.height / 2}px) ${t}`;
  const top = { x: (from.x + to.x) / 2 + (Math.random() - 0.5) * 70, y: Math.min(from.y, to.y) - 40 - Math.random() * 50 };
  const spin = (isNote(cents) ? 1 : 2) * (Math.random() < 0.5 ? -180 : 180);
  const flip = isNote(cents) ? "" : " rotateX(200deg)";
  img.animate(
    [
      { transform: at(from, `scale(.7) rotate(${turn - spin}deg)`), opacity: 0, easing: "cubic-bezier(.2,.7,.4,1)" },
      { opacity: 1, offset: 0.1 },
      { transform: at(top, `scale(${1.25 * big}) rotate(${turn - spin / 3}deg)${flip}`), offset: 0.5, easing: "cubic-bezier(.6,0,.9,.6)" },
      { transform: at(to, `scale(1) rotate(${turn}deg)`), opacity: 1 },
    ],
    { duration: FLIGHT, delay, fill: "both" },
  );
  // Un timer, non onfinish: deve scattare anche se la pagina è in secondo piano.
  setTimeout(() => { img.remove(); done?.(); }, delay + FLIGHT);
}

function sparks(root: HTMLElement, at: Point, n: number, reach: number) {
  for (let i = 0; i < n; i++) {
    const s = document.createElement("i");
    s.className = "spark";
    root.append(s);
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.4, d = reach * (0.5 + Math.random() * 0.6), size = 0.5 + Math.random();
    s.animate(
      [
        { transform: `translate(${at.x}px, ${at.y}px) scale(${size})`, opacity: 1, easing: "cubic-bezier(.1,.8,.4,1)" },
        { transform: `translate(${at.x + Math.cos(a) * d}px, ${at.y + Math.sin(a) * d * 0.75}px) scale(${size})`, opacity: 1, offset: 0.55, easing: "ease-in" },
        { transform: `translate(${at.x + Math.cos(a) * d * 1.1}px, ${at.y + Math.sin(a) * d * 0.75 + 60}px) scale(0)`, opacity: 0 },
      ],
      { duration: 900 + Math.random() * 300, fill: "both" },
    );
  }
}

function ring(root: HTMLElement, at: Point, delay = 0) {
  const r = document.createElement("i");
  r.className = "ring";
  root.append(r);
  r.animate(
    [{ transform: `translate(${at.x}px, ${at.y}px) scale(.3)`, opacity: 0.9 }, { transform: `translate(${at.x}px, ${at.y}px) scale(2.6)`, opacity: 0 }],
    { duration: 750, delay, easing: "cubic-bezier(.1,.7,.3,1)", fill: "both" },
  );
}

function rain(root: HTMLElement) {
  const kinds = [200, 100, 50, 20, 200, 100, 1000, 5000];
  for (let i = 0; i < 34; i++) {
    const img = sprite(kinds[i % kinds.length], 0.6 + Math.random() * 0.4);
    root.append(img);
    const x = Math.random() * innerWidth - img.width / 2, turn = Math.random() * 720 - 360;
    img.animate(
      [{ transform: `translate(${x}px, -120px) rotate(0deg)` }, { transform: `translate(${x + Math.random() * 80 - 40}px, ${innerHeight + 120}px) rotate(${turn}deg)` }],
      { duration: 1300 + Math.random() * 900, delay: Math.random() * 900, easing: "cubic-bezier(.4,0,.8,.7)", fill: "both" },
    );
  }
}

function shout(root: HTMLElement, title: string, detail: string, loud: boolean) {
  const el = document.createElement("div");
  el.className = loud ? "shout loud" : "shout";
  const b = document.createElement("b");
  b.textContent = title;
  const s = document.createElement("span");
  s.textContent = detail;
  el.append(b, s);
  // Sotto al piatto, così i soldi restano in vista.
  const felt = document.querySelector(".felt")?.getBoundingClientRect(), list = document.querySelector(".players")?.getBoundingClientRect();
  if (felt && list) Object.assign(el.style, { left: `${felt.left + felt.width / 2}px`, top: `${Math.min(list.top + 34, felt.bottom - 40)}px` });
  root.append(el);
}

/** Quanto è speciale una puntata rispetto a quello che c'era: 0 normale, 1 rilancio, 2 puntata forte, 3 tutto. */
function weight(amount: number, before: PublicPlayer, after: PublicPlayer, was: PublicTable): 0 | 1 | 2 | 3 {
  if (after.balance === 0) return 3;
  const others = was.players.filter((p) => p.id !== before.id);
  const highest = Math.max(0, ...others.map(staked));
  const biggest = Math.max(0, ...was.players.flatMap((p) => [...p.bets, ...p.fed]));
  if ((biggest > 0 && amount >= biggest * 3) || (amount >= 500 && amount >= before.balance * 0.4)) return 2;
  return highest > 0 && staked(after) > highest ? 1 : 0;
}

/** Il piatto in mezzo al tavolo, con dentro i soldi veri della mano. */
export function Plate({ state, me }: { state: PublicTable; me: string }) {
  const dish = useRef<HTMLDivElement>(null);
  const last = useRef(state);
  const flown = useRef(0);
  const [pile, setPile] = useState<Piece[]>(() => heap(onTable(state)));

  useLayoutEffect(() => {
    const was = last.current;
    if (was === state) return;
    last.current = state;
    const target = onTable(state);
    const type = state.log[0]?.type;
    const moved = type === "wallet" || type === "leave" ? [] : state.players.flatMap((p) => {
      const before = was.players.find((x) => x.id === p.id);
      return before && before.balance !== p.balance ? [{ p, before, d: before.balance - p.balance }] : [];
    });
    const paying = moved.filter((m) => m.d > 0), taking = moved.filter((m) => m.d < 0);
    if (!moved.length && target === onTable(was)) return;

    let next = [...pile, ...paying.flatMap((m) => heap(m.d, m.p.id))];
    // Via i pezzi di troppo, poi il resto giusto: il mucchio vale sempre quanto è sul tavolo.
    while (next.length && (sum(next.map((x) => x.cents)) > target || next.length > MAX_SHOWN)) next = next.slice(taking.length ? 0 : 1, taking.length ? -1 : undefined);
    if (next.length < MAX_SHOWN - 6) next = [...heap(target - sum(next.map((x) => x.cents))).slice(0, 8), ...next];
    setPile(next);
    if (calm() || document.hidden || !dish.current) return;

    const root = layer();
    const centre = middle(dish.current);
    const scale = pieceScale(dish.current);
    for (const m of taking) {
      const to = seat(m.p.id, me, true);
      if (!to) continue;
      const cash = pieces(-m.d, 12);
      cash.forEach((v, i) => fly(root, v, scale, { x: centre.x + Math.random() * 60 - 30, y: centre.y + Math.random() * 24 - 12 }, to, 0, i * 45, 1));
      if (m.p.id === me && type !== "unbet") setTimeout(() => sparks(root, to, 22, 110), FLIGHT);
    }
    const bold = ["bet", "ask", "feed"].includes(type) && paying.length === 1 ? paying[0] : null;
    const level = bold ? weight(bold.d, bold.before, bold.p, was) : 0;
    if (bold && level) {
      const who = bold.p.id === me ? "Tu" : bold.p.name, amount = euro(bold.d);
      setTimeout(() => {
        ring(root, centre);
        if (level === 1) return shout(root, bold.p.id === me ? "Rilanci!" : `${who} rilancia!`, amount, false);
        ring(root, centre, 140);
        sparks(root, centre, level === 3 ? 44 : 26, level === 3 ? 210 : 140);
        dish.current?.closest(".table")?.animate(
          [0, -7, 6, -4, 3, 0].map((x) => ({ transform: `translate(${x}px, ${Math.abs(x) / 2}px)` })), { duration: 380 },
        );
        if (level === 3) rain(root);
        shout(root, level === 3 ? (bold.p.id === me ? "Punti tutto!" : `${who} punta tutto!`) : bold.p.id === me ? "Punti forte!" : `${who} punta forte!`, amount, true);
      }, FLIGHT);
    }
    setTimeout(() => root.remove(), 4200);
  }, [state]);

  // I pezzi nuovi partono da chi li ha messi e compaiono nel piatto quando arrivano.
  useLayoutEffect(() => {
    const fresh = pile.filter((x) => x.from && x.id > flown.current);
    flown.current = Math.max(flown.current, ...pile.map((x) => x.id));
    const el = dish.current;
    if (!fresh.length || !el || calm() || document.hidden) return;
    const root = layer();
    const scale = pieceScale(el);
    const loud = fresh.reduce((n, x) => n + x.cents, 0) >= 2000 ? 1.25 : 1;
    fresh.forEach((x) => {
      const target = el.querySelector<HTMLElement>(`[data-piece="${x.id}"]`);
      const from = seat(x.from!, me);
      if (!target || !from) return;
      target.style.visibility = "hidden";
      fly(root, x.cents, scale, from, middle(target), x.turn, x.order * 55, loud, () => {
        target.style.visibility = "";
        if (x.order === 0) el.animate([{ transform: "none" }, { transform: "translateY(3px) scale(1.025, .97)" }, { transform: "none" }], { duration: 200 });
      });
    });
    setTimeout(() => root.remove(), FLIGHT + 1000);
  }, [pile]);

  return (
    <div className="dish" ref={dish} aria-hidden="true">
      <Dish />
      {pile.map((x) => {
        const [w, h] = sizeOf(x.cents);
        return (
          <img
            key={x.id} data-piece={x.id} src={picture(x.cents)} alt="" draggable={false}
            style={{ left: `${50 + x.x * 29}%`, top: `${46 + x.y * 25}%`, width: `calc(${w}px * var(--piece))`, height: `calc(${h}px * var(--piece))`, rotate: `${x.turn}deg` }}
          />
        );
      })}
    </div>
  );
}

const pieceScale = (el: Element) => parseFloat(getComputedStyle(el).getPropertyValue("--piece")) || 0.5;

/** Piatto di ceramica, con il bordo dipinto come quelli di Grottaglie. */
function Dish() {
  const dabs = Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * Math.PI * 2;
    return { x: 200 + Math.cos(a) * 172, y: 100 + Math.sin(a) * 80, turn: (Math.atan2(Math.sin(a) * 80, Math.cos(a) * 172) * 180) / Math.PI, i };
  });
  return (
    <svg viewBox="0 0 400 212">
      <defs>
        <linearGradient id="dish-rim" x1="0" y1="0" x2=".4" y2="1"><stop offset="0" stopColor="#fffdf6" /><stop offset=".6" stopColor="#efe6d2" /><stop offset="1" stopColor="#cbbd9f" /></linearGradient>
        <radialGradient id="dish-well" cx=".5" cy=".62" r=".6"><stop offset="0" stopColor="#fffaf0" /><stop offset=".72" stopColor="#f2e9d6" /><stop offset="1" stopColor="#c6b896" /></radialGradient>
        <radialGradient id="dish-shade"><stop offset=".6" stopColor="#000" stopOpacity=".45" /><stop offset="1" stopColor="#000" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="200" cy="120" rx="200" ry="92" fill="url(#dish-shade)" />
      <ellipse cx="200" cy="106" rx="194" ry="95" fill="#a8997a" />
      <ellipse cx="200" cy="100" rx="194" ry="95" fill="url(#dish-rim)" />
      <ellipse cx="200" cy="100" rx="187" ry="90" fill="none" stroke="#2a5fa5" strokeWidth="4" />
      {dabs.map((d) => (
        <g key={d.i} transform={`translate(${d.x} ${d.y}) rotate(${d.turn})`}>
          {d.i % 2 ? <ellipse rx="8" ry="4" fill="#3f8f63" /> : <><circle r="6.5" fill="#2a5fa5" /><circle r="2.4" fill="#f5b82e" /></>}
        </g>
      ))}
      <ellipse cx="200" cy="101" rx="150" ry="68" fill="none" stroke="#2a5fa5" strokeWidth="2.5" />
      <ellipse cx="200" cy="102" rx="143" ry="63" fill="url(#dish-well)" />
      <g fill="#2a5fa5" opacity=".5">{[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <ellipse key={a} cx="200" cy="84" rx="5" ry="13" transform={`translate(0 52) scale(1 .5) rotate(${a} 200 100)`} />)}</g>
      <path d="M52 62Q110 14 214 12" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".7" />
    </svg>
  );
}
