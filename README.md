# Spiccy

Il portafogli condiviso per giocare con gli amici, a qualsiasi gioco: si crea un tavolo, si entra con un codice (o QR), si punta, e chi vince prende tutto. Niente account.

- `src/server/rules.ts`: le regole, funzioni pure. Importi in centesimi interi.
- `src/games.ts`: i modelli di gioco. Per aggiungerne uno basta una voce nuova, se usa una meccanica esistente.
- `src/hands.tsx`: i pulsanti di ogni meccanica.
- `src/server/rooms.ts`: un Durable Object Cloudflare per tavolo, più le API. Un tavolo fermo da 30 giorni si cancella.
- `src/useTable.ts`: collegamento in tempo reale, con riconnessione e reinvii senza doppioni.
- `src/server/admin.ts`, `src/Admin.tsx`: la pagina `/admin` con l'utilizzo del sito.
- `src/App.tsx`, `src/TableScreen.tsx`: l'interfaccia.

## Comandi

```
npm install
npm run dev       # http://localhost:8787
npm test          # regole
npm run deploy    # pubblica sul proprio account Cloudflare
```

`test/e2e.cjs` gioca una partita completa con tre telefoni (serve Playwright): `BASE=http://localhost:8787 node test/e2e.cjs`. `test/games.cjs` prova ogni meccanica.

## Pubblicazione attuale

Il sito online è ospitato su Higgsfield (Cloudflare). Lì `src/` è copiata in `app/src/monetee/` di un progetto separato: un push qui **non** aggiorna da solo il sito.
