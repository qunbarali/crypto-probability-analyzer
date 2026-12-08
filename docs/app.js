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
const DENYLIST=new Set(['NVDA','NVDAB','TSLA','TSLAB','SPY','QQQ','COIN','MSTR','MSTRB','SOXL','SKHYNIX','OPENAI','WDC','AAPL','MSFT','AMZN','GOOGL','GOOG','META','AMD','INTC','NFLX','BABA','XAU','XAG','WTI','BRENT','USOIL','UKOIL','NATGAS','SPX','NDX','DJI','VIX','EUR','GBP','JPY','SOXS','CL','BZ','MU','EWY','SPCX','SKHY','SNDK','DRAM','ITA']);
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
async function revivalScanRaw(){const coins=await allCoins();
  const {pool,gainRank}=revivalCandidates(coins,48);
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
  return{revival,topGainers,scanned:rows.length,candidates:pool.length,listed:coins.length,
    rules:'Dead Coin Revival: coins that were quiet/flat before (low prior ~30-day average daily volume, small prior price move) and suddenly get volume + price hype. Volume multiple = 24h USDT volume vs prior ~30-day daily average (median-based). Recent high = highest daily candle in the fetched history (up to 200 days) — public candle APIs do not give a verified all-time high, so it is not labelled ATH. Revival score 0-100 blends volume surge, 24h gain, prior quietness, prior flatness and closeness to the recent high.',
    note:'Live scan in your browser: Binance spot via public data API (Gate.io spot fallback) plus Gate.io USDT perpetuals. Estimates only, not financial advice.'};}
const revivalScan=()=>cached('revival',180000,revivalScanRaw);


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
function renderRevival(d){
  $('#revival').innerHTML=`<p class="sub">${esc(d.rules)} Scanned ${d.scanned} candidate coins from ${d.listed} listed. ${esc(d.note||'')}</p>`+
    revivalTable('Dead coin revival — quiet coins suddenly getting volume + hype',d.revival,true)+
    revivalTable('Top gainers (24h)',d.topGainers,false);
}
let revivalBusy=false;
async function loadRevival(notify){
  if(revivalBusy)return; revivalBusy=true;
  if(!notify)$('#revival').textContent='Scanning dead/quiet coins for sudden volume + hype…';
  try{const d=await revivalScan(); renderRevival(d); checkRevivalAlerts(d.revival);}
  catch(e){if(!notify)$('#revival').textContent='Error: '+e.message;}
  revivalBusy=false;
}
$('#revival-refresh').onclick=()=>loadRevival(false);

// Browser notifications (Web Notifications API). Honest limit: these fire
// while the page/app is open or installed and running. A static site has no
// push server, so fully-closed alerts are not possible from this tool alone.
function notifyStatus(){
  const el=$('#notify-status'); if(!el)return;
  const btn=$('#notify-enable');
  if(!('Notification' in window)){el.textContent='Browser notifications are not supported in this browser.';if(btn)btn.disabled=true;return;}
  // One-time permission: once granted it is remembered by the browser (and
  // mirrored in localStorage) — we never ask again on later visits/alerts.
  if(Notification.permission==='granted'){try{localStorage.setItem('notifyEnabled','1');}catch(e){}
    if(btn){btn.textContent='Browser alerts ON';btn.disabled=true;}}
  else if(btn){btn.textContent='Enable browser alerts';btn.disabled=false;}
  el.textContent=Notification.permission==='granted'
    ?'Browser alerts are ON (permission granted once — you will not be asked again). You will be notified here in Chrome/your browser when a revival coin crosses the alert threshold (score 60+, or +15% with 3× volume), checked every 5 minutes while the app/page is open or installed and running. No alerts can be sent when it is fully closed (no push server).'
    :Notification.permission==='denied'
    ?'Browser alerts are blocked. Allow notifications for this site in Chrome site settings, then press Enable browser alerts again.'
    :'Press Enable browser alerts to allow Chrome/browser notifications for revival coins. Alerts work while the app/page is open or installed and running; they cannot be sent when fully closed (no push server).';
}
function checkRevivalAlerts(rows){
  if(!('Notification' in window)||Notification.permission!=='granted')return;
  let seen={}; try{seen=JSON.parse(localStorage.getItem('revivalNotified')||'{}');}catch(e){}
  const now=Date.now(); let sent=0;
  for(const r of rows||[]){
    if(!r.alertWorthy||sent>=3)continue;
    const prev=seen[r.symbol];
    if(prev&&now-prev.t<6*3600*1000&&r.revivalScore<(prev.score||0)+15)continue; // dedupe 6h unless score jumps
    try{new Notification(`Revival alert: ${r.symbol} +${r.change24h.toFixed(1)}% in 24h`,{
      body:`Volume ${r.volumeMultiple}× prior average · Revival score ${r.revivalScore}/100${r.isNewRecentHigh?' · New recent high':''}. Analysis only, not financial advice.`,
      icon:'icons/icon.svg',tag:'revival-'+r.symbol});}catch(e){}
    seen[r.symbol]={t:now,score:r.revivalScore}; sent++;
  }
  localStorage.setItem('revivalNotified',JSON.stringify(seen));
}
$('#notify-enable').onclick=async()=>{
  if(!('Notification' in window)){notifyStatus();return;}
  if(Notification.permission!=='granted'){try{await Notification.requestPermission();}catch(e){}}
  notifyStatus();
  if(Notification.permission==='granted')loadRevival(true);
};
setInterval(()=>{ // poll every 5 minutes while open; notify only on new threshold crossings
  if(document.visibilityState==='visible'||('Notification' in window&&Notification.permission==='granted'))loadRevival(true);
},5*60*1000);

// Installable PWA (Chrome): service worker + install prompt
if('serviceWorker' in navigator){window.addEventListener('load',()=>{navigator.serviceWorker.register('sw.js').catch(()=>{});});}
let deferredInstall=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;const b=$('#install-app');if(b)b.hidden=false;});
const installBtn=$('#install-app');
if(installBtn)installBtn.onclick=async()=>{if(!deferredInstall)return;deferredInstall.prompt();try{await deferredInstall.userChoice;}catch(e){}deferredInstall=null;installBtn.hidden=true;};
notifyStatus();
if('Notification' in window&&Notification.permission==='granted'){setTimeout(()=>loadRevival(true),1500);} // permission already granted once: resume regular revival notifications without asking again

renderRecent();renderWatch();runAnalyze('BTC');
