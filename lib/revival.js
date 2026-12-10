'use strict';
/* Quiet-instrument Revival / Top Gainers detection (coins, tokens and
   Stock/TradeFi contracts, each classified in lib/assetType.js).
   A "revival" instrument was quiet before (low average daily volume, flat price)
   and suddenly gets volume + price hype. All inputs are live public data:
   24h ticker stats plus daily candles. True all-time-high data is not
   available from these public candle endpoints (history is limited to the
   fetched window), so highs are honestly labelled "recent high". */
const {assetFields}=require('./assetType');
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:0;
const median=a=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y);return s[Math.floor(s.length/2)];};

// Pick candidates worth a candle fetch: strongest 24h gainers with at least
// some real volume (filters out illiquid prints), plus big gainers overall.
function revivalCandidates(coins,n=48){
  const liquid=coins.filter(c=>c.price>0&&(c.usdtVolume||0)>=50000&&c.change24h!=null);
  const byGain=[...liquid].sort((a,b)=>b.change24h-a.change24h);
  const gainRank=new Map(byGain.map((c,i)=>[c.symbol,i+1]));
  const pool=byGain.filter(c=>c.change24h>=3).slice(0,n);
  return{pool,gainRank,totalGainers:byGain.length};
}

// Score one instrument from its ticker stats + daily candles.
function scoreRevival(coin,candles,gainRank){
  if(!candles||candles.length<35)return null;
  const qv=candles.map(c=>c.quoteVolume||c.volume*c.c);
  const prior=qv.slice(-32,-2);                 // ~30 days before the last 2 days
  const priorAvgDailyVolume=avg(prior);
  const priorMedianDailyVolume=median(prior);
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
  // Revival score 0-100
  const volScore=clamp(Math.log2(Math.max(volumeMultiple,1))/4,0,1)*35;      // 16x volume = full
  const gainScore=clamp((coin.change24h||0)/40,0,1)*25;                      // +40% in 24h = full
  const quietScore=(wasQuiet?clamp(1-Math.log10(Math.max(priorAvgDailyVolume,1000)/1000)/3,0.25,1):0.1)*15;
  const flatScore=(wasFlat?clamp(1-Math.abs(prior30dChangePct)/50,0.3,1):0.15)*10;
  const highScore=(isNewRecentHigh?1:nearRecentHigh?0.75:clamp(1+distanceToRecentHighPct/50,0,0.6))*15;
  const revivalScore=Math.round(volScore+gainScore+quietScore+flatScore+highScore);
  const reasons=[];
  if(volumeMultiple>=2)reasons.push(`Volume ${volumeMultiple.toFixed(1)}x its prior ~30-day daily average`);
  if(coin.change24h>=5)reasons.push(`Up ${coin.change24h.toFixed(1)}% in 24h (gainer rank #${gainRank||'—'})`);
  if(wasQuiet)reasons.push(`Was quiet before: ~$${Math.round(priorAvgDailyVolume).toLocaleString()} average daily volume`);
  if(wasFlat)reasons.push(`Was flat before: ${prior30dChangePct>=0?'+':''}${prior30dChangePct.toFixed(1)}% in the prior ~30 days`);
  if(isNewRecentHigh)reasons.push(`At/above its recent high (${candles.length}-day candle history — not a verified all-time high)`);
  else if(nearRecentHigh)reasons.push(`Near its recent high (${Math.abs(distanceToRecentHighPct).toFixed(1)}% below, ${candles.length}-day history)`);
  return{symbol:coin.symbol,...assetFields(coin.symbol),price,change24h:coin.change24h,gainRank:gainRank||null,
    usdtVolume:coin.usdtVolume,coinVolume:coin.coinVolume,funding:coin.funding??null,
    perp:!!coin.perp,spot:!!coin.spot,
    volumeMultiple:+volumeMultiple.toFixed(2),
    priorAvgDailyVolume:Math.round(priorAvgDailyVolume),
    prior30dChangePct:+prior30dChangePct.toFixed(2),
    recentHigh,distanceToRecentHighPct:+distanceToRecentHighPct.toFixed(2),
    isNewRecentHigh,nearRecentHigh,wasQuiet,wasFlat,revivalScore,reasons,
    alertWorthy:revivalScore>=60||((coin.change24h||0)>=15&&volumeMultiple>=3)};
}

function revivalLists(rows,coins){
  const scored=rows.filter(Boolean).sort((a,b)=>b.revivalScore-a.revivalScore);
  const revival=scored.filter(r=>r.volumeMultiple>=1.8&&(r.change24h||0)>=5&&r.revivalScore>=35).slice(0,25);
  const liquid=coins.filter(c=>c.price>0&&(c.usdtVolume||0)>=50000&&c.change24h!=null)
    .sort((a,b)=>b.change24h-a.change24h);
  const bySymbol=new Map(scored.map(r=>[r.symbol,r]));
  const topGainers=liquid.slice(0,15).map((c,i)=>{
    const r=bySymbol.get(c.symbol);
    return{symbol:c.symbol,...assetFields(c.symbol),price:c.price,change24h:c.change24h,gainRank:i+1,
      usdtVolume:c.usdtVolume,coinVolume:c.coinVolume,perp:!!c.perp,spot:!!c.spot,
      volumeMultiple:r?r.volumeMultiple:null,revivalScore:r?r.revivalScore:null,
      distanceToRecentHighPct:r?r.distanceToRecentHighPct:null,isNewRecentHigh:r?r.isNewRecentHigh:null};});
  return{revival,topGainers};
}

const REVIVAL_RULES='Quiet-instrument revival: coins/tokens/stocks that were quiet/flat before (low prior ~30-day average daily volume, small prior price move) and suddenly get volume + price hype. Volume multiple = 24h USDT volume vs prior ~30-day daily average (median-based). Recent high = highest daily candle in the fetched history (up to 200 days) — public candle APIs do not give a verified all-time high, so it is not labelled ATH. Revival score 0-100 blends volume surge, 24h gain, prior quietness, prior flatness and closeness to the recent high.';

/* ---- Early activity: dead/quiet coins waking up BEFORE the gainers page ----
   The revival scan above only sees coins after a big 24h gain. This scan
   watches quiet listed coins on 15m candles for the FIRST volume/activity:
   latest (still-forming or just-closed) 15m candle volume vs that coin's own
   quiet 15m average, volume acceleration across consecutive candles, and
   whale-size single-candle notional. "Whale-size" is a volume proxy only —
   public ticker/candle APIs do not identify wallets, so it is never claimed
   as verified whale-wallet tracking. */
function earlyCandidates(coins,nowMs=Date.now()){
  const liquid=coins.filter(c=>c.price>0&&(c.usdtVolume||0)>=20000&&c.change24h!=null);
  const byGain=[...coins.filter(c=>c.price>0&&(c.usdtVolume||0)>=50000&&c.change24h!=null)]
    .sort((a,b)=>b.change24h-a.change24h);
  const gainRank=new Map(byGain.map((c,i)=>[c.symbol,i+1]));
  // Price only starting to move (not yet a top gainer), with real volume.
  const modest=liquid.filter(c=>c.change24h>=0.5&&c.change24h<=12&&(c.usdtVolume||0)>=50000)
    .sort((a,b)=>b.change24h-a.change24h).slice(0,28);
  // Quiet-band instruments with the most 24h volume: a quiet instrument waking up shows
  // elevated 24h volume before its price has moved much.
  const quietBand=liquid.filter(c=>(c.usdtVolume||0)<=5000000&&c.change24h>=-5&&c.change24h<=10)
    .sort((a,b)=>(b.usdtVolume||0)-(a.usdtVolume||0)).slice(0,28);
  // Rotating slice of the dead list, so successive 10-minute polls cover
  // different quiet coins instead of only ever checking the same ones.
  const dead=liquid.filter(c=>(c.usdtVolume||0)<=1000000&&Math.abs(c.change24h)<5)
    .sort((a,b)=>a.symbol.localeCompare(b.symbol));
  const offset=dead.length?(Math.floor(nowMs/600000)*24)%dead.length:0;
  const rotating=dead.length<=24?dead:[...dead.slice(offset,offset+24),...dead.slice(0,Math.max(0,offset+24-dead.length))];
  const seen=new Set(),pool=[];
  for(const c of[...modest,...quietBand,...rotating])
    if(!seen.has(c.symbol)){seen.add(c.symbol);pool.push(c);}
  return{pool,gainRank,deadListed:dead.length};
}

// Score one instrument from ticker stats + 15m candles (last candle = still forming).
function scoreEarly(coin,candles,gainRank,opts={}){
  if(!candles||candles.length<40)return null;
  const qv=candles.map(c=>c.quoteVolume||c.volume*c.c);
  const closed=candles.slice(0,-1),cqv=qv.slice(0,-1);
  const prior=cqv.slice(-84,-4);                    // ~20h of quiet 15m candles before the last hour
  if(prior.length<24)return null;
  const base=Math.max(median(prior),avg(prior)*0.5,1); // quiet 15m baseline (median-based)
  const lastClosed=cqv[cqv.length-1],forming=qv[qv.length-1];
  // The forming 15m candle has only partial volume; scale it by elapsed
  // fraction (capped, only after 3 minutes) so early activity is not
  // understated just because the candle started recently. Raw $ is kept
  // for the whale-size threshold.
  const lastT=candles[candles.length-1].t,nowSec=(opts.nowMs||Date.now())/1000;
  const elapsed=(isFinite(lastT)&&lastT>1e9)?clamp((nowSec-lastT)/900,0,1):null;
  const formingEst=(elapsed!=null&&elapsed>=0.2&&elapsed<1)
    ?forming*Math.min(1/elapsed,3):forming;
  const peakCandle=Math.max(lastClosed,formingEst);
  const spike=peakCandle/base;                      // forming candle counts: earliest signal
  const spikeClosed=lastClosed/base,spikeForming=formingEst/base;
  const recent3=cqv.slice(-3).reduce((s,x)=>s+x,0),prior3=cqv.slice(-6,-3).reduce((s,x)=>s+x,0);
  const acceleration=prior3>0?recent3/prior3:0;     // activity speeding up candle-to-candle
  const priorDailyEst=base*96;                      // quiet baseline scaled to a day
  const maxCandle4=Math.max(...qv.slice(-4));
  const whaleMultiple=maxCandle4/base;
  const whaleSize=maxCandle4>=Math.max(25000,8*base)||maxCandle4>=250000;
  const move1h=closed.length>4&&closed[closed.length-5].c
    ?(closed[closed.length-1].c/closed[closed.length-5].c-1)*100:0;
  const move15m=closed.length>1&&closed[closed.length-2].c
    ?(closed[closed.length-1].c/closed[closed.length-2].c-1)*100:0;
  const change24h=coin.change24h||0;
  const stage=(change24h>=15||(gainRank&&gainRank<=15))?'Gainer (late)'
    :change24h>=10?'Waking':'Early';
  // Early score 0-100: spike dominates, price still small is a plus.
  const spikeScore=clamp(Math.log2(Math.max(spike,1))/5,0,1)*40;          // 32x spike = full
  const accelScore=clamp((acceleration-1)/3,0,1)*15;                      // 4x acceleration = full
  const quietScore=clamp(1-Math.log10(Math.max(priorDailyEst,10000)/10000)/2.7,0,1)*15; // ~$10k/day quiet = full, $5M = ~0
  const priceScore=(change24h>=-2&&change24h<=8?1:change24h>8&&change24h<=15?0.55
    :change24h>15?0.2:0.35)*15;
  const whaleScore=(whaleSize?1:clamp(whaleMultiple/8,0,0.8))*15;
  const earlyScore=Math.round(spikeScore+accelScore+quietScore+priceScore+whaleScore);
  const reasons=[];
  reasons.push(`15m volume ${spike.toFixed(1)}x its quiet 15m average (${formingEst>=lastClosed?'still-forming (volume scaled to full-candle estimate)':'just-closed'} candle $${Math.round(peakCandle).toLocaleString()})`);
  if(acceleration>=1.8)reasons.push(`Volume accelerating: last 3 closed 15m candles ${acceleration.toFixed(1)}x the 3 before`);
  if(whaleSize)reasons.push(`Whale-size volume: $${Math.round(maxCandle4).toLocaleString()} in one 15m candle (${whaleMultiple.toFixed(1)}x its quiet average) — volume proxy only, not verified whale-wallet tracking`);
  reasons.push(`Was quiet: ~$${Math.round(priorDailyEst).toLocaleString()}/day baseline volume; price move so far ${change24h>=0?'+':''}${change24h.toFixed(2)}% in 24h, ${move1h>=0?'+':''}${move1h.toFixed(2)}% in the last hour`);
  return{symbol:coin.symbol,...assetFields(coin.symbol),price:coin.price,change24h:coin.change24h,gainRank:gainRank||null,
    usdtVolume:coin.usdtVolume,coinVolume:coin.coinVolume,funding:coin.funding??null,
    perp:!!coin.perp,spot:!!coin.spot,stage,earlyScore,
    spikeMultiple:+spike.toFixed(2),spikeClosed:+spikeClosed.toFixed(2),spikeForming:+spikeForming.toFixed(2),
    acceleration:+acceleration.toFixed(2),peakCandleUsdt:Math.round(peakCandle),
    quietBaseline15mUsdt:Math.round(base),priorDailyEstUsdt:Math.round(priorDailyEst),
    whaleSize,whaleMultiple:+whaleMultiple.toFixed(2),maxCandleUsdt:Math.round(maxCandle4),
    move1hPct:+move1h.toFixed(2),move15mPct:+move15m.toFixed(2),reasons,
    alertWorthy:stage!=='Gainer (late)'&&spike>=3&&peakCandle>=15000
      &&(earlyScore>=55||whaleSize)};
}

function earlyList(rows){
  return rows.filter(Boolean)
    .filter(r=>r.priorDailyEstUsdt<=5000000&&r.spikeMultiple>=2.5&&r.peakCandleUsdt>=5000
      &&(r.change24h||0)>=-5&&r.move1hPct>=-2&&r.earlyScore>=35)
    .sort((a,b)=>b.earlyScore-a.earlyScore).slice(0,25);
}

const EARLY_RULES='Early activity: dead/quiet listed instruments — coins, tokens and Stock/TradeFi contracts, each named by type (quiet baseline up to ~$5M/day) watched on 15m candles for first activity before they reach the top gainers — latest forming/just-closed 15m volume vs the coin\'s own quiet 15m average (median of ~20h of prior candles), volume acceleration across consecutive candles, and whale-size single-candle notional. Whale-size is a volume proxy only; public APIs do not identify wallets, so it is not verified whale-wallet tracking. Stage: Early = 24h move under +10%, Waking = +10% to +15%, Gainer (late) = +15% or top-15 gainer. Early score 0-100 blends spike size, acceleration, prior quietness, small price move so far, and whale-size volume.';

module.exports={revivalCandidates,scoreRevival,revivalLists,REVIVAL_RULES,
  earlyCandidates,scoreEarly,earlyList,EARLY_RULES};
