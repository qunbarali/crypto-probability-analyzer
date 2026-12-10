'use strict';
/* Volume-required-for-target estimate + futures liquidation calculator.
   Both are transparent approximations, not guarantees / not financial advice. */
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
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

module.exports={volumeTargets,liquidation,median,quantile};
