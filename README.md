# Token Radar — the pre-token protocol board

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Teek666/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Teek666/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Every protocol DefiLlama tracks that records no token, ranked by what its launch would be worth — as a web dashboard with a detail view and a farm plan for each protocol.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

`main.ts` (Node 22+, standard library only) reads the sealed snapshot, scores every pre-token protocol with the model in `lib/model.ts`, writes the ranked board to `out/board.json`, the dashboard's data to `out/data.js`, copies `dashboard/` and `screenshots/` to `out/`, and writes `out/dossier.json` with `buildDossier` from `vendor/makefun-board.ts`.

## The model (radar-2)

```
implied value = TVL × category multiple × growth multiplier × maturity multiplier
```

- **Category multiple.** The median market-cap-to-TVL ratio of the live-token protocols in the same category (at least 3 of them); otherwise the global median across all live-token protocols. Clamped to 0.05–1.00. The snapshot's own live tokens set each category's share — a DEX token and a lending token do not trade at the same share of TVL. Protocols whose recorded market cap is 0 are not counted as live multiples.
- **Growth multiplier.** 1 + (7-day TVL change, clamped to −60%…+120%) × 0.5.
- **Maturity multiplier.** 0.6 + (days listed, capped at 1,095) ÷ 1,095 × 0.4; 365 days when the listing date is unknown.

The same function scores every row; no protocol name is ever special-cased. The board covers the whole 40-protocol watchlist plus 160 pre-token protocols below the $50M floor — 200 rows. Live-token protocols are kept apart as the comparables the multiples come from, never mixed into the ranked board.

“Pre-token” means the protocol's DefiLlama record carries no market cap, no CoinGecko id and no symbol. That is the record, not proof — the dashboard's methodology section flags the cases live cross-checks (10 Dec 2026) found: USDD's token already trades, Bittensor dTAO rides on TAO, and Doppler Finance (XDP) and infiniFi (INFI) launched after the snapshot.

## Data

DefiLlama snapshot, `api.llama.fi/protocols`, fetched 14 Nov 2026 (as of 2026-11-14). 758 protocols, watchlist floor $50,000,000 TVL.

## Layout

- `main.ts` — entrypoint: snapshot in, board + dashboard + dossier out
- `lib/model.ts` — the model, the board builder, the farm plans
- `vendor/makefun-board.ts` — make.fun's dossier library, byte for byte from the kit
- `dashboard/` — the static page (no network): `index.html`, `app.css`, `app.js`
- `screenshots/` — the board, a protocol's detail view, a filtered view

---

<sub>Entered on [make.fun](https://make.fun/?ref=teek&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)</sub>
