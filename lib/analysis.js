'use strict';
const I=require('./indicators');
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function analyzeCandles(candles,opts={}){
  candles=(candles||[]).filter(c=>c&&isFinite(c.c)&&c.c>0&&isFinite(c.h)&&isFinite(c.l));
  if(candles.length<30)throw new Error('Not enough candle history for this coin/timeframe ('+candles.length+' candles).');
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
  if(opts.mtf&&opts.mtf.length){const prelim=S.reduce((s,x)=>s+x.vote*x.weight,0)/S.reduce((s,x)=>s+x.weight,0);
    const agree=opts.mtf.filter(v=>(v.bullish>=50)===(prelim>=0)).length;
    add('Multi-timeframe agreement',(agree/opts.mtf.length-0.5)*2*(prelim>=0?1:-1),2,
      opts.mtf.map(v=>v.tf+' '+v.bullish+'% bullish').join(' · '));}
  const wsum=S.reduce((s,x)=>s+x.weight,0),score=S.reduce((s,x)=>s+x.vote*x.weight,0)/wsum;
  const bullish=Math.round(clamp(50+score*45,5,95));
  // Probability ladder: strong levels first, filled with ATR steps; chance decays with distance, tilted by score
  function ladder(dir){const out=[];const lv=levels.filter(l=>(dir>0?l.price>price:l.price<price)&&Math.abs(l.price-price)<=6*a).sort((x,y)=>dir>0?x.price-y.price:y.price-x.price);
    for(const l of lv.slice(0,4))out.push({price:l.price,touches:l.touches});
    let step=1;while(out.length<4&&step<40){const p=price+dir*a*step*1.5;if(p>0&&!out.some(o=>Math.abs(o.price-p)<0.4*a))out.push({price:p,touches:0});step++;}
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
module.exports={analyzeCandles,levelState};
