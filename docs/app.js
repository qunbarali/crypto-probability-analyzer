'use strict';
/* Crypto Probability Analyzer — static GitHub Pages version.
   Runs entirely in the browser: live public data fetched with fetch(), no API
   keys, no server. Indicator/analysis logic ported from lib/indicators.js and
   lib/analysis.js in this repo. Analysis only, not financial advice. */

// ---- Indicators (ported from lib/indicators.js) ----
const avg=a=>a.reduce((s,x)=>s+x,0)/(a.length||1);
function emaSeries(v,p){const k=2/(p+1);let e=v[0];return v.map(x=>e=x*k+e*(1-k));}
const last=a=>a[a.length-1];
function rsi(c,p=14){if(c.length<p+1)return 50;let g=0,l=0;for(let i=c.length-p;i<c.length;i++){const d=c[i]-c[i-1];if(d>0)g+=d;else l-=d;}if(l===0)return 100;const rs=(g/p)/(l/p);return 100-100/(1+rs);}
function atr(candles,p=14){const trs=[];for(let i=1;i<candles.length;i++){const c=candles[i],pc=candles[i-1].c;trs.push(Math.max(c.h-c.l,Math.abs(c.h-pc),Math.abs(c.l-pc)));}return avg(trs.slice(-p));}
function macd(c){const f=emaSeries(c,12),s=emaSeries(c,26);const line=f.map((x,i)=>x-s[i]);const sig=emaSeries(line,9);return{macd:last(line),signal:last(sig),hist:last(line)-last(sig)};}
function bollinger(c,p=20){const s=c.slice(-p),m=avg(s);const sd=Math.sqrt(avg(s.map(x=>(x-m)**2)));return{mid:m,upper:m+2*sd,lower:m-2*sd,pctB:sd?(last(c)-(m-2*sd))/(4*sd):0.5};}
function stochastic(candles,p=14){const s=candles.slice(-p);const hh=Math.max(...s.map(x=>x.h)),ll=Math.min(...s.map(x=>x.l));const k=hh===ll?50:100*(last(candles).c-ll)/(hh-ll);const ks=[];for(let i=Math.max(0,candles.length-5);i<candles.length;i++){const w=candles.slice(Math.max(0,i-p+1),i+1);const h=Math.max(...w.map(x=>x.h)),l=Math.min(...w.map(x=>x.l));ks.push(h===l?50:100*(candles[i].c-l)/(h-l));}return{k,d:avg(ks.slice(-3))};}
function adx(candles,p=14){let tr=0,pdm=0,mdm=0;const s=candles.slice(-p-1);for(let i=1;i<s.length;i++){const up=s[i].h-s[i-1].h,dn=s[i-1].l-s[i].l;pdm+=up>dn&&up>0?up:0;mdm+=dn>up&&dn>0?dn:0;tr+=Math.max(s[i].h-s[i].l,Math.abs(s[i].h-s[i-1].c),Math.abs(s[i].l-s[i-1].c));}const pdi=tr?100*pdm/tr:0,mdi=tr?100*mdm/tr:0;const dx=(pdi+mdi)?100*Math.abs(pdi-mdi)/(pdi+mdi):0;return{adx:dx,plusDI:pdi,minusDI:mdi};}
function vwap(candles){let pv=0,v=0;for(const c of candles.slice(-50)){const tp=(c.h+c.l+c.c)/3;pv+=tp*(c.quoteVolume||c.volume*c.c);v+=(c.quoteVolume||c.volume*c.c);}return v?pv/v:last(candles).c;}
function obv(candles){let o=0;const series=[0];for(let i=1;i<candles.length;i++){o+=candles[i].c>candles[i-1].c?candles[i].volume:candles[i].c<candles[i-1].c?-candles[i].volume:0;series.push(o);}return{value:o,ema:last(emaSeries(series,20))};}
function ichimoku(candles){const mid=(n)=>{const s=candles.slice(-n);return (Math.max(...s.map(x=>x.h))+Math.min(...s.map(x=>x.l)))/2;};return{tenkan:mid(9),kijun:mid(26)};}
function divergence(candles){const c=candles.map(x=>x.c);const rNow=rsi(c),rPrev=rsi(c.slice(0,-10));const pNow=last(c),pPrev=c[c.length-11]||pNow;if(pNow<pPrev&&rNow>rPrev+3)return'bullish';if(pNow>pPrev&&rNow<rPrev-3)return'bearish';return'none';}
function candlePattern(candles){const c=last(candles),p=candles[candles.length-2];if(!p)return'none';const body=Math.abs(c.c-c.o),range=c.h-c.l||1e-12;const upper=c.h-Math.max(c.c,c.o),lower=Math.min(c.c,c.o)-c.l;if(body/range<0.1)return'doji';if(c.c>c.o&&p.c<p.o&&c.c>=p.o&&c.o<=p.c)return'bullish engulfing';if(c.c<c.o&&p.c>p.o&&c.c<=p.o&&c.o>=p.c)return'bearish engulfing';if(lower>2*body&&upper<body)return'hammer';if(upper>2*body&&lower<body)return'shooting star';return'none';}
// Strong S/R: swing highs/lows clustered within 0.5 ATR, touches >= 2
function strongLevels(candles){const a=atr(candles)||last(candles).c*0.01;const pts=[];for(let i=2;i<candles.length-2;i++){const c=candles[i];if(c.h>=candles[i-1].h&&c.h>=candles[i+1].h&&c.h>=candles[i-2].h&&c.h>=candles[i+2].h)pts.push({price:c.h,type:'resistance'});if(c.l<=candles[i-1].l&&c.l<=candles[i+1].l&&c.l<=candles[i-2].l&&c.l<=candles[i+2].l)pts.push({price:c.l,type:'support'});}const clusters=[];for(const pt of pts){const cl=clusters.find(x=>x.type===pt.type&&Math.abs(x.price-pt.price)<=0.5*a);if(cl){cl.touches++;cl.price=(cl.price*(cl.touches-1)+pt.price)/cl.touches;}else clusters.push({price:pt.price,type:pt.type,touches:1});}return clusters.filter(x=>x.touches>=2).sort((x,y)=>x.price-y.price);}
const I={avg,emaSeries,last,rsi,atr,macd,bollinger,stochastic,adx,vwap,obv,ichimoku,divergence,candlePattern,strongLevels};

// ---- Analysis (ported from lib/analysis.js) ----
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function analyzeCandles(candles,opts={}){
  const closes=candles.map(c=>c.c),price=I.last(closes),a=I.atr(candles)||price*0.01;
  const ema7=I.last(I.emaSeries(closes,7)),ema25=I.last(I.emaSeries(closes,25)),ema99=I.last(I.emaSeries(closes,99));
  const r=I.rsi(closes),m=I.macd(closes),bb=I.bollinger(closes),st=I.stochastic(candles),ad=I.adx(candles);
  const vw=I.vwap(candles),ob=I.obv(candles),ich=I.ichimoku(candles),div=I.divergence(candles),pat=I.candlePattern(candles);
  const vols=candles.map(c=>c.quoteVolume||c.volume*c.c);
  const volNow=I.avg(vols.slice(-5)),volPrev=I.avg(vols.slice(-25,-5))||volNow;
  const volTrend=volPrev?(volNow/volPrev-1)*100:0;
  const mom=closes.length>10?(price/closes[closes.length-11]-1)*100:0;
  const levels=I.strongLevels(candles);
  const sup=[...levels].filter(l=>l.price<price).pop(),res=levels.find(l=>l.price>price);
  const funding=opts.funding??null;
  const S=[];const add=(name,vote,weight,detail)=>S.push({name,vote:clamp(vote,-1,1),weight,detail});
  add('EMA trend',(price>ema7?0.4:price<ema7?-0.4:0)+(ema7>ema25?0.3:-0.3)+(price>ema99?0.3:-0.3),3,`Price vs EMA7/25/99: ${ema7.toPrecision(5)} / ${ema25.toPrecision(5)} / ${ema99.toPrecision(5)}`);
  add('RSI',r>70?-0.6:r>55?0.5:r<30?0.6:r<45?-0.5:0.1,2,`RSI ${r.toFixed(1)}${r>70?' (overbought)':r<30?' (oversold)':''}`);
  add('MACD',m.hist>0?0.7:-0.7,2,`MACD histogram ${m.hist>0?'positive':'negative'}`);
  add('Momentum',clamp(mom/10,-1,1),1.5,`10-candle momentum ${mom.toFixed(2)}%`);
  add('Volume trend',clamp(volTrend/100,-1,1)*(mom>=0?1:-1),1.5,`Recent volume ${volTrend>=0?'+':''}${volTrend.toFixed(0)}% vs earlier average`);
  add('Bollinger Bands',bb.pctB>1?-0.6:bb.pctB<0?0.6:clamp((bb.pctB-0.5)*1.2,-0.6,0.6),1,`%B ${bb.pctB.toFixed(2)}`);
  if(funding!==null)add('Funding rate',funding>0.001?-0.8:funding>0.0003?-0.4:funding<-0.0003?0.5:0.1,1.5,`Funding ${(funding*100).toFixed(4)}%${funding>0.0003?' — longs crowded, paying shorts':''}`);
  add('ADX trend strength',(ad.plusDI>ad.minusDI?1:-1)*clamp(ad.adx/40,0.1,1),2,`ADX ${ad.adx.toFixed(1)}, +DI ${ad.plusDI.toFixed(1)} / -DI ${ad.minusDI.toFixed(1)}`);
  add('Stochastic',st.k>80?-0.6:st.k<20?0.6:st.k>st.d?0.4:-0.4,1,`Stochastic %K ${st.k.toFixed(1)}, %D ${st.d.toFixed(1)}`);
  add('VWAP position',price>vw?0.6:-0.6,1.5,`Price ${(((price-vw)/vw)*100).toFixed(2)}% vs VWAP`);
  add('OBV money flow',ob.value>ob.ema?0.6:-0.6,1.5,ob.value>ob.ema?'OBV above its average — buying pressure':'OBV below its average — selling pressure');
  add('Ichimoku',ich.tenkan>ich.kijun?0.6:-0.6,1.5,`Tenkan ${ich.tenkan>ich.kijun?'above':'below'} Kijun`);
  add('RSI divergence',div==='bullish'?0.8:div==='bearish'?-0.8:0,1.5,div==='none'?'No RSI divergence':`${div} RSI divergence`);
  const patVote=/bullish|hammer/.test(pat)?0.7:/bearish|shooting/.test(pat)?-0.7:0;
  add('Candlestick pattern',patVote,1,`Latest pattern: ${pat}`);
  let srVote=0,srDetail='No strong level nearby';
  if(sup&&res){const dS=(price-sup.price)/a,dR=(res.price-price)/a;srVote=clamp((dS-dR)/4,-0.6,0.6);srDetail=`Support ${sup.price.toPrecision(5)} (${sup.touches} touches, ${dS.toFixed(2)} ATR away), resistance ${res.price.toPrecision(5)} (${res.touches} touches, ${dR.toFixed(2)} ATR away)`;}
  else if(sup){srDetail=`Nearest strong support ${sup.price.toPrecision(5)} (${sup.touches} touches)`;srVote=0.2;}
  else if(res){srDetail=`Nearest strong resistance ${res.price.toPrecision(5)} (${res.touches} touches)`;srVote=-0.2;}
  add('Support/resistance proximity',srVote,1.5,srDetail);
  const wsum=S.reduce((s,x)=>s+x.weight,0),score=S.reduce((s,x)=>s+x.vote*x.weight,0)/wsum;
  const bullish=Math.round(clamp(50+score*45,5,95));
  // Probability ladder: strong levels first, filled with ATR steps; chance decays with distance, tilted by score
  function ladder(dir){const out=[];const lv=levels.filter(l=>(dir>0?l.price>price:l.price<price)&&Math.abs(l.price-price)<=6*a).sort((x,y)=>dir>0?x.price-y.price:y.price-x.price);
    for(const l of lv.slice(0,4))out.push({price:l.price,touches:l.touches});
    let step=1;while(out.length<4){const p=price+dir*a*step*1.5;if(!out.some(o=>Math.abs(o.price-p)<0.4*a))out.push({price:p,touches:0});step++;}
    out.sort((x,y)=>dir>0?x.price-y.price:y.price-x.price);
    return out.slice(0,4).map(o=>{const dist=Math.abs(o.price-price)/a;const base=88*Math.exp(-0.45*dist);const tilt=1+dir*score*0.35;return{price:o.price,touches:o.touches,chance:Math.round(clamp(base*tilt,3,95))};});}
  return{price,bullish,bearish:100-bullish,score,atr:a,rsi:r,adx:ad.adx,stochK:st.k,vwapDistPct:((price-vw)/vw)*100,
    ema7,ema25,ema99,funding,volTrendPct:volTrend,signals:S,levels,
    nearestSupport:sup||null,nearestResistance:res||null,ladderUp:ladder(1),ladderDown:ladder(-1)};
}
// Level Watch state for one coin on closed 4h candles
function levelState(candles){
  const closed=candles.slice(0,-1); // drop still-forming candle
  if(closed.length<30)return null;
  const price=I.last(closed).c,a=I.atr(closed)||price*0.01,levels=I.strongLevels(closed);
  const vols=closed.map(c=>c.quoteVolume||c.volume*c.c);
  const avgVol=I.avg(vols.slice(-21,-1))||1,lastVol=I.last(vols),volMult=lastVol/avgVol;
  const prev=I.last(closed.slice(0,-1)).c;
  const states=[];
  for(const l of levels){
    const dist=(price-l.price)/a; // + above level, - below
    const wasAbove=prev>=l.price,isAbove=price>=l.price;
    if(l.type==='resistance'&&!wasAbove&&dist>=0.25)states.push({kind:'resistance_break',level:l,distanceAtr:dist,volMult,volumeConfirmed:volMult>=1.5});
    else if(l.type==='support'&&wasAbove&&dist<=-0.25)states.push({kind:'support_break',level:l,distanceAtr:dist,volMult,volumeConfirmed:volMult>=1.5});
    else if(Math.abs(dist)<=0.8&&((l.type==='support'&&isAbove)||(l.type==='resistance'&&!isAbove)))
      states.push({kind:l.type==='support'?'near_support':'near_resistance',level:l,distanceAtr:dist,volMult,volumeConfirmed:volMult>=1.5});
    else if(Math.abs(dist)<=0.8&&((l.type==='resistance'&&isAbove)||(l.type==='support'&&!isAbove)))
      states.push({kind:l.type==='resistance'?'resistance_retest':'support_retest',level:l,distanceAtr:dist,volMult,volumeConfirmed:volMult>=1.5});
  }
  // keep the closest state per kind
  const byKind={};for(const s of states){if(!byKind[s.kind]||Math.abs(s.distanceAtr)<Math.abs(byKind[s.kind].distanceAtr))byKind[s.kind]=s;}
  return{price,atr:a,states:Object.values(byKind)};
}


// ---- Data layer (browser fetch, no API keys) ----
// Perpetuals + funding: Gate.io public USDT perpetual API (Access-Control-Allow-Origin: *,
// verified with a github.io Origin). Mirrors the Binance perp universe; Binance futures
// API is geo-blocked in some regions (HTTP 451) and sends no CORS header there.
// Spot: Binance public data API (data-api.binance.vision, CORS *), Gate.io spot fallback.
const GATE='https://api.gateio.ws/api/v4';
const DENYLIST=new Set(['NVDA','NVDAB','TSLA','TSLAB','SPY','QQQ','COIN','MSTR','MSTRB','SOXL','SKHYNIX','OPENAI','WDC','AAPL','MSFT','AMZN','GOOGL','GOOG','META','AMD','INTC','NFLX','BABA','XAU','XAG','WTI','BRENT','USOIL','UKOIL','NATGAS','SPX','NDX','DJI','VIX','EUR','GBP','JPY','SOXS','CL','BZ','MU','EWY','SPCX','SKHY','SNDK','DRAM','ITA','MRVL','HOOD','TQQQ','TQQQX','SQQQ','PLTR','AVGO','ORCL','SMCI']);
const STABLES=new Set(['USDC','FDUSD','DAI','TUSD','USDP','PYUSD','USDD','FRAX','LUSD','GUSD','BUSD','USD1','USDE']);
const isDenied=sym=>DENYLIST.has(sym)||STABLES.has(sym)||/(3L|3S|5L|5S)$/.test(sym);
async function getJSON(url){const r=await fetch(url);if(!r.ok)throw new Error(r.status+' '+url);return r.json();}
const _cache=new Map();
async function cached(key,ttl,fn){const hit=_cache.get(key);if(hit&&Date.now()-hit.t<ttl)return hit.v;const v=await fn();_cache.set(key,{t:Date.now(),v});return v;}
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
async function coinsData(){return{coins:await allCoins(),note:'Binance spot USDT pairs via Binance public data API (Gate.io spot fallback where Binance is unreachable) plus USDT perpetuals mirrored via Gate.io, fetched live in your browser. Stock/index/commodity contracts filtered by denylist — a few can still slip through.'};}
async function candles(symbol,interval,limit=200){
  try{const rows=await getJSON(`${GATE}/futures/usdt/candlesticks?contract=${symbol}_USDT&interval=${interval}&limit=${limit}`);
    if(Array.isArray(rows)&&rows.length>=30)return{source:'Gate.io USDT perpetual',candles:rows.map(r=>({t:r.t,o:+r.o,h:+r.h,l:+r.l,c:+r.c,volume:+r.v,quoteVolume:+r.sum}))};}
  catch(e){/* fall through to spot */}
  const rows=await getJSON(`${GATE}/spot/candlesticks?currency_pair=${symbol}_USDT&interval=${interval}&limit=${limit}`);
  return{source:'Gate.io spot',candles:rows.map(r=>({t:+r[0],quoteVolume:+r[1],c:+r[2],h:+r[3],l:+r[4],o:+r[5],volume:+r[6]}))};
}
async function analyzeSymbol(symbol,tf='4h'){
  const coins=await allCoins().catch(()=>[]);const meta=coins.find(c=>c.symbol===symbol)||null;
  const main=await candles(symbol,tf);
  const result=analyzeCandles(main.candles,{funding:meta?meta.funding:null});
  const timeframes={};
  for(const t of['15m','1h','4h','1d']){try{const d=t===tf?main:await candles(symbol,t,150);
    const r=analyzeCandles(d.candles,{funding:meta?meta.funding:null});timeframes[t]={bullish:r.bullish,bearish:r.bearish,rsi:r.rsi};}catch(e){}}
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
  return{buying,selling,scanned:rows.length,note:'Live 4h scan of most-traded coins and biggest movers, computed in your browser. Estimates only, not financial advice.'};}
const marketScanCached=()=>cached('scan',120000,marketScan);
async function levelWatchRaw(){const pool=await scanPool(36);
  // include watchlist coins in the scan pool
  try{const watch=JSON.parse(localStorage.getItem('watchlist')||'[]');
    const coins=await allCoins();
    for(const s of watch)if(!pool.some(c=>c.symbol===s)){const c=coins.find(x=>x.symbol===s);if(c)pool.push(c);}}catch(e){}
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
const levelWatch=()=>cached('levels',120000,levelWatchRaw);

// ---- Dead Coin Revival / Top Gainers (same logic as lib/revival.js) ----
const _clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const _median=a=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y);return s[Math.floor(s.length/2)];};
function revivalCandidates(coins,n=48){
  const liquid=coins.filter(c=>c.price>0&&(c.usdtVolume||0)>=50000&&c.change24h!=null);
  const byGain=[...liquid].sort((a,b)=>b.change24h-a.change24h);
  const gainRank=new Map(byGain.map((c,i)=>[c.symbol,i+1]));
  return{pool:byGain.filter(c=>c.change24h>=3).slice(0,n),gainRank};
}
function scoreRevival(coin,candles,gainRank){
  if(!candles||candles.length<35)return null;
  const qv=candles.map(c=>c.quoteVolume||c.volume*c.c);
  const prior=qv.slice(-32,-2);
  const priorAvgDailyVolume=avg(prior),priorMedianDailyVolume=_median(prior);
  const base=Math.max(priorMedianDailyVolume,priorAvgDailyVolume*0.5,1);
  const volumeMultiple=(coin.usdtVolume||0)/base;
  const closes=candles.map(c=>c.c);
  const flatBase=closes[closes.length-32]||closes[0];
  const prior30dChangePct=flatBase?(closes[closes.length-3]/flatBase-1)*100:0;
  const priorRange=candles.slice(-32,-2);
  const priorHigh=Math.max(...priorRange.map(c=>c.h)),priorLow=Math.min(...priorRange.map(c=>c.l));
  const priorRangePct=priorLow?(priorHigh/priorLow-1)*100:0;
  const recentHigh=Math.max(...candles.map(c=>c.h));
  const highBeforeToday=Math.max(...candles.slice(0,-1).map(c=>c.h));
  const price=coin.price;
  const distanceToRecentHighPct=recentHigh?(price/recentHigh-1)*100:0;
  const isNewRecentHigh=price>=highBeforeToday*0.999;
  const nearRecentHigh=distanceToRecentHighPct>=-5;
  const wasQuiet=priorAvgDailyVolume<1000000;
  const wasFlat=Math.abs(prior30dChangePct)<25&&priorRangePct<60;
  const volScore=_clamp(Math.log2(Math.max(volumeMultiple,1))/4,0,1)*35;
  const gainScore=_clamp((coin.change24h||0)/40,0,1)*25;
  const quietScore=(wasQuiet?_clamp(1-Math.log10(Math.max(priorAvgDailyVolume,1000)/1000)/3,0.25,1):0.1)*15;
  const flatScore=(wasFlat?_clamp(1-Math.abs(prior30dChangePct)/50,0.3,1):0.15)*10;
  const highScore=(isNewRecentHigh?1:nearRecentHigh?0.75:_clamp(1+distanceToRecentHighPct/50,0,0.6))*15;
  const revivalScore=Math.round(volScore+gainScore+quietScore+flatScore+highScore);
  const reasons=[];
  if(volumeMultiple>=2)reasons.push(`Volume ${volumeMultiple.toFixed(1)}x its prior ~30-day daily average`);
  if(coin.change24h>=5)reasons.push(`Up ${coin.change24h.toFixed(1)}% in 24h (gainer rank #${gainRank||'—'})`);
  if(wasQuiet)reasons.push(`Was quiet before: ~$${Math.round(priorAvgDailyVolume).toLocaleString()} average daily volume`);
  if(wasFlat)reasons.push(`Was flat before: ${prior30dChangePct>=0?'+':''}${prior30dChangePct.toFixed(1)}% in the prior ~30 days`);
  if(isNewRecentHigh)reasons.push(`At/above its recent high (${candles.length}-day candle history — not a verified all-time high)`);
  else if(nearRecentHigh)reasons.push(`Near its recent high (${Math.abs(distanceToRecentHighPct).toFixed(1)}% below, ${candles.length}-day history)`);
  return{symbol:coin.symbol,price,change24h:coin.change24h,gainRank:gainRank||null,
    usdtVolume:coin.usdtVolume,coinVolume:coin.coinVolume,funding:coin.funding??null,perp:!!coin.perp,spot:!!coin.spot,
    volumeMultiple:+volumeMultiple.toFixed(2),priorAvgDailyVolume:Math.round(priorAvgDailyVolume),
    prior30dChangePct:+prior30dChangePct.toFixed(2),recentHigh,
    distanceToRecentHighPct:+distanceToRecentHighPct.toFixed(2),isNewRecentHigh,nearRecentHigh,wasQuiet,wasFlat,
    revivalScore,reasons,alertWorthy:revivalScore>=60||((coin.change24h||0)>=15&&volumeMultiple>=3)};
}

/* Early activity: dead/quiet coins waking up BEFORE the gainers page.
   Same logic as lib/revival.js. Whale-size = volume proxy only, public APIs
   do not identify wallets. */
function earlyCandidates(coins,nowMs=Date.now()){
  const liquid=coins.filter(c=>c.price>0&&(c.usdtVolume||0)>=20000&&c.change24h!=null);
  const byGain=[...coins.filter(c=>c.price>0&&(c.usdtVolume||0)>=50000&&c.change24h!=null)]
    .sort((a,b)=>b.change24h-a.change24h);
  const gainRank=new Map(byGain.map((c,i)=>[c.symbol,i+1]));
  const modest=liquid.filter(c=>c.change24h>=0.5&&c.change24h<=12&&(c.usdtVolume||0)>=50000)
    .sort((a,b)=>b.change24h-a.change24h).slice(0,40);
  const quietBand=liquid.filter(c=>(c.usdtVolume||0)<=5000000&&c.change24h>=-5&&c.change24h<=10)
    .sort((a,b)=>(b.usdtVolume||0)-(a.usdtVolume||0)).slice(0,40);
  const dead=liquid.filter(c=>(c.usdtVolume||0)<=1000000&&Math.abs(c.change24h)<5)
    .sort((a,b)=>a.symbol.localeCompare(b.symbol));
  const offset=dead.length?(Math.floor(nowMs/600000)*32)%dead.length:0; // rotate every 10-min check
  const rotating=dead.slice(offset,offset+32);
  const seen=new Set(),pool=[];
  for(const c of[...modest,...quietBand,...rotating])
    if(!seen.has(c.symbol)){seen.add(c.symbol);pool.push(c);}
  return{pool,gainRank,deadListed:dead.length};
}
function scoreEarly(coin,candles,gainRank){
  if(!candles||candles.length<40)return null;
  const qv=candles.map(c=>c.quoteVolume||c.volume*c.c);
  const closed=candles.slice(0,-1),cqv=qv.slice(0,-1);
  const prior=cqv.slice(-84,-4);
  if(prior.length<24)return null;
  const base=Math.max(_median(prior),avg(prior)*0.5,1);
  const lastClosed=cqv[cqv.length-1],forming=qv[qv.length-1];
  const peakCandle=Math.max(lastClosed,forming);
  const spike=peakCandle/base,spikeClosed=lastClosed/base,spikeForming=forming/base;
  const recent3=cqv.slice(-3).reduce((s,x)=>s+x,0),prior3=cqv.slice(-6,-3).reduce((s,x)=>s+x,0);
  const acceleration=prior3>0?recent3/prior3:0;
  const priorDailyEst=base*96;
  const maxCandle4=Math.max(...qv.slice(-4));
  const whaleMultiple=maxCandle4/base;
  const whaleSize=maxCandle4>=Math.max(25000,8*base)||maxCandle4>=250000;
  const move1h=closed.length>4&&closed[closed.length-5].c?(closed[closed.length-1].c/closed[closed.length-5].c-1)*100:0;
  const move15m=closed.length>1&&closed[closed.length-2].c?(closed[closed.length-1].c/closed[closed.length-2].c-1)*100:0;
  const change24h=coin.change24h||0;
  const stage=(change24h>=15||(gainRank&&gainRank<=15))?'Gainer (late)':change24h>=10?'Waking':'Early';
  const spikeScore=_clamp(Math.log2(Math.max(spike,1))/5,0,1)*40;
  const accelScore=_clamp((acceleration-1)/3,0,1)*15;
  const quietScore=_clamp(1-Math.log10(Math.max(priorDailyEst,10000)/10000)/2.7,0,1)*15;
  const priceScore=(change24h>=-2&&change24h<=8?1:change24h>8&&change24h<=15?0.55:change24h>15?0.2:0.35)*15;
  const whaleScore=(whaleSize?1:_clamp(whaleMultiple/8,0,0.8))*15;
  const earlyScore=Math.round(spikeScore+accelScore+quietScore+priceScore+whaleScore);
  const reasons=[];
  reasons.push(`15m volume ${spike.toFixed(1)}x its quiet 15m average (${forming>=lastClosed?'still-forming':'just-closed'} candle $${Math.round(peakCandle).toLocaleString()})`);
  if(acceleration>=1.8)reasons.push(`Volume accelerating: last 3 closed 15m candles ${acceleration.toFixed(1)}x the 3 before`);
  if(whaleSize)reasons.push(`Whale-size volume: $${Math.round(maxCandle4).toLocaleString()} in one 15m candle (${whaleMultiple.toFixed(1)}x its quiet average) — volume proxy only, not verified whale-wallet tracking`);
  reasons.push(`Was quiet: ~$${Math.round(priorDailyEst).toLocaleString()}/day baseline volume; price move so far ${change24h>=0?'+':''}${change24h.toFixed(2)}% in 24h, ${move1h>=0?'+':''}${move1h.toFixed(2)}% in the last hour`);
  return{symbol:coin.symbol,price:coin.price,change24h:coin.change24h,gainRank:gainRank||null,
    usdtVolume:coin.usdtVolume,coinVolume:coin.coinVolume,funding:coin.funding??null,perp:!!coin.perp,spot:!!coin.spot,
    stage,earlyScore,spikeMultiple:+spike.toFixed(2),spikeClosed:+spikeClosed.toFixed(2),spikeForming:+spikeForming.toFixed(2),
    acceleration:+acceleration.toFixed(2),peakCandleUsdt:Math.round(peakCandle),
    quietBaseline15mUsdt:Math.round(base),priorDailyEstUsdt:Math.round(priorDailyEst),
    whaleSize,whaleMultiple:+whaleMultiple.toFixed(2),maxCandleUsdt:Math.round(maxCandle4),
    move1hPct:+move1h.toFixed(2),move15mPct:+move15m.toFixed(2),reasons,
    alertWorthy:stage!=='Gainer (late)'&&spike>=3&&peakCandle>=15000&&(earlyScore>=55||whaleSize)};
}
function earlyList(rows){
  return rows.filter(Boolean)
    .filter(r=>r.priorDailyEstUsdt<=5000000&&r.spikeMultiple>=2.5&&r.peakCandleUsdt>=5000
      &&(r.change24h||0)>=-5&&r.move1hPct>=-2&&r.earlyScore>=35)
    .sort((a,b)=>b.earlyScore-a.earlyScore).slice(0,25);
}
const EARLY_RULES='Early activity: dead/quiet listed coins (quiet baseline up to ~$5M/day) watched on 15m candles for first activity before they reach the top gainers — latest forming/just-closed 15m volume vs the coin\'s own quiet 15m average (median of ~20h of prior candles), volume acceleration across consecutive candles, and whale-size single-candle notional. Whale-size is a volume proxy only; public APIs do not identify wallets, so it is not verified whale-wallet tracking. Stage: Early = 24h move under +10%, Waking = +10% to +15%, Gainer (late) = +15% or top-15 gainer. Early score 0-100 blends spike size, acceleration, prior quietness, small price move so far, and whale-size volume. Detection runs automatically every 10 minutes while the app/page is open (first check on page load).';

async function revivalScanRaw(){const coins=await allCoins();
  const earlySel=earlyCandidates(coins);
  const earlyRows=await mapLimit(earlySel.pool,8,async c=>{const d=await candles(c.symbol,'15m',120);
    const r=scoreEarly(c,d.candles,earlySel.gainRank.get(c.symbol));
    return r?{...r,source:d.source}:null;});
  const early=earlyList(earlyRows);
  const {pool,gainRank}=revivalCandidates(coins,40);
  const rows=await mapLimit(pool,6,async c=>{const d=await candles(c.symbol,'1d',200);
    const r=scoreRevival(c,d.candles,gainRank.get(c.symbol));
    return r?{...r,source:d.source}:null;});
  const scored=rows.filter(Boolean).sort((a,b)=>b.revivalScore-a.revivalScore);
  const revival=scored.filter(r=>r.volumeMultiple>=1.8&&(r.change24h||0)>=5&&r.revivalScore>=35).slice(0,25);
  const liquid=coins.filter(c=>c.price>0&&(c.usdtVolume||0)>=50000&&c.change24h!=null).sort((a,b)=>b.change24h-a.change24h);
  const bySymbol=new Map(scored.map(r=>[r.symbol,r]));
  const topGainers=liquid.slice(0,15).map((c,i)=>{const r=bySymbol.get(c.symbol);
    return{symbol:c.symbol,price:c.price,change24h:c.change24h,gainRank:i+1,usdtVolume:c.usdtVolume,
      coinVolume:c.coinVolume,perp:!!c.perp,spot:!!c.spot,volumeMultiple:r?r.volumeMultiple:null,
      revivalScore:r?r.revivalScore:null,distanceToRecentHighPct:r?r.distanceToRecentHighPct:null,
      isNewRecentHigh:r?r.isNewRecentHigh:null};});
  return{early,revival,topGainers,scanned:rows.length,earlyScanned:earlyRows.length,
    candidates:pool.length,earlyCandidates:earlySel.pool.length,listed:coins.length,
    rules:EARLY_RULES+' Dead Coin Revival: coins that were quiet/flat before (low prior ~30-day average daily volume, small prior price move) and suddenly get volume + price hype. Volume multiple = 24h USDT volume vs prior ~30-day daily average (median-based). Recent high = highest daily candle in the fetched history (up to 200 days) — public candle APIs do not give a verified all-time high, so it is not labelled ATH. Revival score 0-100 blends volume surge, 24h gain, prior quietness, prior flatness and closeness to the recent high.',
    note:'Live scan in your browser: Binance spot via public data API (Gate.io spot fallback) plus Gate.io USDT perpetuals. Early detection runs automatically every 10 minutes while the app/page is open (first check on page load). Estimates only, not financial advice.'};}
const revivalScan=()=>cached('revival',90000,revivalScanRaw);


// ---- UI ----
const $=s=>document.querySelector(s);
const fmt=(n,d=5)=>n==null?'—':Number(n).toPrecision(d);
const money=n=>n==null?'—':'$'+Number(n).toLocaleString(undefined,{maximumFractionDigits:0});
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
/* Static GitHub Pages version: all data fetched in-browser, analysis runs locally. */

// Tabs
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{
  document.querySelectorAll('nav button').forEach(x=>x.classList.toggle('active',x===b));
  ['analyzer','levels','scan','revival','coins'].forEach(t=>$('#tab-'+t).hidden=t!==b.dataset.tab);
  if(b.dataset.tab==='levels')loadLevels();if(b.dataset.tab==='scan')loadScan();if(b.dataset.tab==='revival')loadRevival(false);if(b.dataset.tab==='coins')loadCoins();});

// Analyzer
let recent=JSON.parse(localStorage.getItem('recent')||'["BTC"]');
function renderRecent(){$('#recent').innerHTML=recent.map(s=>`<button class="chip" onclick="analyze('${s}')">${s}</button>`).join('');}
async function runAnalyze(sym){
  sym=(sym||$('#symbol').value).toUpperCase().replace(/USDT$/,'');$('#symbol').value=sym;
  $('#result').textContent='Analyzing '+sym+'…';
  try{const d=await analyzeSymbol(sym,$('#tf').value);
    recent=[sym,...recent.filter(x=>x!==sym)].slice(0,10);localStorage.setItem('recent',JSON.stringify(recent));renderRecent();
    const m=d.meta||{};
    const ladder=(rows,cls)=>rows.map(r=>`<tr><td>${fmt(r.price)}</td><td class="${cls}">${r.chance}%</td><td>${r.touches?r.touches+' touches':'ATR step'}</td></tr>`).join('');
    $('#result').innerHTML=`
    <h2>${esc(d.symbol)}/USDT — ${fmt(d.price)} <span class="badge">${esc(d.source)}</span></h2>
    <div class="bar"><div class="bull" style="width:${d.bullish}%">Bullish ${d.bullish}%</div><div class="bear" style="width:${d.bearish}%">Bearish ${d.bearish}%</div></div>
    <p>24h change: <b class="${m.change24h>=0?'pos':'neg'}">${m.change24h==null?'—':m.change24h.toFixed(2)+'%'}</b> ·
    USDT volume (money): <b>${money(m.usdtVolume)}</b> · Coin volume: <b>${m.coinVolume==null?'—':Number(m.coinVolume).toLocaleString(undefined,{maximumFractionDigits:0})} ${esc(d.symbol)}</b> ·
    Funding: <b>${d.funding==null?'—':(d.funding*100).toFixed(4)+'%'}</b></p>
    <p>RSI ${d.rsi.toFixed(1)} · ADX ${d.adx.toFixed(1)} · Stochastic ${d.stochK.toFixed(1)} · VWAP distance ${d.vwapDistPct.toFixed(2)}% ·
    Timeframes: ${Object.entries(d.timeframes).map(([t,v])=>`${t} ${v.bullish}% bullish`).join(' · ')}</p>
    <div class="grid"><div><h3>Bullish ladder — chance of reaching</h3><table><tr><th>Price</th><th>Chance</th><th>Basis</th></tr>${ladder(d.ladderUp,'pos')}</table></div>
    <div><h3>Bearish ladder — chance of reaching</h3><table><tr><th>Price</th><th>Chance</th><th>Basis</th></tr>${ladder(d.ladderDown,'neg')}</table></div></div>
    <h3>Signals (${d.signals.length})</h3><table><tr><th>Signal</th><th>Lean</th><th>Detail</th></tr>
    ${d.signals.map(s=>`<tr><td>${esc(s.name)}</td><td class="${s.vote>0.1?'pos':s.vote<-0.1?'neg':''}">${s.vote>0.1?'Bullish':s.vote<-0.1?'Bearish':'Neutral'}</td><td>${esc(s.detail)}</td></tr>`).join('')}</table>
    <p class="sub">${esc(d.disclaimer)}</p>`;
  }catch(e){$('#result').textContent='Error: '+e.message;}
}
$('#analyze-form').onsubmit=e=>{e.preventDefault();runAnalyze();};

// Watchlist + breakout alerts feed (saved in your browser)
let watch=JSON.parse(localStorage.getItem('watchlist')||'[]');
let alerts=JSON.parse(localStorage.getItem('alerts')||'[]');
function saveWatch(){localStorage.setItem('watchlist',JSON.stringify(watch));renderWatch();}
function renderWatch(){$('#watchlist').innerHTML=watch.length?watch.map(s=>`<span class="chip" onclick="analyze('${s}')">${s}</span><button onclick="removeWatch('${s}')">×</button>`).join(' '):'No coins yet — add one from the Analyzer tab.';
  $('#alerts').innerHTML=alerts.length?alerts.slice(0,20).map(a=>`<div class="card"><b>${esc(a.symbol)}</b> broke ${esc(a.kind)} at ${fmt(a.levelPrice)} — volume ${a.volumeMultiple}× average (${a.volumeConfirmed?'confirmed':'low / unconfirmed'}), ${a.touches} touches. <span class="sub">${esc(a.time)}</span></div>`).join(''):'No breakout alerts yet. Open Level Watch or press Refresh — new confirmed breaks of watchlist and most-traded coins are saved here.';}
window.analyze=sym=>{document.querySelector('[data-tab=analyzer]').click();runAnalyze(sym);};
window.removeWatch=s=>{watch=watch.filter(x=>x!==s);saveWatch();};
$('#watch-add').onclick=()=>{const s=$('#symbol').value.toUpperCase().replace(/USDT$/,'');if(s&&!watch.includes(s))watch.push(s);saveWatch();alert(s+' added to watchlist');};

// Level Watch
async function loadLevels(){$('#levels').textContent='Scanning…';
  try{const d=await levelWatch();
    // save new breaks to the alerts feed
    let changed=false;
    for(const item of d.justBroke){const key=item.symbol+item.state.kind+item.state.levelPrice;
      if(!alerts.some(a=>a.key===key)){alerts.unshift({key,symbol:item.symbol,kind:item.state.levelType,levelPrice:item.state.levelPrice,
        volumeMultiple:item.state.volumeMultiple,volumeConfirmed:item.state.volumeConfirmed,touches:item.state.touches,time:new Date().toLocaleString()});changed=true;}}
    if(changed)localStorage.setItem('alerts',JSON.stringify(alerts.slice(0,100)));
    renderWatch();
    const table=(title,rows)=>`<h3>${title} (${rows.length})</h3>`+(rows.length?`<table><tr><th>Coin</th><th>Price</th><th>Level</th><th>Distance</th><th>Volume</th><th>Bullish</th><th>RSI</th></tr>
      ${rows.map(r=>`<tr><td><a href="#" onclick="analyze('${r.symbol}');return false">${r.symbol}</a></td><td>${fmt(r.price)}</td>
      <td>${r.state.levelType} ${fmt(r.state.levelPrice)} (${r.state.touches} touches)</td><td>${r.state.distanceAtr} ATR</td>
      <td>${r.state.volumeMultiple}× ${r.state.volumeConfirmed?'<span class="pos">confirmed</span>':'<span class="neg">low</span>'}</td>
      <td>${r.bullish}%</td><td>${r.rsi.toFixed(0)}</td></tr>`).join('')}</table>`:'<p>None right now.</p>');
    $('#levels').innerHTML=`<p class="sub">${esc(d.rules)} Scanned ${d.scanned} coins.</p>`+
      table('Just broke strong support / resistance',d.justBroke)+table('Retesting a broken level',d.retesting)+table('Near a strong level',d.nearLevel);
  }catch(e){$('#levels').textContent='Error: '+e.message;}}
$('#levels-refresh').onclick=loadLevels;

// Market Scan
async function loadScan(){$('#scan').textContent='Scanning…';
  try{const d=await marketScanCached();
    const table=(title,rows)=>`<h3>${title} (${rows.length})</h3>`+(rows.length?`<table><tr><th>Coin</th><th>Price</th><th>24h</th><th>Bullish</th><th>RSI</th><th>Funding</th><th>Reasons</th></tr>
      ${rows.map(r=>`<tr><td><a href="#" onclick="analyze('${r.symbol}');return false">${r.symbol}</a></td><td>${fmt(r.price)}</td>
      <td class="${r.change24h>=0?'pos':'neg'}">${r.change24h.toFixed(2)}%</td><td>${r.bullish}%</td><td>${r.rsi.toFixed(0)}</td>
      <td>${r.funding==null?'—':(r.funding*100).toFixed(4)+'%'}</td><td>${r.reasons.map(esc).join('<br>')}</td></tr>`).join('')}</table>`:'<p>None right now.</p>');
    $('#scan').innerHTML=`<p class="sub">${esc(d.note)} Scanned ${d.scanned} coins.</p><div class="grid"><div>${table('Buying candidates',d.buying)}</div><div>${table('Selling pressure / overbought',d.selling)}</div></div>`;
  }catch(e){$('#scan').textContent='Error: '+e.message;}}
$('#scan-refresh').onclick=loadScan;

// All Coins
let coins=[];
async function loadCoins(){if(coins.length)return renderCoins();$('#coins').textContent='Loading coins…';
  try{const d=await coinsData();coins=d.coins;$('#coins-note').textContent=`${coins.length} coins. ${d.note}`;renderCoins();}
  catch(e){$('#coins').textContent='Error: '+e.message;}}
function renderCoins(){const q=$('#coin-search').value.toUpperCase();
  const rows=coins.filter(c=>c.symbol.includes(q)).slice(0,300);
  $('#coins').innerHTML=`<table><tr><th>Coin</th><th>Price</th><th>24h</th><th>USDT volume</th><th>Coin volume</th><th>Markets</th></tr>
  ${rows.map(c=>`<tr><td><a href="#" onclick="analyze('${c.symbol}');return false">${c.symbol}</a></td><td>${fmt(c.price)}</td>
  <td class="${c.change24h>=0?'pos':'neg'}">${c.change24h==null?'—':c.change24h.toFixed(2)+'%'}</td><td>${money(c.usdtVolume)}</td>
  <td>${c.coinVolume==null?'—':Number(c.coinVolume).toLocaleString(undefined,{maximumFractionDigits:0})}</td>
  <td>${c.perp?'<span class="badge">PERP</span>':''} ${c.spot?'<span class="badge">SPOT</span>':''}</td></tr>`).join('')}</table>`;}
$('#coin-search').oninput=renderCoins;

// Dead Coin Revival / Top Gainers + browser notifications + PWA install
function revivalTable(title,rows,full){
  if(!rows.length)return `<h3>${title} (0)</h3><p>None right now.</p>`;
  return `<h3>${title} (${rows.length})</h3><table class="revival"><tr><th>Coin</th><th>Price</th><th>24h</th><th>Volume (USDT / coin)</th><th>Volume surge</th><th>Recent high</th>${full?'<th>Revival score</th><th>Reasons</th>':''}</tr>
  ${rows.map(r=>`<tr><td><a href="#" onclick="analyze('${r.symbol}');return false">${r.symbol}</a> ${r.perp?'<span class="badge">PERP</span>':''} ${r.spot?'<span class="badge">SPOT</span>':''}<br><span class="sub">gainer #${r.gainRank??'—'}</span></td>
  <td>${fmt(r.price)}</td><td class="${r.change24h>=0?'pos':'neg'}">${r.change24h==null?'—':'+'+r.change24h.toFixed(2)+'%'}</td>
  <td>${money(r.usdtVolume)}<br><span class="sub">${r.coinVolume==null?'—':Number(r.coinVolume).toLocaleString(undefined,{maximumFractionDigits:0})} ${r.symbol}</span></td>
  <td>${r.volumeMultiple==null?'—':'<b>'+r.volumeMultiple+'×</b> prior avg'}${full&&r.priorAvgDailyVolume!=null?`<br><span class="sub">was ~${money(r.priorAvgDailyVolume)}/day</span>`:''}</td>
  <td>${r.isNewRecentHigh?'<span class="pos"><b>New recent high</b></span>':r.distanceToRecentHighPct==null?'—':Math.abs(r.distanceToRecentHighPct).toFixed(1)+'% below recent high'}</td>
  ${full?`<td><span class="score ${r.revivalScore>=60?'hot':''}">${r.revivalScore}/100</span></td><td>${(r.reasons||[]).map(esc).join('<br>')}</td>`:''}</tr>`).join('')}</table>`;
}
function earlyTable(rows){
  if(!rows||!rows.length)return `<h3>Early activity — dead coins waking up (0)</h3><p>None right now. Quiet coins are checked automatically every 10 minutes while this page/app is open.</p>`;
  return `<h3>Early activity — dead coins waking up (${rows.length})</h3>
  <p class="sub">First 15m volume/activity in dead or quiet coins, before the top gainers page. Whale-size = one 15m candle with whale-size notional vs the coin's quiet average (volume proxy only, not verified whale-wallet tracking).</p>
  <table class="revival"><tr><th>Coin</th><th>Stage</th><th>Price</th><th>Move so far</th><th>15m volume spike</th><th>Volume (USDT / coin)</th><th>Early score</th><th>Reasons</th></tr>
  ${rows.map(r=>`<tr><td><a href="#" onclick="analyze('${r.symbol}');return false">${r.symbol}</a> ${r.perp?'<span class="badge">PERP</span>':''} ${r.spot?'<span class="badge">SPOT</span>':''}${r.whaleSize?'<br><span class="badge">WHALE-SIZE VOLUME</span>':''}</td>
  <td><b>${esc(r.stage)}</b></td><td>${fmt(r.price)}</td>
  <td class="${r.change24h>=0?'pos':'neg'}">${r.change24h==null?'—':(r.change24h>=0?'+':'')+r.change24h.toFixed(2)+'%'} 24h<br><span class="sub">${r.move1hPct>=0?'+':''}${r.move1hPct}% last hour</span></td>
  <td><b>${r.spikeMultiple}×</b> quiet 15m avg<br><span class="sub">peak candle ${money(r.peakCandleUsdt)} · was ~${money(r.quietBaseline15mUsdt)}/15m (~${money(r.priorDailyEstUsdt)}/day)</span></td>
  <td>${money(r.usdtVolume)}<br><span class="sub">${r.coinVolume==null?'—':Number(r.coinVolume).toLocaleString(undefined,{maximumFractionDigits:0})} ${r.symbol}</span></td>
  <td><span class="score ${r.earlyScore>=55?'hot':''}">${r.earlyScore}/100</span></td>
  <td>${(r.reasons||[]).map(esc).join('<br>')}</td></tr>`).join('')}</table>`;
}
function renderRevival(d){
  $('#revival').innerHTML=`<p class="sub">${esc(d.rules)} Early-scanned ${d.earlyScanned??'—'} quiet coins and ${d.scanned} revival candidates from ${d.listed} listed. ${esc(d.note||'')}</p>`+
    earlyTable(d.early)+
    revivalTable('Dead coin revival — quiet coins suddenly getting volume + hype',d.revival,true)+
    revivalTable('Top gainers (24h)',d.topGainers,false);
}
let revivalBusy=false;
async function loadRevival(notify){
  if(revivalBusy)return; revivalBusy=true;
  if(!notify)$('#revival').textContent='Scanning dead/quiet coins for first 15m volume/activity…';
  try{const d=await revivalScan(); lastRevivalCheck=Date.now(); renderRevival(d); await checkNewCoinAlerts(d);}
  catch(e){if(!notify)$('#revival').textContent='Error: '+e.message;}
  revivalBusy=false;
}
$('#revival-refresh').onclick=()=>loadRevival(true); // manual refresh also notifies on new coins

// Browser notifications. IMPORTANT Android Chrome fix: `new Notification()`
// throws "Illegal constructor. Use ServiceWorkerRegistration.showNotification()
// instead" on Android, so notifications MUST be shown through the service
// worker registration or they never reach the notification bar. Honest limit:
// these fire while the page/app is open or installed and running. A static
// site has no push server, so fully-closed alerts are not possible alone.
let lastNotifyEvent='';
function setNotifyEvent(msg){lastNotifyEvent=msg;notifyStatus();}
function notifyStatus(){
  const el=$('#notify-status'); if(!el)return;
  const btn=$('#notify-enable'); const testBtn=$('#notify-test');
  if(!('Notification' in window)){el.textContent='Browser notifications are not supported in this browser.';if(btn)btn.disabled=true;if(testBtn)testBtn.hidden=true;return;}
  // One-time permission: once granted it is remembered by the browser (and
  // mirrored in localStorage) — we never ask again on later visits/alerts.
  if(Notification.permission==='granted'){try{localStorage.setItem('notifyEnabled','1');}catch(e){}
    if(btn){btn.textContent='Browser alerts ON';btn.disabled=true;}
    if(testBtn)testBtn.hidden=false;}
  else{if(btn){btn.textContent='Enable browser alerts';btn.disabled=false;}
    if(testBtn)testBtn.hidden=true;}
  const base=Notification.permission==='granted'
    ?'Browser alerts are ON (permission granted once — you will not be asked again). Automatic check every 10 minutes while the app/page is open or installed and running; a notification is sent when a NEW coin enters the Early activity or Dead coin revival list, or the Top gainers top 10. Use "Send test notification" to verify alerts reach your notification bar. No alerts can be sent when fully closed (no push server; Chrome may also limit periodic background sync).'
    :Notification.permission==='denied'
    ?'Browser alerts are blocked. In Chrome: tap the lock/site icon in the address bar (or ⋮ menu → Settings → Site settings → Notifications), allow notifications for this site, then press Enable browser alerts again and use Send test notification to verify.'
    :'Press Enable browser alerts to allow Chrome/browser notifications. You will immediately get a confirmation test notification, then automatic checks every 10 minutes notify you when new early/revival/gainer coins appear, while the app/page is open or installed and running. They cannot be sent when fully closed (no push server).';
  el.textContent=lastNotifyEvent?base+' '+lastNotifyEvent:base;
}
async function ensureSwRegistration(){
  if(!('serviceWorker' in navigator))return null;
  let reg=await navigator.serviceWorker.getRegistration();
  if(!reg)reg=await navigator.serviceWorker.register('sw.js');
  // serviceWorker.ready only resolves once a worker is active; race it so a
  // broken registration cannot hang notification delivery forever.
  const ready=await Promise.race([navigator.serviceWorker.ready,
    new Promise(res=>setTimeout(()=>res(null),4000))]);
  return ready||reg;
}
async function showBrowserNotification(title,body,tag){
  if(!('Notification' in window)){setNotifyEvent('Notification failed: not supported in this browser.');return false;}
  if(Notification.permission!=='granted'){setNotifyEvent('Notification not sent: permission is '+Notification.permission+'. Allow notifications for this site in Chrome site settings.');return false;}
  const options={body,icon:'icons/icon.svg',badge:'icons/icon.svg',tag:tag||'crypto-analyzer',
    renotify:true,vibrate:[200,100,200],timestamp:Date.now(),data:{url:location.href}};
  try{
    const reg=await ensureSwRegistration();
    if(reg&&reg.showNotification){await reg.showNotification(title,options);return true;}
    throw new Error('no service worker registration');
  }catch(e){
    console.error('Service-worker notification failed, trying page Notification:',e);
    try{new Notification(title,options);return true;}
    catch(e2){
      console.error('Notification failed:',e2);
      setNotifyEvent('Notification FAILED to show ('+(e2&&e2.message?e2.message:e2)+'). Check Chrome site settings → Notifications = Allow for this site, and that notifications are not silenced for Chrome in Android settings.');
      return false;
    }
  }
}
async function sendTestNotification(){
  const ok=await showBrowserNotification('Crypto Analyzer alerts are working ✅',
    'Test notification: early dead-coin, revival and top-gainer alerts will appear here in your notification bar. Automatic check every 10 minutes while the app is open/installed.',
    'crypto-analyzer-test');
  setNotifyEvent(ok?'Test notification sent at '+new Date().toLocaleTimeString()+' — check your notification bar. If nothing appeared, allow notifications for this site in Chrome site settings and check Android notification settings for Chrome.'
    :'Test notification could not be shown — see the error above.');
  return ok;
}
// NOTIFY-SELECT-START (pure logic, no DOM — unit-tested in Node)
// Decide which coins are NEW in Early / Revival / Top-gainers-top-10 vs the
// previous check. prevSeen=null means first-ever load: seed silently.
// Overflow beyond maxAlerts stays unseen so it can notify on the next check.
function selectNewCoinAlerts(prevSeen,lists,notified,now,maxAlerts){
  const cats=[['early',lists.early||[]],['revival',lists.revival||[]],
    ['gainers',(lists.topGainers||[]).slice(0,10)]];
  const current={}; for(const [cat,rows] of cats)current[cat]=rows.map(r=>r.symbol);
  if(!prevSeen)return{alerts:[],nextSeen:current,seeded:true};
  const alerts=[]; const picked=new Set(); const overflow={early:[],revival:[],gainers:[]};
  for(const [cat,rows] of cats){
    const prev=new Set(prevSeen[cat]||[]);
    for(const r of rows){
      if(prev.has(r.symbol)||picked.has(r.symbol))continue;
      const score=r.earlyScore??r.revivalScore??Math.round(r.change24h||0);
      const last=(notified||{})[r.symbol];
      if(last&&now-last.t<2*3600*1000&&score<(last.score||0)+15)continue; // 2h cooldown, score jump bypasses
      if(alerts.length>=(maxAlerts||3)){overflow[cat].push(r.symbol);continue;}
      picked.add(r.symbol); alerts.push({category:cat,row:r,score});
    }
  }
  const nextSeen={};
  for(const [cat] of cats)nextSeen[cat]=current[cat].filter(s=>!overflow[cat].includes(s));
  return{alerts,nextSeen,seeded:false};
}
// NOTIFY-SELECT-END
function alertText(a){
  const r=a.row;
  if(a.category==='early')return{title:`Early activity: ${r.symbol} dead coin waking up`,
    body:`15m volume ${r.spikeMultiple}× quiet average${r.whaleSize?' · whale-size volume':''} · price move so far ${r.change24h>=0?'+':''}${Number(r.change24h||0).toFixed(2)}% in 24h · Early score ${r.earlyScore}/100. Analysis only, not financial advice.`,
    tag:'early-'+r.symbol};
  if(a.category==='revival')return{title:`Revival alert: ${r.symbol} ${r.change24h>=0?'+':''}${Number(r.change24h||0).toFixed(1)}% in 24h`,
    body:`Volume ${r.volumeMultiple}× prior average · Revival score ${r.revivalScore}/100${r.isNewRecentHigh?' · New recent high':''}. Analysis only, not financial advice.`,
    tag:'revival-'+r.symbol};
  return{title:`Top gainer: ${r.symbol} ${r.change24h>=0?'+':''}${Number(r.change24h||0).toFixed(1)}% in 24h`,
    body:`New in the Top gainers top 10 (gainer #${r.gainRank??'—'})${r.volumeMultiple!=null?' · Volume '+r.volumeMultiple+'× prior average':''}. Analysis only, not financial advice.`,
    tag:'gainer-'+r.symbol};
}
async function checkNewCoinAlerts(d){
  let state=null; try{state=JSON.parse(localStorage.getItem('revivalSeenV2')||'null');}catch(e){}
  const now=Date.now();
  // Users of the old broken version already granted permission but have no
  // seen-list: treat current coins as new so the fixed alerts actually fire.
  const legacyGranted=!state&&('Notification' in window)&&Notification.permission==='granted'
    &&localStorage.getItem('notifyEnabled')==='1';
  const prevSeen=state?state.seen:(legacyGranted?{early:[],revival:[],gainers:[]}:null);
  const notified=state&&state.notified?state.notified:{};
  const sel=selectNewCoinAlerts(prevSeen,d,notified,now,3);
  const granted=('Notification' in window)&&Notification.permission==='granted';
  let sent=0;
  if(granted&&sel.alerts.length){
    for(const a of sel.alerts){
      const t=alertText(a);
      const ok=await showBrowserNotification(t.title,t.body,t.tag);
      if(ok){notified[a.row.symbol]={t:now,score:a.score};sent++;}
      else{ // do not mark seen/notified: retry on the next check
        sel.nextSeen[a.category]=sel.nextSeen[a.category].filter(s=>s!==a.row.symbol);}
    }
  }else if(!granted&&sel.alerts.length){
    // No permission yet: still record seen so enabling later does not spam
    // old coins; the confirmation test notification proves delivery.
  }
  try{localStorage.setItem('revivalSeenV2',JSON.stringify({seen:sel.nextSeen,notified,lastCheck:now}));}catch(e){}
  if(sent)setNotifyEvent(sent+' new-coin notification(s) sent at '+new Date(now).toLocaleTimeString()+'.');
  else if(granted)setNotifyEvent('Last automatic check '+new Date(now).toLocaleTimeString()+': no new early/revival/top-10 gainer coins since the previous check.');
  return sent;
}
async function registerPeriodicSync(){
  try{
    const reg=await ensureSwRegistration();
    if(reg&&'periodicSync' in reg){
      await reg.periodicSync.register('revival-check',{minInterval:10*60*1000});
      console.log('Periodic background sync registered (Chrome may limit how often it actually runs).');
    }
  }catch(e){console.log('Periodic background sync not available:',e&&e.message?e.message:e);}
}
const notifyEnableBtn=$('#notify-enable');
if(notifyEnableBtn)notifyEnableBtn.onclick=async()=>{
  if(!('Notification' in window)){notifyStatus();return;}
  const wasGranted=Notification.permission==='granted';
  if(!wasGranted){try{await Notification.requestPermission();}catch(e){console.error('requestPermission failed:',e);}}
  notifyStatus();
  if(Notification.permission==='granted'){
    await registerPeriodicSync();
    await sendTestNotification(); // immediate confirmation the bar works
    loadRevival(true);
  }else{
    setNotifyEvent('Permission is '+Notification.permission+'. Allow notifications for this site in Chrome site settings, then try again.');
  }
};
const notifyTestBtn=$('#notify-test');
if(notifyTestBtn)notifyTestBtn.onclick=()=>sendTestNotification();
if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',e=>{
  if(e.data&&e.data.type==='revival-check')loadRevival(true);});
let lastRevivalCheck=0;
setInterval(()=>{ // automatic detection every 10 minutes while open/installed
  if(Date.now()-lastRevivalCheck>=10*60*1000)loadRevival(true);
},60*1000);
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'&&Date.now()-lastRevivalCheck>=10*60*1000)loadRevival(true);});

// Installable PWA (Chrome): service worker + install prompt
if('serviceWorker' in navigator){window.addEventListener('load',()=>{navigator.serviceWorker.register('sw.js').then(()=>{if('Notification' in window&&Notification.permission==='granted')registerPeriodicSync();}).catch(e=>console.error('Service worker registration failed:',e));});}
let deferredInstall=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;const b=$('#install-app');if(b)b.hidden=false;});
const installBtn=$('#install-app');
if(installBtn)installBtn.onclick=async()=>{if(!deferredInstall)return;deferredInstall.prompt();try{await deferredInstall.userChoice;}catch(e){}deferredInstall=null;installBtn.hidden=true;};
notifyStatus();
setTimeout(()=>loadRevival(true),1500); // first automatic check on page load, then every 10 minutes; one-time permission already granted is remembered, never re-asked

renderRecent();renderWatch();runAnalyze('BTC');
