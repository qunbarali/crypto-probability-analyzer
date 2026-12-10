'use strict';
/* Crypto Probability Analyzer — standalone server, no dependencies, no API keys.
   Data: Gate.io USDT perpetuals (mirrors the Binance perp universe; Binance's
   futures API is geo-blocked in some regions) + Binance spot when reachable,
   falling back to Gate.io spot. See README for honest limits. */
const http=require('http'),fs=require('fs'),path=require('path'),zlib=require('zlib');
const {analyzeCandles,levelState}=require('./lib/analysis');
const {revivalCandidates,scoreRevival,revivalLists,REVIVAL_RULES,earlyCandidates,scoreEarly,earlyList,EARLY_RULES}=require('./lib/revival');
const {deepAnalysis}=require('./lib/deep');
const {classifyAsset,assetFields}=require('./lib/assetType');
const PORT=process.env.PORT||3000;
const GATE='https://api.gateio.ws/api/v4';
// Stock/TradeFi contracts (NVDA, QCOM, SPY, XAU…) stay listed but are
// classified and named as Stock/TradeFi, never as coins (lib/assetType.js).
// Only stablecoins and leveraged tokens are filtered out.
const STABLES=new Set(['USDC','FDUSD','DAI','TUSD','USDP','PYUSD','USDD','FRAX','LUSD','GUSD','BUSD','USD1','USDE']);
const isFiltered=sym=>STABLES.has(sym)||/(2L|2S|3L|3S|5L|5S)$/.test(sym)||(sym.length>4&&/(UP|DOWN)$/.test(sym));
async function getJSON(url,timeoutMs=10000){
  let lastErr;
  for(let attempt=0;attempt<2;attempt++){
    const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),timeoutMs);
    try{const r=await fetch(url,{signal:ctrl.signal,headers:{'User-Agent':'crypto-probability-analyzer'}});
      if(!r.ok){const e=new Error(`${r.status} ${url.split('?')[0]}`);e.status=r.status;throw e;}
      return await r.json();
    }catch(e){lastErr=e;
      // Retry once on network/timeout/5xx only; never retry 4xx (incl. 429 rate-limit).
      if(e.status&&e.status<500)break;
      if(attempt===0)await new Promise(res=>setTimeout(res,400));
    }finally{clearTimeout(timer);}
  }
  throw lastErr&&lastErr.name==='AbortError'?new Error('Upstream data request timed out — please retry.'):lastErr;
}
const cache=new Map();const inflight=new Map();const errorCooldown=new Map();
async function cached(key,ttl,fn){
  const hit=cache.get(key);if(hit&&Date.now()-hit.t<ttl)return hit.v;
  if(inflight.has(key))return inflight.get(key); // dedupe concurrent identical work
  const cool=errorCooldown.get(key);
  if(cool&&Date.now()-cool.t<10000)throw cool.e; // upstream failing: back off 10s, do not hammer
  const p=(async()=>{const v=await fn();
    if(v!=null){cache.set(key,{t:Date.now(),v});
      if(cache.size>300)for(const k of cache.keys()){cache.delete(k);if(cache.size<=250)break;}}
    return v;})();
  inflight.set(key,p);
  try{const v=await p;errorCooldown.delete(key);return v;}
  catch(e){errorCooldown.set(key,{t:Date.now(),e});throw e;}
  finally{inflight.delete(key);}
}

async function perpTickers(){return cached('perp',60000,async()=>{
  const rows=await getJSON(`${GATE}/futures/usdt/tickers`);const out={};
  for(const r of rows){const sym=r.contract.replace(/_USDT$/,'');if(isFiltered(sym))continue;
    out[sym]={symbol:sym,...assetFields(sym),price:+r.last,change24h:+r.change_percentage,high24h:+r.high_24h||null,low24h:+r.low_24h||null,usdtVolume:+r.volume_24h_quote,coinVolume:+r.volume_24h_base,funding:+r.funding_rate,perp:true};}
  return out;});}
async function spotTickers(){return cached('spot',60000,async()=>{
  try{const rows=await getJSON('https://data-api.binance.vision/api/v3/ticker/24hr');const out={};
    for(const r of rows){if(!r.symbol.endsWith('USDT'))continue;const sym=r.symbol.slice(0,-4);if(isFiltered(sym))continue;
      out[sym]={symbol:sym,...assetFields(sym),price:+r.lastPrice,change24h:+r.priceChangePercent,high24h:+r.highPrice||null,low24h:+r.lowPrice||null,usdtVolume:+r.quoteVolume,coinVolume:+r.volume,spot:true,spotSource:'Binance'};}
    if(Object.keys(out).length>50)return out;throw new Error('empty');
  }catch(e){const rows=await getJSON(`${GATE}/spot/tickers`);const out={};
    for(const r of rows){if(!r.currency_pair.endsWith('_USDT'))continue;const sym=r.currency_pair.slice(0,-5);if(isFiltered(sym))continue;
      out[sym]={symbol:sym,...assetFields(sym),price:+r.last,change24h:+r.change_percentage,high24h:+r.high_24h||null,low24h:+r.low_24h||null,usdtVolume:+r.quote_volume,coinVolume:+r.base_volume,spot:true,spotSource:'Gate.io (Binance unreachable from this region)'};}
    return out;}});}
async function allCoins(){
  const [perpR,spotR]=await Promise.allSettled([perpTickers(),spotTickers()]);
  if(perpR.status==='rejected'&&spotR.status==='rejected')throw perpR.reason;
  const perp=perpR.status==='fulfilled'?perpR.value:{};
  const spot=spotR.status==='fulfilled'?spotR.value:{};
  const map={};
  for(const s of Object.values(spot))map[s.symbol]={...s};
  for(const p of Object.values(perp)){const s=map[p.symbol];
    // Price/volume/change from whichever market is more liquid; funding only exists on perps.
    map[p.symbol]=s&&(s.usdtVolume||0)>(p.usdtVolume||0)
      ?{...s,funding:p.funding,perp:true,spot:true}
      :{...(s||{}),...p,spot:!!(s&&s.spot),perp:true};}
  return Object.values(map).filter(c=>c.price>0).sort((a,b)=>(b.usdtVolume||0)-(a.usdtVolume||0));}

function marketContext(coins){
  if(!coins||!coins.length)return null;
  const top=coins.filter(c=>classifyAsset(c.symbol)!=='stock').slice(0,50).filter(c=>c.change24h!=null);
  const btc=coins.find(c=>c.symbol==='BTC');
  const breadthPct=top.length?top.filter(c=>c.change24h>0).length/top.length*100:null;
  const sorted=top.map(c=>c.change24h).sort((a,b)=>a-b);
  const medianChange24h=sorted.length?sorted[Math.floor(sorted.length/2)]:null;
  const regime=(btc&&btc.change24h<=-3)||(breadthPct!=null&&breadthPct<35)?'risk-off / market falling'
    :(btc&&btc.change24h>=3)||(breadthPct!=null&&breadthPct>65)?'risk-on / market rising':'mixed / sideways market';
  return{btcChange24h:btc?btc.change24h:null,breadthPct,medianChange24h,regime,
    basis:'BTC 24h move + share of top-50 crypto instruments (coins/tokens, stocks excluded) by volume up in 24h (live ticker breadth)'};
}
const INTERVAL_MINUTES={'15m':15,'1h':60,'4h':240,'1d':1440};
async function candles(symbol,interval,limit=200){
  if(!/^[A-Z0-9]{1,20}$/.test(symbol))throw new Error('Invalid symbol');
  // One normalized fetch per symbol/interval (200 candles, 1000 daily),
  // sliced per caller — scan/levels/deep/analyze no longer refetch the
  // same candles at different limits. TTL by interval: daily candles are
  // reused across revival scans instead of refetched every 90s.
  const fetchLimit=interval==='1d'?1000:200;
  const ttl=interval==='15m'?45000:interval==='1h'?90000:interval==='4h'?180000:600000;
  const d=await cached(`candles-${symbol}-${interval}`,ttl,async()=>{
  try{const rows=await getJSON(`${GATE}/futures/usdt/candlesticks?contract=${symbol}_USDT&interval=${interval}&limit=${fetchLimit}`,6000);
    if(Array.isArray(rows)&&rows.length>=30)return{source:'Gate.io USDT perpetual',candles:rows.map(r=>({t:r.t,o:+r.o,h:+r.h,l:+r.l,c:+r.c,volume:+r.v,quoteVolume:+r.sum})).filter(c=>c.c>0)};}
  catch(e){if(e.status===429)throw e;/* fall through to spot */}
  const rows=await getJSON(`${GATE}/spot/candlesticks?currency_pair=${symbol}_USDT&interval=${interval}&limit=${fetchLimit}`,6000);
  // Gate spot rows: [timestamp, quoteVolume, close, high, low, open, baseVolume]
  if(!Array.isArray(rows)||!rows.length)throw new Error(`No candle data for ${symbol}`);
  return{source:'Gate.io spot',candles:rows.map(r=>({t:+r[0],quoteVolume:+r[1],c:+r[2],h:+r[3],l:+r[4],o:+r[5],volume:+r[6]})).filter(c=>c.c>0)};
  });
  return{source:d.source,candles:d.candles.slice(-limit)};
}

// Real taker pressure: Gate.io contract_stats lsr_taker = taker long/short
// ratio per interval (tested 9 Dec 2026: HTTP 200, CORS * for github.io).
// Converted to taker buying % = ratio/(1+ratio). Blended 35% into the
// candle-based pressure estimate; unavailable -> estimate only, labelled.
async function takerPressure(symbol){
  try{return await cached('taker-'+symbol,60000,async()=>{
    const entries=await Promise.all(['15m','1h','4h','1d'].map(async t=>{
      try{const rows=await getJSON(`${GATE}/futures/usdt/contract_stats?contract=${symbol}_USDT&interval=${t}&limit=6`);
        const valid=(Array.isArray(rows)?rows:[]).map(r=>+r.lsr_taker).filter(x=>isFinite(x)&&x>0);
        if(!valid.length)return[t,null];
        let num=0,den=0;valid.forEach((x,i)=>{const w=i+1;num+=x*w;den+=w;});
        const ratio=num/den;
        return[t,{takerRatio:+ratio.toFixed(3),
          takerBuyingPct:+(ratio/(1+ratio)*100).toFixed(1),samples:valid.length}];
      }catch(e){return[t,null];}}));
    const out=Object.fromEntries(entries);
    if(!Object.values(out).some(Boolean))return null;
    return{...out,source:'Gate.io contract_stats lsr_taker (real taker long/short ratio, recent intervals weighted most)'};
  });}catch(e){return null;}
}

async function analyze(symbol,tf='4h'){
  const coins=await allCoins().catch(()=>[]);const meta=coins.find(c=>c.symbol===symbol)||null;
  const market=marketContext(coins);
  const ctx={funding:meta?meta.funding:null,change24h:meta?meta.change24h:null,
    high24h:meta?meta.high24h:null,market,livePrice:meta?meta.price:null};
  const [main,taker,...tfData]=await Promise.all([candles(symbol,tf),takerPressure(symbol),
    ...['15m','1h','4h','1d'].map(t=>t===tf?Promise.resolve(null):candles(symbol,t,150).catch(()=>null))]);
  const timeframes={};const mtf=[];
  ['15m','1h','4h','1d'].forEach((t,i)=>{const d=t===tf?main:tfData[i];if(!d)return;
    try{const r=analyzeCandles(d.candles,{...ctx,intervalMinutes:INTERVAL_MINUTES[t],
        takerBuyingPct:taker&&taker[t]?taker[t].takerBuyingPct:null,
        takerRatio:taker&&taker[t]?taker[t].takerRatio:null});
      timeframes[t]={bullish:r.bullish,bearish:r.bearish,rsi:r.rsi,shortTerm:r.shortTerm,trend:r.trend,reversalRisk:r.reversalRisk,pressure:r.pressure};mtf.push({tf:t,bullish:r.bullish});}catch(e){}});
  // MTF agreement is scored inside analyzeCandles (it used to be appended
  // after scoring, so it never affected the bullish %).
  const result=analyzeCandles(main.candles,{...ctx,mtf,intervalMinutes:INTERVAL_MINUTES[tf],
    takerBuyingPct:taker&&taker[tf]?taker[tf].takerBuyingPct:null,
    takerRatio:taker&&taker[tf]?taker[tf].takerRatio:null});
  // Short-term (15m/1h) vs trend (4h/1d) split from the timeframe reads.
  const wAvg=pairs=>{let n=0,d=0;for(const [v,w] of pairs)if(v!=null){n+=v*w;d+=w;}return d?Math.round(n/d):null;};
  const shortBullish=wAvg([[timeframes['15m']?.bullish,0.6],[timeframes['1h']?.bullish,0.4]]);
  const trendBullish=wAvg([[timeframes['4h']?.bullish,0.55],[timeframes['1d']?.bullish,0.45]]);
  if(shortBullish!=null)result.shortTerm={bullish:shortBullish,bearish:100-shortBullish,
    basis:'15m (60%) + 1h (40%) bullish % — next-move read, includes exhaustion guardrail'};
  if(trendBullish!=null)result.trend={bullish:trendBullish,bearish:100-trendBullish,
    basis:'4h (55%) + 1d (45%) bullish % — lagging trend read'};
  return{symbol,...assetFields(symbol),timeframe:tf,source:main.source,meta,market,...result,timeframes,
    pressureByTimeframe:Object.fromEntries(Object.entries(timeframes).map(([t,v])=>[t,v.pressure||null])),
    takerPressure:taker,
    disclaimer:'Indicator-based estimate only. Analysis only, demo trading only, not financial advice.'};
}
async function scanPool(n=36){const coins=await allCoins();const top=coins.slice(0,n);
  const movers=coins.filter(c=>(c.usdtVolume||0)>=500000&&c.change24h!=null).sort((a,b)=>Math.abs(b.change24h)-Math.abs(a.change24h)).slice(0,12);
  const seen=new Set(),pool=[];for(const c of[...top,...movers])if(!seen.has(c.symbol)){seen.add(c.symbol);pool.push(c);}return pool;}
async function mapLimit(items,limit,fn){const out=[];let i=0;await Promise.all(Array.from({length:limit},async()=>{while(i<items.length){const idx=i++;try{out[idx]=await fn(items[idx]);}catch(e){out[idx]=null;}}}));return out.filter(Boolean);}

async function marketScan(){const pool=await scanPool(36);
  const market=marketContext(await allCoins().catch(()=>[]));
  const rows=await mapLimit(pool,10,async c=>{const d=await candles(c.symbol,'4h',150);
    const r=analyzeCandles(d.candles,{funding:c.funding,change24h:c.change24h,high24h:c.high24h,market});
    const reasons=[...(r.reversalRisk.triggered?[r.reversalRisk.message]:[]),
      ...(r.pressure&&r.pressure.dominant!=='balanced'?[r.pressure.verdict]:[]),
      ...r.signals.filter(s=>Math.abs(s.vote)>=0.5&&!/Buying vs selling/.test(s.name)).slice(0,4).map(s=>s.detail)];
    return{symbol:c.symbol,...assetFields(c.symbol),price:c.price,change24h:c.change24h,usdtVolume:c.usdtVolume,coinVolume:c.coinVolume,
      funding:c.funding,bullish:r.bullish,bearish:r.bearish,rsi:r.rsi,reasons,
      reversalRisk:r.reversalRisk,shortTerm:r.shortTerm,trend:r.trend,pressure:r.pressure};});
  const buying=rows.filter(r=>r.bullish>=58&&!r.reversalRisk.triggered&&!(r.pressure&&r.pressure.sellingPct>=58)).sort((a,b)=>b.bullish-a.bullish).slice(0,15);
  const selling=rows.filter(r=>r.bearish>=58||r.rsi>=72||(r.funding!==null&&r.funding>0.0005)||r.reversalRisk.triggered||(r.pressure&&r.pressure.sellingPct>=65)).sort((a,b)=>b.bearish-a.bearish).slice(0,15);
  return{buying,selling,scanned:rows.length,note:'Live 4h scan of most-traded instruments (coins, tokens and Stock/TradeFi contracts, each badged by type) and biggest movers, with top-gainer exhaustion guardrail (instruments falling from their high on distribution volume are excluded from Buying and shown under Selling pressure). Estimates only, not financial advice.'};}
async function levelWatch(watchSymbols=[]){const pool=await scanPool(36);
  if(watchSymbols.length){const coins=await allCoins();
    for(const sym of watchSymbols)if(!pool.some(c=>c.symbol===sym)){const c=coins.find(x=>x.symbol===sym);if(c)pool.push(c);}}
  const rows=await mapLimit(pool,10,async c=>{const d=await candles(c.symbol,'4h',200);
    const st=levelState(d.candles);if(!st||!st.states.length)return null;
    const r=analyzeCandles(d.candles,{funding:c.funding,change24h:c.change24h,high24h:c.high24h});
    return{symbol:c.symbol,...assetFields(c.symbol),price:st.price,reversalRisk:r.reversalRisk,change24h:c.change24h,bullish:r.bullish,bearish:r.bearish,rsi:r.rsi,funding:c.funding,
      states:st.states.map(s=>({kind:s.kind,levelPrice:s.level.price,levelType:s.level.type,touches:s.level.touches,
        distanceAtr:+s.distanceAtr.toFixed(2),volumeMultiple:+s.volMult.toFixed(2),volumeConfirmed:s.volumeConfirmed}))};});
  const groups={justBroke:[],retesting:[],nearLevel:[]};
  for(const row of rows)for(const s of row.states){const item={...row,state:s};delete item.states;
    if(s.kind.endsWith('_break'))groups.justBroke.push(item);
    else if(s.kind.endsWith('_retest'))groups.retesting.push(item);
    else groups.nearLevel.push(item);}
  return{...groups,scanned:pool.length,
    rules:'Strong level = tested at least twice. Break = closed 4h candle at least 0.25 ATR beyond the level. Volume confirmed = at least 1.5x the 20-candle average. Near = within 0.8 ATR.'};}

async function revivalScan(){const coins=await allCoins();
  // Early first: 15m spike scan of quiet coins, before they become gainers.
  const earlySel=earlyCandidates(coins);
  const {pool,gainRank}=revivalCandidates(coins,32);
  const [earlyRows,rows]=await Promise.all([
    mapLimit(earlySel.pool,12,async c=>{const d=await candles(c.symbol,'15m',120);
      const r=scoreEarly(c,d.candles,earlySel.gainRank.get(c.symbol));
      return r?{...r,source:d.source}:null;}),
    mapLimit(pool,10,async c=>{const d=await candles(c.symbol,'1d',200);
      const r=scoreRevival(c,d.candles,gainRank.get(c.symbol));
      return r?{...r,source:d.source}:null;})]);
  const early=earlyList(earlyRows);
  const {revival,topGainers}=revivalLists(rows,coins);
  const listedStocks=coins.filter(c=>classifyAsset(c.symbol)==='stock').length;
  return{early,revival,topGainers,scanned:rows.length,earlyScanned:earlyRows.length,
    candidates:pool.length,earlyCandidates:earlySel.pool.length,listed:coins.length,
    listedCrypto:coins.length-listedStocks,listedStocks,
    rules:EARLY_RULES+' '+REVIVAL_RULES,earlyRules:EARLY_RULES,
    note:'Live scan of Binance spot (public data API, Gate.io spot fallback) plus Gate.io USDT perpetuals. Coins, tokens and Stock/TradeFi contracts are each named and badged by type; use the type filter to show crypto only or stocks only. Early detection runs automatically every 10 minutes while the app/page is open (first check on page load). Estimates only, not financial advice. Browser notifications work while the app/page is open or installed and running; there is no push server for fully-closed alerts.'};}


async function fundamentals(symbol){
  try{return await cached('cg-'+symbol,300000,async()=>{
    const rows=await getJSON(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&symbols=${symbol.toLowerCase()}&price_change_percentage=24h,7d,30d`);
    if(!Array.isArray(rows)||!rows.length)return null;
    const r=[...rows].sort((a,b)=>(b.market_cap||0)-(a.market_cap||0))[0];
    let genesisDate=null,listingTimestamp=null;
    try{const detail=await getJSON(`https://api.coingecko.com/api/v3/coins/${r.id}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`);
      genesisDate=detail.genesis_date||null;listingTimestamp=detail.listing_timestamp||null;}catch(e){}
    return{source:'CoinGecko',id:r.id,name:r.name,genesisDate,listingTimestamp,marketCap:r.market_cap,marketCapRank:r.market_cap_rank,
      fullyDilutedValuation:r.fully_diluted_valuation,circulatingSupply:r.circulating_supply,
      totalSupply:r.total_supply,maxSupply:r.max_supply,ath:r.ath,athDate:r.ath_date,
      athChangePct:r.ath_change_percentage,totalVolume24h:r.total_volume,
      change7dPct:r.price_change_percentage_7d_in_currency,change30dPct:r.price_change_percentage_30d_in_currency};
  });}catch(e){return null;}
}
async function openInterest(symbol){
  try{return await cached('oi-'+symbol,60000,async()=>{
    const rows=await getJSON(`${GATE}/futures/usdt/tickers?contract=${symbol}_USDT`);
    const t=Array.isArray(rows)?rows[0]:null;if(!t||!t.total_size)return null;
    const contract=await getJSON(`${GATE}/futures/usdt/contracts/${symbol}_USDT`).catch(()=>null);
    const mult=contract?+contract.quanto_multiplier:null;
    return{contracts:+t.total_size,quantoMultiplier:mult,
      coinAmount:mult?Math.round(+t.total_size*mult):null,
      usdtApprox:(mult&&t.last)?Math.round(+t.total_size*mult*+t.last):null,
      longUsers:contract?contract.long_users:null,shortUsers:contract?contract.short_users:null};
  });}catch(e){return null;}
}
async function marketGlobal(symbol){
  // CoinGecko free public API, verified CORS * with a github.io Origin
  // (9 Dec 2026). Global = market-cap change + BTC dominance; trending =
  // attention proxy. No news headlines: CryptoCompare needs an API key
  // (401) and GDELT rate-limited (429) when tested, so headlines are never
  // fabricated — labelled search links + price/volume reaction proxy instead.
  try{return await cached('cg-global',300000,async()=>{
    const [g,t]=await Promise.all([
      getJSON('https://api.coingecko.com/api/v3/global').catch(()=>null),
      getJSON('https://api.coingecko.com/api/v3/search/trending').catch(()=>null)]);
    const data=g&&g.data?g.data:null;
    const trending=(t&&t.coins?t.coins:[]).map(x=>String(x.item?.symbol||'').toUpperCase()).filter(Boolean);
    if(!data&&!trending.length)return null;
    return{source:'CoinGecko global + trending (free public API)',
      marketCapChange24hPct:data?data.market_cap_change_percentage_24h_usd:null,
      btcDominancePct:data&&data.market_cap_percentage?data.market_cap_percentage.btc:null,
      ethDominancePct:data&&data.market_cap_percentage?data.market_cap_percentage.eth:null,
      totalMarketCapUsd:data&&data.total_market_cap?data.total_market_cap.usd:null,
      trendingSymbols:trending.slice(0,15),
      isTrending:symbol?trending.includes(symbol):false};
  });}catch(e){return null;}
}
async function resolveSymbol(raw){
  const q=String(raw||'BTC').trim().toUpperCase().replace(/\s+/g,' ').replace(/USDT$/,'').trim().replace(/[^A-Z0-9 ]/g,'').trim();
  if(!q||q.length>30){const e=new Error('Enter a valid instrument symbol or name, e.g. BTC, bitcoin, EDEN or NVDA.');e.status=400;throw e;}
  if(isFiltered(q)){const e=new Error(`"${q}" is filtered out (stablecoin or leveraged token) and is not analyzed.`);e.status=400;throw e;}
  const coins=await allCoins().catch(()=>[]);
  const exact=coins.find(c=>c.symbol===q);
  if(exact)return{symbol:q,coins};
  // name search, e.g. "bitcoin" or "fight id", via CoinGecko search (CORS *, no key)
  try{const found=await cached('cgsearch-'+q,300000,()=>getJSON(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`));
    for(const c of(found.coins||[])){const sym=String(c.symbol||'').toUpperCase();
      if(coins.some(x=>x.symbol===sym))return{symbol:sym,coins,resolvedFrom:q};}
  }catch(e){}
  const needle=q.replace(/ /g,'');const suggestions=needle?coins.filter(c=>c.symbol.includes(needle)).slice(0,8).map(c=>c.symbol):[];
  const err=new Error(`Instrument "${q}" not found in Binance/Gate.io USDT listings.`+(suggestions.length?` Did you mean: ${suggestions.join(', ')}?`:''));
  err.status=404;err.suggestions=suggestions;throw err;
}
async function deep(rawSymbol){
  const {symbol,coins,resolvedFrom}=await resolveSymbol(rawSymbol);
  const meta=coins.find(c=>c.symbol===symbol)||null;
  const [main,daily,hourly,candles15m,btcDaily,fund,oi,global,taker]=await Promise.all([
    candles(symbol,'4h',200),
    candles(symbol,'1d',1000).catch(()=>candles(symbol,'1d',200)),
    candles(symbol,'1h',100).catch(()=>null),
    candles(symbol,'15m',150).catch(()=>null),
    symbol==='BTC'?null:candles('BTC','1d',200).catch(()=>null),
    fundamentals(symbol),openInterest(symbol),marketGlobal(symbol),takerPressure(symbol)]);
  const market=marketContext(coins);
  const ctx={funding:meta?meta.funding:null,change24h:meta?meta.change24h:null,
    high24h:meta?meta.high24h:null,market};
  const timeframes={};
  await Promise.all(['15m','1h','4h','1d'].map(async t=>{try{
    const d=t==='4h'?main:t==='1d'?{candles:daily.candles.slice(-200)}:t==='15m'&&candles15m?candles15m:await candles(symbol,t,150);
    const r=analyzeCandles(d.candles,{...ctx,intervalMinutes:INTERVAL_MINUTES[t],livePrice:meta?meta.price:null,
      takerBuyingPct:taker&&taker[t]?taker[t].takerBuyingPct:null,
      takerRatio:taker&&taker[t]?taker[t].takerRatio:null});
    timeframes[t]={bullish:r.bullish,bearish:r.bearish,rsi:r.rsi,shortTerm:r.shortTerm,trend:r.trend,reversalRisk:r.reversalRisk,pressure:r.pressure};}catch(e){}}));
  const result=deepAnalysis({symbol,meta,candles4h:main.candles,daily:daily.candles,
    hourly:hourly?hourly.candles:null,candles15m:candles15m?candles15m.candles:null,
    btcDaily:btcDaily?btcDaily.candles:daily.candles,market,marketGlobal:global,
    timeframes,fundamentals:fund,openInterest:oi,takerPressure:taker,now:new Date()});
  return{...result,...assetFields(symbol),source:main.source,resolvedFrom:resolvedFrom||null};
}

const staticCache=new Map();
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webmanifest':'application/manifest+json','.json':'application/json','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  const send=(code,type,body,extra={})=>{
    const buf=Buffer.isBuffer(body)?body:Buffer.from(body);
    const headers={'Content-Type':type,'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...extra};
    if(req.method==='HEAD'){res.writeHead(code,{...headers,'Content-Length':buf.length});return res.end();}
    if(buf.length>2048&&/\bgzip\b/.test(req.headers['accept-encoding']||'')){
      const gz=zlib.gzipSync(buf);
      res.writeHead(code,{...headers,'Content-Encoding':'gzip','Content-Length':gz.length,Vary:'Accept-Encoding'});
      return res.end(gz);}
    res.writeHead(code,{...headers,'Content-Length':buf.length});res.end(buf);};
  const json=(code,obj)=>send(code,'application/json',JSON.stringify(obj),{'Cache-Control':'no-store'});
  if(req.method!=='GET'&&req.method!=='HEAD')return json(405,{error:'method not allowed'});
  try{
    if(url.pathname==='/api/coins'){const all=await allCoins();const counts={coin:0,token:0,stock:0};const subtypes={};
      for(const c of all){counts[classifyAsset(c.symbol)]++;subtypes[c.assetSubtype]=(subtypes[c.assetSubtype]||0)+1;}
      const coins=all.map(c=>({symbol:c.symbol,assetType:c.assetType,assetSubtype:c.assetSubtype,price:c.price,
        change24h:c.change24h,high24h:c.high24h,low24h:c.low24h,usdtVolume:c.usdtVolume,coinVolume:c.coinVolume,
        funding:c.funding??null,perp:!!c.perp,spot:!!c.spot}));
      return json(200,{coins,counts,subtypes,note:'Binance spot USDT pairs (Gate.io spot fallback where Binance is unreachable) plus USDT perpetuals mirrored via Gate.io. Every instrument is classified and badged as COIN, TOKEN or STOCK / TradeFi (best-effort from symbol lists) — stocks are never called coins. Stablecoins and leveraged tokens are filtered out.'});}
    if(url.pathname==='/api/analyze'){const {symbol:sym}=await resolveSymbol(url.searchParams.get('symbol')||'BTC');
      const tf=['15m','1h','4h','1d'].includes(url.searchParams.get('tf'))?url.searchParams.get('tf'):'4h';
      return json(200,await analyze(sym,tf));}
    if(url.pathname==='/api/deep'){const raw=url.searchParams.get('symbol')||'BTC';
      return json(200,await cached('deep-'+raw.trim().toUpperCase().replace(/\s+/g,' '),60000,()=>deep(raw)));}
    if(url.pathname==='/api/scan')return json(200,await cached('scan',120000,marketScan));
    if(url.pathname==='/api/levels'){const watch=(url.searchParams.get('watch')||'').toUpperCase().split(',').filter(x=>/^[A-Z0-9]{1,20}$/.test(x)).slice(0,20);
      return json(200,await cached('levels-'+watch.join(','),120000,()=>levelWatch(watch)));}
    if(url.pathname==='/api/revival')return json(200,await cached('revival',90000,revivalScan));
    if(url.pathname.startsWith('/api/'))return json(404,{error:'unknown endpoint'});
    let file;try{file=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname.slice(1));}catch(e){return send(400,'text/plain','Bad request');}
    const publicDir=path.join(__dirname,'public');
    const full=path.join(publicDir,path.normalize(file));
    if(!(full.startsWith(publicDir+path.sep)))return send(404,'text/plain','Not found');
    let stat;try{stat=await fs.promises.stat(full);}catch(e){return send(404,'text/plain','Not found');}
    if(!stat.isFile())return send(404,'text/plain','Not found');
    const cachedFile=staticCache.get(full);
    const body=(cachedFile&&cachedFile.mtimeMs===stat.mtimeMs)?cachedFile.body
      :await fs.promises.readFile(full);
    if(!cachedFile||cachedFile.mtimeMs!==stat.mtimeMs)staticCache.set(full,{mtimeMs:stat.mtimeMs,body});
    return send(200,MIME[path.extname(full)]||'text/plain',body,
      file==='sw.js'?{'Cache-Control':'no-cache','Service-Worker-Allowed':'/'}
      :file==='index.html'?{'Cache-Control':'no-cache'}
      :{'Cache-Control':'public, max-age=3600'});
  }catch(e){json(e.status||500,{error:String(e.message||e),suggestions:e.suggestions||undefined});}
});
if(require.main===module)server.listen(PORT,()=>console.log(`Crypto Probability Analyzer: http://localhost:${PORT}`));
module.exports=server;
