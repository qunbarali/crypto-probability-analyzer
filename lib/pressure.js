'use strict';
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
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:0;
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
module.exports={pressureAnalysis,candleBuyShare,splitWindow};
