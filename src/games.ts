// I modelli di gioco. Ognuno usa una di sette meccaniche per muovere i soldi:
//  pot     si punta tutti insieme, chi vince prende tutto
//  bank    ognuno punta contro il mazziere, che incassa o paga
//  plate   un piatto comune: si chiede carta per un importo, lo si vince o lo si aggiunge
//  prizes  si raccolgono le quote e si vincono premi in percentuale
//  common  un piatto comune in cui si mette, da cui si prende, e che alla fine va a uno solo
//  race    si punta su un cavallo, il giudice segna l'arrivo
//  bestia  tre prese da un terzo di piatto, chi non prende rimette il piatto

export type Engine = "pot" | "bank" | "plate" | "prizes" | "bestia" | "common" | "race";
export type Prize = { key: string; label: string; /** 0 = tutto quello che resta */ pct: number };

export type Game = {
  id: string;
  name: string;
  tagline: string;
  engine: Engine;
  how: string;
  stakeLabel: string;
  stakeChip: string;
  /** Come si chiama chi tiene il banco o dà le carte. */
  dealer?: string;
  bet?: string;
  call?: string;
  lose?: string;
  /** Si può dire "sto". */
  stand?: boolean;
  /** Vincite possibili contro il mazziere, in percentuale della puntata. */
  payouts?: { pct: number; label: string }[];
  prizes?: Prize[];
  /** Etichette dei giochi a piatto comune. */
  feed?: string;
  take?: string;
  give?: string;
  win?: string;
  puglia?: boolean;
};

const EVEN = { pct: 100, label: "Vincita normale" };

export const GAMES: Game[] = [
  {
    id: "sette-e-mezzo", name: "Sette e mezzo", tagline: "Carta da… contro il mazziere", engine: "bank", dealer: "Mazziere", puglia: true,
    how: "Ognuno chiede carta dicendo quanto punta. Se vinci ti paga il mazziere, se sballi o perdi incassa lui. Il sette e mezzo reale paga doppio.",
    stakeLabel: "Puntata abituale", stakeChip: "Solita", bet: "Carta", stand: true,
    payouts: [EVEN, { pct: 200, label: "Sette e mezzo reale (doppio)" }],
  },
  {
    id: "piattino", name: "Piattino", tagline: "Carta da… contro il piatto", engine: "plate", dealer: "Mazziere", puglia: true,
    how: "Tutti mettono la quota nel piatto e ricevono una carta coperta. A turno dici per quanto giochi, poi scopri: da 1 a 4 paghi al piatto, da 6 a 9 prendi dal piatto. Con l'asso paghi doppio, con il re vinci doppio. Chi dice “piattino” gioca tutto. Se da voi le carte valgono diversamente, segnate solo com'è andata.",
    stakeLabel: "Quota a testa", stakeChip: "Quota", bet: "Carta",
  },
  {
    id: "cucu", name: "Cucù, o Morto", tagline: "L'asso che cammina: chi perde paga una vita", engine: "common", dealer: "Mazziere", puglia: true,
    how: "Si passa la carta al vicino, che può rifiutare solo con il re. Chi resta con la più bassa perde una vita e la paga al piatto. Finite le vite (di solito due) sei fuori: l'ultimo rimasto prende tutto.",
    stakeLabel: "Quanto vale una vita", stakeChip: "Vita", feed: "Perdo una vita", win: "Sono l'ultimo: prendo il piatto",
  },
  {
    id: "saltacavallo", name: "Saltacavallo", tagline: "Vite che girano fra piatto e vicini", engine: "common", dealer: "Mazziere", puglia: true,
    how: "Come il Morto, ma contano anche le carte scoperte: con l'asso paghi una vita al piatto, con il re ne prendi una, con il fante e il cavallo ne dai una a un altro giocatore. L'ultimo rimasto prende il piatto.",
    stakeLabel: "Quanto vale una vita", stakeChip: "Vita", feed: "Perdo una vita", take: "Re: ne prendo una", give: "Do una vita a…",
    win: "Sono l'ultimo: prendo il piatto",
  },
  {
    id: "stoppa", name: "Stoppa", tagline: "Beccata, punto piccolo e punto grosso", engine: "common", dealer: "Mazziere", puglia: true,
    how: "Ognuno mette la beccata nel piatto, poi si punta e si rilancia. Chi vince il punto piccolo, o il mazziere se passano tutti, prende la cifra concordata. Chi vince il punto grosso prende tutto il resto. Per la stoppata finale ognuno paga direttamente chi ha chiuso.",
    stakeLabel: "Beccata", stakeChip: "Beccata", feed: "Metti", take: "Punto piccolo", give: "Pago la stoppata", win: "Punto grosso: prendo il piatto",
  },
  {
    id: "cavalli", name: "Cavalli da Monticchio", tagline: "Si punta sul cavallo, il giudice segna l'arrivo", engine: "race", dealer: "Giudice",
    how: "La corsa la fate voi sul tavolo. Ognuno punta sul cavallo che vuole, anche su più di uno, e più persone possono scegliere lo stesso. Il giudice chiude le puntate alla partenza e poi segna l'arrivo. Chi ha puntato su un cavallo piazzato riprende la puntata e si divide con gli altri che l'hanno scelto i soldi di chi ha perso.",
    stakeLabel: "Puntata abituale", stakeChip: "Solita", bet: "Punta",
  },
  {
    id: "poker", name: "Poker", tagline: "Texas, all'italiana, teresina", engine: "pot", dealer: "Mazziere",
    how: "Si mette l'invito, poi si punta, si vede o si passa per tutti i giri che servono. Chi vince prende il piatto.",
    stakeLabel: "Invito", stakeChip: "Invito", bet: "Punta", call: "Vedo", lose: "Passo",
  },
  {
    id: "bestia", name: "Bestia", tagline: "Tre prese, e chi resta a secco paga", engine: "bestia", dealer: "Mazziere",
    how: "Tutti mettono la quota. Ogni presa vale un terzo del piatto. Chi ha giocato senza fare prese va in bestia e rimette una cifra pari a tutto il piatto.",
    stakeLabel: "Quota a testa", stakeChip: "Quota",
  },
  {
    id: "tombola", name: "Tombola", tagline: "Cartelle e premi, dall'ambo in su", engine: "prizes", dealer: "Cartellone",
    how: "Ognuno compra le sue cartelle. I premi si calcolano da soli su quanto raccolto: ambo 10%, terno 15%, quaterna 20%, cinquina 25%, tombola tutto il resto.",
    stakeLabel: "Prezzo di una cartella", stakeChip: "+1 cartella",
    prizes: [
      { key: "ambo", label: "Ambo", pct: 10 }, { key: "terno", label: "Terno", pct: 15 },
      { key: "quaterna", label: "Quaterna", pct: 20 }, { key: "cinquina", label: "Cinquina", pct: 25 },
      { key: "tombola", label: "Tombola", pct: 0 },
    ],
  },
  {
    id: "mercante", name: "Mercante in fiera", tagline: "Si comprano le carte, tre premi", engine: "prizes", dealer: "Mercante",
    how: "Le carte comprate vanno nel piatto. Alla fine il primo premio è il 50% di quanto raccolto, il secondo il 30%, il terzo tutto il resto.",
    stakeLabel: "Prezzo di una carta", stakeChip: "+1 carta",
    prizes: [
      { key: "terzo", label: "Terzo premio", pct: 20 }, { key: "secondo", label: "Secondo premio", pct: 30 },
      { key: "primo", label: "Primo premio", pct: 50 },
    ],
  },
  {
    id: "blackjack", name: "Blackjack", tagline: "21 contro il banco", engine: "bank", dealer: "Banco",
    how: "Si punta contro il banco. Vincita alla pari, il blackjack paga 3 a 2, in caso di pareggio riprendi la puntata. Per raddoppiare basta puntare di nuovo.",
    stakeLabel: "Puntata abituale", stakeChip: "Solita", bet: "Punta", stand: true,
    payouts: [EVEN, { pct: 150, label: "Blackjack (3 a 2)" }],
  },
  {
    id: "baccara", name: "Baccarà", tagline: "Vicino al 9 contro il banco", engine: "bank", dealer: "Banco",
    how: "Si punta contro il banco. Chi si avvicina di più al 9 vince alla pari, in caso di pareggio riprendi la puntata.",
    stakeLabel: "Puntata abituale", stakeChip: "Solita", bet: "Punta", payouts: [EVEN],
  },
  {
    id: "zecchinetta", name: "Zecchinetta", tagline: "Si punta sulla carta, contro il banco", engine: "bank", dealer: "Banco",
    how: "Punti sulla tua carta contro il banco. Se esce prima quella del banco vinci alla pari, se esce prima la tua incassa il banco.",
    stakeLabel: "Puntata abituale", stakeChip: "Solita", bet: "Punta", payouts: [EVEN],
  },
  {
    id: "trentuno", name: "Trentuno", tagline: "Il punto più alto prende il piatto", engine: "pot", dealer: "Mazziere",
    how: "Tutti mettono la quota. Chi vince prende il piatto.",
    stakeLabel: "Quota a testa", stakeChip: "Quota", bet: "Metti", call: "Pareggia", lose: "Ho perso",
  },
  {
    id: "carte", name: "Scopa, briscola, tressette", tagline: "La posta va a chi vince la partita", engine: "pot", dealer: "Mazziere",
    how: "Ognuno mette la posta. Chi vince la partita la prende. Se giocate in coppia, chi tocca “Ho vinto” può dividerla con il compagno.",
    stakeLabel: "Posta a testa", stakeChip: "Posta", bet: "Metti", call: "Pareggia", lose: "Ho perso",
  },
  {
    id: "libero", name: "Gioco libero", tagline: "Qualsiasi altro gioco", engine: "pot",
    how: "Si punta quanto si vuole e quante volte si vuole. Chi vince prende tutto quello che è sul tavolo.",
    stakeLabel: "Puntata abituale", stakeChip: "Solita", bet: "Punta", call: "Pareggia", lose: "Ho perso",
  },
];

export const gameById = (id: string | null | undefined): Game =>
  GAMES.find((g) => g.id === id) ?? GAMES[GAMES.length - 1];

export function prizeAmount(prize: Prize, plate: number, base: number, isLast: boolean): number {
  return isLast || prize.pct === 0 ? plate : Math.min(plate, Math.floor((base * prize.pct) / 100));
}

export const MIN_HORSES = 2;
export const MAX_HORSES = 20;

/** Quanto va a ogni posto, in percentuale, secondo quanti posti pagano. */
export const PLACES: Record<number, number[]> = { 1: [100], 2: [70, 30], 3: [60, 30, 10] };

/** Corsa: quanti cavalli, quanti posti pagano, come si divide fra chi ha scelto lo stesso cavallo. */
export type Race = { horses: number; places: number; split: "equal" | "stake"; closed: boolean };
export const DEFAULT_RACE: Race = { horses: 6, places: 3, split: "equal", closed: false };
