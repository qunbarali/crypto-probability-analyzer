'use strict';
/* Crypto Probability Analyzer — static GitHub Pages version.
   Runs entirely in the browser: live public data fetched with fetch(), no API
   keys, no server. Indicator/analysis logic ported from lib/indicators.js and
   lib/analysis.js in this repo. Analysis only, not financial advice. */

// ---- Indicators (ported from lib/indicators.js) ----
const avg=a=>a.reduce((s,x)=>s+x,0)/(a.length||1);
function emaSeries(v,p){const k=2/(p+1);const out=new Array(v.length);let e=avg(v.slice(0,Math.min(p,v.length)));for(let i=0;i<v.length;i++){e=i<p?e:v[i]*k+e*(1-k);out[i]=e;}return out;}
const last=a=>a[a.length-1];
function rsi(c,p=14){if(c.length<p+1)return 50;let g=0,l=0;for(let i=1;i<=p;i++){const d=c[i]-c[i-1];if(d>0)g+=d;else l-=d;}g/=p;l/=p;for(let i=p+1;i<c.length;i++){const d=c[i]-c[i-1];g=(g*(p-1)+Math.max(d,0))/p;l=(l*(p-1)+Math.max(-d,0))/p;}if(l===0)return g===0?50:100;return 100-100/(1+g/l);}
function atr(candles,p=14){const trs=[];for(let i=1;i<candles.length;i++){const c=candles[i],pc=candles[i-1].c;trs.push(Math.max(c.h-c.l,Math.abs(c.h-pc),Math.abs(c.l-pc)));}return avg(trs.slice(-p));}
function macd(c){const f=emaSeries(c,12),s=emaSeries(c,26);const line=f.map((x,i)=>x-s[i]);const sig=emaSeries(line,9);return{macd:last(line),signal:last(sig),hist:last(line)-last(sig)};}
function bollinger(c,p=20){const s=c.slice(-p),m=avg(s);const sd=Math.sqrt(avg(s.map(x=>(x-m)**2)));return{mid:m,upper:m+2*sd,lower:m-2*sd,pctB:sd?(last(c)-(m-2*sd))/(4*sd):0.5};}
function stochastic(candles,p=14){const s=candles.slice(-p);const hh=Math.max(...s.map(x=>x.h)),ll=Math.min(...s.map(x=>x.l));const k=hh===ll?50:100*(last(candles).c-ll)/(hh-ll);const ks=[];for(let i=Math.max(0,candles.length-5);i<candles.length;i++){const w=candles.slice(Math.max(0,i-p+1),i+1);const h=Math.max(...w.map(x=>x.h)),l=Math.min(...w.map(x=>x.l));ks.push(h===l?50:100*(candles[i].c-l)/(h-l));}return{k,d:avg(ks.slice(-3))};}
function adx(candles,p=14){if(candles.length<p+2)return{adx:0,plusDI:0,minusDI:0};let tr=0,pdm=0,mdm=0,adxVal=null;for(let i=1;i<candles.length;i++){const c=candles[i],pc=candles[i-1];const up=c.h-pc.h,dn=pc.l-c.l;const p1=up>dn&&up>0?up:0,m1=dn>up&&dn>0?dn:0;const t1=Math.max(c.h-c.l,Math.abs(c.h-pc.c),Math.abs(c.l-pc.c));if(i<=p){tr+=t1;pdm+=p1;mdm+=m1;}else{tr=tr-tr/p+t1;pdm=pdm-pdm/p+p1;mdm=mdm-mdm/p+m1;}if(i>=p){const pdi=tr?100*pdm/tr:0,mdi=tr?100*mdm/tr:0;const dx=(pdi+mdi)?100*Math.abs(pdi-mdi)/(pdi+mdi):0;adxVal=adxVal===null?dx:(adxVal*(p-1)+dx)/p;if(i===candles.length-1)return{adx:adxVal,plusDI:pdi,minusDI:mdi};}}return{adx:adxVal||0,plusDI:0,minusDI:0};}
function vwap(candles){let pv=0,v=0;for(const c of candles.slice(-50)){const tp=(c.h+c.l+c.c)/3;const bv=c.volume>0?c.volume:(tp>0?(c.quoteVolume||0)/tp:0);pv+=tp*bv;v+=bv;}return v?pv/v:last(candles).c;}
function obv(candles){let o=0;const series=[0];for(let i=1;i<candles.length;i++){o+=candles[i].c>candles[i-1].c?candles[i].volume:candles[i].c<candles[i-1].c?-candles[i].volume:0;series.push(o);}return{value:o,ema:last(emaSeries(series,20))};}
function ichimoku(candles){const mid=(n)=>{const s=candles.slice(-n);return (Math.max(...s.map(x=>x.h))+Math.min(...s.map(x=>x.l)))/2;};return{tenkan:mid(9),kijun:mid(26)};}
function divergence(candles){const c=candles.map(x=>x.c);const rNow=rsi(c),rPrev=rsi(c.slice(0,-10));const pNow=last(c),pPrev=c[c.length-11]||pNow;if(pNow<pPrev&&rNow>rPrev+3)return'bullish';if(pNow>pPrev&&rNow<rPrev-3)return'bearish';return'none';}
function candlePattern(candles){const c=last(candles),p=candles[candles.length-2];if(!p)return'none';const body=Math.abs(c.c-c.o),range=c.h-c.l||1e-12;const upper=c.h-Math.max(c.c,c.o),lower=Math.min(c.c,c.o)-c.l;if(body/range<0.1)return'doji';if(c.c>c.o&&p.c<p.o&&c.c>=p.o&&c.o<=p.c)return'bullish engulfing';if(c.c<c.o&&p.c>p.o&&c.c<=p.o&&c.o>=p.c)return'bearish engulfing';if(lower>2*body&&upper<body)return'hammer';if(upper>2*body&&lower<body)return'shooting star';return'none';}
// Strong S/R: swing highs/lows clustered within 0.5 ATR, touches >= 2
function strongLevels(candles){const a=atr(candles)||last(candles).c*0.01;const pts=[];for(let i=2;i<candles.length-2;i++){const c=candles[i];if(c.h>=candles[i-1].h&&c.h>=candles[i+1].h&&c.h>=candles[i-2].h&&c.h>=candles[i+2].h)pts.push({price:c.h,type:'resistance',i});if(c.l<=candles[i-1].l&&c.l<=candles[i+1].l&&c.l<=candles[i-2].l&&c.l<=candles[i+2].l)pts.push({price:c.l,type:'support',i});}const clusters=[];for(const pt of pts){const cl=clusters.find(x=>x.type===pt.type&&Math.abs(x.anchor-pt.price)<=0.5*a);if(cl){if(pt.i-cl.lastI>=3){cl.touches++;cl.lastI=pt.i;cl.price=(cl.price*(cl.touches-1)+pt.price)/cl.touches;}}else clusters.push({price:pt.price,anchor:pt.price,type:pt.type,touches:1,lastI:pt.i});}return clusters.filter(x=>x.touches>=2).map(({price,type,touches})=>({price,type,touches})).sort((x,y)=>x.price-y.price);}
const I={avg,emaSeries,last,rsi,atr,macd,bollinger,stochastic,adx,vwap,obv,ichimoku,divergence,candlePattern,strongLevels};

// ---- Buying vs selling pressure (ported from lib/pressure.js) ----
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
/* Buying-pressure vs selling-pressure volume analysis.
 *
 * Is the volume pushing price up (buyers aggressive / absorbing sells) or
 * pushing it down (sellers aggressive / distributing into bids)? That is
 * used to assume the possible next move, not volume alone.
 *
 * Method (transparent candle proxy, per candle):
 *   close-location value CLV = ((close-low) - (high-close)) / (high-low)
 *     close near high -> +1 (buyers won the candle), near low -> -1.
 *   body share: up body -> 0.5 + 0.5*|body|/range, down body -> 0.5 - ...
 *   estimated buy share of that candle's volume = 0.6*CLV-share + 0.4*body-share
 *     (long upper wick / rejection lowers it, long lower wick raises it)
 * Summed over the last 20 candles (and last 5 vs prior 15) this gives
 * estimated buying vs selling USDT volume, estimated coin volume, signed
 * delta and cumulative volume delta (CVD) direction.
 *
 * When a real taker long/short ratio is supplied (Gate.io contract_stats
 * lsr_taker, tested CORS * 9 Dec 2026), the recent buying % is blended
 * 65% candle proxy + 35% real taker share and labelled as such. Without it
 * the split is a candle-based ESTIMATE, not real taker order flow — public
 * candle APIs do not report who was taker on each trade for these markets.
 * Binance spot klines do carry taker-buy volume, but the tool's candles are
 * Gate.io perpetuals (Binance futures API geo-blocked), so mixing spot taker
 * volume into perp scoring would compare different markets. */
const r1=x=>+x.toFixed(1),r2=x=>+x.toFixed(2);

function candleBuyShare(c){
  const range=c.h-c.l;
  if(!(range>0))return c.c>c.o?0.75:c.c<c.o?0.25:0.5;
  const clv=((c.c-c.l)-(c.h-c.c))/range; // -1..+1
  const locShare=(clamp(clv,-1,1)+1)/2;
  const bodyRatio=Math.abs(c.c-c.o)/range;
  const bodyShare=c.c>c.o?0.5+0.5*bodyRatio:c.c<c.o?0.5-0.5*bodyRatio:0.5;
  return clamp(0.6*locShare+0.4*bodyShare,0.02,0.98);
}
function splitWindow(candles){
  let buyQ=0,sellQ=0,buyCoin=0,sellCoin=0,totalQ=0;
  let lowerWickQ=0,upperWickQ=0,downBodyQ=0,upBodyQ=0,closeLocQ=0;
  for(const c of candles){
    const qv=c.quoteVolume||c.volume*c.c;
    const tp=(c.h+c.l+c.c)/3;
    const coin=tp>0?qv/tp:0; // estimated coin volume from USDT volume
    const share=candleBuyShare(c);
    buyQ+=qv*share;sellQ+=qv*(1-share);
    buyCoin+=coin*share;sellCoin+=coin*(1-share);
    totalQ+=qv;
    const range=c.h-c.l||1e-12;
    lowerWickQ+=qv*(Math.min(c.c,c.o)-c.l)/range;
    upperWickQ+=qv*(c.h-Math.max(c.c,c.o))/range;
    closeLocQ+=qv*clamp((c.c-c.l)/range,0,1);
    if(c.c<c.o)downBodyQ+=qv;else if(c.c>c.o)upBodyQ+=qv;
  }
  const buyingPct=totalQ?buyQ/totalQ*100:50;
  return{buyingPct,sellingPct:100-buyingPct,
    buyUsdt:Math.round(buyQ),sellUsdt:Math.round(sellQ),
    totalUsdt:Math.round(totalQ),
    buyCoinEst:Math.round(buyCoin),sellCoinEst:Math.round(sellCoin),
    deltaUsdt:Math.round(buyQ-sellQ),
    buySellRatio:sellQ>0?r2(buyQ/sellQ):null,
    lowerWickSharePct:totalQ?r1(lowerWickQ/totalQ*100):0,
    upperWickSharePct:totalQ?r1(upperWickQ/totalQ*100):0,
    downBodyVolumeSharePct:totalQ?r1(downBodyQ/totalQ*100):0,
    upBodyVolumeSharePct:totalQ?r1(upBodyQ/totalQ*100):0,
    volumeWeightedCloseLocationPct:totalQ?r1(closeLocQ/totalQ*100):50};
}
function pressureAnalysis(candles,opts={}){
  candles=(candles||[]).filter(c=>c&&isFinite(c.c)&&c.c>0&&isFinite(c.h)&&isFinite(c.l));
  if(candles.length<10)return null;
  const win=candles.slice(-20);
  const recent=candles.slice(-5),prior=candles.slice(-20,-5);
  const w20=splitWindow(win),w5=splitWindow(recent),wPrior=splitWindow(prior);
  const closes=candles.map(c=>c.c),price=closes[closes.length-1];
  const ret=n=>closes.length>n?(price/closes[closes.length-1-n]-1)*100:0;
  const ret3=ret(3),ret5=ret(5);
  // Cumulative volume delta over the window + recent slope.
  let cvd=0;const cvdSeries=[];
  for(const c of win){const qv=c.quoteVolume||c.volume*c.c;
    cvd+=qv*(2*candleBuyShare(c)-1);cvdSeries.push(Math.round(cvd));}
  const cvdSlopePct=w5.totalUsdt?w5.deltaUsdt/w5.totalUsdt*100:0;
  const cvdDirection=cvdSlopePct>10?'rising (net buying)':cvdSlopePct<-10?'falling (net selling)':'flat';
  const qvAll=candles.map(c=>c.quoteVolume||c.volume*c.c);
  const volMult5=avg(qvAll.slice(-5))/(avg(qvAll.slice(-25,-5))||avg(qvAll.slice(-5))||1);
  const lastVol=qvAll[qvAll.length-1];
  const climaxVolume=lastVol>=(avg(qvAll.slice(-21,-1))||Infinity)*2.5;
  const shiftPct=w5.buyingPct-wPrior.buyingPct;
  // Real taker confirmation (Gate.io lsr_taker) blended when supplied.
  const takerBuyingPct=(opts.takerBuyingPct!=null&&isFinite(opts.takerBuyingPct))
    ?clamp(opts.takerBuyingPct,0,100):null;
  const recentBuyingPct=takerBuyingPct!=null
    ?0.65*w5.buyingPct+0.35*takerBuyingPct:w5.buyingPct;
  const recentSellingPct=100-recentBuyingPct;
  // Absorption: heavy volume, little price progress, wicks show the other
  // side absorbing. Buy absorption = sells hit but price holds / long lower
  // wicks. Sell absorption = buys hit but price cannot rise / upper wicks.
  const buyAbsorption=volMult5>=1.4&&ret5>=-1.5&&
    (w5.lowerWickSharePct>=30||(w5.downBodyVolumeSharePct>=40&&w5.volumeWeightedCloseLocationPct>=55));
  const sellAbsorption=volMult5>=1.4&&ret5<=1.5&&
    (w5.upperWickSharePct>=30||(w5.upBodyVolumeSharePct>=40&&w5.volumeWeightedCloseLocationPct<=45));
  const divergence=(ret5>0.5&&recentBuyingPct<45)?'bearish'
    :(ret5<-0.5&&recentBuyingPct>55)?'bullish':'none';
  const confirmation=(ret5>0.5&&recentBuyingPct>=55)?'bullish'
    :(ret5<-0.5&&recentBuyingPct<=45)?'bearish':'none';
  // Vote -1 (selling pressure) .. +1 (buying pressure).
  let vote=((recentBuyingPct-50)/50)*0.55+((w20.buyingPct-50)/50)*0.25
    +clamp(shiftPct/40,-1,1)*0.20;
  if(confirmation!=='none')vote*=1.15;
  if(divergence==='bearish')vote-=0.25;       // price up, selling pressure rising: weakening
  if(divergence==='bullish')vote+=0.25;       // price down, buying pressure rising: absorption / possible bounce
  if(buyAbsorption&&!sellAbsorption)vote+=0.2;
  if(sellAbsorption&&!buyAbsorption)vote-=0.2;
  vote=clamp(vote,-1,1);
  // Hard cap: dominant selling pressure while price falls cannot read
  // strongly bullish, whatever lagging trend signals say (EDEN lesson).
  let bullishCap=95;
  if(recentSellingPct>=75&&ret3<0)bullishCap=52;
  else if(recentSellingPct>=65&&ret3<0)bullishCap=60;
  const dominant=recentBuyingPct>=58?'buying':recentBuyingPct<=42?'selling':'balanced';
  const verdict=dominant==='buying'
      ?`Buying pressure ${r1(recentBuyingPct)}% — ${confirmation==='bullish'?'accumulation confirming the rise':divergence==='bullish'?'buyers absorbing the fall, possible bounce':'buyers dominating recent volume'}`
    :dominant==='selling'
      ?`Selling pressure ${r1(recentSellingPct)}% — ${confirmation==='bearish'?'distribution confirming the fall':divergence==='bearish'?'sellers distributing into the rise, move weakening':'sellers dominating recent volume'}`
      :`Balanced pressure — buying ${r1(recentBuyingPct)}% / selling ${r1(recentSellingPct)}%, no dominant side`;
  return{
    method:takerBuyingPct!=null
      ?'Candle-based buy/sell split (close location + body/wicks) blended 65/35 with real Gate.io taker long/short ratio (contract_stats lsr_taker)'
      :'Candle-based estimate (close location in range + body/wick share per candle) — not real taker order flow',
    isEstimate:takerBuyingPct==null,
    takerBuyingPct:takerBuyingPct!=null?r1(takerBuyingPct):null,
    takerRatio:opts.takerRatio!=null?r2(opts.takerRatio):null,
    buyingPct:r1(recentBuyingPct),sellingPct:r1(recentSellingPct),
    proxyBuyingPctRecent:r1(w5.buyingPct),
    buyingPct20:r1(w20.buyingPct),sellingPct20:r1(w20.sellingPct),
    buyingPctPrior:r1(wPrior.buyingPct),pressureShiftPct:r1(shiftPct),
    buySellRatio:w5.buySellRatio,
    recent5:{buyUsdt:w5.buyUsdt,sellUsdt:w5.sellUsdt,totalUsdt:w5.totalUsdt,
      buyCoinEst:w5.buyCoinEst,sellCoinEst:w5.sellCoinEst,deltaUsdt:w5.deltaUsdt},
    window20:{buyUsdt:w20.buyUsdt,sellUsdt:w20.sellUsdt,totalUsdt:w20.totalUsdt,
      buyCoinEst:w20.buyCoinEst,sellCoinEst:w20.sellCoinEst,deltaUsdt:w20.deltaUsdt},
    cvdUsdt:Math.round(cvd),cvdDirection,cvdSlopePct:r1(cvdSlopePct),
    volumeMultipleRecent:r2(volMult5),climaxVolume,
    lowerWickSharePct:w5.lowerWickSharePct,upperWickSharePct:w5.upperWickSharePct,
    volumeWeightedCloseLocationPct:w5.volumeWeightedCloseLocationPct,
    priceMove5Pct:r2(ret5),priceMove3Pct:r2(ret3),
    buyAbsorption,sellAbsorption,divergence,confirmation,
    dominant,vote:r2(vote),bullishCap,verdict,
    detail:`${verdict}. Last 5 candles: buying $${w5.buyUsdt.toLocaleString()} vs selling $${w5.sellUsdt.toLocaleString()} USDT (est. coin ${w5.buyCoinEst.toLocaleString()} vs ${w5.sellCoinEst.toLocaleString()}), buy/sell ratio ${w5.buySellRatio??'—'}, CVD ${cvdDirection}, pressure shift ${shiftPct>=0?'+':''}${r1(shiftPct)} pts vs prior 15 candles, volume ${r2(volMult5)}× earlier average${climaxVolume?', climax volume on latest candle':''}${buyAbsorption?', buy absorption (sells absorbed, price holding)':''}${sellAbsorption?', sell absorption (buys absorbed, price cannot rise)':''}${divergence!=='none'?`, ${divergence} pressure divergence`:''}${takerBuyingPct!=null?`, real taker buying ${r1(takerBuyingPct)}% (Gate.io lsr_taker)`:''}.`,
  };
}

// ---- Analysis (ported from lib/analysis.js) ----
function exhaustionGuardrail(candles,price,opts,ctx){
  // Top-gainer exhaustion / distribution guardrail.
  // Lagging trend signals (EMA/ADX/Ichimoku on 4h/1d) stay bullish long after
  // a parabolic top. This checks the *current* tape: how far price has fallen
  // from its recent high after a large run, whether the last candles are
  // falling, and whether volume is arriving on down moves (distribution /
  // profit-booking) rather than up moves (accumulation).
  const win=candles.slice(-60);
  let hi=-Infinity,hiIdx=0;
  win.forEach((c,i)=>{if(c.h>hi){hi=c.h;hiIdx=i;}});
  // A caller-supplied 24h high (ticker) is more precise for the last day.
  const recentHigh=Math.max(hi,opts.high24h||0);
  const lowBeforeHigh=Math.min(...win.slice(0,hiIdx+1).map(c=>c.l));
  const runUpPct=lowBeforeHigh>0?(recentHigh/lowBeforeHigh-1)*100:0;
  const drawdownPct=recentHigh>0?(price/recentHigh-1)*100:0;
  const closes=candles.map(c=>c.c);
  const ret=n=>closes.length>n?(price/closes[closes.length-1-n]-1)*100:0;
  const ret1=ret(1),ret3=ret(3),ret5=ret(5);
  let consecDown=0;
  for(let i=closes.length-1;i>0;i--){if(closes[i]<closes[i-1])consecDown++;else break;}
  let lowerHighs=0;
  for(let i=Math.max(1,candles.length-5);i<candles.length;i++)
    if(candles[i].h<candles[i-1].h)lowerHighs++;
  const qv=candles.map(c=>c.quoteVolume||c.volume*c.c);
  const last5=candles.slice(-5),qv5=qv.slice(-5);
  const total5=qv5.reduce((a,b)=>a+b,0)||1;
  let downVol=0,signedFlow=0;
  last5.forEach((c,i)=>{const dir=c.c>c.o?1:c.c<c.o?-1:0;
    signedFlow+=dir*qv5[i];if(dir<0)downVol+=qv5[i];});
  const downVolumeSharePct=downVol/total5*100;
  const signedFlowPct=signedFlow/total5*100;
  const volAccel=(I.avg(qv.slice(-3))||0)/((I.avg(qv.slice(-13,-3))||1));
  const change24h=opts.change24h??null;
  const overextended=(change24h!=null&&change24h>=50)||runUpPct>=80||
    (ctx.rsi>=75&&runUpPct>=40);
  const fallingNow=ret1<0||ret3<0||lowerHighs>=2||downVolumeSharePct>=55;
  const distribution=downVolumeSharePct>=55&&signedFlowPct<0&&(ret3<0||ret1<0);
  const triggered=drawdownPct<=-8&&fallingNow&&
    (overextended||(change24h!=null&&change24h>=40)||runUpPct>=50);
  let penaltyPoints=0,cap=95;
  if(triggered){
    penaltyPoints+=clamp((Math.abs(drawdownPct)-5)*1.1,0,24);
    if(distribution)penaltyPoints+=clamp((downVolumeSharePct-50)/5,0,8)+(volAccel>1.2?2:0);
    penaltyPoints+=Math.min(5,consecDown*1.5+lowerHighs);
    if(price<ctx.ema7&&ret3<0)penaltyPoints+=3;
    if(price<ctx.vwap)penaltyPoints+=2;
    if(ctx.rsi>=75)penaltyPoints+=3;
    cap=drawdownPct<=-25?55:drawdownPct<=-15?62:72;
    if(distribution)cap-=5;
    if(ret3<=-5)cap-=3;
    cap=Math.max(cap,45);
  }
  const level=!triggered?'none':drawdownPct<=-20||distribution?'high':'medium';
  return{triggered,level,recentHigh,drawdownFromRecentHighPct:+drawdownPct.toFixed(2),
    runUpPct:+runUpPct.toFixed(2),change24hPct:change24h,
    ret1Pct:+ret1.toFixed(2),ret3Pct:+ret3.toFixed(2),ret5Pct:+ret5.toFixed(2),
    consecutiveDownCandles:consecDown,lowerHighs,
    downVolumeSharePct:+downVolumeSharePct.toFixed(1),
    signedVolumeFlowPct:+signedFlowPct.toFixed(1),
    volumeAcceleration:+volAccel.toFixed(2),distribution,overextended,
    penaltyPoints:+penaltyPoints.toFixed(1),bullishCap:cap,
    message:triggered
      ?`Top-gainer reversal risk: price ${drawdownPct.toFixed(1)}% from recent high ${recentHigh.toPrecision(5)} after a ${runUpPct.toFixed(0)}% run${change24h!=null?` (${change24h>=0?'+':''}${change24h.toFixed(1)}% in 24h)`:''}, last-3-candle move ${ret3>=0?'+':''}${ret3.toFixed(1)}%, ${downVolumeSharePct.toFixed(0)}% of recent volume on down candles${distribution?' — volume rising on down moves = profit-booking / distribution':''}. Bullish % penalized and capped at ${cap}% (exact points in score breakdown).`
      :null};
}
/* Funding-rate assessment: who pays whom, annualized cost, crowding, and
   the fee drag on a typical leveraged position. Sign is context-dependent:
   extreme funding alone is NOT automatically bullish or bearish — it is
   read together with recent price direction and buying/selling pressure
   (EDEN lesson: very negative funding while price falls on distribution
   volume is short pressure / long exits, not squeeze fuel). */
function fundingAssessment(funding,opts={}){
  if(funding==null||!isFinite(funding))return null;
  const intervalHours=clamp(+opts.fundingIntervalHours||8,0.25,24);
  const ret3=opts.ret3Pct??0,pressureVote=opts.pressureVote??null;
  const ratePct=funding*100;
  const annualizedPct=funding*(24/intervalHours)*365*100;
  const payer=funding>0?'longs':funding<0?'shorts':'neither';
  const receiver=funding>0?'shorts':funding<0?'longs':'neither';
  const abs=Math.abs(funding);
  const crowding=abs>=0.001?'extreme':abs>=0.0005?'high':abs>=0.0001?'moderate':'normal';
  // Typical leveraged position drag: $100 margin at 20x = $2,000 notional.
  const typical={marginUsdt:100,leverage:20,notionalUsdt:2000,
    longCostPerIntervalUsdt:+(2000*funding).toFixed(4),
    shortCostPerIntervalUsdt:+(-2000*funding).toFixed(4),
    payerCostPerIntervalUsdt:+(2000*abs).toFixed(4),
    payerCostPctOfMarginPerInterval:+(20*abs*100).toFixed(3),
    payerCostPerDayUsdt:+(2000*abs*(24/intervalHours)).toFixed(4)};
  let vote,interpretation;
  if(funding>0.001){vote=ret3<0?-0.9:-0.7;
    interpretation='longs extremely crowded and paying shorts heavily — long-liquidation cascade risk below'+(ret3<0?', and price is already falling':' even though price is still rising');}
  else if(funding>0.0005){vote=ret3<0?-0.6:-0.45;
    interpretation='longs crowded, paying shorts — upside is expensive to hold';}
  else if(funding>0.0003){vote=-0.3;
    interpretation='longs paying shorts — mild long crowding';}
  else if(funding<-0.001){vote=ret3<0?-0.4:(pressureVote!=null&&pressureVote<0?0:0.6);
    interpretation=ret3<0?'shorts extremely crowded and paying longs, BUT price is falling — short pressure / long exits dominate for now, not automatic squeeze fuel'
      :'shorts extremely crowded and paying longs while price holds/rises — short-squeeze fuel';}
  else if(funding<-0.0005){vote=ret3<0?-0.35:0.45;
    interpretation=ret3<0?'shorts crowded/paying but price falling — short pressure dominates now'
      :'shorts crowded, paying longs — squeeze fuel if price holds';}
  else if(funding<-0.0003){vote=ret3<0?-0.15:0.3;
    interpretation='shorts paying longs — mild short crowding';}
  else{vote=0.05;
    interpretation='funding near neutral — no strong crowding either way';}
  const detail=`Funding ${ratePct.toFixed(4)}% per ${intervalHours}h (${annualizedPct>=0?'+':''}${annualizedPct.toFixed(1)}% annualized if unchanged) — ${payer==='neither'?'neither side pays':payer+' pay '+receiver}, crowding ${crowding}: ${interpretation}. Fee drag example: $100 margin at 20x ($2,000 position) — the paying side ${payer==='neither'?'pays $0':'pays about $'+typical.payerCostPerIntervalUsdt.toFixed(2)+' per interval ('+typical.payerCostPctOfMarginPerInterval+'% of margin, about $'+typical.payerCostPerDayUsdt.toFixed(2)+'/day)'} at the current rate. Rate resets every interval and can flip sign.`;
  return{rate:funding,ratePct:+ratePct.toFixed(6),intervalHours,
    annualizedPct:+annualizedPct.toFixed(2),payer,receiver,crowding,
    interpretation,vote,typicalDrag:typical,detail,
    formula:'Funding payment = position notional × funding rate, paid by longs to shorts when the rate is positive and by shorts to longs when negative. Annualized = rate × (24/interval hours) × 365.'};
}
function analyzeCandles(candles,opts={}){
  candles=(candles||[]).filter(c=>c&&isFinite(c.c)&&c.c>0&&isFinite(c.h)&&isFinite(c.l));
  if(candles.length<30)throw new Error('Not enough candle history for this instrument/timeframe ('+candles.length+' candles).');
  const intervalSec=(opts.intervalMinutes||0)*60;
  const lastT=candles[candles.length-1].t;
  const nowSec=(opts.nowMs||Date.now())/1000;
  let forming=false,stale=false,ageSec=null,elapsedFrac=null;
  if(intervalSec>0&&isFinite(lastT)&&lastT>1e9){
    ageSec=Math.max(0,Math.round(nowSec-lastT));
    forming=ageSec<intervalSec;
    stale=ageSec>intervalSec*2.5;
    elapsedFrac=clamp(ageSec/intervalSec,0,1);
    if(forming&&elapsedFrac>=0.15&&elapsedFrac<0.95){
      const scale=Math.min(1/elapsedFrac,4);
      candles=[...candles.slice(0,-1),{...candles[candles.length-1],
        volume:(candles[candles.length-1].volume||0)*scale,
        quoteVolume:(candles[candles.length-1].quoteVolume||0)*scale,
        volumeScaledEstimate:true}];
    }
  }
  const closes=candles.map(c=>c.c);
  const candleClose=I.last(closes);
  const livePrice=(opts.livePrice>0&&Math.abs(opts.livePrice/candleClose-1)<=0.03)
    ?opts.livePrice:null;
  const price=livePrice||candleClose,a=I.atr(candles)||price*0.01;
  const dataQuality={lastCandleStart:isFinite(lastT)&&lastT>1e9?new Date(lastT*1000).toISOString():null,
    ageSeconds:ageSec,forming,stale,
    formingElapsedPct:elapsedFrac!=null?Math.round(elapsedFrac*100):null,
    priceSource:livePrice?'live ticker (agrees with last candle close)':'last candle close',
    warning:stale?'Stale candle data: last candle started '+Math.round(ageSec/60)+' min ago — treat this read as old, not realtime.'
      :forming?'Latest candle is still forming ('+Math.round(elapsedFrac*100)+'% elapsed); its volume is scaled to a full-candle estimate for pressure/flow signals.'
      :null};
  const ema7=I.last(I.emaSeries(closes,7)),ema25=I.last(I.emaSeries(closes,25)),ema99=I.last(I.emaSeries(closes,99));
  const r=I.rsi(closes),m=I.macd(closes),bb=I.bollinger(closes),st=I.stochastic(candles),ad=I.adx(candles);
  const vw=I.vwap(candles),ob=I.obv(candles),ich=I.ichimoku(candles),div=I.divergence(candles),pat=I.candlePattern(candles);
  const vols=candles.map(c=>c.quoteVolume||c.volume*c.c);
  const volNow=I.avg(vols.slice(-5)),volPrev=I.avg(vols.slice(-25,-5))||volNow;
  const volTrend=volPrev?(volNow/volPrev-1)*100:0;
  const mom=closes.length>10?(price/closes[closes.length-11]-1)*100:0;
  const ret3=closes.length>3?(price/closes[closes.length-4]-1)*100:0;
  const levels=I.strongLevels(candles);
  const sup=[...levels].filter(l=>l.price<price).pop(),res=levels.find(l=>l.price>price);
  const funding=opts.funding??null;
  const rev=exhaustionGuardrail(candles,price,opts,{rsi:r,ema7,vwap:vw});
  const pressure=pressureAnalysis(candles,{takerBuyingPct:opts.takerBuyingPct,takerRatio:opts.takerRatio});
  const S=[];const add=(name,vote,weight,detail)=>S.push({name,vote:clamp(vote,-1,1),weight,detail});
  const near=(x,y,tol=0.001)=>Math.abs(x-y)<=Math.abs(y)*tol;
  add('EMA trend',(near(price,ema7)?0:price>ema7?0.4:-0.4)+(near(ema7,ema25)?0:ema7>ema25?0.3:-0.3)+(near(price,ema99)?0:price>ema99?0.3:-0.3),3,`Price vs EMA7/25/99: ${ema7.toPrecision(5)} / ${ema25.toPrecision(5)} / ${ema99.toPrecision(5)}`);
  add('RSI',r>70?-0.6:r>55?0.5:r<30?0.6:r<45?-0.5:0.1,2,`RSI ${r.toFixed(1)}${r>70?' (overbought)':r<30?' (oversold)':''}`);
  add('MACD',Math.abs(m.hist)<=price*0.0001?0:m.hist>0?0.7:-0.7,2,`MACD histogram ${Math.abs(m.hist)<=price*0.0001?'flat':m.hist>0?'positive':'negative'}`);
  // Recent momentum outweighs 10-candle momentum: after a spike the 10-candle
  // lookback still includes the pump and reads bullish while price falls.
  add('Momentum',clamp(ret3/6,-1,1)*0.65+clamp(mom/15,-1,1)*0.35,2,
    `Last-3-candle momentum ${ret3.toFixed(2)}% (weighted most), 10-candle ${mom.toFixed(2)}%`);
  // Buying vs selling pressure: is volume pushing price up or down?
  // Buying dominating + rising = accumulation confirmation; selling
  // dominating + falling = distribution; divergences adjust the vote.
  // Highest-weighted signal: current order-flow pressure leads lagging trend.
  if(pressure)add('Buying vs selling pressure (volume)',pressure.vote,3.5,pressure.detail);
  add('Bollinger Bands',bb.pctB>1?-0.6:bb.pctB<0?0.6:clamp((bb.pctB-0.5)*1.2,-0.6,0.6),1,`%B ${bb.pctB.toFixed(2)}`);
  const fundingInfo=fundingAssessment(funding,{ret3Pct:ret3,
    pressureVote:pressure?pressure.vote:null,
    fundingIntervalHours:opts.fundingIntervalHours});
  if(fundingInfo)add('Funding rate & fee drag',fundingInfo.vote,1.5,fundingInfo.detail);
  add('ADX trend strength',(ad.plusDI>ad.minusDI?1:-1)*clamp(ad.adx/40,0.1,1),2,`ADX ${ad.adx.toFixed(1)}, +DI ${ad.plusDI.toFixed(1)} / -DI ${ad.minusDI.toFixed(1)} (lagging trend measure)`);
  add('Stochastic',st.k>80?-0.6:st.k<20?0.6:Math.abs(st.k-st.d)<1?0:st.k>st.d?0.4:-0.4,1,`Stochastic %K ${st.k.toFixed(1)}, %D ${st.d.toFixed(1)}`);
  add('VWAP position',near(price,vw)?0:price>vw?0.6:-0.6,1.5,`Price ${(((price-vw)/vw)*100).toFixed(2)}% vs VWAP`);
  add('OBV money flow',ob.value===ob.ema?0:ob.value>ob.ema?0.6:-0.6,1,
    `${ob.value===ob.ema?'OBV flat vs its average':ob.value>ob.ema?'OBV above its average':'OBV below its average'} (longer money-flow trend; recent pressure is scored separately above)`);
  add('Ichimoku',near(ich.tenkan,ich.kijun)?0:ich.tenkan>ich.kijun?0.6:-0.6,1.5,`Tenkan ${near(ich.tenkan,ich.kijun)?'equal to':ich.tenkan>ich.kijun?'above':'below'} Kijun`);
  add('RSI divergence',div==='bullish'?0.8:div==='bearish'?-0.8:0,1.5,div==='none'?'No RSI divergence':`${div} RSI divergence`);
  const patVote=/bullish|hammer/.test(pat)?0.7:/bearish|shooting/.test(pat)?-0.7:0;
  add('Candlestick pattern',patVote,1,`Latest pattern: ${pat}`);
  let srVote=0,srDetail='No strong level nearby';
  if(sup&&res){const dS=(price-sup.price)/a,dR=(res.price-price)/a;srVote=clamp((dS-dR)/4,-0.6,0.6);srDetail=`Support ${sup.price.toPrecision(5)} (${sup.touches} touches, ${dS.toFixed(2)} ATR away), resistance ${res.price.toPrecision(5)} (${res.touches} touches, ${dR.toFixed(2)} ATR away)`;}
  else if(sup){srDetail=`Nearest strong support ${sup.price.toPrecision(5)} (${sup.touches} touches)`;srVote=0.2;}
  else if(res){srDetail=`Nearest strong resistance ${res.price.toPrecision(5)} (${res.touches} touches)`;srVote=-0.2;}
  add('Support/resistance proximity',srVote,1.5,srDetail);
  if(opts.market&&(opts.market.btcChange24h!=null||opts.market.breadthPct!=null)){
    const mk=opts.market;
    const vote=clamp((mk.btcChange24h||0)/6,-1,1)*0.6+
      (mk.breadthPct!=null?clamp((mk.breadthPct-50)/40,-1,1)*0.4:0);
    add('Market regime (BTC + breadth)',vote,1.5,
      `BTC 24h ${mk.btcChange24h==null?'—':(mk.btcChange24h>=0?'+':'')+mk.btcChange24h.toFixed(2)+'%'}, ${mk.breadthPct==null?'—':mk.breadthPct.toFixed(0)+'% of top-50 crypto instruments up in 24h'}${mk.medianChange24h!=null?`, median top-50 move ${mk.medianChange24h>=0?'+':''}${mk.medianChange24h.toFixed(2)}%`:''} — ${mk.regime||'market context'}`);}
  if(rev.triggered)
    add('Reversal / exhaustion guardrail',-1,3,rev.message);
  else if(rev.drawdownFromRecentHighPct<=-8)
    add('Reversal / exhaustion guardrail',-0.3,1.5,
      `Price ${rev.drawdownFromRecentHighPct.toFixed(1)}% below recent high ${rev.recentHigh.toPrecision(5)}, but no confirmed distribution yet (last-3 ${rev.ret3Pct>=0?'+':''}${rev.ret3Pct}%, down-candle volume ${rev.downVolumeSharePct}%).`);
  if(opts.mtf&&opts.mtf.length){
    // Directional, short timeframes weighted most for the next-move read —
    // agreement-counting used to amplify a lagging trend.
    const w={ '15m':3,'1h':2.5,'4h':1.5,'1d':1};
    let num=0,den=0;
    for(const v of opts.mtf){const weight=w[v.tf]||1;num+=((v.bullish-50)/50)*weight;den+=weight;}
    add('Multi-timeframe agreement',den?num/den:0,2,
      opts.mtf.map(v=>v.tf+' '+v.bullish+'% bullish').join(' · ')+' (15m/1h weighted most)');}
  const wsum=S.reduce((s,x)=>s+x.weight,0);
  const rawScore=S.reduce((s,x)=>s+x.vote*x.weight,0)/wsum;
  const disagreement=S.reduce((s,x)=>s+x.weight*Math.abs(x.vote-rawScore),0)/wsum;
  const shrink=(1-0.2*clamp(disagreement,0,1))*(stale?0.7:1);
  const score=rawScore*shrink;
  for(const x of S)x.points=+(x.vote*x.weight/wsum*45*shrink).toFixed(1); // explained points in factor table
  const bullishBeforeGuardrail=Math.round(clamp(50+score*45,5,95));
  // Guardrail penalty + hard cap on top of signal scoring.
  let bullish=bullishBeforeGuardrail;
  // Avoid double-counting: if signals already read bearish, the guardrail
  // penalty is scaled down (the cap still applies in full).
  const effectivePenalty=rev.triggered
    ?+(rev.penaltyPoints*clamp((bullishBeforeGuardrail-35)/40,0.3,1)).toFixed(1):0;
  if(rev.triggered)bullish=Math.min(bullish-effectivePenalty,rev.bullishCap);
  const pressureCap=pressure?pressure.bullishCap:95;
  if(pressureCap<95)bullish=Math.min(bullish,pressureCap);
  bullish=Math.round(clamp(bullish,5,95));
  const finalScore=(bullish-50)/45;
  // Short-term vs trend split so a falling top-gainer does not read as one
  // blended bullish number.
  const shortBullish=Math.round(clamp(50
    +clamp(rev.ret3Pct/8,-1,1)*15+clamp(rev.ret1Pct/5,-1,1)*5
    +(pressure?pressure.vote*10:clamp(rev.signedVolumeFlowPct/80,-1,1)*8)
    +(near(price,ema7)?0:price>ema7?5:-5)+(rev.triggered?-8:0),5,95));
  const trendBullish=Math.round(clamp(50
    +((near(ema7,ema25)?0:ema7>ema25?8:-8)+(near(price,ema99)?0:price>ema99?8:-8))
    +clamp(mom/20,-1,1)*12+(Math.abs(ad.plusDI-ad.minusDI)<1?0:ad.plusDI>ad.minusDI?8:-8)
    +(Math.abs(m.hist)<=price*0.0001?0:m.hist>0?6:-6),5,95));
  // Probability ladder: strong levels first, filled with ATR steps; chance decays with distance, tilted by score
  function ladder(dir){const out=[];const lv=levels.filter(l=>(dir>0?l.price>price:l.price<price)&&Math.abs(l.price-price)<=6*a).sort((x,y)=>dir>0?x.price-y.price:y.price-x.price);
    for(const l of lv.slice(0,4))out.push({price:l.price,touches:l.touches});
    let step=1;while(out.length<4&&step<40){const p=price+dir*a*step*1.5;if(p>0&&!out.some(o=>Math.abs(o.price-p)<0.4*a))out.push({price:p,touches:0});step++;}
    out.sort((x,y)=>dir>0?x.price-y.price:y.price-x.price);
    const rows=out.slice(0,4).map(o=>{const dist=Math.abs(o.price-price)/a;const base=88*Math.exp(-0.45*dist);const tilt=1+dir*finalScore*0.35;return{price:o.price,touches:o.touches,chance:Math.round(clamp(base*tilt,3,90))};});
    for(let i=1;i<rows.length;i++)rows[i].chance=Math.min(rows[i].chance,rows[i-1].chance-1);
    return rows;}
  return{price,bullish,bearish:100-bullish,score:finalScore,atr:a,rsi:r,adx:ad.adx,stochK:st.k,vwapDistPct:((price-vw)/vw)*100,
    ema7,ema25,ema99,funding,fundingInfo,volTrendPct:volTrend,signals:S,levels,
    reversalRisk:rev,pressure,
    scoreBreakdown:{bullishBeforeGuardrail,guardrailPenaltyPoints:effectivePenalty,
      bullishCapApplied:rev.triggered?rev.bullishCap:null,
      pressureCapApplied:pressureCap<95?pressureCap:null,finalBullish:bullish,
      explanation:(rev.triggered?rev.message:'No exhaustion guardrail triggered; bullish % is the weighted signal score.')
        +(pressureCap<95?` Selling-pressure cap ${pressureCap}% applied: ${pressure.verdict}.`:'')
        +(pressure?` Pressure: ${pressure.verdict} (signal ${pressure.vote>=0?'+':''}${(S.find(x=>/Buying vs selling/.test(x.name))||{}).points??0} points).`:'')},
    shortTerm:{bullish:shortBullish,bearish:100-shortBullish,
      basis:'Last 1/3 candles, signed volume flow, price vs EMA7 and exhaustion guardrail on this timeframe'},
    trend:{bullish:trendBullish,bearish:100-trendBullish,
      basis:'EMA25/99 structure, 10-candle momentum, ADX direction and MACD (lagging)'},
    nearestSupport:sup||null,nearestResistance:res||null,ladderUp:ladder(1),ladderDown:ladder(-1),
    ladderNote:'Chance = estimated probability of price touching that level within roughly the next 20 candles on this timeframe, decaying with ATR distance and tilted by the score. Up and down chances can both be high in a volatile market (both sides can be touched in sequence) — they are reach estimates, not mutually exclusive outcomes.',
    dataQuality,signalAgreementPct:Math.round((1-clamp(disagreement,0,1))*100)};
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
// Stock/TradeFi contracts stay listed, classified/named by type (never as coins).
// ASSET-TYPE-START (pure logic, no DOM — unit-tested in Node; mirrored in
// public/app.js and docs/app.js, keep the three copies in sync)
const STOCK_TRADEFI=new Set(('NVDA QCOM TSLA AAPL MSFT AMZN GOOGL GOOG META AMD INTC NFLX BABA AVGO ORCL SMCI PLTR HOOD COIN MSTR MRVL CRWD PANW SNOW SHOP PYPL UBER ABNB BKNG MAR HLT DAL UAL AAL LUV FDX UPS CAT HON MMM LMT RTX NOC GD CRM ADBE CSCO ACN IBM TXN AMAT LRCX KLAC ASML ADI NXPI MCHP CDNS SNPS INTU FTNT ZS DDOG TEAM WDAY RBLX DKNG MARA RIOT CLSK HUT BITF TSM SAP NVO AZN SHEL BP SONY MU WDC SKHYNIX SKHY SNDK SPCX OPENAI ANTHROPIC ARM SQ JPM BAC WFC GS BLK SCHW AXP UNH JNJ LLY ABBV MRK PFE TMO ABT DHR BMY AMGN GILD CVS MDT HD LOW COST WMT TGT MCD SBUX NKE DIS PEP PG PM MO XOM CVX COP SLB EOG JD PDD BIDU NIO XPEV RIVN LCID SPY QQQ DIA IWM VOO VTI VEA VWO GLD SLV USO UNG TLT IEF LQD HYG XLF XLK XLE XLV XLI XLY XLP XLU XLB XLRE SOXL SOXS TQQQ SQQQ UPRO SPXU UVXY VIXY ARKK EWY EEM EFA ITA DRAM SPX NDX DJI VIX XAU XAG XPT XPD WTI BRENT USOIL UKOIL NATGAS CL BZ EUR GBP JPY AUD CAD CHF NZD SAMSUNG CRCL NBIS SNXX RKLB KORU AXTI AAOI DELL CBRS CRWV IREN GLW COHR FRHC BMNR ASTS MRNA DJT USAR LITE TENCENT XIAOMI HYUNDAI ZHONGJI MINIMAX UNITREE NAS100 SPX500 AUS200 US2000 JPN225 SOFTBANK LENOVO MEITUAN MOUTAI KIOXIA POPMART KUAISHOU DANGOTE NEURALINK ANDURIL KALSHI POLYMARKET GBPUSD EURUSD USDBRL HSCHKD BEIGENE SAMSUNGEM LGELECTRONICS CAMBRICON FUTUON EOPTOLINK ACCELINK SKSQUARE LUXSHARE SUNGROW WUXIBIO WUXIAPPTEC MONTAGE UBTECH WINBOND').split(' '));
const NATIVE_COINS=new Set(('BTC ETH SOL BNB XRP ADA DOGE TRX LTC BCH XLM DOT AVAX ATOM NEAR FIL ETC XMR ZEC DASH HBAR ALGO VET ICP APT SUI SEI TIA TON KAS EGLD FLOW XTZ EOS NEO IOTA MIOTA RUNE KAVA CELO MINA ZIL ONT QTUM ICX WAVES BSV XEC KDA STX AR LUNA LUNC FTM KSM GLMR MOVR ASTR INJ OSMO AKT SCRT JUNO CRO THETA ONE XDC HNT CORE CFX KAIA KLAY STRAX ZEN BTG RVN DGB SYS NANO XNO IOTX ONE CSPR EWT ROSE OASIS WAXP FIO HIVE STEEM TAO HYPE MON BERA POL').split(' '));
function classifyAsset(symbol){
  const sym=String(symbol||'').trim().toUpperCase().replace(/_?USDT$/,'');
  if(STOCK_TRADEFI.has(sym))return 'stock';
  // Tokenized-stock suffixes: NVDAB / TSLAB (B) and NVDAX / SPYX (X) wrap a
  // known stock/ETF ticker. Only when the base is a known stock ticker, so
  // ordinary crypto symbols ending in B/X are not misclassified.
  if(sym.length>3&&/[BX]$/.test(sym)&&STOCK_TRADEFI.has(sym.slice(0,-1)))return 'stock';
  if(sym.length>6&&sym.endsWith('HKD'))return 'stock'; // HK-listed stock contracts, e.g. TENCENTHKD
  if(NATIVE_COINS.has(sym))return 'coin';
  return 'token';
}
const ASSET_INFO={
  coin:{type:'coin',label:'COIN',noun:'Coin',nounLower:'coin',plural:'coins'},
  token:{type:'token',label:'TOKEN',noun:'Token',nounLower:'token',plural:'tokens'},
  stock:{type:'stock',label:'STOCK / TradeFi',noun:'Stock/TradeFi',nounLower:'stock/TradeFi instrument',plural:'stocks/TradeFi instruments'}};
// TradeFi subtypes so ETFs/indexes/commodities/forex are named by their own
// kind ("ETF SPY", "Commodity XAU", "Forex pair EURUSD"), not all "stock".
const TRADEFI_SUBTYPES={
  etf:new Set(('SPY QQQ DIA IWM VOO VTI VEA VWO GLD SLV USO UNG TLT IEF LQD HYG XLF XLK XLE XLV XLI XLY XLP XLU XLB XLRE SOXL SOXS TQQQ SQQQ UPRO SPXU UVXY VIXY ARKK EWY EEM EFA ITA DRAM KORU SNXX').split(' ')),
  index:new Set(('SPX NDX DJI VIX NAS100 SPX500 AUS200 US2000 JPN225').split(' ')),
  commodity:new Set(('XAU XAG XPT XPD WTI BRENT USOIL UKOIL NATGAS CL BZ').split(' ')),
  forex:new Set(('EUR GBP JPY AUD CAD CHF NZD GBPUSD EURUSD USDBRL').split(' '))};
const SUBTYPE_INFO={
  stock:{subtype:'stock',label:'STOCK / TradeFi',noun:'Stock/TradeFi',nounLower:'stock/TradeFi instrument'},
  etf:{subtype:'etf',label:'ETF / TradeFi',noun:'ETF',nounLower:'ETF'},
  index:{subtype:'index',label:'INDEX / TradeFi',noun:'Index',nounLower:'index'},
  commodity:{subtype:'commodity',label:'COMMODITY / TradeFi',noun:'Commodity',nounLower:'commodity'},
  forex:{subtype:'forex',label:'FOREX / TradeFi',noun:'Forex pair',nounLower:'forex pair'}};
function classifySubtype(symbol){
  const sym=String(symbol||'').trim().toUpperCase().replace(/_?USDT$/,'');
  if(classifyAsset(sym)!=='stock')return classifyAsset(sym);
  const base=(sym.length>3&&/[BX]$/.test(sym)&&STOCK_TRADEFI.has(sym.slice(0,-1)))?sym.slice(0,-1):sym;
  for(const [sub,set] of Object.entries(TRADEFI_SUBTYPES))if(set.has(base))return sub;
  return 'stock';
}
function assetInfo(symbol,row){
  const sym=symbol||(row&&row.symbol);
  const t=row&&ASSET_INFO[row.assetType]?row.assetType:classifyAsset(sym);
  if(t!=='stock')return{...ASSET_INFO[t],subtype:t};
  const sub=(row&&SUBTYPE_INFO[row.assetSubtype])?row.assetSubtype:classifySubtype(sym);
  return{type:'stock',plural:'stocks/TradeFi instruments',...SUBTYPE_INFO[sub]};
}
function assetFields(symbol){const a=assetInfo(symbol);
  return{assetType:a.type,assetSubtype:a.subtype,assetLabel:a.label,assetNoun:a.noun};}
// Notification text: always named by type — "Stock/TradeFi QCOM",
// "Token EDEN", "Coin BTC" — never "coin QCOM".
function assetAlertText(category,row){
  const r=row||{},a=assetInfo(r.symbol,r),name=`${a.noun} ${r.symbol}`;
  const chg=`${r.change24h>=0?'+':''}${Number(r.change24h||0).toFixed(category==='early'?2:1)}% in 24h`;
  if(category==='early')return{title:`Early activity: ${name} waking up`,
    body:`Quiet ${a.nounLower} getting first activity: 15m volume ${r.spikeMultiple}× quiet average${r.whaleSize?' · whale-size volume':''} · price move so far ${chg} · Early score ${r.earlyScore}/100. Analysis only, not financial advice.`,
    tag:'early-'+r.symbol};
  if(category==='revival')return{title:`Revival alert: ${name} ${chg}`,
    body:`Volume ${r.volumeMultiple}× prior average · Revival score ${r.revivalScore}/100${r.isNewRecentHigh?' · New recent high':''}. Analysis only, not financial advice.`,
    tag:'revival-'+r.symbol};
  return{title:`Top gainer: ${name} ${chg}`,
    body:`New in the Top gainers top 10 (gainer #${r.gainRank??'—'})${r.volumeMultiple!=null?' · Volume '+r.volumeMultiple+'× prior average':''}. Analysis only, not financial advice.`,
    tag:'gainer-'+r.symbol};
}
// ASSET-TYPE-END
const STABLES=new Set(['USDC','FDUSD','DAI','TUSD','USDP','PYUSD','USDD','FRAX','LUSD','GUSD','BUSD','USD1','USDE']);
const isFiltered=sym=>STABLES.has(sym)||/(2L|2S|3L|3S|5L|5S)$/.test(sym)||(sym.length>4&&/(UP|DOWN)$/.test(sym));
async function getJSON(url,timeoutMs=10000){
  let lastErr;
  for(let attempt=0;attempt<2;attempt++){
    const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),timeoutMs);
    try{const r=await fetch(url,{signal:ctrl.signal});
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
const _cache=new Map();const inflight=new Map();const errorCooldown=new Map();
async function cached(key,ttl,fn){
  const hit=_cache.get(key);if(hit&&Date.now()-hit.t<ttl)return hit.v;
  if(inflight.has(key))return inflight.get(key); // dedupe concurrent identical work
  const cool=errorCooldown.get(key);
  if(cool&&Date.now()-cool.t<10000)throw cool.e; // upstream failing: back off 10s
  const p=(async()=>{const v=await fn();
    if(v!=null){_cache.set(key,{t:Date.now(),v});
      if(_cache.size>300)for(const k of _cache.keys()){_cache.delete(k);if(_cache.size<=250)break;}}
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
async function coinsData(){const coins=await allCoins();const counts={coin:0,token:0,stock:0};for(const c of coins)counts[classifyAsset(c.symbol)]++;
  return{coins,counts,note:'Binance spot USDT pairs via Binance public data API (Gate.io spot fallback where Binance is unreachable) plus USDT perpetuals mirrored via Gate.io, fetched live in your browser. Every instrument is classified and badged as COIN, TOKEN or STOCK / TradeFi (best-effort from symbol lists) — stocks are never called coins. Stablecoins and leveraged tokens are filtered out.'};}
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
  const fetchLimit=interval==='1d'?1000:200;
  const ttl=interval==='15m'?45000:interval==='1h'?90000:interval==='4h'?180000:600000;
  const d=await cached(`candles-${symbol}-${interval}`,ttl,async()=>{
  try{const rows=await getJSON(`${GATE}/futures/usdt/candlesticks?contract=${symbol}_USDT&interval=${interval}&limit=${fetchLimit}`,6000);
    if(Array.isArray(rows)&&rows.length>=30)return{source:'Gate.io USDT perpetual',candles:rows.map(r=>({t:r.t,o:+r.o,h:+r.h,l:+r.l,c:+r.c,volume:+r.v,quoteVolume:+r.sum})).filter(c=>c.c>0)};}
  catch(e){if(e.status===429)throw e;/* fall through to spot */}
  const rows=await getJSON(`${GATE}/spot/candlesticks?currency_pair=${symbol}_USDT&interval=${interval}&limit=${fetchLimit}`,6000);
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

async function analyzeSymbol(symbol,tf='4h'){
  const resolved=await resolveSymbol(symbol);symbol=resolved.symbol;
  const coins=resolved.coins;const meta=coins.find(c=>c.symbol===symbol)||null;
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
  const result=analyzeCandles(main.candles,{...ctx,mtf,intervalMinutes:INTERVAL_MINUTES[tf],
    takerBuyingPct:taker&&taker[tf]?taker[tf].takerBuyingPct:null,
    takerRatio:taker&&taker[tf]?taker[tf].takerRatio:null});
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
  return{buying,selling,scanned:rows.length,note:'Live 4h scan of most-traded instruments (coins, tokens and Stock/TradeFi contracts, each badged by type) and biggest movers, computed in your browser, with top-gainer exhaustion guardrail (instruments falling from their high on distribution volume are excluded from Buying and shown under Selling pressure). Estimates only, not financial advice.'};}
const marketScanCached=()=>cached('scan',120000,marketScan);
async function levelWatchRaw(){const pool=await scanPool(36);
  // include watchlist instruments in the scan pool
  try{const watch=JSON.parse(localStorage.getItem('watchlist')||'[]');
    const coins=await allCoins();
    for(const s of watch)if(!pool.some(c=>c.symbol===s)){const c=coins.find(x=>x.symbol===s);if(c)pool.push(c);}}catch(e){}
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
const levelWatch=()=>cached('levels',120000,levelWatchRaw);

// ---- Quiet-instrument Revival / Top Gainers (same logic as lib/revival.js) ----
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
  return{symbol:coin.symbol,...assetFields(coin.symbol),price,change24h:coin.change24h,gainRank:gainRank||null,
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
    .sort((a,b)=>b.change24h-a.change24h).slice(0,28);
  const quietBand=liquid.filter(c=>(c.usdtVolume||0)<=5000000&&c.change24h>=-5&&c.change24h<=10)
    .sort((a,b)=>(b.usdtVolume||0)-(a.usdtVolume||0)).slice(0,28);
  const dead=liquid.filter(c=>(c.usdtVolume||0)<=1000000&&Math.abs(c.change24h)<5)
    .sort((a,b)=>a.symbol.localeCompare(b.symbol));
  const offset=dead.length?(Math.floor(nowMs/600000)*24)%dead.length:0; // rotate every 10-min check
  const rotating=dead.length<=24?dead:[...dead.slice(offset,offset+24),...dead.slice(0,Math.max(0,offset+24-dead.length))];
  const seen=new Set(),pool=[];
  for(const c of[...modest,...quietBand,...rotating])
    if(!seen.has(c.symbol)){seen.add(c.symbol);pool.push(c);}
  return{pool,gainRank,deadListed:dead.length};
}
function scoreEarly(coin,candles,gainRank,opts={}){
  if(!candles||candles.length<40)return null;
  const qv=candles.map(c=>c.quoteVolume||c.volume*c.c);
  const closed=candles.slice(0,-1),cqv=qv.slice(0,-1);
  const prior=cqv.slice(-84,-4);
  if(prior.length<24)return null;
  const base=Math.max(_median(prior),avg(prior)*0.5,1);
  const lastClosed=cqv[cqv.length-1],forming=qv[qv.length-1];
  const lastT=candles[candles.length-1].t,nowSec=(opts.nowMs||Date.now())/1000;
  const elapsed=(isFinite(lastT)&&lastT>1e9)?_clamp((nowSec-lastT)/900,0,1):null;
  const formingEst=(elapsed!=null&&elapsed>=0.2&&elapsed<1)
    ?forming*Math.min(1/elapsed,3):forming;
  const peakCandle=Math.max(lastClosed,formingEst);
  const spike=peakCandle/base,spikeClosed=lastClosed/base,spikeForming=formingEst/base;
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
  reasons.push(`15m volume ${spike.toFixed(1)}x its quiet 15m average (${formingEst>=lastClosed?'still-forming (volume scaled to full-candle estimate)':'just-closed'} candle $${Math.round(peakCandle).toLocaleString()})`);
  if(acceleration>=1.8)reasons.push(`Volume accelerating: last 3 closed 15m candles ${acceleration.toFixed(1)}x the 3 before`);
  if(whaleSize)reasons.push(`Whale-size volume: $${Math.round(maxCandle4).toLocaleString()} in one 15m candle (${whaleMultiple.toFixed(1)}x its quiet average) — volume proxy only, not verified whale-wallet tracking`);
  reasons.push(`Was quiet: ~$${Math.round(priorDailyEst).toLocaleString()}/day baseline volume; price move so far ${change24h>=0?'+':''}${change24h.toFixed(2)}% in 24h, ${move1h>=0?'+':''}${move1h.toFixed(2)}% in the last hour`);
  return{symbol:coin.symbol,...assetFields(coin.symbol),price:coin.price,change24h:coin.change24h,gainRank:gainRank||null,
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
const EARLY_RULES='Early activity: dead/quiet listed instruments — coins, tokens and Stock/TradeFi contracts, each named by type (quiet baseline up to ~$5M/day) watched on 15m candles for first activity before they reach the top gainers — latest forming/just-closed 15m volume vs the coin\'s own quiet 15m average (median of ~20h of prior candles), volume acceleration across consecutive candles, and whale-size single-candle notional. Whale-size is a volume proxy only; public APIs do not identify wallets, so it is not verified whale-wallet tracking. Stage: Early = 24h move under +10%, Waking = +10% to +15%, Gainer (late) = +15% or top-15 gainer. Early score 0-100 blends spike size, acceleration, prior quietness, small price move so far, and whale-size volume. Detection runs automatically every 10 minutes while the app/page is open (first check on page load).';

async function revivalScanRaw(){const coins=await allCoins();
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
  const scored=rows.filter(Boolean).sort((a,b)=>b.revivalScore-a.revivalScore);
  const revival=scored.filter(r=>r.volumeMultiple>=1.8&&(r.change24h||0)>=5&&r.revivalScore>=35).slice(0,25);
  const liquid=coins.filter(c=>c.price>0&&(c.usdtVolume||0)>=50000&&c.change24h!=null).sort((a,b)=>b.change24h-a.change24h);
  const bySymbol=new Map(scored.map(r=>[r.symbol,r]));
  const topGainers=liquid.slice(0,15).map((c,i)=>{const r=bySymbol.get(c.symbol);
    return{symbol:c.symbol,...assetFields(c.symbol),price:c.price,change24h:c.change24h,gainRank:i+1,usdtVolume:c.usdtVolume,
      coinVolume:c.coinVolume,perp:!!c.perp,spot:!!c.spot,volumeMultiple:r?r.volumeMultiple:null,
      revivalScore:r?r.revivalScore:null,distanceToRecentHighPct:r?r.distanceToRecentHighPct:null,
      isNewRecentHigh:r?r.isNewRecentHigh:null};});
  return{early,revival,topGainers,scanned:rows.length,earlyScanned:earlyRows.length,
    candidates:pool.length,earlyCandidates:earlySel.pool.length,listed:coins.length,
    listedCrypto:coins.filter(c=>classifyAsset(c.symbol)!=='stock').length,
    listedStocks:coins.filter(c=>classifyAsset(c.symbol)==='stock').length,
    rules:EARLY_RULES+' Quiet-instrument revival: coins/tokens/stocks that were quiet/flat before (low prior ~30-day average daily volume, small prior price move) and suddenly get volume + price hype. Volume multiple = 24h USDT volume vs prior ~30-day daily average (median-based). Recent high = highest daily candle in the fetched history (up to 200 days) — public candle APIs do not give a verified all-time high, so it is not labelled ATH. Revival score 0-100 blends volume surge, 24h gain, prior quietness, prior flatness and closeness to the recent high.',
    note:'Live scan in your browser: Binance spot via public data API (Gate.io spot fallback) plus Gate.io USDT perpetuals. Coins, tokens and Stock/TradeFi contracts are each named and badged by type; use the type filter to show crypto only or stocks only. Early detection runs automatically every 10 minutes while the app/page is open (first check on page load). Estimates only, not financial advice.'};}
const revivalScan=()=>cached('revival',90000,revivalScanRaw);


// ---- Astrological calculations (same code as lib/astro.js) ----
/* Astronomical positions computed in code (no API key).
   Sun/Moon: low-precision Meeus-style formulas. Planets: JPL Keplerian
   elements (J2000 + rates/century), heliocentric -> geocentric ecliptic
   longitude. Accuracy is approximate (arcminutes to a fraction of a degree
   for the outer planets) — good enough for sign/aspect display, NOT for
   navigation or scientific work.
   IMPORTANT: astrology has no scientific evidence for predicting markets.
   The astro score here is an experimental/entertainment lean, kept separate
   from the evidence-based probability. */
const RAD=Math.PI/180, DEG=180/Math.PI;
const norm360=x=>((x%360)+360)%360;
const angDiff=(a,b)=>{let d=norm360(a-b);return d>180?d-360:d;};
const SIGNS=['Aries','Taurus','Gemini','Cancer','Leo','Virgo','Libra','Scorpio','Sagittarius','Capricorn','Aquarius','Pisces'];
const ELEMENTS=['Fire','Earth','Air','Water'];
const signOf=lon=>{const s=Math.floor(norm360(lon)/30);return{sign:SIGNS[s],element:ELEMENTS[s%4],degreeInSign:+(norm360(lon)%30).toFixed(2)};};
function julianDate(date){return date.getTime()/86400000+2440587.5;}
function sunLongitude(date){
  const T=(julianDate(date)-2451545)/36525;
  const L0=norm360(280.46646+T*(36000.76983+0.0003032*T));
  const M=357.52911+T*(35999.05029-0.0001537*T);
  const C=(1.914602-T*(0.004817+0.000014*T))*Math.sin(M*RAD)
    +(0.019993-0.000101*T)*Math.sin(2*M*RAD)+0.000289*Math.sin(3*M*RAD);
  return norm360(L0+C);
}
function moonPosition(date){
  const T=(julianDate(date)-2451545)/36525;
  const Lp=norm360(218.3164477+481267.88123421*T);
  const D=norm360(297.8501921+445267.1114034*T);
  const M=norm360(357.5291092+35900.0502909*T);
  const Mp=norm360(134.9633964+477198.8675055*T);
  const F=norm360(93.2720950+483202.0175233*T);
  const lon=norm360(Lp+6.289*Math.sin(Mp*RAD)+1.274*Math.sin((2*D-Mp)*RAD)
    +0.658*Math.sin(2*D*RAD)+0.214*Math.sin(2*Mp*RAD)-0.186*Math.sin(M*RAD)
    -0.114*Math.sin(2*F*RAD));
  const lat=5.128*Math.sin(F*RAD)+0.281*Math.sin((Mp+F)*RAD)+0.278*Math.sin((Mp-F)*RAD)
    +0.173*Math.sin((2*D-F)*RAD);
  const distKm=385000.56-20905*Math.cos(Mp*RAD)-3699*Math.cos((2*D-Mp)*RAD)-2956*Math.cos(2*D*RAD);
  return{longitude:lon,latitude:lat,distanceKm:Math.round(distKm)};
}
// JPL Keplerian elements: [a(AU), e, I(deg), L(deg), longPeri(deg), longNode(deg)] + rates/century
const ELEMENTS_TABLE={
  Mercury:{el:[0.38709927,0.20563593,7.00497902,252.25032350,77.45779628,48.33076593],
           rate:[0.00000037,0.00001906,-0.00594749,149472.67411175,0.16047689,-0.12534081]},
  Venus:{el:[0.72333566,0.00677672,3.39467605,181.97909950,131.60246718,76.67984255],
         rate:[0.00000390,-0.00004107,-0.00078890,58517.81538729,0.00268329,-0.27769418]},
  Earth:{el:[1.00000261,0.01671123,-0.00001531,100.46457166,102.93768193,0],
         rate:[0.00000562,-0.00004392,-0.01294668,35999.37244981,0.32327364,0]},
  Mars:{el:[1.52371034,0.09339410,1.84969142,-4.55343205,-23.94362959,49.55953891],
        rate:[0.00001847,0.00007882,-0.00813131,19140.30268499,0.44441088,-0.29257343]},
  Jupiter:{el:[5.20288700,0.04838624,1.30439695,34.39644051,14.72847983,100.47390909],
           rate:[-0.00011607,-0.00013253,-0.00183714,3034.74612775,0.21252668,0.20469106]},
  Saturn:{el:[9.53667594,0.05386179,2.48599187,49.95424423,92.59887831,113.66242448],
          rate:[-0.00125060,-0.00050991,0.00193609,1222.49362201,-0.41897216,-0.28867794]},
  Uranus:{el:[19.18916464,0.04725744,0.77263783,313.23810451,170.95427630,74.01692503],
          rate:[-0.00196176,-0.00004397,-0.00242939,428.48202785,0.40805281,0.04240589]},
  Neptune:{el:[30.06992276,0.00859048,1.77004347,-55.12002969,44.96476227,131.78422574],
           rate:[0.00026291,0.00005105,0.00035372,218.45945325,-0.32241464,-0.00508664]},
};
function heliocentric(name,date){
  const T=(julianDate(date)-2451545)/36525;
  const {el,rate}=ELEMENTS_TABLE[name];
  const [a,e,I,L,peri,node]=el.map((v,i)=>v+rate[i]*T);
  const w=peri-node;                       // argument of perihelion
  const M=norm360(L-peri);                 // mean anomaly
  let E=M+e*DEG*Math.sin(M*RAD);
  for(let i=0;i<8;i++){const dE=(M-(E-e*DEG*Math.sin(E*RAD)))/(1-e*Math.cos(E*RAD));E+=dE;if(Math.abs(dE)<1e-8)break;}
  const xp=a*(Math.cos(E*RAD)-e), yp=a*Math.sqrt(1-e*e)*Math.sin(E*RAD);
  const v=Math.atan2(yp,xp), r=Math.hypot(xp,yp);
  const u=v+w*RAD;                          // argument of latitude
  const x=r*(Math.cos(node*RAD)*Math.cos(u)-Math.sin(node*RAD)*Math.sin(u)*Math.cos(I*RAD));
  const y=r*(Math.sin(node*RAD)*Math.cos(u)+Math.cos(node*RAD)*Math.sin(u)*Math.cos(I*RAD));
  const z=r*(Math.sin(u)*Math.sin(I*RAD));
  return{x,y,z,r};
}
function planetLongitude(name,date,earth){
  const p=heliocentric(name,date), e=earth||heliocentric('Earth',date);
  return norm360(Math.atan2(p.y-e.y,p.x-e.x)*DEG);
}
const PLANETS=['Mercury','Venus','Mars','Jupiter','Saturn','Uranus','Neptune'];
function bodiesAt(date){
  const earth=heliocentric('Earth',date);
  const sun=sunLongitude(date), moon=moonPosition(date);
  const bodies=[{name:'Sun',longitude:+sun.toFixed(3),...signOf(sun)},
                {name:'Moon',longitude:+moon.longitude.toFixed(3),latitude:+moon.latitude.toFixed(3),
                 distanceKm:moon.distanceKm,...signOf(moon.longitude)}];
  const tomorrow=new Date(date.getTime()+86400000);
  const earthNext=heliocentric('Earth',tomorrow);
  for(const name of PLANETS){
    const lon=planetLongitude(name,date,earth);
    const lonNext=planetLongitude(name,tomorrow,earthNext);
    bodies.push({name,longitude:+lon.toFixed(3),...signOf(lon),
      retrograde:angDiff(lonNext,lon)<0,
      motionDegPerDay:+angDiff(lonNext,lon).toFixed(4)});
  }
  return bodies;
}
function moonPhase(date,bodies){
  const b=bodies||bodiesAt(date);
  const sun=b.find(x=>x.name==='Sun').longitude, moon=b.find(x=>x.name==='Moon').longitude;
  const elong=norm360(moon-sun);                       // 0 new, 90 first quarter, 180 full
  const illumination=Math.round((1-Math.cos(elong*RAD))/2*1000)/10;
  const ageDays=+(elong/360*29.530589).toFixed(1);
  const names=['New Moon','Waxing Crescent','First Quarter','Waxing Gibbous','Full Moon','Waning Gibbous','Last Quarter','Waning Crescent'];
  const idx=Math.floor(((elong+22.5)%360)/45);
  return{elongationDeg:+elong.toFixed(2),illuminationPct:illumination,ageDays,
    phaseName:names[idx],waxing:elong<180};
}
const ASPECTS=[{name:'conjunction',angle:0,symbol:'☌'},{name:'sextile',angle:60,symbol:'⚹'},
  {name:'square',angle:90,symbol:'□'},{name:'trine',angle:120,symbol:'△'},
  {name:'opposition',angle:180,symbol:'☍'}];
function aspectsBetween(bodies,extra){
  const out=[];
  const list=extra?[...bodies,...extra]:bodies;
  for(let i=0;i<bodies.length;i++)for(let j=i+1;j<list.length;j++){
    const a=bodies[i],b=list[j];
    const sep=Math.abs(angDiff(a.longitude,b.longitude));
    for(const asp of ASPECTS){
      const orb=Math.abs(sep-asp.angle);
      const maxOrb=(a.name==='Sun'||a.name==='Moon'||b.name==='Sun'||b.name==='Moon')?8:6;
      if(orb<=maxOrb)out.push({a:a.name,b:b.name,aspect:asp.name,symbol:asp.symbol,
        separationDeg:+sep.toFixed(2),orbDeg:+orb.toFixed(2)});
    }
  }
  return out.sort((x,y)=>x.orbDeg-y.orbDeg);
}
/* Experimental astrological lean. Transparent heuristic weights, NOT evidence.
   Benefic (Jupiter/Venus) harmonious aspects to Sun/Moon score positive;
   malefic (Mars/Saturn) hard aspects score negative; Mercury retrograde and
   waning moon score mildly negative in traditional financial-astrology lore. */
function astroScore(bodies,aspects,phase,transitAspects){
  let score=50;const reasons=[];
  const add=(pts,text)=>{score+=pts;reasons.push({points:pts,text});};
  for(const asp of aspects){
    const pair=[asp.a,asp.b];
    const luminary=pair.includes('Sun')||pair.includes('Moon');
    const benefic=pair.includes('Jupiter')||pair.includes('Venus');
    const malefic=pair.includes('Mars')||pair.includes('Saturn');
    const tight=1-asp.orbDeg/8;
    if(luminary&&benefic&&(asp.aspect==='trine'||asp.aspect==='sextile'||asp.aspect==='conjunction'))
      add(+(6*tight).toFixed(1),`${asp.a} ${asp.symbol} ${asp.b} (${asp.aspect}, orb ${asp.orbDeg}°) — traditionally benefic`);
    else if(luminary&&malefic&&(asp.aspect==='square'||asp.aspect==='opposition'))
      add(+(-6*tight).toFixed(1),`${asp.a} ${asp.symbol} ${asp.b} (${asp.aspect}, orb ${asp.orbDeg}°) — traditionally malefic`);
    else if(pair.includes('Jupiter')&&pair.includes('Saturn')&&asp.aspect==='conjunction')
      add(3,`Jupiter ☌ Saturn — traditionally expansion meets structure`);
  }
  const merc=bodies.find(b=>b.name==='Mercury');
  if(merc&&merc.retrograde)add(-5,'Mercury retrograde (apparent backward motion) — traditionally caution/whipsaw');
  if(phase)add(phase.waxing?3:-3,`${phase.phaseName}, ${phase.illuminationPct}% illuminated, ${phase.waxing?'waxing':'waning'} moon`);
  if(transitAspects)for(const asp of transitAspects.slice(0,6)){
    if((asp.b==='Natal Sun'||asp.b==='Natal Moon')&&(asp.a==='Jupiter'||asp.a==='Venus')&&
       (asp.aspect==='trine'||asp.aspect==='sextile'||asp.aspect==='conjunction'))
      add(3,`Transit ${asp.a} ${asp.symbol} ${asp.b} (orb ${asp.orbDeg}°)`);
    else if((asp.b==='Natal Sun'||asp.b==='Natal Moon')&&(asp.a==='Mars'||asp.a==='Saturn')&&
       (asp.aspect==='square'||asp.aspect==='opposition'))
      add(-3,`Transit ${asp.a} ${asp.symbol} ${asp.b} (orb ${asp.orbDeg}°)`);
  }
  score=Math.max(5,Math.min(95,Math.round(score)));
  if(!reasons.length)reasons.push({points:0,text:'No major luminary aspects within orb — astro lean neutral'});
  return{leanBullishPct:score,leanBearishPct:100-score,reasons,
    method:'Heuristic traditional-aspect weights (benefic/malefic aspects to Sun/Moon, Mercury retrograde, moon phase, transits to first-data chart). Experimental/entertainment only — astrology has no scientific evidence for predicting markets.'};
}
function upcomingEvents(fromDate,days=30,opts={}){
  const events=[];const stepMs=6*3600*1000;
  const start=fromDate.getTime(),end=start+days*86400000;
  let prev=bodiesAt(new Date(start));
  let prevPhase=moonPhase(new Date(start),prev).elongationDeg;
  const prevMercRetro=prev.find(b=>b.name==='Mercury').retrograde;
  let mercRetro=prevMercRetro;
  for(let t=start+stepMs;t<=end;t+=stepMs){
    const date=new Date(t),bodies=bodiesAt(date);
    // Moon phase quarters: elongation crossing 0/90/180/270
    const elong=moonPhase(date,bodies).elongationDeg;
    for(const target of[0,90,180,270]){
      const crossed=target===0?(prevPhase>270&&elong<90)
        :(prevPhase<target&&elong>=target);
      if(crossed)events.push({date:new Date(t).toISOString(),
        event:target===0?'New Moon':target===90?'First Quarter Moon':target===180?'Full Moon':'Last Quarter Moon',
        kind:'moon-phase'});
    }
    prevPhase=elong;
    // Sign ingresses
    for(const b of bodies){
      if(opts.excludeMoonIngress&&b.name==='Moon')continue;
      const p=prev.find(x=>x.name===b.name);
      if(p&&p.sign!==b.sign)events.push({date:new Date(t).toISOString(),
        event:`${b.name} enters ${b.sign}`,kind:'ingress'});
    }
    // Mercury retrograde start/end
    const mr=bodies.find(b=>b.name==='Mercury').retrograde;
    if(mr!==mercRetro){events.push({date:new Date(t).toISOString(),
      event:mr?'Mercury retrograde begins (approx)':'Mercury retrograde ends (approx)',kind:'mercury'});
      mercRetro=mr;}
    prev=bodies;
  }
  // Exact major aspects (separation crossing the aspect angle), daily sampling
  const watched=[['Sun','Jupiter'],['Sun','Saturn'],['Sun','Mars'],['Moon','Jupiter'],
    ['Venus','Jupiter'],['Mars','Jupiter'],['Mars','Saturn'],['Jupiter','Saturn'],['Sun','Mercury'],['Sun','Venus']];
  const dayCache=new Map();
  const bodiesOnDay=t=>{if(!dayCache.has(t))dayCache.set(t,bodiesAt(new Date(t)));return dayCache.get(t);};
  for(const [an,bn] of watched){
    let prevSep=null;
    for(let t=start;t<=end;t+=86400000){
      const bodies=bodiesOnDay(t);
      const a=bodies.find(x=>x.name===an),b=bodies.find(x=>x.name===bn);
      const sep=Math.abs(angDiff(a.longitude,b.longitude));
      if(prevSep!==null)for(const asp of ASPECTS){
        if(asp.angle===0)continue;
        if((prevSep-asp.angle)*(sep-asp.angle)<0&&Math.abs(sep-prevSep)<5)
          events.push({date:new Date(t).toISOString(),
            event:`${an} ${asp.symbol} ${bn} exact (${asp.name}, approx)`,kind:'aspect'});
      }
      prevSep=sep;
    }
  }
  const seen=new Set();
  return events.filter(e=>{const k=e.event+e.date.slice(0,10);if(seen.has(k))return false;seen.add(k);return true;})
    .sort((a,b)=>a.date.localeCompare(b.date)).slice(0,opts.limit||24);
}

const CYCLES={Mercury:0.2408,Venus:0.6152,Mars:1.8808,Jupiter:11.862,Saturn:29.447,Uranus:84.017,Neptune:164.79};
function planetaryCycles(launchDate,now){
  const ageYears=(now-launchDate)/(365.25*86400000);
  const cycles=Object.entries(CYCLES).map(([planet,periodYears])=>{
    const completed=Math.floor(ageYears/periodYears);
    const fraction=(ageYears/periodYears)-completed;
    const nextReturn=new Date(launchDate.getTime()+(completed+1)*periodYears*365.25*86400000);
    return{planet,periodYears,ageYears:+ageYears.toFixed(3),returnsCompleted:completed,
      cycleFractionPct:+(fraction*100).toFixed(1),nextReturnApprox:nextReturn.toISOString(),
      note:planet+' return = transiting '+planet+' back near its launch longitude (cycle timing only, approximate period)'};
  });
  // Solar return: next anniversary of launch date
  const nextSolar=new Date(Date.UTC(now.getUTCFullYear(),launchDate.getUTCMonth(),launchDate.getUTCDate()));
  if(nextSolar<=now)nextSolar.setUTCFullYear(nextSolar.getUTCFullYear()+1);
  return{ageYears:+ageYears.toFixed(3),ageDays:Math.floor((now-launchDate)/86400000),
    nextSolarReturnApprox:nextSolar.toISOString(),cycles};
}
function upcomingTransitAspects(natalBodies,fromDate,days=90){
  const out=[];const start=fromDate.getTime(),end=start+days*86400000;
  const natal=natalBodies.filter(b=>b.name!=='Moon'||true);
  let prev=null,prevDate=null;
  for(let t=start;t<=end;t+=86400000){
    const bodies=bodiesAt(new Date(t));
    if(prev){
      for(const tr of bodies)for(const na of natal){
        if(tr.name==='Moon')continue; // Moon transits are daily noise at this sampling
        const sep=Math.abs(angDiff(tr.longitude,na.longitude));
        const pTr=prev.find(x=>x.name===tr.name);
        const prevSep=Math.abs(angDiff(pTr.longitude,na.longitude));
        for(const asp of ASPECTS){
          if((prevSep-asp.angle)*(sep-asp.angle)<0&&Math.abs(sep-prevSep)<4)
            out.push({date:new Date(t).toISOString(),kind:'transit-aspect',
              event:`Transit ${tr.name} ${asp.symbol} natal ${na.name} exact (${asp.name}, approx)`});
        }
      }
    }
    prev=bodies;prevDate=t;
  }
  const seen=new Set();
  return out.filter(e=>{const k=e.event;if(seen.has(k))return false;seen.add(k);return true;})
    .sort((a,b)=>a.date.localeCompare(b.date)).slice(0,30);
}
function astroAnalysis(now,launch){
  const bodies=bodiesAt(now);
  const phase=moonPhase(now,bodies);
  const aspects=aspectsBetween(bodies);
  let natal=null,transitAspects=null,cycles=null,upcomingTransits=null;
  const launchDate=launch instanceof Date?launch:(launch&&launch.date?new Date(launch.date):null);
  if(launchDate&&!isNaN(launchDate)&&launchDate<=now){
    const natalBodies=bodiesAt(launchDate);
    natal={basis:(launch&&launch.source)||'First available daily candle in fetched exchange history — a proxy chart, NOT a verified launch/genesis date',
      date:launchDate.toISOString(),bodies:natalBodies,
      moonPhaseAtLaunch:moonPhase(launchDate,natalBodies),
      natalAspects:aspectsBetween(natalBodies).slice(0,16),
      ascendantAndHouses:'Unavailable — exact launch time and location are not known from public data, so Ascendant/houses are not invented. Date-only launch dates also make the natal Moon position approximate (Moon moves ~13°/day).'};
    const natalPoints=natalBodies.map(b=>({name:'Natal '+b.name,longitude:b.longitude}));
    transitAspects=aspectsBetween(bodies,natalPoints)
      .filter(a=>a.b.startsWith('Natal'));
    cycles=planetaryCycles(launchDate,now);
    upcomingTransits=upcomingTransitAspects(natalBodies,now,90);
  }
  const score=astroScore(bodies,aspects,phase,transitAspects);
  return{asOf:now.toISOString(),bodies,moonPhase:phase,aspects:aspects.slice(0,16),
    natal,transitAspects:transitAspects?transitAspects.slice(0,16):null,planetaryCycles:cycles,
    upcomingTransitAspects90d:upcomingTransits,
    upcomingEvents:upcomingEvents(now,30),upcomingEvents90d:upcomingEvents(now,90,{excludeMoonIngress:true,limit:40}),score,
    accuracyNote:'Positions are approximate (low-precision Sun/Moon formulas, JPL Keplerian planet elements, tropical zodiac). Event dates are approximate to within about a day.',
    disclaimer:'Astrology has no scientific evidence for predicting markets. This section is experimental/entertainment and must not be treated as a success method or financial advice.'};
}

// ---- Deep Direction math (same code as lib/deep.js) ----
/* Deep Direction: evidence-based math/technical/fundamental analysis, with the
   astrological lean kept separate (max 10% in the combined view, clearly
   labelled). Astrology has no scientific evidence for predicting markets. */
const pct=(a,b)=>b?+(((a/b)-1)*100).toFixed(2):null;

function fibonacci(candles){
  const s=candles.slice(-90);
  let hi=-Infinity,lo=Infinity,hiIdx=0,loIdx=0;
  s.forEach((c,i)=>{if(c.h>hi){hi=c.h;hiIdx=i;}if(c.l<lo){lo=c.l;loIdx=i;}});
  const uptrend=loIdx<hiIdx; // low came first, then high
  const range=hi-lo;
  const retr=[0.236,0.382,0.5,0.618,0.786].map(r=>({ratio:r,
    price:uptrend?hi-range*r:lo+range*r}));
  const ext=[1.272,1.618,2.0].map(r=>({ratio:r,
    price:Math.max(uptrend?lo+range*r:hi-range*r,0)}));
  return{swingHigh:hi,swingLow:lo,uptrend,retracements:retr,extensions:ext,
    basis:'Highest high / lowest low of the last 90 daily candles'};
}
function pivots(daily){
  if(daily.length<2)return null;
  const p=daily[daily.length-2]; // previous closed daily candle (last may be forming)
  const P=(p.h+p.l+p.c)/3;
  return{pivot:P,r1:2*P-p.l,r2:P+(p.h-p.l),r3:p.h+2*(P-p.l),
    s1:2*P-p.h,s2:P-(p.h-p.l),s3:p.l-2*(p.h-P),
    basis:'Classic floor pivots from the previous daily candle'};
}
function regression(daily,days){
  const s=daily.slice(-days);if(s.length<10)return null;
  const y=s.map(c=>Math.log(c.c)),n=y.length;
  const mx=(n-1)/2,my=I.avg(y);
  let num=0,den=0;for(let i=0;i<n;i++){num+=(i-mx)*(y[i]-my);den+=(i-mx)**2;}
  const slope=den?num/den:0,intercept=my-slope*mx;
  let ssRes=0,ssTot=0;
  for(let i=0;i<n;i++){const fit=intercept+slope*i;ssRes+=(y[i]-fit)**2;ssTot+=(y[i]-my)**2;}
  const r2=ssTot?1-ssRes/ssTot:0;
  const price=I.last(s).c;
  return{days:n,slopePctPerDay:+((Math.exp(slope)-1)*100).toFixed(3),r2:+r2.toFixed(3),
    projected7d:price*Math.exp(slope*7),projected30d:price*Math.exp(slope*30),
    note:'Log-price linear regression extrapolation — a trend line, not a forecast guarantee'};
}
function volatility(daily,candles4h){
  const closes=daily.map(c=>c.c);
  const rets=[];for(let i=1;i<closes.length;i++)if(closes[i]>0&&closes[i-1]>0)rets.push(Math.log(closes[i]/closes[i-1]));
  const last30=rets.slice(-30),m=I.avg(last30);
  const sd=Math.sqrt(I.avg(last30.map(r=>(r-m)**2)));
  const a=I.atr(candles4h),price=I.last(closes);
  return{atr4h:a,atrPctOfPrice:price?+(a/price*100).toFixed(2):null,
    realizedVol30dAnnualizedPct:+(sd*Math.sqrt(365)*100).toFixed(1),
    dailyMoveStdPct:+(sd*100).toFixed(2)};
}
function volumeProfile(daily){
  const s=daily.slice(-90);if(s.length<20)return null;
  const lo=Math.min(...s.map(c=>c.l)),hi=Math.max(...s.map(c=>c.h));
  if(!(hi>lo))return null;
  const bins=20,width=(hi-lo)/bins,vol=new Array(bins).fill(0);
  for(const c of s){
    const qv=c.quoteVolume||c.volume*c.c;
    const from=clamp(Math.floor((c.l-lo)/width),0,bins-1);
    const to=clamp(Math.floor((c.h-lo)/width),0,bins-1);
    for(let b=from;b<=to;b++)vol[b]+=qv/(to-from+1);
  }
  const total=vol.reduce((a,b)=>a+b,0);
  const pocIdx=vol.indexOf(Math.max(...vol));
  // 70% value area around POC
  let vaVol=vol[pocIdx],vaLo=pocIdx,vaHi=pocIdx;
  while(vaVol<total*0.7&&(vaLo>0||vaHi<bins-1)){
    const nextLo=vaLo>0?vol[vaLo-1]:-1,nextHi=vaHi<bins-1?vol[vaHi+1]:-1;
    if(nextHi>=nextLo){vaHi++;vaVol+=vol[vaHi];}else{vaLo--;vaVol+=vol[vaLo];}
  }
  const price=I.last(s).c;
  return{pointOfControl:lo+width*(pocIdx+0.5),
    valueAreaLow:lo+width*vaLo,valueAreaHigh:lo+width*(vaHi+1),
    priceVsPocPct:pct(price,lo+width*(pocIdx+0.5)),
    basis:'Quote volume by price, 20 bins over last 90 daily candles (approximation — daily candles spread volume across their range)'};
}
function performance(daily){
  const closes=daily.map(c=>c.c),price=I.last(closes);
  const at=n=>closes.length>n?closes[closes.length-1-n]:null;
  return{change1dPct:pct(price,at(1)),change7dPct:pct(price,at(7)),
    change30dPct:pct(price,at(30)),change90dPct:pct(price,at(90))};
}
function whaleProxy(hourly){
  if(!hourly||hourly.length<24)return null;
  const qv=hourly.map(c=>c.quoteVolume||c.volume*c.c);
  const sorted=[...qv].sort((a,b)=>a-b);
  const median=sorted[Math.floor(sorted.length/2)]||1;
  const max=Math.max(...qv),lastQv=I.last(qv);
  return{largestHourlyUsdt:Math.round(max),medianHourlyUsdt:Math.round(median),
    largestVsMedian:+(max/median).toFixed(2),latestHourVsMedian:+(lastQv/median).toFixed(2),
    note:'Whale-size volume proxy from hourly candles only — public candle APIs do not identify wallets, so this is not verified whale-wallet tracking'};
}
function historyStats(daily){
  if(!daily.length)return null;
  const hi=Math.max(...daily.map(c=>c.h)),lo=Math.min(...daily.map(c=>c.l));
  const price=I.last(daily).c;
  return{firstDataDate:new Date(daily[0].t*1000).toISOString(),
    candlesFetched:daily.length,
    fetchedHistoryHigh:hi,fetchedHistoryLow:lo,
    drawdownFromFetchedHighPct:pct(price,hi),
    note:'First candle returned by the exchange API for the requested history — not a verified launch date, and the high is the fetched-history high, not a verified all-time high'};
}
/* Volume-required-for-target estimate + futures liquidation calculator.
   Both are transparent approximations, not guarantees / not financial advice. */
function median(a){if(!a.length)return null;const s=[...a].sort((x,y)=>x-y);
  const m=Math.floor(s.length/2);return s.length%2?s[m]:(s[m-1]+s[m])/2;}
function quantile(a,q){if(!a.length)return null;const s=[...a].sort((x,y)=>x-y);
  const pos=clamp(q,0,1)*(s.length-1),lo=Math.floor(pos),hi=Math.ceil(pos);
  return lo===hi?s[lo]:s[lo]+(s[hi]-s[lo])*(pos-lo);}
const qvOf=c=>c.quoteVolume||(c.volume||0)*c.c;

/* Estimate volume needed for a target price move.
   Model: Amihud-style linear price impact. On historical up-days (and
   down-days for lower targets), daily log-move r ≈ a * (daily USDT volume /
   quiet-average daily USDT volume), i.e. a is the median log-move achieved
   per 1x quiet-average volume. Required volume multiple ≈ |log(target/
   current)| / a; the 25th/75th percentiles of a give a low/high range
   (a larger a means price moved more per unit volume, so less volume is
   estimated). Read the result as total trading volume during the move,
   expressed also as multiples of a quiet day / current 24h volume. This is
   a rough historical relationship: order-book depth, sell walls, news and
   market-wide moves can change the real volume needed completely. */
function volumeTargets(daily,price,meta){
  if(!daily||daily.length<20||!(price>0))return null;
  const vols=daily.map(qvOf).filter(v=>v>0);
  if(vols.length<20)return null;
  const prior=vols.slice(-61,-1).length>=10?vols.slice(-61,-1):vols.slice(0,-1);
  const quietAvg=median(prior)||median(vols);
  const current24h=(meta&&meta.usdtVolume>0)?meta.usdtVolume:vols[vols.length-1];
  const coinVolume24h=(meta&&meta.coinVolume!=null)?meta.coinVolume
    :(price?current24h/price:null);
  function impactCoefficients(direction){
    const out=[];
    const start=Math.max(1,daily.length-180);
    for(let i=start;i<daily.length-1;i++){ // exclude still-forming last daily candle (partial volume)
      const prev=daily[i-1].c,cur=daily[i].c,v=qvOf(daily[i]);
      if(!(prev>0&&cur>0&&v>0&&quietAvg>0))continue;
      const r=Math.log(cur/prev),multiple=v/quietAvg;
      if(direction>0?r>0.002:r<-0.002){
        const a=Math.abs(r)/Math.max(multiple,0.05);
        if(isFinite(a)&&a>0)out.push(a);
      }
    }
    return out;
  }
  function modelFor(direction){
    const coeffs=impactCoefficients(direction);
    // Fallback: typical daily move (std of log returns) at ~1x quiet volume.
    const rets=[];for(let i=Math.max(1,daily.length-60);i<daily.length-1;i++)
      if(daily[i].c>0&&daily[i-1].c>0)rets.push(Math.log(daily[i].c/daily[i-1].c));
    const mean=rets.reduce((a,b)=>a+b,0)/(rets.length||1);
    const sd=Math.sqrt(rets.reduce((a,r)=>a+(r-mean)**2,0)/(rets.length||1))||0.02;
    const fallback=clamp(sd,0.002,0.25);
    const enough=coeffs.length>=10;
    const aTypical=enough?clamp(median(coeffs),0.001,0.5):fallback;
    const aStrong=enough?clamp(quantile(coeffs,0.75),aTypical,0.6):aTypical*1.6; // price moves easily -> low volume end
    const aWeak=enough?clamp(quantile(coeffs,0.25),0.0005,aTypical):aTypical*0.6; // price moves hard -> high volume end
    return{aTypical,aStrong,aWeak,sampleDays:coeffs.length,
      confidence:coeffs.length>=40?'medium':coeffs.length>=15?'low-medium':'low',
      usedFallback:!enough};
  }
  const upModel=modelFor(1),downModel=modelFor(-1);
  function estimate(targetPrice){
    if(!(targetPrice>0)||targetPrice===price)return null;
    const direction=targetPrice>price?1:-1;
    const model=direction>0?upModel:downModel;
    const move=Math.abs(Math.log(targetPrice/price));
    const totalFor=a=>quietAvg*clamp(move/a,0.05,5000);
    const totalTypical=totalFor(model.aTypical);
    const totalLow=totalFor(model.aStrong),totalHigh=totalFor(model.aWeak);
    const round=x=>Math.round(x);
    return{targetPrice,movePct:+(((targetPrice/price)-1)*100).toFixed(2),direction:direction>0?'up':'down',
      estimatedTotalVolumeUsdt:{low:round(totalLow),typical:round(totalTypical),high:round(totalHigh)},
      estimatedTotal24hVolumeUsdt:{low:round(totalLow),typical:round(totalTypical),high:round(totalHigh)},
      estimatedAdditionalVolumeUsdt:{low:round(Math.max(0,totalLow-current24h)),
        typical:round(Math.max(0,totalTypical-current24h)),high:round(Math.max(0,totalHigh-current24h))},
      multipleVsQuietAverage:+(totalTypical/quietAvg).toFixed(2),
      multipleVsCurrent24h:current24h?+(totalTypical/current24h).toFixed(2):null,
      confidence:model.confidence};
  }
  const presets=[10,20,40,50,60,80,100,-10,-20,-40]
    .map(p=>estimate(price*(1+p/100))).filter(Boolean);
  const example20=presets.find(r=>r.movePct===20);
  return{
    currentPrice:price,current24hVolumeUsdt:Math.round(current24h),
    current24hCoinVolume:coinVolume24h!=null?+(+coinVolume24h).toPrecision(6):null,
    quietAverageDailyVolumeUsdt:Math.round(quietAvg),
    currentMultipleVsQuiet:+(current24h/quietAvg).toFixed(2),
    model:{up:upModel,down:downModel,
      formula:'Amihud-style linear price impact: estimated total volume during the move = quiet-average daily volume × |log(target/current)| / a, where a = median historical daily log-move per 1× quiet-average volume on same-direction days (last 180 daily candles). Range uses the 25th–75th percentile of a.',
      basis:`Quiet average = median daily USDT volume of the prior ${prior.length} days. Current 24h volume is ${+(current24h/quietAvg).toFixed(2)}× that quiet average.`},
    targets:presets,
    workedExample:example20?`Example reading: from the current price, a +20% target (${example20.targetPrice}) is estimated to need about $${example20.estimatedTotal24hVolumeUsdt.typical.toLocaleString()} total USDT volume during the move (range $${example20.estimatedTotal24hVolumeUsdt.low.toLocaleString()}–$${example20.estimatedTotal24hVolumeUsdt.high.toLocaleString()}), i.e. about ${example20.multipleVsQuietAverage}× the quiet-average day. In the user's style: if $2M volume took a token to 10 cents, this same formula estimates the volume for 12/14/15/16/18/20 cents from that instrument's own history — enter 0.12, 0.14 etc. as custom targets when price is near 0.10.`:null,
    confidence:upModel.confidence,
    disclaimer:'Estimate only, from the historical price/volume relationship. Order-book depth, sell walls, unlocks, news and whole-market moves can make the real volume needed far lower or far higher. Volume alone does not guarantee any price target. Analysis only, not financial advice.',
  };
}

/* Futures liquidation estimate.
   Position notional N = margin × leverage. Backing B = margin (isolated)
   or whole wallet (cross). Equity reaches maintenance margin (rate × N)
   after an adverse move fraction m = B/N − maintenanceRate, so:
     isolated long  liq ≈ entry × (1 − 1/leverage + maintenanceRate)
     isolated short liq ≈ entry × (1 + 1/leverage − maintenanceRate)
     cross uses B = wallet instead of margin in m.
   Funding impact is included below at the current rate held constant;
   real exchanges use mark price and maintenance tiers, so the real
   liquidation price will differ. */
function liquidation(input){
  const wallet=+input.wallet,margin=+input.margin,entry=+input.entryPrice;
  const leverage=clamp(+input.leverage||1,1,200);
  const maintenanceRate=clamp((input.maintenanceRatePct==null||input.maintenanceRatePct===''?0.5:+input.maintenanceRatePct)/100,0,0.5);
  if(!(wallet>0&&margin>0&&entry>0))return{error:'Wallet, margin and entry price must all be above 0.'};
  if(margin>wallet)return{error:'Margin used cannot be more than the futures wallet balance.'};
  const notional=margin*leverage,quantity=notional/entry;
  // Funding fee impact. Positive rate: longs pay shorts. Negative rate:
  // shorts pay longs. Payment per interval = position notional x rate
  // (signed as a cost: positive = you pay, negative = you receive).
  // Assumes the current rate stays constant and one payment lands at the
  // end of each interval held; in reality the rate is reset every interval
  // and whether you pay depends on holding through the funding timestamp.
  const fundingRatePct=clamp(input.fundingRatePct==null||input.fundingRatePct===''?0:+input.fundingRatePct,-5,5);
  const fundingRate=fundingRatePct/100;
  const fundingIntervalHours=clamp(+input.fundingIntervalHours||8,0.25,24);
  const holdingHours=clamp(input.holdingHours==null||input.holdingHours===''?24:+input.holdingHours,0,24*365);
  const fundingPayments=Math.floor(holdingHours/fundingIntervalHours+1e-9);
  const selMode=input.mode==='cross'?'cross':'isolated';
  function side(direction,mode,payments){
    const backing=mode==='cross'?wallet:margin;
    const moveFrac=backing/notional-maintenanceRate;
    const alreadyAtRisk=moveFrac<=0;
    const liqPrice=alreadyAtRisk?entry:entry*(direction==='long'?1-moveFrac:1+moveFrac);
    const lossAtLiquidation=Math.min(backing,notional*Math.max(moveFrac,0));
    const perIntervalCostUsdt=(direction==='long'?1:-1)*notional*fundingRate;
    const cumulativeFundingUsdt=perIntervalCostUsdt*payments;
    // Funding paid comes out of the backing (isolated margin / cross
    // wallet); funding received adds to it. Liquidation moves accordingly.
    const backingAfterFundingUsdt=backing-cumulativeFundingUsdt;
    const adjMoveFrac=backingAfterFundingUsdt/notional-maintenanceRate;
    const fundingExhaustsBacking=adjMoveFrac<=0&&payments>0;
    const adjLiqPrice=fundingExhaustsBacking||adjMoveFrac<=0?entry
      :entry*(direction==='long'?1-adjMoveFrac:1+adjMoveFrac);
    // Price must move by the cumulative funding fraction to break even:
    // long: (P-entry)/entry = rate x payments; short: (entry-P)/entry =
    // -rate x payments. Both solve to entry x (1 + rate x payments).
    const breakEvenPrice=Math.max(entry*(1+fundingRate*payments),entry*0.0001);
    return{direction,mode,backingUsdt:backing,
      liquidationPrice:liqPrice,
      moveToLiquidationPct:+(Math.max(moveFrac,0)*100).toFixed(4),
      lossAtLiquidationUsdt:+lossAtLiquidation.toFixed(2),
      remainingWalletUsdt:+(wallet-lossAtLiquidation).toFixed(2),
      alreadyAtRisk,
      fundingPerIntervalUsdt:+perIntervalCostUsdt.toFixed(4),
      fundingPaysOrReceives:perIntervalCostUsdt>0?'pays':perIntervalCostUsdt<0?'receives':'none',
      cumulativeFundingUsdt:+cumulativeFundingUsdt.toFixed(4),
      cumulativeFundingPctOfMargin:+(cumulativeFundingUsdt/margin*100).toFixed(2),
      cumulativeFundingPctOfWallet:+(cumulativeFundingUsdt/wallet*100).toFixed(2),
      fundingPerIntervalPctOfMargin:+(perIntervalCostUsdt/margin*100).toFixed(2),
      backingAfterFundingUsdt:+backingAfterFundingUsdt.toFixed(2),
      breakEvenPrice,
      breakEvenMovePct:+(((breakEvenPrice/entry)-1)*100).toFixed(4),
      adjustedLiquidationPrice:adjLiqPrice,
      adjustedMoveToLiquidationPct:+(Math.max(adjMoveFrac,0)*100).toFixed(4),
      fundingExhaustsBacking,
      intervalsToExhaustBacking:perIntervalCostUsdt>0?+(Math.max(backing-maintenanceRate*notional,0)/perIntervalCostUsdt).toFixed(2):null,
      hoursToExhaustBacking:perIntervalCostUsdt>0?+(Math.max(backing-maintenanceRate*notional,0)/perIntervalCostUsdt*fundingIntervalHours).toFixed(1):null};
  }
  const rows=[side('long','isolated',fundingPayments),side('long','cross',fundingPayments),
    side('short','isolated',fundingPayments),side('short','cross',fundingPayments)];
  const longRow=rows.find(r=>r.direction==='long'&&r.mode===selMode);
  const shortRow=rows.find(r=>r.direction==='short'&&r.mode===selMode);
  const fundingTimeline=[1,3,9,21].map(n=>{
    const l=side('long',selMode,n),s=side('short',selMode,n);
    const hours=n*fundingIntervalHours;
    return{intervals:n,hours,
      label:hours<24?hours+'h':(hours/24)+'d',
      longCumulativeFundingUsdt:l.cumulativeFundingUsdt,
      shortCumulativeFundingUsdt:s.cumulativeFundingUsdt,
      longFundingPctOfMargin:l.cumulativeFundingPctOfMargin,
      shortFundingPctOfMargin:s.cumulativeFundingPctOfMargin,
      longBreakEvenPrice:l.breakEvenPrice,shortBreakEvenPrice:s.breakEvenPrice,
      longAdjustedLiquidationPrice:l.adjustedLiquidationPrice,
      shortAdjustedLiquidationPrice:s.adjustedLiquidationPrice,
      longFundingExhaustsBacking:l.fundingExhaustsBacking,
      shortFundingExhaustsBacking:s.fundingExhaustsBacking};
  });
  const pnlTable=[-10,-5,-2,-1,-0.5,0.5,1,2,5,10].map(p=>{
    const f=p/100;
    const cap=(pnl,row)=>Math.max(pnl,-row.lossAtLiquidationUsdt);
    return{priceMovePct:p,price:entry*(1+f),
      longPnlUsdt:+cap(notional*f,longRow).toFixed(2),
      shortPnlUsdt:+cap(-notional*f,shortRow).toFixed(2),
      longPnlAfterFundingUsdt:+Math.max(notional*f-longRow.cumulativeFundingUsdt,-longRow.backingUsdt).toFixed(2),
      shortPnlAfterFundingUsdt:+Math.max(-notional*f-shortRow.cumulativeFundingUsdt,-shortRow.backingUsdt).toFixed(2),
      longLiquidated:p<=-longRow.adjustedMoveToLiquidationPct,
      shortLiquidated:p>=shortRow.adjustedMoveToLiquidationPct};
  });
  const warnings=[];
  const isoRow=rows.find(r=>r.direction==='long'&&r.mode==='isolated');
  if(leverage>=100)warnings.push(`At ${leverage}× isolated, liquidation is only about ${isoRow.moveToLiquidationPct}% away — a tiny normal price wiggle can liquidate the position. Extremely risky.`);
  else if(leverage>=50)warnings.push(`At ${leverage}× isolated, liquidation is only about ${isoRow.moveToLiquidationPct}% away. Very risky.`);
  else if(leverage>=20)warnings.push(`At ${leverage}× isolated, liquidation is about ${isoRow.moveToLiquidationPct}% away. High risk.`);
  if(selMode==='cross')warnings.push('Cross margin puts the whole futures wallet behind this position — liquidation can lose far more than the margin used.');
  const payerRow=fundingRate>0?longRow:fundingRate<0?shortRow:null;
  if(payerRow&&Math.abs(payerRow.fundingPerIntervalPctOfMargin)>=5)
    warnings.push(`Funding drag is heavy: the ${payerRow.direction} pays about $${Math.abs(payerRow.fundingPerIntervalUsdt).toFixed(2)} every ${fundingIntervalHours}h — ${Math.abs(payerRow.fundingPerIntervalPctOfMargin)}% of the $${margin} margin per interval (${leverage}× leverage multiplies the funding rate).`);
  if(payerRow&&payerRow.cumulativeFundingPctOfMargin>=100)
    warnings.push(`At the current funding rate, holding ${holdingHours}h costs the ${payerRow.direction} about $${Math.abs(payerRow.cumulativeFundingUsdt).toFixed(2)} in funding — ${payerRow.cumulativeFundingPctOfMargin}% of margin. Funding alone can push the ${selMode} position to liquidation in about ${payerRow.hoursToExhaustBacking}h even if price does not move (backing minus maintenance margin, divided by the per-interval payment).`);
  else if(payerRow&&payerRow.cumulativeFundingPctOfMargin>=25)
    warnings.push(`Holding ${holdingHours}h at the current funding rate costs the ${payerRow.direction} about $${Math.abs(payerRow.cumulativeFundingUsdt).toFixed(2)} — ${payerRow.cumulativeFundingPctOfMargin}% of margin — before any price move. Break-even price shifts to ${payerRow.breakEvenPrice.toPrecision(6)}.`);
  if(payerRow&&payerRow.fundingExhaustsBacking)
    warnings.push(`Funding payments alone exhaust the ${selMode} backing within the holding time — the adjusted liquidation price is effectively the entry price.`);
  const funding={
    ratePct:+fundingRatePct.toFixed(6),
    annualizedPct:+(fundingRate*(24/fundingIntervalHours)*365*100).toFixed(2),
    intervalHours:fundingIntervalHours,holdingHours,payments:fundingPayments,
    payer:fundingRate>0?'longs':fundingRate<0?'shorts':'neither (rate is 0)',
    receiver:fundingRate>0?'shorts':fundingRate<0?'longs':'neither',
    whoPays:fundingRate>0?'Positive funding: longs pay shorts every interval.'
      :fundingRate<0?'Negative funding: shorts pay longs every interval.'
      :'Funding rate is 0: neither side pays at this rate.',
    longPerIntervalUsdt:longRow.fundingPerIntervalUsdt,
    shortPerIntervalUsdt:shortRow.fundingPerIntervalUsdt,
    formula:'Funding payment per interval = position notional (margin × leverage) × funding rate. Long cost = +notional × rate; short cost = −notional × rate (positive cost = pays, negative = receives). Cumulative = per-interval × payments. Break-even ≈ entry × (1 + rate × payments). Adjusted liquidation: backing (isolated margin / cross wallet) is reduced by funding paid (increased by funding received), then the same liquidation formula is applied.',
    assumptions:'Assumes the current funding rate stays constant and one payment lands at the end of each interval held. In reality the rate is reset every interval (it can shrink, grow or flip sign), payment depends on holding through the funding timestamp, exchanges use mark price and differ in interval (8h default; some instruments 4h or 1h) and caps. Trading fees are excluded separately. Funding received is not guaranteed income.'};
  return{walletUsdt:wallet,marginUsdt:margin,leverage,entryPrice:entry,
    maintenanceRatePct:+(maintenanceRate*100).toFixed(4),
    positionSizeUsdt:+notional.toFixed(2),quantity,
    rows,pnlTable,warnings,funding,fundingTimeline,
    formulas:{
      isolatedLong:'entry × (1 − 1/leverage + maintenance rate)',
      isolatedShort:'entry × (1 + 1/leverage − maintenance rate)',
      cross:'same, but backing = whole wallet: adverse move to liquidation ≈ wallet/(margin×leverage) − maintenance rate',
      funding:funding.formula},
    disclaimer:'Approximation only. Real liquidation depends on the exchange mark price, maintenance-margin tiers, trading fees, funding-rate changes and other open positions. Funding impact is estimated at the current rate held constant; trading fees are excluded. Demo/analysis only, not financial advice. High leverage can lose the whole margin or wallet very quickly.'};
}
/* input: {symbol, meta, candles4h, daily, hourly, btcDaily, timeframes,
   fundamentals (CoinGecko-shaped or null), openInterest (or null), now} */
function deepAnalysis(input){
  const {symbol,meta,candles4h,daily,hourly,btcDaily,timeframes,fundamentals,openInterest}=input;
  const now=input.now||new Date();
  const taker=input.takerPressure||null;
  const ctx={funding:meta?meta.funding:null,change24h:meta?meta.change24h:null,
    high24h:meta?meta.high24h:null,market:input.market||null,
    intervalMinutes:240,livePrice:meta?meta.price:null,nowMs:now.getTime(),
    takerBuyingPct:taker&&taker['4h']?taker['4h'].takerBuyingPct:null,
    takerRatio:taker&&taker['4h']?taker['4h'].takerRatio:null};
  const base=analyzeCandles(candles4h,ctx);
  // Short-term exhaustion from 15m candles can be stronger than the 4h read
  // (EDEN-type top: 4h trend still up, 15m already distributing).
  let shortRev=null,shortPressure=null;
  if(input.candles15m&&input.candles15m.length>=30){
    try{const r15=analyzeCandles(input.candles15m,{...ctx,intervalMinutes:15,
      takerBuyingPct:taker&&taker['15m']?taker['15m'].takerBuyingPct:null,
      takerRatio:taker&&taker['15m']?taker['15m'].takerRatio:null});
      shortRev=r15.reversalRisk;shortPressure=r15.pressure;}catch(e){}}
  const rev=(shortRev&&shortRev.triggered&&
    (!base.reversalRisk.triggered||shortRev.penaltyPoints>base.reversalRisk.penaltyPoints))
    ?shortRev:base.reversalRisk;
  const price=base.price;
  const fib=fibonacci(daily),piv=pivots(daily);
  const reg30=regression(daily,30),reg90=regression(daily,90);
  const vol=volatility(daily,candles4h),vp=volumeProfile(daily);
  const perf=performance(daily);
  const btcPerf=btcDaily&&btcDaily.length?performance(btcDaily):null;
  const relStrength=(btcPerf&&symbol!=='BTC')?{
    vsBtc7dPct:(perf.change7dPct!=null&&btcPerf.change7dPct!=null)?+(perf.change7dPct-btcPerf.change7dPct).toFixed(2):null,
    vsBtc30dPct:(perf.change30dPct!=null&&btcPerf.change30dPct!=null)?+(perf.change30dPct-btcPerf.change30dPct).toFixed(2):null,
    btcChange7dPct:btcPerf.change7dPct,btcChange30dPct:btcPerf.change30dPct,
    regime:btcPerf.change30dPct>=10?'BTC uptrend (risk-on proxy)':btcPerf.change30dPct<=-10?'BTC downtrend (risk-off proxy)':'BTC sideways (neutral proxy)',
  }:null;
  const whale=whaleProxy(hourly);
  const history=historyStats(daily);
  // Evidence adjustments on top of the signal base, each capped + explained.
  // Coin dynamics + market dynamics: every adjustment states its points so
  // the user can see exactly what moved the probability and by how much.
  const adjustments=[];
  let evidence=base.bullish;
  const adjust=(pts,text)=>{pts=Math.round(pts);if(!pts)return;evidence+=pts;adjustments.push({points:pts,text});};
  if(relStrength&&relStrength.vsBtc30dPct!=null){
    // After a parabolic run, 30d relative strength is exhaustion, not fresh
    // strength — dampen it when the reversal guardrail has triggered.
    const raw=clamp(Math.round(relStrength.vsBtc30dPct/10),-5,5);
    adjust(rev.triggered&&raw>0?Math.floor(raw/2):raw,
      `Relative strength vs BTC 30d: ${relStrength.vsBtc30dPct>=0?'+':''}${relStrength.vsBtc30dPct}% (${relStrength.regime})${rev.triggered&&raw>0?' — halved: past strength after a top is exhaustion risk':''}`);}
  if(reg30)adjust(clamp(Math.round(reg30.slopePctPerDay*2),-5,5),
    `30d log-price trend ${reg30.slopePctPerDay>=0?'+':''}${reg30.slopePctPerDay}%/day (R² ${reg30.r2})`);
  if(vp){
    const farAbovePoc=vp.priceVsPocPct>50;
    adjust(rev.triggered||farAbovePoc?-2:(price>vp.pointOfControl?2:-2),
      `Price ${vp.priceVsPocPct>=0?'+':''}${vp.priceVsPocPct}% vs volume point of control${farAbovePoc?' — far above the volume base: overextension / profit-booking zone':''}`);}
  if(whale&&whale.latestHourVsMedian>=3)
    adjust(rev.triggered||rev.ret3Pct<0?-3:(perf.change1dPct>=0?2:-2),
      `Latest hourly volume ${whale.latestHourVsMedian}× median (whale-size proxy) with 1d move ${perf.change1dPct}%${rev.triggered?' — heavy volume while price falls from the high reads as distribution, not accumulation':''}`);
  // Market-wide dynamics: BTC/breadth regime + CoinGecko global market.
  if(input.market&&(input.market.btcChange24h!=null||input.market.breadthPct!=null))
    adjust(clamp(Math.round(((input.market.btcChange24h||0)/2+
      ((input.market.breadthPct??50)-50)/15)/2),-2,2), // halved: market regime is already a base signal
      `Market regime: BTC 24h ${input.market.btcChange24h==null?'—':input.market.btcChange24h.toFixed(2)+'%'}, breadth ${input.market.breadthPct==null?'—':input.market.breadthPct.toFixed(0)+'% of top-50 up'} (${input.market.regime})`);
  const global=input.marketGlobal||null;
  if(global&&global.marketCapChange24hPct!=null)
    adjust(clamp(Math.round(global.marketCapChange24hPct/2),-3,3),
      `Total crypto market cap 24h ${global.marketCapChange24hPct>=0?'+':''}${Number(global.marketCapChange24hPct).toFixed(2)}%, BTC dominance ${global.btcDominancePct!=null?Number(global.btcDominancePct).toFixed(1)+'%':'—'} (CoinGecko global)`);
  if(global&&global.isTrending)
    adjust(rev.triggered?-2:1,
      rev.triggered?'Instrument is trending / top-gainer attention while falling from its high — crowded exit risk'
        :'Instrument is in CoinGecko trending (attention proxy, not news sentiment)');
  // Coin dynamics: volatility regime, liquidity, funding crowding, ATH distance.
  if(vol.atrPctOfPrice!=null&&vol.atrPctOfPrice>=6)
    adjust(rev.triggered?-3:-1,
      `Volatility regime: 4h ATR is ${vol.atrPctOfPrice}% of price — moves are violent, probability confidence reduced`);
  if(meta&&meta.usdtVolume!=null){
    if(meta.usdtVolume<1000000)adjust(-2,`Liquidity: 24h USDT volume only $${Math.round(meta.usdtVolume).toLocaleString()} — thin book, slippage/gap risk`);
    else if(meta.usdtVolume>=50000000)adjust(1,`Liquidity: deep 24h USDT volume $${Math.round(meta.usdtVolume).toLocaleString()}`);}
  // Funding fee drag + crowding, read in price/pressure context: extreme
  // funding alone is not automatically bullish or bearish (EDEN lesson).
  const fundingInfo=base.fundingInfo||null;
  if(fundingInfo&&Math.abs(meta.funding)>=0.0003){
    const mag=Math.abs(meta.funding)>=0.0005?null:1;
    const pts=meta.funding>0?-(mag??2)
      :(rev.ret3Pct<0?-(mag??1):(mag??1));
    adjust(pts,
      `Funding fee drag & crowding: ${fundingInfo.ratePct.toFixed(4)}% per ${fundingInfo.intervalHours}h (${fundingInfo.annualizedPct>=0?'+':''}${fundingInfo.annualizedPct.toFixed(1)}% annualized if unchanged) — ${fundingInfo.payer} pay ${fundingInfo.receiver}, crowding ${fundingInfo.crowding}: ${fundingInfo.interpretation}. Typical drag: $100 margin at 20x pays about $${fundingInfo.typicalDrag.payerCostPerIntervalUsdt.toFixed(2)} per interval (${fundingInfo.typicalDrag.payerCostPctOfMarginPerInterval}% of margin, ~$${fundingInfo.typicalDrag.payerCostPerDayUsdt.toFixed(2)}/day) for the paying side. Rate resets each interval and can flip.`);}
  if(fundamentals&&fundamentals.athChangePct!=null&&fundamentals.athChangePct>=-10)
    adjust(rev.triggered?-3:-1,
      `Near all-time high: ${Number(fundamentals.athChangePct).toFixed(1)}% from CoinGecko ATH — overhead supply / profit-booking zone`);
  if(openInterest&&openInterest.usdtApprox&&meta&&meta.usdtVolume)
    adjust(openInterest.usdtApprox>meta.usdtVolume*2&&rev.triggered?-2:0,
      `Open interest proxy ~$${Math.round(openInterest.usdtApprox).toLocaleString()} vs 24h volume $${Math.round(meta.usdtVolume).toLocaleString()} — leveraged positioning large vs spot flow`);
  // Buying vs selling pressure (15m): current order-flow pressure moves the
  // possible next move. 4h pressure is already the highest-weighted signal
  // in the base; this adds the short-term pressure read with explained points.
  if(shortPressure){
    adjust(clamp(Math.round((shortPressure.buyingPct-50)/6),-6,6),
      `Buying vs selling pressure (15m): ${shortPressure.verdict}. CVD ${shortPressure.cvdDirection}, buy/sell ratio ${shortPressure.buySellRatio??'—'}${shortPressure.divergence!=='none'?`, ${shortPressure.divergence} divergence`:''}${shortPressure.buyAbsorption?', buy absorption':''}${shortPressure.sellAbsorption?', sell absorption':''} (${shortPressure.method})`);
    if(shortPressure.divergence==='bearish')adjust(-3,'Pressure divergence: price rising but selling pressure dominating — move weakening');
    if(shortPressure.divergence==='bullish')adjust(3,'Pressure divergence: price falling but buying pressure dominating — absorption, possible bounce');
  }
  // Short-term exhaustion penalty/cap on the final evidence score. The 4h
  // base already includes its own guardrail; apply only the extra short-term
  // part so it is not double-counted.
  if(rev.triggered){
    const extraPenalty=Math.max(0,rev.penaltyPoints-(base.reversalRisk.triggered?base.reversalRisk.penaltyPoints:0));
    if(extraPenalty>0)adjust(-extraPenalty,
      `Short-term exhaustion guardrail (15m): ${rev.message}`);
  }
  const adjTotal=adjustments.reduce((s,x)=>s+x.points,0);
  if(Math.abs(adjTotal)>14){
    const scale=14/Math.abs(adjTotal);
    for(const x of adjustments)x.points=Math.round(x.points*scale);
    const scaledTotal=adjustments.reduce((s,x)=>s+x.points,0);
    adjustments.push({points:0,text:`Adjustment budget applied: correlated adjustments totalled ${adjTotal>0?'+':''}${adjTotal} points and were scaled to ${scaledTotal>0?'+':''}${scaledTotal} (cap ±14) to avoid double-counting the same move.`});
    evidence=base.bullish+scaledTotal;
  }
  evidence=Math.round(clamp(evidence,5,95));
  if(rev.triggered)evidence=Math.min(evidence,rev.bullishCap);
  const pressureCap=Math.min(base.pressure?base.pressure.bullishCap:95,
    shortPressure?shortPressure.bullishCap:95);
  if(pressureCap<95)evidence=Math.min(evidence,pressureCap);
  const shortBullish=timeframes&&timeframes['15m']
    ?Math.round(timeframes['15m'].bullish*0.6+(timeframes['1h']?timeframes['1h'].bullish:timeframes['15m'].bullish)*0.4)
    :base.shortTerm.bullish;
  const trendBullish=timeframes&&timeframes['4h']
    ?Math.round(timeframes['4h'].bullish*0.55+(timeframes['1d']?timeframes['1d'].bullish:timeframes['4h'].bullish)*0.45)
    :base.trend.bullish;
  // Launch date as astrological birth date: CoinGecko genesis_date first,
  // then CoinGecko listing timestamp, then first fetched candle (proxy).
  const launch=(fundamentals&&fundamentals.genesisDate)
    ?{date:fundamentals.genesisDate+'T00:00:00Z',source:'CoinGecko genesis_date (date only, no launch time/location — Ascendant/houses unavailable)'}
    :(fundamentals&&fundamentals.listingTimestamp)
    ?{date:new Date(fundamentals.listingTimestamp*1000).toISOString(),source:'CoinGecko listing_timestamp (first listing tracked by CoinGecko, approximate launch proxy)'}
    :history?{date:history.firstDataDate,source:'First available daily candle in fetched exchange history — approximate proxy, NOT a verified launch/genesis date'}
    :null;
  const astro=astroAnalysis(now,launch);
  const combinedBullish=Math.round(clamp(evidence*0.9+astro.score.leanBullishPct*0.1,5,95));
  const verdict=evidence>=62?'Bullish lean':evidence>=55?'Mildly bullish':evidence>45?'Neutral / range':evidence>38?'Mildly bearish':'Bearish lean';
  const invalidation=base.nearestSupport?base.nearestSupport.price:price-base.atr*1.5;
  const q=encodeURIComponent(symbol+' crypto');
  return{
    symbol,...assetFields(symbol),price,asOf:now.toISOString(),
    verdict,
    evidence:{bullishPct:evidence,bearishPct:100-evidence,
      baseSignalBullishPct:base.bullish,adjustments,signals:base.signals,
      timeframes:timeframes||null,
      shortTerm:{bullish:shortBullish,bearish:100-shortBullish,
        basis:'15m (60%) + 1h (40%) — next-move read incl. exhaustion guardrail'},
      trend:{bullish:trendBullish,bearish:100-trendBullish,
        basis:'4h (55%) + 1d (45%) — lagging trend read'},
      reversalRisk:rev,scoreBreakdown:base.scoreBreakdown,funding:fundingInfo,
      pressure:{'4h':base.pressure,'15m':shortPressure,
        byTimeframe:timeframes?Object.fromEntries(Object.entries(timeframes).map(([t,v])=>[t,v.pressure||null])):null,
        taker:taker,
        note:'Buying pressure = volume pushing price up / absorbing sells; selling pressure = volume pushing price down / distributing. Used in the score as the highest-weighted signal plus a 15m adjustment and a selling-pressure cap. Candle split is an estimate unless real Gate.io taker ratio is shown.'},
      method:'Technical signals (EMA, RSI, MACD, recent momentum, buying vs selling pressure volume (highest weight), Bollinger, funding crowding, ADX, Stochastic, VWAP, OBV, Ichimoku, divergence, candlestick, S/R proximity, market regime) + top-gainer exhaustion guardrail (drawdown from recent high, distribution volume, bullish cap) + capped, explained adjustments for relative strength vs BTC, trend regression, volume profile, whale-size volume, market-wide dynamics (BTC/breadth/global market cap/trending), volatility, liquidity, funding, ATH distance and open-interest proxy'},
    astro:{leanBullishPct:astro.score.leanBullishPct,leanBearishPct:astro.score.leanBearishPct,
      weightInCombinedPct:10,...astro},
    combined:{bullishPct:combinedBullish,bearishPct:100-combinedBullish,
      formula:'90% evidence-based + 10% astrological lean (experimental). Prefer the evidence-based % — astrology has no scientific evidence for predicting markets.'},
    ladderUp:base.ladderUp,ladderDown:base.ladderDown,
    nearestSupport:base.nearestSupport,nearestResistance:base.nearestResistance,
    invalidationLevel:invalidation,
    invalidationNote:'A closed 4h candle below this level invalidates the bullish side of this read (nearest strong support, or price − 1.5 ATR if none)',
    math:{fibonacci:fib,pivots:piv,regression30d:reg30,regression90d:reg90,
      volatility:vol,volumeProfile:vp},
    volumeTargets:volumeTargets(daily,price,meta),
    market:{meta:meta||null,performance:perf,relativeStrength:relStrength,
      regime:input.market||null,global:global,
      unlockEventRisk:'Unlock/event schedule unavailable from free public data tested — not invented. Check the project/token unlock calendar before trusting a top-gainer move.',
      whaleProxy:whale,openInterest:openInterest||null,
      openInterestNote:openInterest?'Gate.io perpetual open interest proxy (total_size × quanto multiplier)':'Open interest unavailable for this instrument from public data'},
    fundamentals:fundamentals||null,
    fundamentalsNote:fundamentals?'CoinGecko public data (free tier, may be delayed/rate-limited; symbol match chosen by highest market cap when several instruments share a symbol)':'Fundamentals unavailable from free public data for this symbol — not invented',
    history,
    launchDateUsed:launch,upcomingDatesToWatch:[...(astro.upcomingTransitAspects90d||[]),...astro.upcomingEvents].sort((a,b)=>a.date.localeCompare(b.date)).slice(0,30),
    news:{note:'News sentiment: no reliable free CORS-friendly headline API without a key was verified (CryptoCompare 401 API-key-required, GDELT 429 rate-limited, tested 9 Dec 2026), so no headlines or sentiment scores are fabricated. CoinGecko global market-cap change + trending attention are used as labelled market proxies above; price/volume reaction (distribution vs accumulation) is the news-reaction proxy in the score. Use these search links for actual headlines.',
      links:[
        {label:'Google News search',url:`https://news.google.com/search?q=${q}`},
        {label:'CoinDesk search',url:`https://www.coindesk.com/search/?q=${encodeURIComponent(symbol)}`},
        {label:'Cointelegraph search',url:`https://cointelegraph.com/search?query=${encodeURIComponent(symbol)}`},
      ]},
    risks:[
      'Probabilities are indicator-based estimates, never a guarantee; crypto is volatile and can gap through levels.',
      'Astrological lean is experimental/entertainment with no scientific evidence — it is capped at 10% of the combined view and shown separately.',
      'Whale-size volume is a notional-volume proxy, not verified whale-wallet tracking.',
      'First-data date and fetched-history high come from exchange candle history, not verified launch/ATH records.',
    ],
    disclaimer:'Analysis only, demo trading only, not financial advice. Astrology has no scientific evidence for predicting markets.',
  };
}

// ---- Deep Direction data layer (browser version of server /api/deep) ----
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
  // (9 Dec 2026). No news headlines: CryptoCompare needs an API key (401)
  // and GDELT rate-limited (429) when tested — never fabricate headlines.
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
  if(coins.some(c=>c.symbol===q))return{symbol:q,coins};
  try{const found=await cached('cgsearch-'+q,300000,()=>getJSON(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`));
    for(const c of(found.coins||[])){const sym=String(c.symbol||'').toUpperCase();
      if(coins.some(x=>x.symbol===sym))return{symbol:sym,coins,resolvedFrom:q};}
  }catch(e){}
  const needle=q.replace(/ /g,'');const suggestions=needle?coins.filter(c=>c.symbol.includes(needle)).slice(0,8).map(c=>c.symbol):[];
  throw new Error(`Instrument "${q}" not found in Binance/Gate.io USDT listings.`+(suggestions.length?` Did you mean: ${suggestions.join(', ')}?`:''));
}
async function deepSymbol(rawSymbol){
  const {symbol,coins:coinList,resolvedFrom}=await resolveSymbol(rawSymbol);
  const meta=coinList.find(c=>c.symbol===symbol)||null;
  const [main,daily,hourly,candles15m,btcDaily,fund,oi,global,taker]=await Promise.all([
    candles(symbol,'4h',200),
    candles(symbol,'1d',1000).catch(()=>candles(symbol,'1d',200)),
    candles(symbol,'1h',100).catch(()=>null),
    candles(symbol,'15m',150).catch(()=>null),
    symbol==='BTC'?null:candles('BTC','1d',200).catch(()=>null),
    fundamentals(symbol),openInterest(symbol),marketGlobal(symbol),takerPressure(symbol)]);
  const market=marketContext(coinList);
  const ctx={funding:meta?meta.funding:null,change24h:meta?meta.change24h:null,
    high24h:meta?meta.high24h:null,market,livePrice:meta?meta.price:null};
  const timeframes={};
  await Promise.all(['15m','1h','4h','1d'].map(async t=>{try{
    const d=t==='4h'?main:t==='1d'?{candles:daily.candles.slice(-200)}:t==='15m'&&candles15m?candles15m:await candles(symbol,t,150);
    const r=analyzeCandles(d.candles,{...ctx,intervalMinutes:INTERVAL_MINUTES[t],
      takerBuyingPct:taker&&taker[t]?taker[t].takerBuyingPct:null,
      takerRatio:taker&&taker[t]?taker[t].takerRatio:null});
    timeframes[t]={bullish:r.bullish,bearish:r.bearish,rsi:r.rsi,shortTerm:r.shortTerm,trend:r.trend,reversalRisk:r.reversalRisk,pressure:r.pressure};}catch(e){}}));
  const result=deepAnalysis({symbol,meta,candles4h:main.candles,daily:daily.candles,
    hourly:hourly?hourly.candles:null,candles15m:candles15m?candles15m.candles:null,
    btcDaily:btcDaily?btcDaily.candles:daily.candles,market,marketGlobal:global,
    timeframes,fundamentals:fund,openInterest:oi,takerPressure:taker,now:new Date()});
  return{...result,...assetFields(symbol),source:main.source,resolvedFrom:resolvedFrom||null};
}

// ---- UI ----
const $=s=>document.querySelector(s);
const fmt=n=>{if(n==null||!isFinite(n))return '—';const a=Math.abs(n);return a>=1000?Number(n).toLocaleString(undefined,{maximumFractionDigits:2}):a>=1?Number(n).toFixed(4):a>=0.01?Number(n).toFixed(6):Number(n).toPrecision(4);};
const safeParse=(key,fallback)=>{try{const v=JSON.parse(localStorage.getItem(key)||'null');return v==null?fallback:v;}catch(e){return fallback;}};
const safeSet=(key,value)=>{try{localStorage.setItem(key,typeof value==='string'?value:JSON.stringify(value));}catch(e){}};
const validSym=s=>/^[A-Z0-9]{1,20}$/.test(s||'');
const money=n=>(n==null||!isFinite(n))?'—':(n<0?'-$':'$')+Math.abs(Number(n)).toLocaleString(undefined,{maximumFractionDigits:Math.abs(n)<1?4:0});
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Asset-type badge + type filter (coin / token / stock-TradeFi naming).
const assetBadge=(symbol,row)=>`<span class="badge">${esc(assetInfo(symbol,row).label)}</span>`;
const assetName=(symbol,row)=>`${assetInfo(symbol,row).noun} ${symbol}`;
function typeFilterMatch(row,filter){
  const t=assetInfo(row&&row.symbol,row).type;
  return !filter||filter==='all'||(filter==='crypto'&&t!=='stock')||(filter==='stock'&&t==='stock');
}
function assetCountsText(rows){
  const c={coin:0,token:0,stock:0};for(const r of rows)c[assetInfo(r.symbol,r).type]++;
  return `${rows.length} instruments (${c.coin} coins, ${c.token} tokens, ${c.stock} stocks/TradeFi)`;
}

/* Static GitHub Pages version: all data fetched in-browser, analysis runs locally. */

// Tabs
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{
  document.querySelectorAll('nav button').forEach(x=>x.classList.toggle('active',x===b));
  ['analyzer','levels','scan','revival','deep','liquidation','coins'].forEach(t=>$('#tab-'+t).hidden=t!==b.dataset.tab);
  if(b.dataset.tab==='levels')loadLevels();if(b.dataset.tab==='scan')loadScan();if(b.dataset.tab==='revival')loadRevival(false);if(b.dataset.tab==='coins')loadCoins();});


// Buying vs selling pressure gauge + per-timeframe split.
function fundingHtml(f){
  if(!f)return '';
  const t=f.typicalDrag;
  return `<div class="card"><h3>Funding fee impact</h3>
  <p>Funding rate <b>${f.ratePct.toFixed(4)}% per ${f.intervalHours}h</b> (<b>${f.annualizedPct>=0?'+':''}${f.annualizedPct.toFixed(1)}% annualized</b> if unchanged) ·
  <b>${esc(f.payer==='neither'?'Neither side pays':f.payer+' pay '+f.receiver)}</b> · Crowding: <b>${esc(f.crowding)}</b></p>
  <p>${esc(f.interpretation)}.</p>
  <p>Fee drag example: $100 margin at 20x ($2,000 position) — paying side pays about <b>${money(t.payerCostPerIntervalUsdt)} per interval</b>
  (${t.payerCostPctOfMarginPerInterval}% of margin, about ${money(t.payerCostPerDayUsdt)}/day) at the current rate;
  long ${t.longCostPerIntervalUsdt>0?'pays':t.longCostPerIntervalUsdt<0?'receives':'pays/receives'} ${money(Math.abs(t.longCostPerIntervalUsdt))},
  short ${t.shortCostPerIntervalUsdt>0?'pays':t.shortCostPerIntervalUsdt<0?'receives':'pays/receives'} ${money(Math.abs(t.shortCostPerIntervalUsdt))} per interval.
  Higher leverage multiplies the drag as % of margin (150x: rate × 150 per interval).</p>
  <p class="sub">${esc(f.formula)} The rate resets every interval and can flip sign; extreme funding alone is not automatically bullish or bearish — it is scored in context with price direction and buying/selling pressure (see Funding signal points).</p></div>`;
}
function pressureHtml(p,byTf,symbol){
  if(!p)return '';
  const rows=byTf?Object.entries(byTf).filter(([,v])=>v).map(([t,v])=>
    `<tr><td>${esc(t)}</td><td class="pos">Buying ${v.buyingPct}%</td><td class="neg">Selling ${v.sellingPct}%</td><td>${esc(v.cvdDirection)}</td><td>${v.buySellRatio??'—'}</td><td>${esc(v.verdict)}</td></tr>`).join(''):'';
  return `<h3>Buying pressure vs selling pressure — is volume pushing price up or down?</h3>
  <div class="bar"><div class="bull" style="width:${p.buyingPct}%">Buying ${p.buyingPct}%</div><div class="bear" style="width:${p.sellingPct}%">Selling ${p.sellingPct}%</div></div>
  <p><b>${esc(p.verdict)}</b><br>
  Last 5 candles: buying volume <b>${money(p.recent5.buyUsdt)}</b> vs selling <b>${money(p.recent5.sellUsdt)}</b> USDT ·
  est. ${assetInfo(symbol).nounLower} volume buying <b>${Number(p.recent5.buyCoinEst).toLocaleString()} ${esc(symbol||'')}</b> vs selling <b>${Number(p.recent5.sellCoinEst).toLocaleString()} ${esc(symbol||'')}</b> ·
  Buy/sell ratio <b>${p.buySellRatio??'—'}</b> · CVD <b>${esc(p.cvdDirection)}</b> ·
  Pressure shift <b>${p.pressureShiftPct>=0?'+':''}${p.pressureShiftPct} pts</b> vs prior 15 candles ·
  Volume <b>${p.volumeMultipleRecent}×</b> earlier average${p.climaxVolume?' · <b>climax volume</b>':''}
  ${p.buyAbsorption?' · <b>Buy absorption</b> (sells absorbed, price holding)':''}
  ${p.sellAbsorption?' · <b>Sell absorption</b> (buys absorbed, price cannot rise)':''}
  ${p.divergence!=='none'?` · <b>${esc(p.divergence)} pressure divergence</b>`:''}
  ${p.takerBuyingPct!=null?` · Real taker buying <b>${p.takerBuyingPct}%</b> (Gate.io taker long/short ratio ${p.takerRatio})`:''}</p>
  ${rows?`<table><tr><th>Timeframe</th><th>Buying</th><th>Selling</th><th>CVD</th><th>Buy/sell</th><th>Verdict</th></tr>${rows}</table>`:''}
  <p class="sub">Method: ${esc(p.method)}. Buying dominating + price rising = accumulation; selling dominating + price falling = distribution; price up with selling pressure = weakening, price down with buying pressure = absorption / possible bounce. This pressure is the highest-weighted signal in the probability, with a selling-pressure cap so a top gainer under distribution cannot read strongly bullish.</p>`;
}

// Analyzer
let recent=safeParse('recent',['BTC']);if(!Array.isArray(recent))recent=['BTC'];recent=recent.filter(s=>validSym(s)).slice(0,10);if(!recent.length)recent=['BTC'];
function renderRecent(){$('#recent').innerHTML=recent.map(s=>`<button class="chip" onclick="analyze('${esc(s)}')">${esc(s)}</button>`).join('');}
let analyzeSeq=0;
async function runAnalyze(sym){const seq=++analyzeSeq;
  sym=(sym||$('#symbol').value).trim().toUpperCase().replace(/USDT$/,'');$('#symbol').value=sym;
  if(!validSym(sym)&&!/^[A-Z0-9 ]{2,30}$/.test(sym)){$('#result').textContent='Enter a valid instrument symbol or name, e.g. BTC, bitcoin, EDEN or NVDA.';return;}
  $('#result').setAttribute('aria-busy','true');if(!$('#result').innerHTML.trim())$('#result').textContent='Analyzing '+sym+'…';
  try{const d=await analyzeSymbol(sym,$('#tf').value);if(seq!==analyzeSeq)return;
    $('#symbol').value=d.symbol;recent=[d.symbol,...recent.filter(x=>x!==d.symbol)].slice(0,10);safeSet('recent',recent);renderRecent();
    const m=d.meta||{};
    const ladder=(rows,cls)=>rows.map(r=>`<tr><td>${fmt(r.price)}</td><td class="${cls}">${r.chance}%</td><td>${r.touches?r.touches+' touches':'ATR step'}</td></tr>`).join('');
    $('#result').innerHTML=`
    <h2>${esc(assetName(d.symbol,d))}/USDT — ${fmt(d.price)} ${assetBadge(d.symbol,d)} <span class="badge">${esc(d.source)}</span></h2>
    <div class="bar"><div class="bull" style="width:${d.bullish}%">Bullish ${d.bullish}%</div><div class="bear" style="width:${d.bearish}%">Bearish ${d.bearish}%</div></div>
    ${d.dataQuality&&d.dataQuality.warning?`<p class="sub">${esc(d.dataQuality.warning)} Price source: ${esc(d.dataQuality.priceSource)}.</p>`:''}
    ${d.reversalRisk&&d.reversalRisk.triggered?`<div class="warn" role="alert"><b>Warning — top-gainer reversal risk.</b> ${esc(d.reversalRisk.message)}</div>`:''}
    ${d.shortTerm&&d.trend?`<p><b>Short-term (15m/1h): Bullish ${d.shortTerm.bullish}%</b> · <b>Trend (4h/1d): Bullish ${d.trend.bullish}%</b><br><span class="sub">${esc(d.shortTerm.basis)} · ${esc(d.trend.basis)}</span></p>`:''}
    ${pressureHtml(d.pressure,d.pressureByTimeframe,d.symbol)}
    ${fundingHtml(d.fundingInfo)}
    ${d.scoreBreakdown?`<p class="sub">Why this %: signal score before guardrail ${d.scoreBreakdown.bullishBeforeGuardrail}%${d.scoreBreakdown.guardrailPenaltyPoints?`, exhaustion penalty −${d.scoreBreakdown.guardrailPenaltyPoints} points, bullish cap ${d.scoreBreakdown.bullishCapApplied}%`:''} → final ${d.scoreBreakdown.finalBullish}%. ${esc(d.scoreBreakdown.explanation)}</p>`:''}
    <p>24h change: <b class="${m.change24h>=0?'pos':'neg'}">${m.change24h==null?'—':m.change24h.toFixed(2)+'%'}</b> ·
    USDT volume (money): <b>${money(m.usdtVolume)}</b> · ${esc(assetInfo(d.symbol,d).noun)} volume: <b>${m.coinVolume==null?'—':Number(m.coinVolume).toLocaleString(undefined,{maximumFractionDigits:0})} ${esc(d.symbol)}</b> ·
    Funding: <b>${d.funding==null?'—':(d.funding*100).toFixed(4)+'%'}</b></p>
    <p>RSI ${d.rsi.toFixed(1)} · ADX ${d.adx.toFixed(1)} · Stochastic ${d.stochK.toFixed(1)} · VWAP distance ${d.vwapDistPct.toFixed(2)}% ·
    Timeframes: ${Object.entries(d.timeframes).map(([t,v])=>`${t} ${v.bullish}% bullish`).join(' · ')}</p>
    <div class="grid"><div><h3>Bullish ladder — chance of reaching</h3><table><tr><th>Price</th><th>Chance</th><th>Basis</th></tr>${ladder(d.ladderUp,'pos')}</table></div>
    <div><h3>Bearish ladder — chance of reaching</h3><table><tr><th>Price</th><th>Chance</th><th>Basis</th></tr>${ladder(d.ladderDown,'neg')}</table></div></div>
    <p class="sub">${esc(d.ladderNote||'')}</p>
    <h3>Signals (${d.signals.length})</h3><table><tr><th>Signal</th><th>Lean</th><th>Points</th><th>Detail</th></tr>
    ${d.signals.map(s=>`<tr><td>${esc(s.name)}</td><td class="${s.vote>0.1?'pos':s.vote<-0.1?'neg':''}">${s.vote>0.1?'Bullish':s.vote<-0.1?'Bearish':'Neutral'}</td><td>${s.points!=null?(s.points>=0?'+':'')+s.points:'—'}</td><td>${esc(s.detail)}</td></tr>`).join('')}</table>
    <p class="sub">${esc(d.disclaimer)}</p>`;
  }catch(e){if(seq===analyzeSeq)$('#result').textContent='Error: '+e.message;}finally{if(seq===analyzeSeq)$('#result').removeAttribute('aria-busy');}
}
$('#analyze-form').onsubmit=e=>{e.preventDefault();runAnalyze();};
$('#tf').onchange=()=>runAnalyze();

// Watchlist + breakout alerts feed (saved in your browser)
let watch=safeParse('watchlist',[]);if(!Array.isArray(watch))watch=[];watch=[...new Set(watch.filter(s=>validSym(s)))].slice(0,50);
let alerts=safeParse('alerts',[]);if(!Array.isArray(alerts))alerts=[];alerts=alerts.filter(a=>a&&validSym(a.symbol)).slice(0,100);
function saveWatch(){safeSet('watchlist',watch);renderWatch();}
function renderWatch(){$('#watchlist').innerHTML=watch.length?watch.map(s=>`<span class="chip" onclick="analyze('${esc(s)}')">${esc(s)} ${assetBadge(s)}</span><button onclick="removeWatch('${esc(s)}')">×</button>`).join(' '):'No instruments yet — add one from the Analyzer tab.';
  $('#alerts').innerHTML=alerts.length?alerts.slice(0,20).map(a=>`<div class="card"><b>${esc(assetName(a.symbol,a))}</b> ${assetBadge(a.symbol,a)} broke ${esc(a.kind)} at ${fmt(a.levelPrice)} — volume ${a.volumeMultiple}× average (${a.volumeConfirmed?'confirmed':'low / unconfirmed'}), ${a.touches} touches. <span class="sub">${esc(a.time)}</span></div>`).join(''):'No breakout alerts yet. Open Level Watch or press Refresh — new confirmed breaks of watchlist and most-traded instruments are saved here.';}
window.analyze=sym=>{document.querySelector('[data-tab=analyzer]').click();runAnalyze(sym);};
window.removeWatch=s=>{watch=watch.filter(x=>x!==s);saveWatch();};
$('#watch-add').onclick=()=>{const s=$('#symbol').value.trim().toUpperCase().replace(/USDT$/,'');if(!validSym(s)){$('#result').textContent='Enter a valid instrument symbol first, then add it to the watchlist.';return;}if(!watch.includes(s))watch.push(s);saveWatch();$('#result').insertAdjacentHTML('afterbegin',`<p class="sub">${esc(assetName(s))} added to watchlist.</p>`);};

// Level Watch
let levelsBusy=false,levelsLoadedAt=0;
async function loadLevels(force){if(levelsBusy)return;if(!force&&levelsLoadedAt&&Date.now()-levelsLoadedAt<60000)return;levelsBusy=true;$('#levels').setAttribute('aria-busy','true');if(!$('#levels').innerHTML.trim())$('#levels').textContent='Scanning…';
  try{const d=await levelWatch();
    // save new breaks to the alerts feed
    let changed=false;
    for(const item of d.justBroke){const key=item.symbol+item.state.kind+Number(item.state.levelPrice).toPrecision(6);
      if(!alerts.some(a=>a.key===key)){alerts.unshift({key,symbol:item.symbol,kind:item.state.levelType,levelPrice:item.state.levelPrice,
        volumeMultiple:item.state.volumeMultiple,volumeConfirmed:item.state.volumeConfirmed,touches:item.state.touches,time:new Date().toLocaleString()});changed=true;}}
    if(changed)safeSet('alerts',alerts.slice(0,100));
    renderWatch();
    const table=(title,rows)=>`<h3>${title} (${rows.length})</h3>`+(rows.length?`<table><tr><th>Instrument</th><th>Price</th><th>Level</th><th>Distance</th><th>Volume</th><th>Bullish</th><th>RSI</th></tr>
      ${rows.map(r=>`<tr><td><a href="#" onclick="analyze('${esc(r.symbol)}');return false">${esc(r.symbol)}</a> ${assetBadge(r.symbol,r)}</td><td>${fmt(r.price)}</td>
      <td>${r.state.levelType} ${fmt(r.state.levelPrice)} (${r.state.touches} touches)</td><td>${r.state.distanceAtr} ATR</td>
      <td>${r.state.volumeMultiple}× ${r.state.volumeConfirmed?'<span class="pos">confirmed</span>':'<span class="neg">low</span>'}</td>
      <td>${r.bullish}%</td><td>${r.rsi.toFixed(0)}</td></tr>`).join('')}</table>`:'<p>None right now.</p>');
    levelsLoadedAt=Date.now();$('#levels').innerHTML=`<p class="sub">${esc(d.rules)} Scanned ${d.scanned} instruments.</p>`+
      table('Just broke strong support / resistance',d.justBroke)+table('Retesting a broken level',d.retesting)+table('Near a strong level',d.nearLevel);
  }catch(e){$('#levels').innerHTML='Error: '+esc(e.message)+' <button onclick="loadLevels(true)">Retry</button>';}finally{levelsBusy=false;$('#levels').removeAttribute('aria-busy');}}
window.loadLevels=loadLevels;$('#levels-refresh').onclick=()=>loadLevels(true);

// Market Scan
let scanBusy=false,scanLoadedAt=0;
async function loadScan(force){if(scanBusy)return;if(!force&&scanLoadedAt&&Date.now()-scanLoadedAt<60000)return;scanBusy=true;$('#scan').setAttribute('aria-busy','true');if(!$('#scan').innerHTML.trim())$('#scan').textContent='Scanning…';
  try{const d=await marketScanCached();
    const table=(title,rows)=>`<h3>${title} (${rows.length})</h3>`+(rows.length?`<table><tr><th>Instrument</th><th>Price</th><th>24h</th><th>Bullish</th><th>RSI</th><th>Funding</th><th>Reasons</th></tr>
      ${rows.map(r=>`<tr><td><a href="#" onclick="analyze('${esc(r.symbol)}');return false">${esc(r.symbol)}</a> ${assetBadge(r.symbol,r)}</td><td>${fmt(r.price)}</td>
      <td class="${r.change24h>=0?'pos':'neg'}">${r.change24h.toFixed(2)}%</td><td>${r.bullish}%</td><td>${r.rsi.toFixed(0)}</td>
      <td>${r.funding==null?'—':(r.funding*100).toFixed(4)+'%'}</td><td>${r.reasons.map(esc).join('<br>')}</td></tr>`).join('')}</table>`:'<p>None right now.</p>');
    scanLoadedAt=Date.now();$('#scan').innerHTML=`<p class="sub">${esc(d.note)} Scanned ${d.scanned} instruments.</p><div class="grid"><div>${table('Buying candidates',d.buying)}</div><div>${table('Selling pressure / overbought',d.selling)}</div></div>`;
  }catch(e){$('#scan').innerHTML='Error: '+esc(e.message)+' <button onclick="loadScan(true)">Retry</button>';}finally{scanBusy=false;$('#scan').removeAttribute('aria-busy');}}
window.loadScan=loadScan;$('#scan-refresh').onclick=()=>loadScan(true);

// All Instruments (coins, tokens, stocks/TradeFi)
let coins=[];let coinsLoadedAt=0;
async function loadCoins(){if(coins.length&&Date.now()-coinsLoadedAt<5*60*1000)return renderCoins();$('#coins').textContent='Loading instruments…';
  try{const d=await coinsData();coins=d.coins;coinsLoadedAt=Date.now();$('#coins-note').textContent=`${assetCountsText(coins)}. ${d.note}`;renderCoins();}
  catch(e){$('#coins').textContent='Error: '+e.message;}}
function renderCoins(){const q=$('#coin-search').value.toUpperCase();
  const filter=($('#coin-type-filter')||{}).value||'all';
  const matched=coins.filter(c=>c.symbol.includes(q)&&typeFilterMatch(c,filter));const rows=matched.slice(0,100);
  $('#coins').innerHTML=`<p class="sub">Showing ${rows.length} of ${matched.length} matching instruments (sorted by 24h USDT volume). Type is best-effort from symbol lists.</p><table><tr><th>Instrument</th><th>Type</th><th>Price</th><th>24h</th><th>USDT volume</th><th>Base volume</th><th>Markets</th></tr>
  ${rows.map(c=>`<tr><td><a href="#" onclick="analyze('${esc(c.symbol)}');return false">${esc(c.symbol)}</a></td><td>${assetBadge(c.symbol,c)}</td><td>${fmt(c.price)}</td>
  <td class="${c.change24h>=0?'pos':'neg'}">${c.change24h==null?'—':c.change24h.toFixed(2)+'%'}</td><td>${money(c.usdtVolume)}</td>
  <td>${c.coinVolume==null?'—':Number(c.coinVolume).toLocaleString(undefined,{maximumFractionDigits:0})}</td>
  <td>${c.perp?'<span class="badge">PERP</span>':''} ${c.spot?'<span class="badge">SPOT</span>':''}</td></tr>`).join('')}</table>`;}
let coinSearchTimer=null;$('#coin-search').oninput=()=>{clearTimeout(coinSearchTimer);coinSearchTimer=setTimeout(renderCoins,120);};
const coinTypeFilter=$('#coin-type-filter');if(coinTypeFilter)coinTypeFilter.onchange=renderCoins;


// Deep Direction — evidence-based math + separate experimental astro lean
let lastDeepText='';
function bodyTable(title,bodies){
  if(!bodies||!bodies.length)return '';
  return `<h4>${title}</h4><table><tr><th>Body</th><th>Longitude</th><th>Sign</th><th>Element</th><th>Motion</th></tr>
  ${bodies.map(b=>`<tr><td>${esc(b.name)}</td><td>${b.longitude}°</td><td>${esc(b.sign)} ${b.degreeInSign}°</td><td>${esc(b.element)}</td><td>${b.retrograde?'<b>Retrograde</b>':b.motionDegPerDay!=null?b.motionDegPerDay+'°/day':'—'}</td></tr>`).join('')}</table>`;
}
function aspectList(title,rows){
  if(!rows||!rows.length)return `<h4>${title}</h4><p>None within orb.</p>`;
  return `<h4>${title} (${rows.length})</h4><table><tr><th>Aspect</th><th>Separation</th><th>Orb</th></tr>
  ${rows.map(a=>`<tr><td>${esc(a.a)} ${esc(a.symbol)} ${esc(a.b)} (${esc(a.aspect)})</td><td>${a.separationDeg}°</td><td>${a.orbDeg}°</td></tr>`).join('')}</table>`;
}
function renderDeep(d){
  const e=d.evidence,a=d.astro,m=d.math,mk=d.market,f=d.fundamentals;
  const ladder=(rows,cls)=>rows.map(r=>`<tr><td>${fmt(r.price)}</td><td class="${cls}">${r.chance}%</td><td>${r.touches?r.touches+' touches':'ATR step'}</td></tr>`).join('');
  const bar=(label,bull)=>`<p><b>${label}</b></p><div class="bar"><div class="bull" style="width:${bull}%">Bullish ${bull}%</div><div class="bear" style="width:${100-bull}%">Bearish ${100-bull}%</div></div>`;
  lastDeepText=`${assetName(d.symbol,d)}/USDT Deep Direction — ${d.verdict}. Price ${fmt(d.price)}. Evidence-based: Bullish ${e.bullishPct}% / Bearish ${e.bearishPct}%. Astrological lean (experimental, separate): Bullish ${a.leanBullishPct}%. Combined (90% evidence + 10% astro): Bullish ${d.combined.bullishPct}%. Invalidation: ${fmt(d.invalidationLevel)}. Analysis only, not financial advice. Astrology has no scientific evidence for predicting markets.`;
  $('#deep-result').innerHTML=`
  <h2>${esc(assetName(d.symbol,d))}/USDT — ${fmt(d.price)} ${assetBadge(d.symbol,d)} <span class="badge">${esc(d.source||'live data')}</span></h2>
  <h3>Direction verdict: ${esc(d.verdict)}</h3>
  ${bar('Evidence-based probability (technical + volume + funding + market context)',e.bullishPct)}
  ${e.reversalRisk&&e.reversalRisk.triggered?`<div class="warn" role="alert"><b>Warning — top-gainer reversal risk.</b> ${esc(e.reversalRisk.message)}</div>`:''}
  ${e.shortTerm&&e.trend?`<p><b>Short-term (15m/1h): Bullish ${e.shortTerm.bullish}%</b> · <b>Trend (4h/1d): Bullish ${e.trend.bullish}%</b><br><span class="sub">${esc(e.shortTerm.basis)} · ${esc(e.trend.basis)}</span></p>`:''}
  ${e.pressure?pressureHtml(e.pressure['15m']||e.pressure['4h'],e.pressure.byTimeframe,d.symbol):''}
  ${fundingHtml(e.funding)}
  ${bar('Combined view — 90% evidence + 10% astrological lean (experimental)',d.combined.bullishPct)}
  <p class="sub">${esc(d.combined.formula)}</p>
  <p>Invalidation level: <b>${fmt(d.invalidationLevel)}</b> — ${esc(d.invalidationNote)}</p>
  <button type="button" id="deep-copy">Copy result summary</button>
  <button type="button" id="deep-share">Share result</button>
  <div class="grid"><div><h3>Bullish ladder — chance of reaching</h3><table><tr><th>Price</th><th>Chance</th><th>Basis</th></tr>${ladder(d.ladderUp,'pos')}</table></div>
  <div><h3>Bearish ladder — chance of reaching</h3><table><tr><th>Price</th><th>Chance</th><th>Basis</th></tr>${ladder(d.ladderDown,'neg')}</table></div></div>

  ${volumeTargetsHtml(d)}

  <h3>Mathematical / technical calculations</h3>
  <p class="sub">${esc(e.method)}</p>
  <p>Base 16-signal bullish: <b>${e.baseSignalBullishPct}%</b> · Timeframes: ${e.timeframes?Object.entries(e.timeframes).map(([t,v])=>`${t} ${v.bullish}% bullish`).join(' · '):'—'}</p>
  <table><tr><th>Adjustment</th><th>Points</th><th>Reason</th></tr>
  ${e.adjustments.map(x=>`<tr><td>Evidence adjustment</td><td>${x.points>=0?'+':''}${x.points}</td><td>${esc(x.text)}</td></tr>`).join('')||'<tr><td colspan="3">None</td></tr>'}</table>
  <table><tr><th>Signal</th><th>Lean</th><th>Points</th><th>Detail</th></tr>
  ${e.signals.map(s=>`<tr><td>${esc(s.name)}</td><td class="${s.vote>0.1?'pos':s.vote<-0.1?'neg':''}">${s.vote>0.1?'Bullish':s.vote<-0.1?'Bearish':'Neutral'}</td><td>${s.points!=null?(s.points>=0?'+':'')+s.points:'—'}</td><td>${esc(s.detail)}</td></tr>`).join('')}</table>
  <div class="grid">
  <div><h4>Fibonacci (90d swing ${fmt(m.fibonacci.swingLow)} → ${fmt(m.fibonacci.swingHigh)}, ${m.fibonacci.uptrend?'low first':'high first'})</h4>
  <table><tr><th>Retracement</th><th>Price</th></tr>${m.fibonacci.retracements.map(r=>`<tr><td>${r.ratio}</td><td>${fmt(r.price)}</td></tr>`).join('')}</table>
  <table><tr><th>Extension</th><th>Price</th></tr>${m.fibonacci.extensions.map(r=>`<tr><td>${r.ratio}</td><td>${fmt(r.price)}</td></tr>`).join('')}</table></div>
  <div><h4>Pivot points (previous daily candle)</h4>
  ${m.pivots?`<table><tr><th>Level</th><th>Price</th></tr>${[['R3',m.pivots.r3],['R2',m.pivots.r2],['R1',m.pivots.r1],['Pivot',m.pivots.pivot],['S1',m.pivots.s1],['S2',m.pivots.s2],['S3',m.pivots.s3]].map(([k,v])=>`<tr><td>${k}</td><td>${fmt(v)}</td></tr>`).join('')}</table>`:'<p>Unavailable.</p>'}</div></div>
  <p>Trend regression 30d: <b>${m.regression30d?m.regression30d.slopePctPerDay+'%/day, R² '+m.regression30d.r2+', 7d trend-line '+fmt(m.regression30d.projected7d)+', 30d trend-line '+fmt(m.regression30d.projected30d):'—'}</b><br>
  Trend regression 90d: <b>${m.regression90d?m.regression90d.slopePctPerDay+'%/day, R² '+m.regression90d.r2:'—'}</b> <span class="sub">(extrapolation, not a forecast guarantee)</span></p>
  <p>Volatility: ATR(4h) <b>${fmt(m.volatility.atr4h)}</b> (${m.volatility.atrPctOfPrice}% of price) · Realized vol 30d annualized <b>${m.volatility.realizedVol30dAnnualizedPct}%</b> · Daily move std <b>${m.volatility.dailyMoveStdPct}%</b></p>
  ${m.volumeProfile?`<p>Volume profile (90d): point of control <b>${fmt(m.volumeProfile.pointOfControl)}</b>, value area <b>${fmt(m.volumeProfile.valueAreaLow)} – ${fmt(m.volumeProfile.valueAreaHigh)}</b>, price vs POC ${m.volumeProfile.priceVsPocPct}%</p>`:''}

  <h3>Market, volume, whales, fundamentals</h3>
  <p>Performance: 1d ${mk.performance.change1dPct}% · 7d ${mk.performance.change7dPct}% · 30d ${mk.performance.change30dPct}% · 90d ${mk.performance.change90dPct}%</p>
  ${mk.relativeStrength?`<p>Relative strength vs BTC: 7d ${mk.relativeStrength.vsBtc7dPct}% · 30d ${mk.relativeStrength.vsBtc30dPct}% · ${esc(mk.relativeStrength.regime)}</p>`:''}
  ${mk.regime?`<p>Market dynamics: BTC 24h ${mk.regime.btcChange24h==null?'—':mk.regime.btcChange24h.toFixed(2)+'%'} · Breadth ${mk.regime.breadthPct==null?'—':mk.regime.breadthPct.toFixed(0)+'% of top-50 crypto instruments up'} · ${esc(mk.regime.regime)} <span class="sub">(${esc(mk.regime.basis)})</span></p>`:''}
  ${mk.global?`<p>Global market (CoinGecko): total market cap 24h ${mk.global.marketCapChange24hPct==null?'—':Number(mk.global.marketCapChange24hPct).toFixed(2)+'%'} · BTC dominance ${mk.global.btcDominancePct==null?'—':Number(mk.global.btcDominancePct).toFixed(1)+'%'} · This ${esc(assetInfo(d.symbol,d).nounLower)} trending: <b>${mk.global.isTrending?'yes':'no'}</b> <span class="sub">(attention proxy, not news sentiment)</span></p>`:''}
  ${mk.unlockEventRisk?`<p class="sub">Unlock/event risk: ${esc(mk.unlockEventRisk)}</p>`:''}
  <p>24h USDT volume: <b>${money(mk.meta?mk.meta.usdtVolume:null)}</b> · ${esc(assetInfo(d.symbol,d).noun)} volume: <b>${mk.meta&&mk.meta.coinVolume!=null?Number(mk.meta.coinVolume).toLocaleString(undefined,{maximumFractionDigits:0}):'—'} ${esc(d.symbol)}</b> · Funding: <b>${mk.meta&&mk.meta.funding!=null?(mk.meta.funding*100).toFixed(4)+'%':'—'}</b></p>
  ${mk.whaleProxy?`<p>Whale-size volume proxy: largest hourly candle ${money(mk.whaleProxy.largestHourlyUsdt)} (${mk.whaleProxy.largestVsMedian}× median hour), latest hour ${mk.whaleProxy.latestHourVsMedian}× median. <span class="sub">${esc(mk.whaleProxy.note)}</span></p>`:''}
  <p>Open interest: ${mk.openInterest?`<b>${mk.openInterest.coinAmount!=null?Number(mk.openInterest.coinAmount).toLocaleString()+' '+esc(d.symbol):'—'}</b> (~${money(mk.openInterest.usdtApprox)})`:'unavailable'} <span class="sub">${esc(mk.openInterestNote)}</span></p>
  ${f?`<p>Fundamentals (${esc(f.source)}): ${esc(f.name||d.symbol)} · Market cap <b>${money(f.marketCap)}</b> (rank ${f.marketCapRank??'—'}) · FDV ${money(f.fullyDilutedValuation)} · Circulating supply ${f.circulatingSupply!=null?Number(f.circulatingSupply).toLocaleString(undefined,{maximumFractionDigits:0}):'—'} · Total ${f.totalSupply!=null?Number(f.totalSupply).toLocaleString(undefined,{maximumFractionDigits:0}):'—'} · Max ${f.maxSupply!=null?Number(f.maxSupply).toLocaleString(undefined,{maximumFractionDigits:0}):'—'} · CoinGecko ATH ${fmt(f.ath)} (${f.athChangePct!=null?Number(f.athChangePct).toFixed(1)+'% from ATH':'—'})</p>`
     :`<p>Fundamentals: unavailable from free public data for this symbol — not invented.</p>`}
  <p class="sub">${esc(d.fundamentalsNote)}</p>
  ${d.history?`<p>History: first fetched daily candle ${esc(d.history.firstDataDate.slice(0,10))} (${d.history.candlesFetched} candles), fetched-history high ${fmt(d.history.fetchedHistoryHigh)}, drawdown ${d.history.drawdownFromFetchedHighPct}%. <span class="sub">${esc(d.history.note)}</span></p>`:''}
  <h4>Market news (links — no fabricated headlines)</h4>
  <p class="sub">${esc(d.news.note)}</p>
  <p>${d.news.links.map(l=>`<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a>`).join(' · ')}</p>

  <div class="astro-box">
  <h3>Astrological calculations — experimental / entertainment only</h3>
  <p><b>Astrology has no scientific evidence for predicting markets.</b> This lean is shown separately and capped at 10% of the combined view. It does not guarantee success.</p>
  ${bar('Astrological lean (separate, experimental)',a.leanBullishPct)}
  <p class="sub">${esc(a.score.method)} ${esc(a.accuracyNote)}</p>
  <table><tr><th>Points</th><th>Astro reason</th></tr>
  ${a.score.reasons.map(r=>`<tr><td>${r.points>=0?'+':''}${r.points}</td><td>${esc(r.text)}</td></tr>`).join('')}</table>
  <p>Moon phase now: <b>${esc(a.moonPhase.phaseName)}</b>, ${a.moonPhase.illuminationPct}% illuminated, age ${a.moonPhase.ageDays} days, ${a.moonPhase.waxing?'waxing':'waning'}.</p>
  ${bodyTable('Current planetary positions (approximate, tropical zodiac)',a.bodies)}
  ${aspectList('Current major aspects',a.aspects)}
  ${a.natal?`<h4>Launch / birth chart parameters</h4>
  <p>Launch date used: <b>${esc(a.natal.date.slice(0,10))}</b><br><span class="sub">Source: ${esc(a.natal.basis)}</span></p>
  <p>Moon phase at launch: <b>${esc(a.natal.moonPhaseAtLaunch.phaseName)}</b>, ${a.natal.moonPhaseAtLaunch.illuminationPct}% illuminated.</p>
  <p class="sub">${esc(a.natal.ascendantAndHouses)}</p>
  ${bodyTable('Natal positions at launch date (approximate)',a.natal.bodies)}
  ${aspectList('Natal aspects',a.natal.natalAspects)}
  ${aspectList('Current transits aspecting natal positions',a.transitAspects)}
  ${a.planetaryCycles?`<h4>Planetary cycles since launch</h4>
  <p>Age: <b>${a.planetaryCycles.ageYears} years</b> (${a.planetaryCycles.ageDays} days) · Next solar return (launch anniversary) approx: <b>${esc(a.planetaryCycles.nextSolarReturnApprox.slice(0,10))}</b></p>
  <table><tr><th>Planet cycle</th><th>Period</th><th>Returns completed</th><th>Cycle position</th><th>Next return approx</th></tr>
  ${a.planetaryCycles.cycles.map(c=>`<tr><td>${esc(c.planet)}</td><td>${c.periodYears} years</td><td>${c.returnsCompleted}</td><td>${c.cycleFractionPct}%</td><td>${esc(c.nextReturnApprox.slice(0,10))}</td></tr>`).join('')}</table>`:''}
  `:'<p>No launch/first-data date available, so no natal chart was invented.</p>'}
  <h4>Upcoming dates to watch (next 30–90 days, approximate)</h4>
  <table><tr><th>Date</th><th>Event</th><th>Kind</th></tr>
  ${d.upcomingDatesToWatch.map(ev=>`<tr><td>${esc(ev.date.slice(0,10))}</td><td>${esc(ev.event)}</td><td>${esc(ev.kind)}</td></tr>`).join('')}</table>
  </div>

  <h3>Risks</h3><ul>${d.risks.map(r=>`<li>${esc(r)}</li>`).join('')}</ul>
  <p class="sub">${esc(d.disclaimer)}</p>`;
  const copyBtn=$('#deep-copy');
  if(copyBtn)copyBtn.onclick=async()=>{
    try{await navigator.clipboard.writeText(lastDeepText);copyBtn.textContent='Copied ✅';}
    catch(e){const ta=document.createElement('textarea');ta.value=lastDeepText;document.body.appendChild(ta);ta.select();
      try{document.execCommand('copy');copyBtn.textContent='Copied ✅';}catch(e2){copyBtn.textContent='Copy failed — select the text manually';}
      ta.remove();}
  };
  const shareBtn=$('#deep-share');
  if(shareBtn)shareBtn.onclick=async()=>{
    if(navigator.share){try{await navigator.share({title:d.symbol+' Deep Direction',text:lastDeepText,url:location.href});}catch(e){}}
    else if(copyBtn)copyBtn.click();
  };
}

let deepSeq=0;
async function loadDeep(){const seq=++deepSeq;
  const q=$('#deep-symbol').value.trim()||'BTC';
  $('#deep-result').textContent='Deep analyzing '+q+' — math, fundamentals, launch chart and transits…';
  try{const d=await deepSymbol(q);if(seq!==deepSeq)return;$('#deep-symbol').value=d.symbol;renderDeep(d);}
  catch(e){if(seq===deepSeq)$('#deep-result').innerHTML='Error: '+esc(e.message)+' <button onclick="loadDeep()">Retry</button>';}
}
window.loadDeep=loadDeep;$('#deep-form').onsubmit=e=>{e.preventDefault();loadDeep();};
$('#deep-symbol').addEventListener('focus',async()=>{
  if(coins.length)return;
  try{const d=await coinsData();coins=d.coins;
    $('#coin-suggestions').innerHTML=coins.slice(0,200).map(c=>`<option value="${esc(c.symbol)}">`).join('');}catch(e){}
});
window.deepAnalyze=sym=>{document.querySelector('[data-tab=deep]').click();$('#deep-symbol').value=sym;loadDeep();};

// Quiet-instrument Revival / Top Gainers + browser notifications + PWA install
function revivalTable(title,rows,full){
  if(!rows.length)return `<h3>${title} (0)</h3><p>None right now.</p>`;
  return `<h3>${title} (${rows.length})</h3><table class="revival"><tr><th>Instrument</th><th>Price</th><th>24h</th><th>Volume (USDT / base)</th><th>Volume surge</th><th>Recent high</th>${full?'<th>Revival score</th><th>Reasons</th>':''}</tr>
  ${rows.map(r=>`<tr><td><a href="#" onclick="analyze('${esc(r.symbol)}');return false">${esc(r.symbol)}</a> ${assetBadge(r.symbol,r)} ${r.perp?'<span class="badge">PERP</span>':''} ${r.spot?'<span class="badge">SPOT</span>':''}<br><span class="sub">gainer #${r.gainRank??'—'}</span></td>
  <td>${fmt(r.price)}</td><td class="${r.change24h>=0?'pos':'neg'}">${r.change24h==null?'—':'+'+r.change24h.toFixed(2)+'%'}</td>
  <td>${money(r.usdtVolume)}<br><span class="sub">${r.coinVolume==null?'—':Number(r.coinVolume).toLocaleString(undefined,{maximumFractionDigits:0})} ${r.symbol}</span></td>
  <td>${r.volumeMultiple==null?'—':'<b>'+r.volumeMultiple+'×</b> prior avg'}${full&&r.priorAvgDailyVolume!=null?`<br><span class="sub">was ~${money(r.priorAvgDailyVolume)}/day</span>`:''}</td>
  <td>${r.isNewRecentHigh?'<span class="pos"><b>New recent high</b></span>':r.distanceToRecentHighPct==null?'—':Math.abs(r.distanceToRecentHighPct).toFixed(1)+'% below recent high'}</td>
  ${full?`<td><span class="score ${r.revivalScore>=60?'hot':''}">${r.revivalScore}/100</span></td><td>${(r.reasons||[]).map(esc).join('<br>')}</td>`:''}</tr>`).join('')}</table>`;
}
function earlyTable(rows){
  if(!rows||!rows.length)return `<h3>Early activity — quiet instruments waking up (0)</h3><p>None right now. Quiet coins, tokens and stocks/TradeFi are checked automatically every 10 minutes while this page/app is open.</p>`;
  return `<h3>Early activity — quiet instruments waking up (${rows.length})</h3>
  <p class="sub">First 15m volume/activity in dead or quiet instruments (each named coin, token or Stock/TradeFi by type), before the top gainers page. Whale-size = one 15m candle with whale-size notional vs the instrument's quiet average (volume proxy only, not verified whale-wallet tracking).</p>
  <table class="revival"><tr><th>Instrument</th><th>Stage</th><th>Price</th><th>Move so far</th><th>15m volume spike</th><th>Volume (USDT / base)</th><th>Early score</th><th>Reasons</th></tr>
  ${rows.map(r=>`<tr><td><a href="#" onclick="analyze('${esc(r.symbol)}');return false">${esc(r.symbol)}</a> ${assetBadge(r.symbol,r)} ${r.perp?'<span class="badge">PERP</span>':''} ${r.spot?'<span class="badge">SPOT</span>':''}${r.whaleSize?'<br><span class="badge">WHALE-SIZE VOLUME</span>':''}</td>
  <td><b>${esc(r.stage)}</b></td><td>${fmt(r.price)}</td>
  <td class="${r.change24h>=0?'pos':'neg'}">${r.change24h==null?'—':(r.change24h>=0?'+':'')+r.change24h.toFixed(2)+'%'} 24h<br><span class="sub">${r.move1hPct>=0?'+':''}${r.move1hPct}% last hour</span></td>
  <td><b>${r.spikeMultiple}×</b> quiet 15m avg<br><span class="sub">peak candle ${money(r.peakCandleUsdt)} · was ~${money(r.quietBaseline15mUsdt)}/15m (~${money(r.priorDailyEstUsdt)}/day)</span></td>
  <td>${money(r.usdtVolume)}<br><span class="sub">${r.coinVolume==null?'—':Number(r.coinVolume).toLocaleString(undefined,{maximumFractionDigits:0})} ${r.symbol}</span></td>
  <td><span class="score ${r.earlyScore>=55?'hot':''}">${r.earlyScore}/100</span></td>
  <td>${(r.reasons||[]).map(esc).join('<br>')}</td></tr>`).join('')}</table>`;
}
let lastRevivalData=null;
function renderRevival(d){
  lastRevivalData=d;
  const filter=($('#revival-type-filter')||{}).value||'all';
  const f=rows=>(rows||[]).filter(r=>typeFilterMatch(r,filter));
  const listedText=d.listed!=null?` Listed: ${d.listed} instruments (${d.listedCrypto??'—'} crypto coins/tokens, ${d.listedStocks??'—'} stocks/TradeFi).`:'';
  $('#revival').innerHTML=`<p class="sub">${esc(d.rules)} Early-scanned ${d.earlyScanned??'—'} quiet instruments and ${d.scanned} revival candidates.${listedText} ${esc(d.note||'')}</p>`+
    earlyTable(f(d.early))+
    revivalTable('Quiet-instrument revival — quiet coins/tokens/stocks suddenly getting volume + hype',f(d.revival),true)+
    revivalTable('Top gainers (24h)',f(d.topGainers),false);
}
const revivalTypeFilter=$('#revival-type-filter');
if(revivalTypeFilter)revivalTypeFilter.onchange=()=>{if(lastRevivalData)renderRevival(lastRevivalData);};
let revivalBusy=false;
async function loadRevival(notify){
  if(revivalBusy)return;
  if(!notify&&lastRevivalCheck&&Date.now()-lastRevivalCheck<60000)return; // tab revisit: reuse fresh scan
  revivalBusy=true;
  if(!notify&&!$('#revival').innerHTML.trim())$('#revival').textContent='Scanning dead/quiet instruments for first 15m volume/activity…';
  lastRevivalCheck=Date.now();
  try{const d=await revivalScan(); renderRevival(d); await checkNewCoinAlerts(d);}
  catch(e){console.error('Revival check failed:',e);if(!notify)$('#revival').innerHTML='Error: '+esc(e.message)+' <button onclick="loadRevival(true)">Retry</button>';}
  finally{revivalBusy=false;}
}
window.loadRevival=loadRevival;$('#revival-refresh').onclick=()=>loadRevival(true); // manual refresh also notifies on new instruments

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
    ?'Browser alerts are ON (permission granted once — you will not be asked again). Automatic check every 10 minutes while the app/page is open or installed and running; a notification is sent when a NEW instrument enters the Early activity or Quiet-instrument revival list, or the Top gainers top 10 — named by type, e.g. Coin BTC, Token EDEN, Stock/TradeFi QCOM. Use "Send test notification" to verify alerts reach your notification bar. No alerts can be sent when fully closed (no push server; Chrome may also limit periodic background sync).'
    :Notification.permission==='denied'
    ?'Browser alerts are blocked. In Chrome: tap the lock/site icon in the address bar (or ⋮ menu → Settings → Site settings → Notifications), allow notifications for this site, then press Enable browser alerts again and use Send test notification to verify.'
    :'Press Enable browser alerts to allow Chrome/browser notifications. You will immediately get a confirmation test notification, then automatic checks every 10 minutes notify you when new early/revival/gainer instruments appear, named coin, token or Stock/TradeFi by type, while the app/page is open or installed and running. They cannot be sent when fully closed (no push server).';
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
    'Test notification: early quiet-instrument, revival and top-gainer alerts (named Coin / Token / Stock-TradeFi by type) will appear here in your notification bar. Automatic check every 10 minutes while the app is open/installed.',
    'crypto-analyzer-test');
  setNotifyEvent(ok?'Test notification sent at '+new Date().toLocaleTimeString()+' — check your notification bar. If nothing appeared, allow notifications for this site in Chrome site settings and check Android notification settings for Chrome.'
    :'Test notification could not be shown — see the error above.');
  return ok;
}
// NOTIFY-SELECT-START (pure logic, no DOM — unit-tested in Node)
// Decide which instruments are NEW in Early / Revival / Top-gainers-top-10 vs the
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
      if(last&&now-last.t<2*3600*1000&&score<(last.score||0)+15){overflow[cat].push(r.symbol);continue;} // 2h cooldown, score jump bypasses; stays unseen so it can notify later
      if(alerts.length>=(maxAlerts||3)){overflow[cat].push(r.symbol);continue;}
      picked.add(r.symbol); alerts.push({category:cat,row:r,score});
    }
  }
  const nextSeen={};
  for(const [cat] of cats)nextSeen[cat]=current[cat].filter(s=>!overflow[cat].includes(s));
  return{alerts,nextSeen,seeded:false};
}
// NOTIFY-SELECT-END
function alertText(a){return assetAlertText(a.category,a.row);}
async function checkNewCoinAlerts(d){
  let state=null; try{state=JSON.parse(localStorage.getItem('revivalSeenV2')||'null');}catch(e){}
  const now=Date.now();
  // Users of the old broken version already granted permission but have no
  // seen-list: treat current instruments as new so the fixed alerts actually fire.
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
    // old instruments; the confirmation test notification proves delivery.
  }
  for(const k of Object.keys(notified))if(now-(notified[k].t||0)>7*24*3600*1000)delete notified[k];
  try{localStorage.setItem('revivalSeenV2',JSON.stringify({seen:sel.nextSeen,notified,lastCheck:now}));}catch(e){}
  if(sent)setNotifyEvent(sent+' new-instrument notification(s) sent at '+new Date(now).toLocaleTimeString()+'.');
  else if(granted)setNotifyEvent('Last automatic check '+new Date(now).toLocaleTimeString()+': no new early/revival/top-10 gainer instruments since the previous check.');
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


// ---- Volume required for target prices (inside Deep Direction) ----
let lastVolumeTargets=null;
function volumeTargetsHtml(d){
  const vt=d.volumeTargets; lastVolumeTargets=vt||null;
  if(!vt)return '<h3>Volume required for target prices</h3><p>Not enough candle history to estimate.</p>';
  const row=r=>`<tr><td>${fmt(r.targetPrice)}</td><td class="${r.movePct>=0?'pos':'neg'}">${r.movePct>=0?'+':''}${r.movePct}%</td>
    <td><b>${money(r.estimatedTotal24hVolumeUsdt.typical)}</b><br><span class="sub">range ${money(r.estimatedTotal24hVolumeUsdt.low)} – ${money(r.estimatedTotal24hVolumeUsdt.high)}</span></td>
    <td>${money(r.estimatedAdditionalVolumeUsdt.typical)}<br><span class="sub">range ${money(r.estimatedAdditionalVolumeUsdt.low)} – ${money(r.estimatedAdditionalVolumeUsdt.high)}</span></td>
    <td>${r.multipleVsQuietAverage}× quiet avg<br><span class="sub">${r.multipleVsCurrent24h}× current 24h</span></td>
    <td>${esc(r.confidence)}</td></tr>`;
  return `<h3>Volume required to reach target prices — estimate</h3>
  <p>Current price <b>${fmt(vt.currentPrice)}</b> · Current 24h volume <b>${money(vt.current24hVolumeUsdt)}</b> (${vt.current24hCoinVolume==null?'—':Number(vt.current24hCoinVolume).toLocaleString()} ${esc(d.symbol)}) · Quiet-average day <b>${money(vt.quietAverageDailyVolumeUsdt)}</b> · Current volume is <b>${vt.currentMultipleVsQuiet}×</b> the quiet average.</p>
  <p class="sub">${esc(vt.model.formula)} ${esc(vt.model.basis)}</p>
  ${vt.workedExample?`<p>${esc(vt.workedExample)}</p>`:''}
  <table><tr><th>Target price</th><th>Move needed</th><th>Estimated total USDT volume required during the move</th><th>Additional volume above current 24h</th><th>Volume multiple</th><th>Confidence</th></tr>
  ${vt.targets.map(row).join('')}</table>
  <p><label>Custom target price <input id="deep-custom-target" type="number" step="any" min="0" placeholder="e.g. 0.12"></label>
  <button type="button" onclick="calcCustomVolumeTarget()">Calculate volume for custom target</button></p>
  <div id="deep-custom-result"></div>
  <p class="sub"><b>Estimate only — not a guarantee.</b> ${esc(vt.disclaimer)}</p>`;
}
window.calcCustomVolumeTarget=function(){
  const vt=lastVolumeTargets; const el=$('#deep-custom-result'); if(!vt||!el)return;
  const target=parseFloat(($('#deep-custom-target')||{}).value);
  if(!(target>0)||target===vt.currentPrice){el.textContent='Enter a target price above 0 and different from the current price.';return;}
  const model=target>vt.currentPrice?vt.model.up:vt.model.down;
  const move=Math.abs(Math.log(target/vt.currentPrice));
  const totalFor=a=>vt.quietAverageDailyVolumeUsdt*Math.max(0.05,Math.min(5000,move/a));
  const typical=totalFor(model.aTypical),low=totalFor(model.aStrong),high=totalFor(model.aWeak);
  const pctMove=((target/vt.currentPrice)-1)*100;
  el.innerHTML=`<p>Target <b>${fmt(target)}</b> (${pctMove>=0?'+':''}${pctMove.toFixed(2)}% from ${fmt(vt.currentPrice)}): estimated total USDT volume required during the move <b>${money(typical)}</b> (range ${money(low)} – ${money(high)}), additional above current 24h about <b>${money(Math.max(0,typical-vt.current24hVolumeUsdt))}</b>, about <b>${(typical/vt.quietAverageDailyVolumeUsdt).toFixed(2)}×</b> the quiet-average day. Confidence: ${esc(model.confidence)}. Estimate only — order-book depth and selling pressure can change this completely.</p>`;
};

// ---- Liquidation Calculator (separate section, incl. funding fee impact) ----
function renderLiquidation(){
  const el=$('#liq-result'); if(!el)return;
  const num=id=>parseFloat(($('#'+id)||{}).value);
  const preset=($('#liq-holding-preset')||{}).value;
  let holdingHours=num('liq-holding-hours');
  if(preset&&preset!=='custom'){holdingHours=parseFloat(preset);
    const h=$('#liq-holding-hours'); if(h&&document.activeElement!==h)h.value=holdingHours;}
  const r=liquidation({wallet:num('liq-wallet'),margin:num('liq-margin'),
    leverage:num('liq-leverage'),entryPrice:num('liq-entry'),
    maintenanceRatePct:num('liq-maintenance'),mode:$('#liq-mode').value,
    fundingRatePct:num('liq-funding-rate'),
    fundingIntervalHours:num('liq-funding-interval'),
    holdingHours});
  if(r.error){el.innerHTML=`<p class="neg"><b>${esc(r.error)}</b></p>`;return;}
  const sym=($('#liq-symbol').value||'BTC').toUpperCase();
  const f=r.funding;
  const signed$=v=>(v>0?'pays ':v<0?'receives ':'')+money(Math.abs(v));
  const row=x=>`<tr><td><b>${x.direction==='long'?'Long (up)':'Short (down)'}</b></td><td>${x.mode}</td>
    <td><b>${fmt(x.liquidationPrice)}</b></td><td>${x.moveToLiquidationPct}% ${x.direction==='long'?'down':'up'}</td>
    <td>${money(x.lossAtLiquidationUsdt)}</td><td>${money(x.remainingWalletUsdt)}</td></tr>`;
  const frow=x=>`<tr><td><b>${x.direction==='long'?'Long (up)':'Short (down)'}</b></td><td>${x.mode}</td>
    <td>${signed$(x.fundingPerIntervalUsdt)}<br><span class="sub">${Math.abs(x.fundingPerIntervalPctOfMargin)}% of margin / interval</span></td>
    <td>${signed$(x.cumulativeFundingUsdt)}<br><span class="sub">${Math.abs(x.cumulativeFundingPctOfMargin)}% of margin · ${Math.abs(x.cumulativeFundingPctOfWallet)}% of wallet</span></td>
    <td><b>${fmt(x.breakEvenPrice)}</b><br><span class="sub">${x.breakEvenMovePct>=0?'+':''}${x.breakEvenMovePct}% vs entry</span></td>
    <td><b>${fmt(x.adjustedLiquidationPrice)}</b><br><span class="sub">${x.adjustedMoveToLiquidationPct}% away after funding${x.fundingExhaustsBacking?' — funding alone exhausts backing/maintenance':''}</span></td>
    <td>${money(x.backingAfterFundingUsdt)}</td></tr>`;
  el.innerHTML=`
  <p>Position size: <b>${money(r.positionSizeUsdt)}</b> (${money(r.marginUsdt)} margin × ${r.leverage}×) ·
  Quantity: <b>${Number(r.quantity).toLocaleString(undefined,{maximumFractionDigits:6})} ${esc(sym)}</b> ·
  Entry: <b>${fmt(r.entryPrice)}</b> · Wallet: <b>${money(r.walletUsdt)}</b> · Maintenance rate: <b>${r.maintenanceRatePct}%</b> (editable — exchanges and tiers differ)</p>
  ${r.warnings.map(w=>`<p class="neg"><b>⚠️ ${esc(w)}</b></p>`).join('')}
  <table><tr><th>Direction</th><th>Margin mode</th><th>Estimated liquidation price</th><th>Move to liquidation</th><th>Loss at liquidation</th><th>Remaining wallet</th></tr>
  ${r.rows.map(row).join('')}</table>
  <p class="sub">Formulas: isolated long liquidation ≈ ${esc(r.formulas.isolatedLong)}; isolated short ≈ ${esc(r.formulas.isolatedShort)}; cross: ${esc(r.formulas.cross)}. In isolated mode only the margin used backs the position; in cross mode the whole wallet backs it, so liquidation is further away but can lose much more.</p>
  <h4>Funding fee impact — holding ${f.holdingHours}h (${f.payments} payment${f.payments===1?'':'s'} at ${f.ratePct}% every ${f.intervalHours}h)</h4>
  <p><b>${esc(f.whoPays)}</b> Current rate <b>${f.ratePct}% per ${f.intervalHours}h</b> = <b>${f.annualizedPct>=0?'+':''}${f.annualizedPct}% annualized</b> if unchanged. Long ${signed$(f.longPerIntervalUsdt)} per interval; short ${signed$(f.shortPerIntervalUsdt)} per interval, on this ${money(r.positionSizeUsdt)} position.</p>
  <table><tr><th>Direction</th><th>Margin mode</th><th>Funding per interval</th><th>Cumulative funding (${f.holdingHours}h)</th><th>Break-even price incl. funding</th><th>Adjusted liquidation after funding</th><th>Backing after funding</th></tr>
  ${r.rows.map(frow).join('')}</table>
  <h4>Funding over time (${esc($('#liq-mode').value)} margin, current rate held constant)</h4>
  <table><tr><th>Holding</th><th>Payments</th><th>Long cumulative funding</th><th>Short cumulative funding</th><th>Long adjusted liquidation</th><th>Short adjusted liquidation</th><th>Break-even price</th></tr>
  ${r.fundingTimeline.map(t=>`<tr><td>${esc(t.label)} (${t.hours}h)</td><td>${t.intervals}</td>
    <td>${signed$(t.longCumulativeFundingUsdt)}<br><span class="sub">${Math.abs(t.longFundingPctOfMargin)}% of margin</span></td>
    <td>${signed$(t.shortCumulativeFundingUsdt)}<br><span class="sub">${Math.abs(t.shortFundingPctOfMargin)}% of margin</span></td>
    <td>${fmt(t.longAdjustedLiquidationPrice)}${t.longFundingExhaustsBacking?' <b>funding-exhausted</b>':''}</td>
    <td>${fmt(t.shortAdjustedLiquidationPrice)}${t.shortFundingExhaustsBacking?' <b>funding-exhausted</b>':''}</td>
    <td>${fmt(t.longBreakEvenPrice)}</td></tr>`).join('')}</table>
  <p class="sub">Funding formula: ${esc(f.formula)} ${esc(f.assumptions)}</p>
  <h4>Profit / loss at price moves (${esc($('#liq-mode').value)} margin, capped at liquidation; after-funding columns include ${f.holdingHours}h of funding)</h4>
  <table><tr><th>Price move</th><th>Price</th><th>Long PnL</th><th>Long PnL after funding</th><th>Short PnL</th><th>Short PnL after funding</th></tr>
  ${r.pnlTable.map(p=>`<tr><td>${p.priceMovePct>=0?'+':''}${p.priceMovePct}%</td><td>${fmt(p.price)}</td>
    <td class="${p.longPnlUsdt>=0?'pos':'neg'}">${money(p.longPnlUsdt)}${p.longLiquidated?' <b>LIQUIDATED</b>':''}</td>
    <td class="${p.longPnlAfterFundingUsdt>=0?'pos':'neg'}">${money(p.longPnlAfterFundingUsdt)}</td>
    <td class="${p.shortPnlUsdt>=0?'pos':'neg'}">${money(p.shortPnlUsdt)}${p.shortLiquidated?' <b>LIQUIDATED</b>':''}</td>
    <td class="${p.shortPnlAfterFundingUsdt>=0?'pos':'neg'}">${money(p.shortPnlAfterFundingUsdt)}</td></tr>`).join('')}</table>
  <p class="sub"><b>Approximation only.</b> ${esc(r.disclaimer)}</p>`;
}
async function loadLiquidationPrice(){
  const sym=($('#liq-symbol').value||'BTC').trim().toUpperCase().replace(/USDT$/,'');
  $('#liq-symbol').value=sym;
  const status=$('#liq-price-status');
  try{
    const m=await fetchLiveMarket(sym);
    if(!(m.price>0))throw new Error('price not found');
    $('#liq-entry').value=m.price;
    let fundingNote=' No live funding rate found (spot-only instrument?) — type the funding rate manually.';
    if(m.funding!=null&&isFinite(m.funding)){
      const fr=$('#liq-funding-rate'); if(fr)fr.value=+(m.funding*100).toFixed(6);
      fundingNote=' Live funding rate loaded: '+(m.funding*100).toFixed(4)+'% per interval ('+(m.funding>0?'longs pay shorts':m.funding<0?'shorts pay longs':'neither side pays')+') — editable; interval defaults to 8h, change it if this instrument funds every 4h/1h.';
    }
    if(status)status.textContent='Live '+sym+' price loaded: '+fmt(m.price)+' — you can also type any manual entry price.'+fundingNote;
  }catch(e){
    if(status)status.textContent='Could not load live price/funding for '+sym+' ('+e.message+'). Type the entry price and funding rate manually — the calculator works offline/manual too.';
  }
  renderLiquidation();
}
function initLiquidation(){
  if(!$('#liq-result'))return;
  ['liq-wallet','liq-margin','liq-leverage','liq-entry','liq-maintenance','liq-mode','liq-direction',
   'liq-funding-rate','liq-funding-interval','liq-holding-preset','liq-holding-hours']
    .forEach(id=>{const n=$('#'+id);if(n)n.addEventListener('input',renderLiquidation);if(n)n.addEventListener('change',renderLiquidation);});
  const fetchBtn=$('#liq-fetch'); if(fetchBtn)fetchBtn.onclick=loadLiquidationPrice;
  const form=$('#liq-form'); if(form)form.onsubmit=e=>{e.preventDefault();loadLiquidationPrice();};
  renderLiquidation();
  loadLiquidationPrice(); // default example: BTC live price + funding, $100 wallet, $10 margin, 150x
}

async function fetchLiveMarket(sym){
  const list=await allCoins(); const c=list.find(x=>x.symbol===sym);
  if(c&&c.price>0)return{price:c.price,funding:c.funding??null};
  throw new Error('instrument not in Binance/Gate.io USDT listings');
}
async function fetchLivePrice(sym){return (await fetchLiveMarket(sym)).price;}

initLiquidation();
renderRecent();renderWatch();runAnalyze('BTC');
