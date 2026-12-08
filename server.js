'use strict';
/* Crypto Probability Analyzer — standalone server, no dependencies, no API keys.
   Data: Gate.io USDT perpetuals (mirrors the Binance perp universe; Binance's
   futures API is geo-blocked in some regions) + Binance spot when reachable,
   falling back to Gate.io spot. See README for honest limits. */
const http=require('http'),fs=require('fs'),path=require('path');
const {analyzeCandles,levelState}=require('./lib/analysis');
const {revivalCandidates,scoreRevival,revivalLists,REVIVAL_RULES,earlyCandidates,scoreEarly,earlyList,EARLY_RULES}=require('./lib/revival');
const {deepAnalysis}=require('./lib/deep');
const PORT=process.env.PORT||3000;
const GATE='https://api.gateio.ws/api/v4';
// Non-crypto contracts that can appear in perp listings: stocks, indices, commodities, private companies.
const DENYLIST=new Set(['NVDA','NVDAB','TSLA','TSLAB','SPY','QQQ','COIN','MSTR','MSTRB','SOXL','SKHYNIX','OPENAI','WDC','AAPL','MSFT','AMZN','GOOGL','GOOG','META','AMD','INTC','NFLX','BABA','XAU','XAG','WTI','BRENT','USOIL','UKOIL','NATGAS','SPX','NDX','DJI','VIX','EUR','GBP','JPY','SOXS','CL','BZ','MU','EWY','SPCX','SKHY','SNDK','DRAM','ITA','MRVL','HOOD','TQQQ','TQQQX','SQQQ','PLTR','AVGO','ORCL','SMCI']);
const STABLES=new Set(['USDC','FDUSD','DAI','TUSD','USDP','PYUSD','USDD','FRAX','LUSD','GUSD','BUSD','USD1','USDE']);
const isDenied=sym=>DENYLIST.has(sym)||STABLES.has(sym)||/(3L|3S|5L|5S)$/.test(sym);
async function getJSON(url){const r=await fetch(url,{headers:{'User-Agent':'crypto-probability-analyzer'}});if(!r.ok)throw new Error(`${r.status} ${url}`);return r.json();}
const cache=new Map();
async function cached(key,ttl,fn){const hit=cache.get(key);if(hit&&Date.now()-hit.t<ttl)return hit.v;const v=await fn();cache.set(key,{t:Date.now(),v});return v;}

async function perpTickers(){return cached('perp',60000,async()=>{
  const rows=await getJSON(`${GATE}/futures/usdt/tickers`);const out={};
  for(const r of rows){const sym=r.contract.replace(/_USDT$/,'');if(isDenied(sym))continue;
    out[sym]={symbol:sym,price:+r.last,change24h:+r.change_percentage,usdtVolume:+r.volume_24h_quote,coinVolume:+r.volume_24h_base,funding:+r.funding_rate,perp:true};}
  return out;});}
async function spotTickers(){return cached('spot',60000,async()=>{
  try{const rows=await getJSON('https://data-api.binance.vision/api/v3/ticker/24hr');const out={};
    for(const r of rows){if(!r.symbol.endsWith('USDT'))continue;const sym=r.symbol.slice(0,-4);if(isDenied(sym))continue;
      out[sym]={symbol:sym,price:+r.lastPrice,change24h:+r.priceChangePercent,usdtVolume:+r.quoteVolume,coinVolume:+r.volume,spot:true,spotSource:'Binance'};}
    if(Object.keys(out).length>50)return out;throw new Error('empty');
  }catch(e){const rows=await getJSON(`${GATE}/spot/tickers`);const out={};
    for(const r of rows){if(!r.currency_pair.endsWith('_USDT'))continue;const sym=r.currency_pair.slice(0,-5);if(isDenied(sym))continue;
      out[sym]={symbol:sym,price:+r.last,change24h:+r.change_percentage,usdtVolume:+r.quote_volume,coinVolume:+r.base_volume,spot:true,spotSource:'Gate.io (Binance unreachable from this region)'};}
    return out;}});}
async function allCoins(){const [perp,spot]=await Promise.all([perpTickers(),spotTickers()]);const map={};
  for(const s of Object.values(spot))map[s.symbol]={...s};
  for(const p of Object.values(perp))map[p.symbol]={...(map[p.symbol]||{}),...p,spot:!!(map[p.symbol]&&map[p.symbol].spot),perp:true};
  return Object.values(map).filter(c=>c.price>0).sort((a,b)=>(b.usdtVolume||0)-(a.usdtVolume||0));}

async function candles(symbol,interval,limit=200){
  try{const rows=await getJSON(`${GATE}/futures/usdt/candlesticks?contract=${symbol}_USDT&interval=${interval}&limit=${limit}`);
    if(Array.isArray(rows)&&rows.length>=30)return{source:'Gate.io USDT perpetual',candles:rows.map(r=>({t:r.t,o:+r.o,h:+r.h,l:+r.l,c:+r.c,volume:+r.v,quoteVolume:+r.sum}))};}
  catch(e){/* fall through to spot */}
  const rows=await getJSON(`${GATE}/spot/candlesticks?currency_pair=${symbol}_USDT&interval=${interval}&limit=${limit}`);
  // Gate spot rows: [timestamp, quoteVolume, close, high, low, open, baseVolume]
  return{source:'Gate.io spot',candles:rows.map(r=>({t:+r[0],quoteVolume:+r[1],c:+r[2],h:+r[3],l:+r[4],o:+r[5],volume:+r[6]}))};
}
async function analyze(symbol,tf='4h'){
  const coins=await allCoins().catch(()=>[]);const meta=coins.find(c=>c.symbol===symbol)||null;
  const main=await candles(symbol,tf);
  const result=analyzeCandles(main.candles,{funding:meta?meta.funding:null});
  const timeframes={};
  await Promise.all(['15m','1h','4h','1d'].map(async t=>{try{const d=t===tf?main:await candles(symbol,t,150);
    const r=analyzeCandles(d.candles,{funding:meta?meta.funding:null});timeframes[t]={bullish:r.bullish,bearish:r.bearish,rsi:r.rsi};}catch(e){}}));
  // multi-timeframe agreement as an extra signal
  const tfVals=Object.values(timeframes).map(x=>x.bullish);
  if(tfVals.length){const agree=tfVals.filter(v=>(v>=50)===(result.bullish>=50)).length;
    result.signals.push({name:'Multi-timeframe agreement',vote:(agree/tfVals.length-0.5)*2*(result.bullish>=50?1:-1),weight:2,
      detail:Object.entries(timeframes).map(([t,v])=>`${t} ${v.bullish}% bullish`).join(' · ')});}
  return{symbol,timeframe:tf,source:main.source,meta,...result,timeframes,
    disclaimer:'Indicator-based estimate only. Analysis only, demo trading only, not financial advice.'};
}
async function scanPool(n=36){const coins=await allCoins();const top=coins.slice(0,n);
  const movers=[...coins].sort((a,b)=>Math.abs(b.change24h)-Math.abs(a.change24h)).slice(0,12);
  const seen=new Set(),pool=[];for(const c of[...top,...movers])if(!seen.has(c.symbol)){seen.add(c.symbol);pool.push(c);}return pool;}
async function mapLimit(items,limit,fn){const out=[];let i=0;await Promise.all(Array.from({length:limit},async()=>{while(i<items.length){const idx=i++;try{out[idx]=await fn(items[idx]);}catch(e){out[idx]=null;}}}));return out.filter(Boolean);}

async function marketScan(){const pool=await scanPool(36);
  const rows=await mapLimit(pool,6,async c=>{const d=await candles(c.symbol,'4h',150);
    const r=analyzeCandles(d.candles,{funding:c.funding});
    const reasons=r.signals.filter(s=>Math.abs(s.vote)>=0.5).slice(0,4).map(s=>s.detail);
    return{symbol:c.symbol,price:c.price,change24h:c.change24h,usdtVolume:c.usdtVolume,coinVolume:c.coinVolume,
      funding:c.funding,bullish:r.bullish,bearish:r.bearish,rsi:r.rsi,reasons};});
  const buying=rows.filter(r=>r.bullish>=58).sort((a,b)=>b.bullish-a.bullish).slice(0,15);
  const selling=rows.filter(r=>r.bearish>=58||r.rsi>=72||(r.funding!==null&&r.funding>0.0005)).sort((a,b)=>b.bearish-a.bearish).slice(0,15);
  return{buying,selling,scanned:rows.length,note:'Live 4h scan of most-traded coins and biggest movers. Estimates only, not financial advice.'};}
async function levelWatch(watchSymbols=[]){const pool=await scanPool(36);
  if(watchSymbols.length){const coins=await allCoins();
    for(const sym of watchSymbols)if(!pool.some(c=>c.symbol===sym)){const c=coins.find(x=>x.symbol===sym);if(c)pool.push(c);}}
  const rows=await mapLimit(pool,6,async c=>{const d=await candles(c.symbol,'4h',200);
    const st=levelState(d.candles);if(!st||!st.states.length)return null;
    const r=analyzeCandles(d.candles,{funding:c.funding});
    return{symbol:c.symbol,price:st.price,change24h:c.change24h,bullish:r.bullish,bearish:r.bearish,rsi:r.rsi,funding:c.funding,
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
  const earlyRows=await mapLimit(earlySel.pool,8,async c=>{const d=await candles(c.symbol,'15m',120);
    const r=scoreEarly(c,d.candles,earlySel.gainRank.get(c.symbol));
    return r?{...r,source:d.source}:null;});
  const early=earlyList(earlyRows);
  const {pool,gainRank}=revivalCandidates(coins,40);
  const rows=await mapLimit(pool,6,async c=>{const d=await candles(c.symbol,'1d',200);
    const r=scoreRevival(c,d.candles,gainRank.get(c.symbol));
    return r?{...r,source:d.source}:null;});
  const {revival,topGainers}=revivalLists(rows,coins);
  return{early,revival,topGainers,scanned:rows.length,earlyScanned:earlyRows.length,
    candidates:pool.length,earlyCandidates:earlySel.pool.length,listed:coins.length,
    rules:EARLY_RULES+' '+REVIVAL_RULES,earlyRules:EARLY_RULES,
    note:'Live scan of Binance spot (public data API, Gate.io spot fallback) plus Gate.io USDT perpetuals. Early detection runs automatically every 10 minutes while the app/page is open (first check on page load). Estimates only, not financial advice. Browser notifications work while the app/page is open or installed and running; there is no push server for fully-closed alerts.'};}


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
  try{const rows=await getJSON(`${GATE}/futures/usdt/tickers?contract=${symbol}_USDT`);
    const t=Array.isArray(rows)?rows[0]:null;if(!t||!t.total_size)return null;
    const contract=await getJSON(`${GATE}/futures/usdt/contracts/${symbol}_USDT`).catch(()=>null);
    const mult=contract?+contract.quanto_multiplier:null;
    return{contracts:+t.total_size,quantoMultiplier:mult,
      coinAmount:mult?Math.round(+t.total_size*mult):null,
      usdtApprox:(mult&&t.last)?Math.round(+t.total_size*mult*+t.last):null,
      longUsers:contract?contract.long_users:null,shortUsers:contract?contract.short_users:null};
  }catch(e){return null;}
}
async function resolveSymbol(raw){
  const q=String(raw||'BTC').trim().toUpperCase().replace(/USDT$/,'').replace(/[^A-Z0-9 ]/g,'');
  const coins=await allCoins().catch(()=>[]);
  const exact=coins.find(c=>c.symbol===q);
  if(exact)return{symbol:q,coins};
  // name search, e.g. "bitcoin" or "fight id", via CoinGecko search (CORS *, no key)
  try{const found=await getJSON(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`);
    for(const c of(found.coins||[])){const sym=String(c.symbol||'').toUpperCase();
      if(coins.some(x=>x.symbol===sym))return{symbol:sym,coins,resolvedFrom:q};}
  }catch(e){}
  const suggestions=coins.filter(c=>c.symbol.includes(q.replace(/ /g,''))).slice(0,8).map(c=>c.symbol);
  const err=new Error(`Coin "${q}" not found in Binance/Gate.io USDT listings.`+(suggestions.length?` Did you mean: ${suggestions.join(', ')}?`:''));
  err.status=404;err.suggestions=suggestions;throw err;
}
async function deep(rawSymbol){
  const {symbol,coins,resolvedFrom}=await resolveSymbol(rawSymbol);
  const meta=coins.find(c=>c.symbol===symbol)||null;
  const [main,daily,hourly,btcDaily,fund,oi]=await Promise.all([
    candles(symbol,'4h',200),
    candles(symbol,'1d',1000).catch(()=>candles(symbol,'1d',200)),
    candles(symbol,'1h',100).catch(()=>null),
    symbol==='BTC'?null:candles('BTC','1d',200).catch(()=>null),
    fundamentals(symbol),openInterest(symbol)]);
  const timeframes={};
  await Promise.all(['15m','1h','4h','1d'].map(async t=>{try{
    const d=t==='4h'?main:t==='1d'?{candles:daily.candles.slice(-200)}:await candles(symbol,t,150);
    const r=analyzeCandles(d.candles,{funding:meta?meta.funding:null});
    timeframes[t]={bullish:r.bullish,bearish:r.bearish,rsi:r.rsi};}catch(e){}}));
  const result=deepAnalysis({symbol,meta,candles4h:main.candles,daily:daily.candles,
    hourly:hourly?hourly.candles:null,btcDaily:btcDaily?btcDaily.candles:daily.candles,
    timeframes,fundamentals:fund,openInterest:oi,now:new Date()});
  return{...result,source:main.source,resolvedFrom:resolvedFrom||null};
}

const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webmanifest':'application/manifest+json','.json':'application/json','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  const json=(code,obj)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(obj));};
  try{
    if(url.pathname==='/api/coins')return json(200,{coins:await allCoins(),note:'Binance spot USDT pairs (Gate.io spot fallback where Binance is unreachable) plus USDT perpetuals mirrored via Gate.io. Stock/index/commodity contracts filtered by denylist — a few can still slip through.'});
    if(url.pathname==='/api/analyze'){const {symbol:sym}=await resolveSymbol(url.searchParams.get('symbol')||'BTC');
      const tf=['15m','1h','4h','1d'].includes(url.searchParams.get('tf'))?url.searchParams.get('tf'):'4h';
      return json(200,await analyze(sym,tf));}
    if(url.pathname==='/api/deep'){const raw=url.searchParams.get('symbol')||'BTC';
      return json(200,await cached('deep-'+raw.toUpperCase(),60000,()=>deep(raw)));}
    if(url.pathname==='/api/scan')return json(200,await cached('scan',120000,marketScan));
    if(url.pathname==='/api/levels'){const watch=(url.searchParams.get('watch')||'').toUpperCase().split(',').filter(x=>/^[A-Z0-9]{1,20}$/.test(x)).slice(0,20);
      return json(200,await cached('levels-'+watch.join(','),120000,()=>levelWatch(watch)));}
    if(url.pathname==='/api/revival')return json(200,await cached('revival',90000,revivalScan));
    if(url.pathname.startsWith('/api/'))return json(404,{error:'unknown endpoint'});
    const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
    const publicDir=path.join(__dirname,'public');
    const full=path.join(publicDir,path.normalize(file));
    if(!(full===publicDir||full.startsWith(publicDir+path.sep))||!fs.existsSync(full)||!fs.statSync(full).isFile()){res.writeHead(404);return res.end('Not found');}
    res.writeHead(200,{'Content-Type':MIME[path.extname(full)]||'text/plain',...(file==='sw.js'?{'Cache-Control':'no-cache','Service-Worker-Allowed':'/'}:{})});res.end(fs.readFileSync(full));
  }catch(e){json(e.status||500,{error:String(e.message||e),suggestions:e.suggestions||undefined});}
});
if(require.main===module)server.listen(PORT,()=>console.log(`Crypto Probability Analyzer: http://localhost:${PORT}`));
module.exports=server;
