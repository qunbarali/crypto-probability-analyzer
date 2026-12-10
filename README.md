# Crypto Probability Analyzer

A live crypto analysis tool: type any coin, token or Stock/TradeFi instrument and get a bullish % vs bearish %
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
key. It has the same Analyzer, Level Watch, Market Scan, Revival / Gainers, Deep Direction, Liquidation Calc and All Instruments tabs;
watchlist and breakout alerts are saved in your browser (localStorage).
Browser notifications (see below) work while the page/app is open or
installed and running; like the Node version, it sends no email notifications
and cannot alert when fully closed (no push server).

## Features

- **Analyzer** — opens on BTC. Bullish/bearish split bar, price-level
  probability ladder (up levels and down levels, each with % chance), both
  volume types (USDT volume = money traded, and coin volume = number of coins
  traded), funding rate with a **Funding fee impact** panel (rate per
  interval, annualized rate, who pays whom, crowding, and fee drag on a
  typical $100-margin 20x position), and a signal-by-signal breakdown with
  explained points.
- **Signals** — EMA trend, RSI, MACD, recent momentum (last 3 candles
  weighted most, so a pump still inside a 10-candle lookback cannot mask a
  current fall), **buying vs selling pressure** (see below, highest-weighted
  signal), Bollinger Bands, funding rate & fee drag (positive funding =
  longs pay shorts, negative = shorts pay longs; payment = position
  notional × rate each interval, annualized = rate × 24/interval × 365.
  Sign is context-dependent: extreme funding alone is not automatically
  bullish or bearish — very negative funding while price falls on
  distribution volume reads as short pressure / long exits, not an
  automatic squeeze; the squeeze read needs price holding/rising with
  buying pressure), ADX (+DI/−DI), Stochastic, VWAP
  position, OBV money flow, Ichimoku Tenkan/Kijun, RSI divergence,
  candlestick patterns, support/resistance proximity, market regime
  (BTC 24h move + breadth of top-50 coins), and directional
  multi-timeframe agreement across 15m / 1h / 4h / 1d (15m/1h weighted most).
- **Buying pressure vs selling pressure (volume)** — the tool checks whether
  volume is *providing buying pressure* (pushing price up / absorbing sells)
  or *selling pressure* (pushing price down / distributing into bids), and
  uses that to assume the possible next move. Per candle, estimated buy share
  = 60% close-location in the range (close near high = buyers won, near low =
  sellers won; wick rejection counts) + 40% body direction/size. Summed over
  the last 5 and 20 candles per timeframe (15m / 1h / 4h / 1d) it shows a
  Buying % vs Selling % gauge, buying vs selling USDT volume and estimated
  coin volume, buy/sell ratio, cumulative volume delta (CVD) direction,
  pressure shift vs the prior 15 candles, climax volume, and absorption
  (heavy volume, little price progress: buy absorption = sells absorbed and
  price holds; sell absorption = buys absorbed and price cannot rise).
  Scoring: buying dominating + price rising = accumulation confirmation;
  selling dominating + price falling = distribution; divergences adjust the
  vote (price up but selling pressure rising = weakening; price down but
  buying pressure rising = absorption / possible bounce). It is the
  highest-weighted signal (3.5, points shown in the factor table), feeds the
  short-term read, adds an explained 15m adjustment in Deep Direction, and
  caps bullish % at 60% (selling ≥65% while falling) or 52% (selling ≥75%)
  so a top gainer under distribution cannot read strongly bullish. Market
  Scan reasons lead with the pressure verdict and selling-pressure coins are
  excluded from Buying. Honesty: the candle split is an *estimate*, not real
  taker order flow. Where available it is blended 65/35 with real taker data
  — Gate.io `contract_stats` `lsr_taker` (taker long/short ratio, tested
  9 Dec 2026: HTTP 200, CORS `*`), converted to taker buying % and labelled.
  Binance spot klines carry taker-buy volume, but the tool's candles are
  Gate.io perpetuals (Binance futures API geo-blocked), so spot taker volume
  is not mixed into perp scoring.
- **Top-gainer exhaustion / reversal guardrail** — lagging trend signals stay
  bullish long after a parabolic top (reported live on EDEN, 9 Dec 2026:
  price fell ~0.14 → ~0.12 on rising volume while the tool read strongly
  bullish). The guardrail now checks drawdown from the recent/24h high after
  a large run (trigger: ≥8% below the high, ≥40–50% run/24h gain or RSI
  overbought, and price falling now), consecutive down candles / lower highs,
  and distribution volume (majority of recent volume on down candles). When
  triggered it subtracts a scaled penalty (drawdown, distribution,
  consecutive falls, below EMA7/VWAP, overbought RSI; scaled down if signals
  already read bearish, to avoid double-counting) and applies a hard bullish
  cap: 72% at −8% from the high, 62% at −15%, 55% at −25% (−5 more under
  distribution, −3 more on a ≥5% last-3-candle fall, floor 45%). The UI shows
  a red reversal-risk warning, the exact penalty/cap in a score breakdown,
  and **short-term (15m/1h) vs trend (4h/1d) bullish % separately**, so a
  coin can read "trend still up, short-term falling". Market Scan excludes
  guardrail-triggered coins from Buying candidates and lists them under
  Selling pressure with the warning as the first reason.
- **Deep Direction — mathematical + astrological calculations** — type a
  token/coin name or symbol (e.g. `BTC`, `bitcoin`, `FIGHT`; name search and
  suggestions included) for a full direction read:
  - *Evidence-based probability* from the technical signals (including the
    exhaustion guardrail, checked on both 4h and 15m candles) plus capped,
    explained point adjustments — every factor shows how many points it moved
    the probability: relative strength vs BTC (halved after a top, where past
    strength is exhaustion), 30-day log-price trend regression (slope, R²,
    trend-line projection), volume-profile point of control (far above it =
    overextension), whale-size volume proxy (heavy volume while falling =
    distribution), market-wide dynamics (BTC/breadth regime, CoinGecko total
    market-cap 24h change, BTC dominance, trending attention), and coin
    dynamics (ATR volatility regime, 24h liquidity, funding crowding,
    distance from ATH, open-interest proxy vs spot volume). Unlock/event
    schedules are unavailable from free public data tested and are stated as
    such, never invented. Fibonacci retracement/extension
    from the 90-day swing, classic pivot points, ATR/realized volatility,
    multi-timeframe agreement, probability ladder and an invalidation level.
  - *Market/fundamentals* from free public data: CoinGecko market cap, rank,
    FDV, circulating/total/max supply and ATH (CORS-enabled, no key; symbol
    match chosen by highest market cap, unavailable values are said so, never
    invented), Gate.io open-interest proxy, both USDT and coin volume,
    funding, performance vs BTC. Market news: no reliable free CORS headline
    API without a key was verified (CryptoCompare 401 API-key-required,
    GDELT 429 rate-limited; tested 9 Dec 2026), so no headlines or sentiment
    scores are fabricated — CoinGecko global market-cap change and trending
    attention are used as labelled proxies, price/volume reaction
    (accumulation vs distribution) is the news-reaction proxy in the score,
    and labelled search links are provided for actual headlines.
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
- **Volume required for target prices (inside Deep Direction)** — estimates
  how much 24h USDT volume a coin would need to reach higher (and lower)
  target prices: a preset ladder (+10%, +20%, +40%, +50%, +60%, +80%, +100%,
  −10%, −20%, −40%) plus your own custom target (e.g. if $2M volume took a
  token to 10 cents, enter 0.12 / 0.14 / 0.15 / 0.16 / 0.18 / 0.20 to
  estimate the volume for those prices). Model: Amihud-style linear price impact —
  estimated total volume during the move = quiet-average daily volume ×
  |log(target/current)| / a, where `a` is the median historical daily
  log-move per 1× quiet-average volume on same-direction days over the
  last 180 daily candles; the range uses the 25th–75th percentile of `a`. Table
  shows target price, % move, estimated total and additional volume
  (low/typical/high), multiples vs quiet average and current 24h volume,
  and confidence. **Estimate only:** order-book depth, sell walls, unlocks,
  news and whole-market moves can make the real volume needed far lower or
  far higher; volume alone does not guarantee any target.
- **Liquidation Calculator (separate tab, incl. funding fee impact)** —
  futures liquidation estimate for long (up) and short (down), isolated and
  cross margin side by side. Inputs: instrument (live price **and live
  funding rate** fetched, manual overrides work offline), futures wallet
  balance (default $100), margin used (default $10), leverage 1–200x
  (default 150x), direction, margin mode, maintenance margin rate %
  (default 0.5%, editable — exchanges/tiers differ), **funding rate % per
  interval (live-fetched, editable), funding interval hours (default 8;
  some instruments fund every 4h or 1h), and holding time (8h / 24h / 3d /
  7d presets or custom hours)**. Outputs: position size (margin ×
  leverage), quantity, estimated liquidation price, % move to liquidation,
  loss at liquidation, remaining wallet, high-leverage warnings, a PnL
  table at ±0.5/1/2/5/10% moves capped at liquidation (with after-funding
  PnL columns), and a **Funding fee impact** section: who pays whom
  (positive funding: longs pay shorts; negative: shorts pay longs),
  funding payment per interval in USDT, cumulative funding over the
  holding time, funding as % of margin and % of wallet, break-even price
  including funding, adjusted liquidation price after funding payments are
  deducted from isolated margin / cross wallet (funding received moves it
  further away), a funding-over-time table (1, 3, 9, 21 intervals — 8h /
  1d / 3d / 7d at an 8h interval), and warnings when funding eats a large
  share of margin (e.g. $10 margin at 150x = $1,500 position: 0.1% funding
  = $1.50 per interval = 15% of margin; 24h at that rate = $4.50 = 45% of
  margin, break-even shifts +0.3%). Formulas: isolated long liquidation ≈
  entry × (1 − 1/leverage + maintenance rate); isolated short ≈
  entry × (1 + 1/leverage − maintenance rate); cross uses the whole wallet
  as backing (adverse move ≈ wallet/(margin×leverage) − maintenance
  rate); funding payment per interval = position notional × funding rate
  (long cost = +notional × rate, short cost = −notional × rate; positive
  cost = pays, negative = receives); cumulative = per-interval × payments;
  break-even ≈ entry × (1 + rate × payments); adjusted liquidation
  re-applies the liquidation formula with backing reduced by funding paid
  (increased by funding received). **Assumptions:** current funding rate
  held constant, one payment at the end of each interval held — in reality
  the rate is reset every interval and can shrink, grow or flip sign,
  payment depends on holding through the funding timestamp, exchanges use
  mark price and differ in interval/caps, and trading fees are excluded
  separately. Funding received is not guaranteed income. **Approximation
  only.** At 150x isolated, liquidation is typically well under 1% away —
  extremely risky.
- **All Instruments** — Binance spot USDT pairs plus USDT perpetuals (see
  data sources below), live price, 24h change, both volume types,
  COIN / TOKEN / STOCK-TradeFi type badges plus PERP/SPOT badges, sorted by
  volume, with search and an All / Crypto only / Stocks-TradeFi filter.
  Counts are broken down (coins, tokens, stocks/TradeFi), never lumped
  together as "coins". Tap an instrument to analyze it.
- **Market Scan** — Buying candidates and Selling pressure / overbought
  lists from a live 4h scan of the most-traded instruments and biggest movers,
  each with indicator, volume and funding reasons.
- **Level Watch** — instruments that just broke a strong support/resistance level,
  are retesting a broken level, or are near a strong level, for both support
  and resistance. A strong level is tested at least twice; a break is a
  closed 4h candle at least 0.25 ATR beyond the level; volume is flagged
  confirmed at ≥1.5× the 20-candle average, or low/unconfirmed below that.
  Near means within 0.8 ATR.
- **Early Activity — quiet instruments waking up (automatic, every 10 minutes)** —
  dead or quiet listed coins, tokens and Stock/TradeFi contracts are checked automatically every 10 minutes
  while the app/page is open (first check on page load) for FIRST activity,
  before they reach the top gainers page: latest still-forming/just-closed
  15m candle volume vs the instrument's own quiet 15m average (median of ~20h of
  prior candles), volume acceleration across consecutive 15m candles, and
  whale-size single-candle notional. Each instrument shows its type badge and stage (Early = 24h move
  under +10%, Waking = +10–15%, Gainer (late) = +15% or top-15 gainer),
  15m spike multiple, quiet baseline, both USDT and base volume, move so
  far, a 0–100 early score and reasons. "Whale-size" is a volume proxy only
  — public ticker/candle APIs do not identify wallets, so it is not verified
  whale-wallet tracking. When an instrument newly enters the Early activity list,
  a browser notification is sent (see below).
- **Quiet-Instrument Revival / Top Gainers** — scans Binance/Gate.io listed
  instruments for dead or quiet coins/tokens/stocks (low prior ~30-day average daily volume, flat prior
  price) that suddenly get volume and price hype: 24h gain and gainer rank,
  volume multiple vs the prior ~30-day daily average, both USDT and base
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
  instrument enters the Early activity list, the Quiet-instrument revival
  list, or the Top gainers top 10 (max 3 per check, 2-hour per-instrument
  cooldown unless its score jumps; an instrument that leaves a list and
  later re-enters can notify
  again). The first-ever load only seeds the seen-lists so you are not
  spammed; new instruments since your last visit notify on the first check.
  **Every notification names the asset type correctly** — e.g. "Coin BTC",
  "Token EDEN", "Stock/TradeFi QCOM" — a stock/TradeFi contract is never
  called a coin. The Revival tab also has an All / Crypto only /
  Stocks-TradeFi filter for the lists.
  Periodic background sync is registered where Chrome supports it, but
  Chrome may limit how often it runs. Honest limit: there is no push
  server, so alerts cannot be sent when the app/page is fully closed.
  **Troubleshooting — no notification in the bar?** 1) Open the Revival /
  Gainers tab and press **Send test notification**. 2) If nothing appears,
  in Chrome tap the lock/site icon in the address bar (or ⋮ menu →
  Settings → Site settings → Notifications) and set this site to
  **Allow**. 3) Check Android Settings → Apps → Chrome → Notifications is
  on and not silenced, and Do Not Disturb is off. 4) Reload the page once
  after updating so the new service worker (cache `crypto-analyzer-v9`)
  takes over, then test again. The status line under the buttons reports
  the last check and any notification error instead of failing silently.
- **Installable app (PWA)** — both versions are Chrome-installable
  (manifest + service worker + icons). In Chrome, open the site, then use the
  install icon in the address bar, or menu → **Install app** / **Add to Home
  screen** on Android. The installed app opens standalone, caches the app
  shell for offline opening, and still fetches live market data fresh.
- **Breakout alerts + watchlist** — add instruments to your watchlist; new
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

- `GET /api/coins` — all listed instruments with live price/volume, each
  with `assetType`/`assetSubtype` (coin/token/stock, plus etf/index/commodity/forex subtypes) and `counts`/`subtypes` breakdowns
- `GET /api/analyze?symbol=BTC&tf=4h` — full probability analysis
  (`tf` is one of `15m`, `1h`, `4h`, `1d`)
- `GET /api/scan` — buying candidates / selling pressure lists
- `GET /api/levels?watch=BTC,FIGHT` — Level Watch groups: `justBroke`, `retesting`, `nearLevel` (watchlist instruments included in the scan pool)
- `GET /api/deep?symbol=BTC` — Deep Direction: evidence-based probability, math (Fibonacci, pivots, regression, volatility, volume profile), fundamentals, launch-date astrological calculations (natal/transits/cycles/upcoming dates, astro lean separate, max 10% of combined), and `volumeTargets` (estimated volume required for preset/custom target prices, with range and confidence)
- `GET /api/revival` — Early Activity list (quiet instruments waking up, 15m spike/whale-size volume, early score) + Quiet-Instrument Revival list + Top Gainers, with `listed`/`listedCrypto`/`listedStocks` counts

## Data sources and honest limits

- **Perpetuals come from Gate.io's public USDT perpetual API**, which mirrors
  the Binance perpetual universe. Binance's own futures API is geo-blocked in
  some regions (it returns HTTP 451), so Gate.io is used and labelled as
  such in the UI. Prices can differ slightly from Binance.
- **Spot** comes from Binance's public data API (data-api.binance.vision)
  when reachable, with Gate.io spot
  as an automatic fallback; the All Instruments note says which source was used.
- **Asset types (coin / token / stock-TradeFi):** perp listings mix native
  crypto coins (BTC, ETH, SOL…), crypto tokens (EDEN, FIGHT, DODO…) and
  tokenized stock / ETF / index / commodity / FX contracts (NVDA, QCOM,
  TSLA, SPY, XAU, OPENAI…). Stock/TradeFi contracts **stay listed** but are
  classified, badged by subtype (`STOCK / TradeFi`, `ETF / TradeFi`, `COMMODITY / TradeFi`, `FOREX / TradeFi`, `INDEX / TradeFi`), and named by kind ("Stock/TradeFi NVDA", "ETF SPY", "Commodity XAU")
  in every list and notification — never called coins. Classification
  (`lib/assetType.js`, mirrored in both frontends) is **best-effort from
  symbol lists**: known stock/TradeFi tickers, a tokenized-stock suffix
  pattern (NVDAB/TSLAX = known ticker + B/X), known native coins, and token
  as the default for other crypto. A symbol shared by a stock and a crypto
  token can be misclassified; the badge shows the classification used.
  Only stablecoins and leveraged tokens are filtered out. Market breadth
  (top-50) counts crypto instruments only, so stocks do not pollute it.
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
- **Volume-for-target and liquidation figures are estimates.** The volume
  model is fitted to the coin's own past price/volume days; thin data gives
  low confidence, and real order-book depth can change the answer
  completely. Liquidation prices include estimated funding impact at the
  current rate held constant, but ignore trading fees, funding-rate
  changes, mark-price and maintenance-tier differences between exchanges.
- No trading, no orders, no account connection. This tool only reads public
  market data.

## Project layout

```
server.js          Node http server + API (no dependencies)
lib/indicators.js  EMA, RSI, MACD, ADX, Stochastic, VWAP, OBV, Ichimoku, ATR, S/R levels
lib/analysis.js    Signal scoring, probability ladder, Level Watch classification
lib/pressure.js    Buying vs selling pressure volume analysis (CVD, absorption, divergence)
lib/assetType.js   Coin / token / Stock-TradeFi classification + notification naming
lib/revival.js     Early Activity + Quiet-Instrument Revival / Top Gainers detection and scoring
lib/astro.js       Astronomical positions/aspects/cycles computed in code (experimental astro lean)
lib/deep.js        Deep Direction: math, fundamentals context, evidence vs astro probability
lib/calculators.js Volume-required-for-target estimate + futures liquidation calculator
public/            Vanilla JS frontend + PWA (manifest, service worker, icons)
docs/              Static GitHub Pages version (browser-only, same features, PWA)
```

## License

MIT © Qunbar Ayyaz — see [LICENSE](LICENSE).

## Deep audit, bug fixes and performance (Dec 2026)

- Correctness: Wilder RSI/ADX (flat-market RSI is 50, not 100), VWAP weighted
  by base volume, EMA seeded from an SMA, multi-timeframe agreement now counts
  in the Analyzer bullish %, S/R touches must be separated in time, ladder
  prices never go negative, liquidation warning quotes the isolated distance
  even in cross mode, maintenance rate 0% is honoured, filtered symbols
  (stablecoins/leveraged tokens) are rejected with an explanation,
  notification cooldown coins stay eligible to alert later, stored
  recent/watchlist/alert symbols are validated, and single quotes are escaped
  in inline handlers.
- Performance: upstream requests time out and retry once on network/5xx (never
  on 429), identical concurrent work is deduplicated, candle responses are
  cached (45s for 15m, 120s otherwise), early+revival scans run in parallel,
  Analyzer timeframes fetch in parallel, astro event scans reuse daily body
  positions, the Node server gzips large responses (All Coins ~187KB -> ~33KB
  on the wire in testing), tab data is reused for 60s, coin search is
  debounced and renders at most 100 rows, and the service worker uses
  stale-while-revalidate for the app shell (cache v7).
- Robustness: request race guards when switching coins quickly, busy guards
  and retry buttons on scan tabs, a failed revival check no longer retries
  every minute, API/static responses carry security headers, and only
  GET/HEAD are accepted by the Node server.
- Run the offline checks with `npm test`.

## Performance, smoothness, stability and accuracy upgrade (10 Dec 2026)

- **Accuracy:** flat-market trend split fixed (read 20% bullish, now ~50% —
  deadbands on EMA/ADX/MACD); S/R clusters anchored so a drifting chain of
  swing points cannot merge into one level with inflated touches; ladder
  reach chances strictly decrease with distance and state their horizon
  (~next 20 candles; up/down can both be touched in sequence); probability
  calibration shrinks toward 50% when signals strongly disagree or candle
  data is stale; the still-forming candle's partial volume is scaled by
  elapsed fraction for pressure/flow signals, data age/forming/stale state is
  reported (`dataQuality`), and the fresher ticker price is used when it
  agrees with the candle close (rejected if >3% away); Deep Direction
  adjustments are budget-capped at ±14 points total (correlated adjustments
  scaled, explained) and market/funding adjustments halved because they are
  already base signals; volume-target model uses a proper median/interpolated
  quantiles and excludes the forming daily candle; early-revival forming
  15m volume is elapsed-scaled so first activity is not understated.
- **Asset naming:** STX is the Stacks coin (was misclassified as a stock);
  TradeFi subtypes are named by kind — ETF SPY, Commodity XAU, Forex pair
  EURUSD, Index NAS100 — in badges, lists and notifications
  (`assetSubtype` in the API, subtype counts on `/api/coins`).
- **Performance/smoothness:** one normalized candle fetch per
  symbol/interval, sliced per caller (scan/levels/deep/analyze share it —
  Level Watch after a scan dropped from ~5.5s to ~0.4s in live testing);
  candle TTLs by interval (15m 45s, 1h 90s, 4h 180s, 1d 600s) so revival
  scans reuse daily candles; scan concurrency raised and candidate pools
  trimmed (early pool ~106 → ~76 fetches, rotating dead-list coverage kept);
  open-interest cached 60s; `/api/coins` payload slimmed; static files
  cached in memory; tabs keep previous content while refreshing (no blank
  flash), stale Analyzer requests are aborted, and list rendering uses CSS
  content-visibility. Revival cold scan remains upstream-bound
  (~15s, ~110 candle fetches at ~1s each from Gate.io) and is cached 90s.
- **Stability:** one ticker source down (perp or spot) now degrades to the
  other instead of failing the whole list; failing upstream keys back off
  for 10s instead of being hammered; API responses are `no-store`;
  localStorage writes are guarded (quota/private-mode can no longer break
  rendering); service-worker cache bumped to v11.
