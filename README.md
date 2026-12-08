# Crypto Probability Analyzer

A live crypto analysis tool: type any coin and get a bullish % vs bearish %
probability, a price-level ladder with the estimated chance of reaching each
level, a market scan, and a level watch for support/resistance breaks.

**Analysis only. Demo trading only. Not financial advice.** Probabilities are
indicator-based estimates, never a guarantee of where price will go.

## Live web version (free, no install)

**https://qunbarali.github.io/crypto-probability-analyzer/**

The `docs/` folder is a static GitHub Pages version that runs entirely in
your browser: it fetches live public market data directly (Gate.io USDT
perpetuals + funding, Binance spot via its public data API, both with CORS
enabled) and does all analysis client-side. No server, no sign-up, no API
key. It has the same Analyzer, Level Watch, Market Scan, Revival / Gainers, Deep Direction and All Coins tabs;
watchlist and breakout alerts are saved in your browser (localStorage).
Browser notifications (see below) work while the page/app is open or
installed and running; like the Node version, it sends no email notifications
and cannot alert when fully closed (no push server).

## Features

- **Analyzer** — opens on BTC. Bullish/bearish split bar, price-level
  probability ladder (up levels and down levels, each with % chance), both
  volume types (USDT volume = money traded, and coin volume = number of coins
  traded), funding rate, and a signal-by-signal breakdown.
- **16 signals** — EMA trend, RSI, MACD, momentum, volume trend, Bollinger
  Bands, funding rate, ADX (+DI/−DI), Stochastic, VWAP position, OBV money
  flow, Ichimoku Tenkan/Kijun, RSI divergence, candlestick patterns,
  support/resistance proximity, and multi-timeframe agreement across
  15m / 1h / 4h / 1d.
- **Deep Direction — mathematical + astrological calculations** — type a
  token/coin name or symbol (e.g. `BTC`, `bitcoin`, `FIGHT`; name search and
  suggestions included) for a full direction read:
  - *Evidence-based probability* from the 16 technical signals plus capped
    adjustments for relative strength vs BTC, 30-day log-price trend
    regression (slope, R², trend-line projection), volume-profile point of
    control, and whale-size volume proxy; Fibonacci retracement/extension
    from the 90-day swing, classic pivot points, ATR/realized volatility,
    multi-timeframe agreement, probability ladder and an invalidation level.
  - *Market/fundamentals* from free public data: CoinGecko market cap, rank,
    FDV, circulating/total/max supply and ATH (CORS-enabled, no key; symbol
    match chosen by highest market cap, unavailable values are said so, never
    invented), Gate.io open-interest proxy, both USDT and coin volume,
    funding, performance vs BTC. Market news is provided as labelled search
    links only — no reliable free CORS news API without a key was verified
    (CryptoCompare returned 401), so no headlines are fabricated.
  - *Original astrological calculations, computed mathematically in code*
    (`lib/astro.js`, no API key): Sun/Moon ecliptic longitudes (low-precision
    Meeus-style formulas), moon phase/illumination, Mercury–Neptune
    longitudes from JPL Keplerian elements (heliocentric → geocentric),
    zodiac signs/elements, major aspects with orbs, Mercury retrograde from
    apparent motion, and upcoming moon phases, sign ingresses, Mercury
    retrograde start/end and exact aspects over the next 30–90 days. The
    coin's **launch date is used as its birth date**: CoinGecko
    `genesis_date` first (e.g. BTC 2009-01-03), then CoinGecko listing
    timestamp, then the first fetched exchange candle — each labelled with
    its source, and the last is an approximate proxy, not a verified launch.
    Natal Sun/Moon/planet longitudes and signs, natal aspects, moon phase at
    launch, current transits aspecting natal positions, planetary
    cycles/returns since launch (Jupiter ~11.86y, Saturn ~29.45y, etc.),
    next solar return, and upcoming transit-aspect dates are all computed.
    Exact launch time/location are usually unknown, so **Ascendant and
    houses are unavailable and are not invented**; date-only launches also
    make the natal Moon approximate (Moon moves ~13°/day). Positions are
    approximate (arcminutes to a fraction of a degree; event dates within
    about a day), tropical zodiac.
  - **Honesty:** astrology has no scientific evidence for predicting
    markets. The astrological lean is experimental/entertainment, shown
    **separately** from the evidence-based probability, and capped at **10%**
    of the combined view (90% evidence + 10% astro, formula stated in the
    UI). It does not guarantee success. Copy/share result summary included.
- **All Coins** — Binance spot USDT pairs plus USDT perpetuals (see data
  sources below), live price, 24h change, both volume types, PERP/SPOT
  badges, sorted by volume, with search. Tap a coin to analyze it.
- **Market Scan** — Buying candidates and Selling pressure / overbought
  lists from a live 4h scan of the most-traded coins and biggest movers,
  each with indicator, volume and funding reasons.
- **Level Watch** — coins that just broke a strong support/resistance level,
  are retesting a broken level, or are near a strong level, for both support
  and resistance. A strong level is tested at least twice; a break is a
  closed 4h candle at least 0.25 ATR beyond the level; volume is flagged
  confirmed at ≥1.5× the 20-candle average, or low/unconfirmed below that.
  Near means within 0.8 ATR.
- **Early Activity — dead coins waking up (automatic, every 10 minutes)** —
  dead or quiet listed coins are checked automatically every 10 minutes
  while the app/page is open (first check on page load) for FIRST activity,
  before they reach the top gainers page: latest still-forming/just-closed
  15m candle volume vs the coin's own quiet 15m average (median of ~20h of
  prior candles), volume acceleration across consecutive 15m candles, and
  whale-size single-candle notional. Each coin shows stage (Early = 24h move
  under +10%, Waking = +10–15%, Gainer (late) = +15% or top-15 gainer),
  15m spike multiple, quiet baseline, both USDT and coin volume, move so
  far, a 0–100 early score and reasons. "Whale-size" is a volume proxy only
  — public ticker/candle APIs do not identify wallets, so it is not verified
  whale-wallet tracking. When a coin newly enters the Early activity list,
  a browser notification is sent (see below).
- **Dead Coin Revival / Top Gainers** — scans Binance/Gate.io listed coins
  for dead or quiet coins (low prior ~30-day average daily volume, flat prior
  price) that suddenly get volume and price hype: 24h gain and gainer rank,
  volume multiple vs the prior ~30-day daily average, both USDT and coin
  volume, distance to the recent high, and a 0–100 revival score with
  reasons. A separate Top Gainers list shows the current 24h gainers.
  "Recent high" is the highest daily candle in the fetched history (up to
  200 days) — public candle APIs do not provide a verified all-time high, so
  it is honestly not labelled ATH.
- **Browser notifications** — press **Enable browser alerts** in the
  Revival / Gainers tab and allow notifications **once** — the permission is
  remembered by the browser, you are not asked again on later visits, and
  regular notifications resume automatically. Enabling immediately sends a
  confirmation test notification, and a **Send test notification** button
  stays available whenever permission is granted so you can verify alerts
  reach your notification bar. Notifications are shown through the service
  worker (`registration.showNotification`) — required on Android Chrome,
  where `new Notification()` from the page throws and silently shows
  nothing. While the app/page is open or installed and running, detection
  runs automatically every 10 minutes (first check on page load, and again
  when you return to the tab after 10+ minutes) and notifies when a **new**
  coin enters the Early activity list, the Dead coin revival list, or the
  Top gainers top 10 (max 3 per check, 2-hour per-coin cooldown unless its
  score jumps; a coin that leaves a list and later re-enters can notify
  again). The first-ever load only seeds the seen-lists so you are not
  spammed; new coins since your last visit notify on the first check.
  Periodic background sync is registered where Chrome supports it, but
  Chrome may limit how often it runs. Honest limit: there is no push
  server, so alerts cannot be sent when the app/page is fully closed.
  **Troubleshooting — no notification in the bar?** 1) Open the Revival /
  Gainers tab and press **Send test notification**. 2) If nothing appears,
  in Chrome tap the lock/site icon in the address bar (or ⋮ menu →
  Settings → Site settings → Notifications) and set this site to
  **Allow**. 3) Check Android Settings → Apps → Chrome → Notifications is
  on and not silenced, and Do Not Disturb is off. 4) Reload the page once
  after updating so the new service worker (cache `crypto-analyzer-v4`)
  takes over, then test again. The status line under the buttons reports
  the last check and any notification error instead of failing silently.
- **Installable app (PWA)** — both versions are Chrome-installable
  (manifest + service worker + icons). In Chrome, open the site, then use the
  install icon in the address bar, or menu → **Install app** / **Add to Home
  screen** on Android. The installed app opens standalone, caches the app
  shell for offline opening, and still fetches live market data fresh.
- **Breakout alerts + watchlist** — add coins to your watchlist; new
  confirmed breaks found by Level Watch are saved to an alerts feed in your
  browser (localStorage). This standalone version does not send email
  notifications and does not scan in the background while closed.

## Run it

Requires Node.js 18 or newer. No dependencies, no build step, no API keys.

```bash
git clone https://github.com/qunbarali/crypto-probability-analyzer.git
cd crypto-probability-analyzer
npm start
# open http://localhost:3000
```

Set `PORT` to use a different port: `PORT=8080 npm start`.

## API

- `GET /api/coins` — all listed coins with live price/volume
- `GET /api/analyze?symbol=BTC&tf=4h` — full probability analysis
  (`tf` is one of `15m`, `1h`, `4h`, `1d`)
- `GET /api/scan` — buying candidates / selling pressure lists
- `GET /api/levels?watch=BTC,FIGHT` — Level Watch groups: `justBroke`, `retesting`, `nearLevel` (watchlist coins included in the scan pool)
- `GET /api/deep?symbol=BTC` — Deep Direction: evidence-based probability, math (Fibonacci, pivots, regression, volatility, volume profile), fundamentals, launch-date astrological calculations (natal/transits/cycles/upcoming dates, astro lean separate, max 10% of combined)
- `GET /api/revival` — Early Activity list (dead coins waking up, 15m spike/whale-size volume, early score) + Dead Coin Revival list + Top Gainers

## Data sources and honest limits

- **Perpetuals come from Gate.io's public USDT perpetual API**, which mirrors
  the Binance perpetual universe. Binance's own futures API is geo-blocked in
  some regions (it returns HTTP 451), so Gate.io is used and labelled as
  such in the UI. Prices can differ slightly from Binance.
- **Spot** comes from Binance's public data API (data-api.binance.vision)
  when reachable, with Gate.io spot
  as an automatic fallback; the All Coins note says which source was used.
- **Non-crypto filter:** perp listings can include stock, index and
  commodity contracts (NVDA, TSLA, SPY, OPENAI, WDC, …). These are removed
  with a denylist, so a few can still slip through — check a symbol is a real
  crypto token before using it.
- **Probabilities are estimates** from indicator scoring and ATR distance,
  not statistical forecasts and not a promise. Markets can move against any
  reading, especially thin, leveraged, low-cap coins.
- **Astrology is experimental/entertainment only.** Astronomical positions
  are computed approximately in code, but astrology has no scientific
  evidence for predicting markets and does not guarantee success. The astro
  lean is kept separate from the evidence-based probability and capped at
  10% of the combined view.
- **Fundamentals/launch dates** come from CoinGecko's free public API
  (CORS-enabled, no key, may be delayed or rate-limited). Genesis/listing
  dates are as reported there; where unavailable, the first fetched exchange
  candle is used and labelled an approximate proxy.
- No trading, no orders, no account connection. This tool only reads public
  market data.

## Project layout

```
server.js          Node http server + API (no dependencies)
lib/indicators.js  EMA, RSI, MACD, ADX, Stochastic, VWAP, OBV, Ichimoku, ATR, S/R levels
lib/analysis.js    Signal scoring, probability ladder, Level Watch classification
lib/revival.js     Early Activity + Dead Coin Revival / Top Gainers detection and scoring
lib/astro.js       Astronomical positions/aspects/cycles computed in code (experimental astro lean)
lib/deep.js        Deep Direction: math, fundamentals context, evidence vs astro probability
public/            Vanilla JS frontend + PWA (manifest, service worker, icons)
docs/              Static GitHub Pages version (browser-only, same features, PWA)
```

## License

MIT © Qunbar Ayyaz — see [LICENSE](LICENSE).
