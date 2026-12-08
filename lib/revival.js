'use strict';
/* Dead Coin Revival / Top Gainers detection.
   A "revival" coin was quiet before (low average daily volume, flat price)
   and suddenly gets volume + price hype. All inputs are live public data:
   24h ticker stats plus daily candles. True all-time-high data is not
   available from these public candle endpoints (history is limited to the
   fetched window), so highs are honestly labelled "recent high". */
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

// Score one coin from its ticker stats + daily candles.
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
  return{symbol:coin.symbol,price,change24h:coin.change24h,gainRank:gainRank||null,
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
    return{symbol:c.symbol,price:c.price,change24h:c.change24h,gainRank:i+1,
      usdtVolume:c.usdtVolume,coinVolume:c.coinVolume,perp:!!c.perp,spot:!!c.spot,
      volumeMultiple:r?r.volumeMultiple:null,revivalScore:r?r.revivalScore:null,
      distanceToRecentHighPct:r?r.distanceToRecentHighPct:null,isNewRecentHigh:r?r.isNewRecentHigh:null};});
  return{revival,topGainers};
}

const REVIVAL_RULES='Dead Coin Revival: coins that were quiet/flat before (low prior ~30-day average daily volume, small prior price move) and suddenly get volume + price hype. Volume multiple = 24h USDT volume vs prior ~30-day daily average (median-based). Recent high = highest daily candle in the fetched history (up to 200 days) — public candle APIs do not give a verified all-time high, so it is not labelled ATH. Revival score 0-100 blends volume surge, 24h gain, prior quietness, prior flatness and closeness to the recent high.';

module.exports={revivalCandidates,scoreRevival,revivalLists,REVIVAL_RULES};
