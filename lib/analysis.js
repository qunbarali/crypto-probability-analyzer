'use strict';
const I=require('./indicators');
const {pressureAnalysis}=require('./pressure');
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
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
  // Forming-candle handling: the last candle is still forming, so its volume
  // is partial. Scale it by elapsed fraction (capped) for volume-based
  // signals, and report data age/staleness instead of silently trusting it.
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
  // Fresher ticker price wins when it agrees with the candle close (within
  // 3% — a bigger gap means a different market or stale data, keep candle).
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
  // Calibration: when signals strongly disagree, pull the probability
  // toward 50% instead of printing false precision. Stale data shrinks too.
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
    // Reach chances must strictly fall as levels get further away.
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
// Level Watch state for one instrument on closed 4h candles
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
module.exports={analyzeCandles,levelState,exhaustionGuardrail,pressureAnalysis,fundingAssessment};
