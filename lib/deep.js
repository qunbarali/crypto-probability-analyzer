'use strict';
/* Deep Direction: evidence-based math/technical/fundamental analysis, with the
   astrological lean kept separate (max 10% in the combined view, clearly
   labelled). Astrology has no scientific evidence for predicting markets. */
const I=require('./indicators');
const {analyzeCandles,exhaustionGuardrail}=require('./analysis');
const {astroAnalysis}=require('./astro');
const {volumeTargets}=require('./calculators');
const {assetFields}=require('./assetType');
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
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
      `Market regime: BTC 24h ${input.market.btcChange24h==null?'—':input.market.btcChange24h.toFixed(2)+'%'}, breadth ${input.market.breadthPct==null?'—':input.market.breadthPct.toFixed(0)+'% of top-50 up'} (${input.market.regime}) — halved here, already scored in the base signals`);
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
    // Halved vs before: funding is already a scored base signal.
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
  // Adjustment budget: many adjustments are correlated (trend, relative
  // strength, regression, market...). Cap their total at ±14 points by
  // scaling, so stacked correlated adjustments cannot manufacture an
  // extreme probability. Individual points shown are the scaled ones.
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
module.exports={deepAnalysis,fibonacci,pivots,regression,volatility,volumeProfile,performance,whaleProxy,historyStats};
