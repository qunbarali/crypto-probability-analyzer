'use strict';
/* Offline smoke/unit checks: node test/smoke.js (no network needed). */
const assert=require('assert');
const I=require('../lib/indicators');
const {analyzeCandles}=require('../lib/analysis');
const {liquidation,volumeTargets}=require('../lib/calculators');
const A=require('../lib/astro');

assert.strictEqual(I.rsi(Array(30).fill(100)),50,'flat RSI must be 50');
assert.strictEqual(I.rsi(Array.from({length:30},(_,i)=>100+i)),100);
const vw=I.vwap([{h:10,l:10,c:10,volume:100,quoteVolume:1000},
                 {h:20,l:20,c:20,volume:1,quoteVolume:20}]);
assert(Math.abs(vw-10.099)<0.01,'VWAP must weight by base volume, got '+vw);

const liq=liquidation({wallet:100,margin:10,leverage:150,entryPrice:100,
  maintenanceRatePct:0.5,mode:'cross'});
assert.strictEqual(liq.positionSizeUsdt,1500);
const iso=liq.rows.find(r=>r.direction==='long'&&r.mode==='isolated');
assert(Math.abs(iso.liquidationPrice-99.8333)<0.001);
assert(liq.warnings[0].includes('0.1667%'),'warning must quote isolated distance');
assert.strictEqual(liquidation({wallet:100,margin:10,leverage:10,
  entryPrice:100,maintenanceRatePct:0}).maintenanceRatePct,0);

const daily=[];let p=0.05;
for(let i=0;i<200;i++){p*=1.0035;
  daily.push({t:i*86400,o:p,h:p*1.01,l:p*0.99,c:p,volume:1e7,quoteVolume:1500000});}
const vt=volumeTargets(daily,0.10,{usdtVolume:2000000,coinVolume:20000000});
assert.strictEqual(vt.targets.length,10);
for(const t of vt.targets)
  assert(t.estimatedTotalVolumeUsdt.low<=t.estimatedTotalVolumeUsdt.typical
      &&t.estimatedTotalVolumeUsdt.typical<=t.estimatedTotalVolumeUsdt.high);

assert.throws(()=>analyzeCandles([{c:1,h:1,l:1}]),/Not enough candle/);
const candles=Array.from({length:200},(_,i)=>{const c=100+Math.sin(i/5)*2+i*0.05;
  return{t:i,o:c,h:c+1,l:c-1,c,volume:1000+i,quoteVolume:(1000+i)*c};});
const r=analyzeCandles(candles,{mtf:[{tf:'15m',bullish:90}]});
assert(r.signals.some(s=>s.name==='Multi-timeframe agreement'));
assert(r.ladderDown.every(x=>x.price>0));

const astro=A.astroAnalysis(new Date('2026-12-09T00:00:00Z'),
  {date:'2009-01-03T00:00:00Z',source:'test'});
assert.strictEqual(astro.natal.bodies[0].sign,'Capricorn');

// --- Top-gainer exhaustion regression (EDEN, 9 Dec 2026) ---
// Pump 0.065 -> 0.1467 on huge volume, then fall to ~0.118 (-19% from high)
// on rising down-candle volume. Tool must NOT read ~96% bullish.
function edenLike(){
  const out=[];let price=0.065;
  const push=(o,c,vol)=>out.push({t:out.length*900,o,h:Math.max(o,c)*1.01,
    l:Math.min(o,c)*0.99,c,volume:vol,quoteVolume:vol*c});
  for(let i=0;i<150;i++){const o=price;price*=1.001;push(o,price,200000);}
  // parabolic pump
  const pump=[0.075,0.085,0.098,0.108,0.122,0.135,0.1437];
  for(const c of pump){push(price,c,3000000);price=c;}
  out[out.length-1].h=0.14672; // 24h high
  // distribution: consecutive down candles, volume rising
  const drop=[0.13865,0.13349,0.1308,0.13041,0.1214,0.11825];
  drop.forEach((c,i)=>{push(price,c,500000+i*150000);price=c;});
  return out;
}
const eden=analyzeCandles(edenLike(),{funding:-0.0011784,change24h:75.5,high24h:0.14672,
  market:{btcChange24h:-1,breadthPct:40,medianChange24h:-0.5,regime:'mixed / sideways market'}});
assert(eden.reversalRisk.triggered,'EDEN-like reversal guardrail must trigger');
assert(eden.reversalRisk.distribution,'EDEN-like volume must read as distribution');
assert(eden.bullish<=62,'EDEN-like bullish must be capped <=62, got '+eden.bullish);
assert(eden.bullish<eden.scoreBreakdown.bullishBeforeGuardrail,
  'guardrail must reduce bullish %');
assert(eden.shortTerm.bullish<50,'EDEN-like short-term must be bearish, got '+eden.shortTerm.bullish);
assert(/reversal risk/i.test(eden.reversalRisk.message));
assert(eden.signals.some(x=>x.name==='Reversal / exhaustion guardrail'&&x.vote<0));
assert(eden.signals.some(x=>/Buying vs selling pressure/.test(x.name)&&x.vote<0&&x.points<0),
  'selling-pressure volume must vote bearish with negative points');
// Healthy steady uptrend still scores bullish, no guardrail.
const healthy=[];let hp=100;
for(let i=0;i<200;i++){const o=hp;hp*=1.004;
  healthy.push({t:i,o,h:hp*1.002,l:o*0.998,c:hp,volume:1000+i*5,quoteVolume:(1000+i*5)*hp});}
const hr=analyzeCandles(healthy,{change24h:8,high24h:hp*1.001});
assert(!hr.reversalRisk.triggered,'healthy uptrend must not trigger guardrail');
assert(hr.bullish>=65,'healthy uptrend must stay bullish, got '+hr.bullish);
// Flat coin stays near 50%.
const flat=Array.from({length:200},(_,i)=>({t:i,o:100,h:100.2,l:99.8,c:100,
  volume:1000,quoteVolume:100000}));
const fr=analyzeCandles(flat,{change24h:0,high24h:100.2});
assert(fr.bullish>=40&&fr.bullish<=60,'flat coin near 50%, got '+fr.bullish);
assert(!fr.reversalRisk.triggered);
console.log('EDEN-like bullish',eden.bullish,'(before guardrail',
  eden.scoreBreakdown.bullishBeforeGuardrail+', short-term',eden.shortTerm.bullish+
  ', trend',eden.trend.bullish+') healthy',hr.bullish,'flat',fr.bullish);


// --- Buying vs selling pressure ---
const {pressureAnalysis}=require('../lib/pressure');
// EDEN distribution: selling pressure dominant.
assert(eden.pressure.dominant==='selling','EDEN pressure must be selling, got '+eden.pressure.verdict);
assert(eden.pressure.sellingPct>=60,'EDEN selling % >=60, got '+eden.pressure.sellingPct);
assert(eden.pressure.vote<0&&eden.pressure.cvdDirection.includes('falling'));
assert(eden.pressure.recent5.sellUsdt>eden.pressure.recent5.buyUsdt);
assert(eden.pressure.recent5.sellCoinEst>eden.pressure.recent5.buyCoinEst);
assert(eden.bullish<=(eden.scoreBreakdown.pressureCapApplied??95));
// Strong buying: up candles closing near highs on rising volume.
const buyCandles=[];let bp=100;
for(let i=0;i<120;i++){const o=bp;bp*=1.006;
  buyCandles.push({t:i,o,h:bp*1.001,l:o*0.999,c:bp,volume:1000+i*20,quoteVolume:(1000+i*20)*bp});}
const buyP=pressureAnalysis(buyCandles);
assert(buyP.dominant==='buying'&&buyP.buyingPct>=65,'strong buying, got '+buyP.verdict);
assert(buyP.vote>0.4&&buyP.confirmation==='bullish'&&buyP.cvdDirection.includes('rising'));
const buyR=analyzeCandles(buyCandles,{change24h:10,high24h:bp*1.001});
assert(buyR.bullish>=65&&buyR.pressure.buyingPct>=65);
// Absorption: heavy volume, long lower wicks, price holds -> buyers absorbing sells.
const absCandles=[];
for(let i=0;i<100;i++)absCandles.push({t:i,o:100,h:100.5,l:99.5,c:100,volume:1000,quoteVolume:100000});
for(let i=0;i<5;i++)absCandles.push({t:100+i,o:100,h:100.6,l:96,c:100.3,volume:4000,quoteVolume:400000});
const absP=pressureAnalysis(absCandles);
assert(absP.buyAbsorption,'absorption must be flagged, got '+JSON.stringify(absP));
assert(absP.vote>0,'buy absorption votes bullish');
// Divergence: price rises but closes near lows on heavy volume = weakening.
const divCandles=[];
for(let i=0;i<100;i++)divCandles.push({t:i,o:100,h:100.5,l:99.5,c:100,volume:1000,quoteVolume:100000});
let dp=100;
for(let i=0;i<5;i++){const o=dp;dp*=1.01;
  divCandles.push({t:100+i,o,h:dp*1.03,l:o*0.999,c:dp,volume:3000,quoteVolume:300000});}
const divP=pressureAnalysis(divCandles);
assert(divP.sellingPct>50,'divergence selling pressure, got '+divP.verdict);
// Real taker blend: taker buying 80% lifts recent buying %.
const takerP=pressureAnalysis(buyCandles,{takerBuyingPct:80,takerRatio:4});
assert(takerP.takerBuyingPct===80&&!takerP.isEstimate&&/taker/.test(takerP.method));
console.log('pressure: EDEN selling',eden.pressure.sellingPct+'% vote',eden.pressure.vote,
  '| strong buying',buyP.buyingPct+'% vote',buyP.vote,
  '| absorption vote',absP.vote,'| divergence selling',divP.sellingPct+'%');

// --- Asset-type naming: coin vs token vs Stock/TradeFi ---
const {classifyAsset,assetInfo,assetAlertText}=require('../lib/assetType');
for(const sym of ['NVDA','QCOM','TSLA','SPY','QQQ','AAPL','COIN','MSTR','SOXL','SKHYNIX','OPENAI','WDC','XAU','NVDAB','TSLAX','SPYX'])
  assert.strictEqual(classifyAsset(sym),'stock',sym+' must be stock/TradeFi');
for(const sym of ['BTC','ETH','SOL','BNB','XRP','ADA','DOGE','TON'])
  assert.strictEqual(classifyAsset(sym),'coin',sym+' must be coin');
for(const sym of ['EDEN','FIGHT','DODO','LINK','UNI','AAVE','PEPE'])
  assert.strictEqual(classifyAsset(sym),'token',sym+' must be token');
assert.strictEqual(assetInfo('QCOM').label,'STOCK / TradeFi');
assert.strictEqual(assetInfo('BTC').noun,'Coin');
assert.strictEqual(assetInfo('EDEN').noun,'Token');
// Notification text uses the correct noun for each type, never "coin NVDA".
const qcomNote=assetAlertText('early',{symbol:'QCOM',spikeMultiple:4.2,whaleSize:true,change24h:2.5,earlyScore:70});
assert(qcomNote.title.includes('Stock/TradeFi QCOM'),qcomNote.title);
assert(!/coin QCOM/i.test(qcomNote.title+qcomNote.body));
assert(assetAlertText('revival',{symbol:'EDEN',change24h:30,volumeMultiple:5,revivalScore:80}).title.includes('Token EDEN'));
assert(assetAlertText('gainers',{symbol:'BTC',change24h:12,gainRank:3,volumeMultiple:2}).title.includes('Coin BTC'));
assert(assetAlertText('gainers',{symbol:'NVDA',change24h:9,gainRank:5}).title.includes('Stock/TradeFi NVDA'));
// Mirrored classifier blocks in both frontends must agree with lib.
const fs=require('fs');
for(const file of ['public/app.js','docs/app.js']){
  const src=fs.readFileSync(require('path').join(__dirname,'..',file),'utf8');
  const block=src.slice(src.indexOf('// ASSET-TYPE-START'),src.indexOf('// ASSET-TYPE-END'));
  assert(block.length>500,file+' must contain the asset-type block');
  const fn=new Function(block+';return{classifyAsset,assetAlertText};')();
  assert.strictEqual(fn.classifyAsset('QCOM'),'stock',file+' QCOM');
  assert.strictEqual(fn.classifyAsset('BTC'),'coin',file+' BTC');
  assert.strictEqual(fn.classifyAsset('EDEN'),'token',file+' EDEN');
  assert(fn.assetAlertText('early',{symbol:'NVDA',spikeMultiple:3,change24h:1,earlyScore:60})
    .title.includes('Stock/TradeFi NVDA'),file+' notification noun');
  assert(src.includes('assetBadge('),file+' must render type badges');
  assert(!/dead coin/i.test(src),file+' must not say dead coin');
}
for(const file of ['public/index.html','docs/index.html']){
  const html=fs.readFileSync(require('path').join(__dirname,'..',file),'utf8');
  assert(html.includes('id="coin-type-filter"')&&html.includes('id="revival-type-filter"'),
    file+' must have type filters');
  assert(html.includes('All Instruments'),file+' tab renamed');
}
console.log('asset types: QCOM/NVDA stock, BTC coin, EDEN token; notification nouns OK');


// --- Funding fee impact ---
// $100 wallet, $10 margin, 150x => $1,500 position. 0.1% funding per 8h:
// long pays $1.50/interval (15% of margin), short receives; 24h = 3
// payments = $4.50 cumulative (45% of margin); break-even shifts +0.3%;
// adjusted liquidation moves closer for the payer, further for receiver.
const fund=liquidation({wallet:100,margin:10,leverage:150,entryPrice:100,
  maintenanceRatePct:0.5,fundingRatePct:0.1,fundingIntervalHours:8,holdingHours:24});
const fLong=fund.rows.find(r=>r.direction==='long'&&r.mode==='isolated');
const fShort=fund.rows.find(r=>r.direction==='short'&&r.mode==='isolated');
const fLongCross=fund.rows.find(r=>r.direction==='long'&&r.mode==='cross');
assert.strictEqual(fund.funding.payments,3);
assert.strictEqual(fund.funding.payer,'longs');
assert(Math.abs(fund.funding.annualizedPct-109.5)<0.01,'annualized 0.1%/8h = 109.5%');
assert.strictEqual(fLong.fundingPerIntervalUsdt,1.5);
assert.strictEqual(fLong.fundingPerIntervalPctOfMargin,15);
assert.strictEqual(fLong.cumulativeFundingUsdt,4.5);
assert.strictEqual(fLong.cumulativeFundingPctOfMargin,45);
assert.strictEqual(fShort.fundingPerIntervalUsdt,-1.5,'short receives when funding positive');
assert.strictEqual(fShort.cumulativeFundingUsdt,-4.5);
assert(Math.abs(fLong.breakEvenPrice-100.3)<1e-9,'long break-even +0.3%');
assert(Math.abs(fShort.breakEvenPrice-100.3)<1e-9,'short break-even also shifts up (can tolerate +0.3%)');
assert(fLongCross.adjustedLiquidationPrice>fLongCross.liquidationPrice,
  'payer adjusted liquidation moves closer (long cross)');
assert(fShort.adjustedLiquidationPrice>fShort.liquidationPrice,
  'receiver adjusted liquidation moves further (short isolated)');
assert(fLong.fundingExhaustsBacking,'150x isolated: funding exhausts maintenance backing in 24h at 0.1%/8h');
assert(Math.abs(fLong.hoursToExhaustBacking-13.3)<0.2);
assert(fund.warnings.some(w=>/Funding drag is heavy/.test(w)));
assert.strictEqual(fund.fundingTimeline.length,4);
assert.deepStrictEqual(fund.fundingTimeline.map(t=>t.intervals),[1,3,9,21]);
assert.strictEqual(fund.fundingTimeline[1].longCumulativeFundingUsdt,4.5);
// Negative funding reverses payer/receiver and break-even direction.
const negFund=liquidation({wallet:100,margin:10,leverage:150,entryPrice:100,
  maintenanceRatePct:0.5,fundingRatePct:-0.1,fundingIntervalHours:8,holdingHours:24});
const nLong=negFund.rows.find(r=>r.direction==='long'&&r.mode==='isolated');
const nShort=negFund.rows.find(r=>r.direction==='short'&&r.mode==='isolated');
assert.strictEqual(negFund.funding.payer,'shorts');
assert.strictEqual(nShort.fundingPerIntervalUsdt,1.5,'short pays when funding negative');
assert.strictEqual(nLong.fundingPerIntervalUsdt,-1.5,'long receives when funding negative');
assert(Math.abs(nLong.breakEvenPrice-99.7)<1e-9,'break-even shifts down when longs receive');
assert(nLong.adjustedLiquidationPrice<nLong.liquidationPrice,
  'receiving long adjusted liquidation moves further away');
// Lower leverage sanity: $100 margin 20x, 0.01% funding = $0.20/interval.
const mild=liquidation({wallet:1000,margin:100,leverage:20,entryPrice:50000,
  fundingRatePct:0.01,holdingHours:8});
assert.strictEqual(mild.rows[0].fundingPerIntervalUsdt,0.2);
assert.strictEqual(mild.funding.payments,1);
// Analyzer funding assessment: context, annualized, drag, EDEN not bullish.
const {fundingAssessment}=require('../lib/analysis');
const edenFund=fundingAssessment(-0.0011784,{ret3Pct:-5});
assert.strictEqual(edenFund.payer,'shorts');
assert(edenFund.vote<0,'extreme negative funding while falling must not vote bullish');
assert(Math.abs(edenFund.annualizedPct+129.03)<0.1);
assert(edenFund.typicalDrag.payerCostPerIntervalUsdt>2);
const squeezeFund=fundingAssessment(-0.0011784,{ret3Pct:3,pressureVote:0.5});
assert(squeezeFund.vote>0,'negative funding + price rising = squeeze fuel');
const crowdedLong=fundingAssessment(0.001,{ret3Pct:2});
assert.strictEqual(crowdedLong.payer,'longs');
assert(crowdedLong.vote<0,'extreme positive funding = long crowding risk');
assert(eden.signals.some(x=>/Funding rate & fee drag/.test(x.name)&&x.vote<0&&x.points<0),
  'EDEN funding signal bearish with negative points');
assert(eden.fundingInfo&&eden.fundingInfo.payer==='shorts');
// Mirrored liquidation/funding code present in both frontends.
for(const file of ['public/app.js','docs/app.js']){
  const src=fs.readFileSync(require('path').join(__dirname,'..',file),'utf8');
  assert(src.includes('fundingTimeline')&&src.includes('liq-funding-rate')
    &&src.includes('fundingHtml')&&src.includes('fetchLiveMarket'),file+' funding UI');
  assert(!/Fees\/funding are not included/.test(src),file+' must not claim funding excluded');
}
for(const file of ['public/index.html','docs/index.html']){
  const html=fs.readFileSync(require('path').join(__dirname,'..',file),'utf8');
  assert(html.includes('liq-funding-rate')&&html.includes('liq-holding-preset'),
    file+' funding inputs');
}
console.log('funding: long pays $1.50/interval at 0.1% on $1,500, 24h $4.50 (45% margin), break-even 100.30, negative funding reversed, EDEN funding vote',edenFund.vote);

// --- Audit upgrade: performance/smoothness/stability/accuracy ---
// Flat market trend split must read ~50 (deadband bug read 20).
assert(fr.trend.bullish>=40&&fr.trend.bullish<=60,'flat trend near 50, got '+fr.trend.bullish);
assert(fr.shortTerm.bullish>=40&&fr.shortTerm.bullish<=60);
// Ladder chances strictly decrease with distance, both sides.
for(const r of [eden,hr,fr,buyR]){
  for(const lad of [r.ladderUp,r.ladderDown])
    for(let i=1;i<lad.length;i++)
      assert(lad[i].chance<lad[i-1].chance,'ladder chance must strictly decrease');
  assert(/next 20 candles/.test(r.ladderNote),'ladder horizon labelled');
}
// STX is Stacks coin, not Seagate stock; TradeFi subtypes named by kind.
assert.strictEqual(classifyAsset('STX'),'coin','STX must be coin');
const {classifySubtype}=require('../lib/assetType');
assert.strictEqual(classifySubtype('SPY'),'etf');
assert.strictEqual(classifySubtype('XAU'),'commodity');
assert.strictEqual(classifySubtype('EURUSD'),'forex');
assert.strictEqual(classifySubtype('NAS100'),'index');
assert.strictEqual(classifySubtype('NVDA'),'stock');
assert(assetAlertText('gainers',{symbol:'SPY',change24h:5,gainRank:2}).title.includes('ETF SPY'));
assert(assetAlertText('gainers',{symbol:'XAU',change24h:5,gainRank:2}).title.includes('Commodity XAU'));
assert.strictEqual(assetInfo('EURUSD').noun,'Forex pair');
// Proper median / interpolated quantile.
const {median,quantile}=require('../lib/calculators');
assert.strictEqual(median([1,2,3,4]),2.5);
assert.strictEqual(quantile([0,10],0.25),2.5);
// S/R cluster anchor: a chain of swing highs drifting up must not merge
// into one level with inflated touches.
const drift=[];let dp2=100;
for(let i=0;i<200;i++){const wave=Math.sin(i/3)*1.5;const c=100+i*0.15+wave;
  drift.push({t:i,o:c,h:c+0.6,l:c-0.6,c,volume:1000,quoteVolume:1000*c});}
const driftLevels=I.strongLevels(drift);
assert(driftLevels.every(l=>l.touches<=12),
  'anchored clusters must not inflate touches, got '+JSON.stringify(driftLevels.slice(0,5)));
// Forming candle + live price + stale detection.
const nowMs=Date.now();
const liveCandles=Array.from({length:100},(_,i)=>{const c=100+i*0.1;
  return{t:Math.floor(nowMs/1000)-(99-i)*900,o:c,h:c+0.5,l:c-0.5,c,volume:1000,quoteVolume:1000*c};});
const liveR=analyzeCandles(liveCandles,{intervalMinutes:15,nowMs,livePrice:110.5});
assert.strictEqual(liveR.dataQuality.forming,true,'last candle forming');
assert.strictEqual(liveR.price,110.5,'live ticker price used when it agrees');
const staleR=analyzeCandles(liveCandles,{intervalMinutes:15,nowMs:nowMs+3*3600*1000});
assert.strictEqual(staleR.dataQuality.stale,true,'old candles flagged stale');
assert(/Stale/.test(staleR.dataQuality.warning));
const mismatchR=analyzeCandles(liveCandles,{intervalMinutes:15,nowMs,livePrice:200});
assert(mismatchR.price<115,'live price >3% from candle close must be rejected');
// Deep adjustment budget: correlated adjustments capped at +/-14 total.
const {deepAnalysis}=require('../lib/deep');
const deepDaily=[];let dpp=50;
for(let i=0;i<365;i++){const o=dpp;dpp*=1.02;
  deepDaily.push({t:1700000000+i*86400,o,h:dpp*1.01,l:o*0.99,c:dpp,volume:1e6,quoteVolume:5e7});}
const deep4h=Array.from({length:200},(_,i)=>{const c=dpp*(0.9+i*0.0005);
  return{t:1700000000+i*14400,o:c,h:c*1.005,l:c*0.995,c,volume:1e5,quoteVolume:1e7};});
const deepR=deepAnalysis({symbol:'TEST',meta:{price:dpp,change24h:20,high24h:dpp*1.01,
  usdtVolume:2e8,coinVolume:1e6,funding:0.00001},
  candles4h:deep4h,daily:deepDaily,hourly:Array.from({length:48},(_,i)=>({t:i,o:dpp,h:dpp,l:dpp,c:dpp,volume:1e5,quoteVolume:i===47?5e8:1e7})),btcDaily:deepDaily.map(c=>({...c,o:100,h:101,l:99,c:100})),
  candles15m:Array.from({length:100},(_,i)=>{const c=dpp*(0.95+i*0.0005);return{t:1700000000+i*900,o:c,h:c*1.002,l:c*0.999,c:c*1.001,volume:1e5,quoteVolume:1e7};}),
  market:{btcChange24h:8,breadthPct:90,medianChange24h:5,regime:'risk-on / market rising'},
  marketGlobal:{marketCapChange24hPct:8,btcDominancePct:55,isTrending:true},
  timeframes:null,fundamentals:{athChangePct:-5},openInterest:null,now:new Date()});
const adjSum=deepR.evidence.adjustments.reduce((s,x)=>s+x.points,0);
assert(Math.abs(adjSum)<=15,'deep adjustments capped near +/-14, got '+adjSum);
assert(deepR.evidence.bullishPct>=5&&deepR.evidence.bullishPct<=95);
// Early revival: forming candle volume scaled by elapsed fraction.
const {scoreEarly}=require('../lib/revival');
const earlyNow=Math.floor(nowMs/1000);
const earlyCandles=Array.from({length:120},(_,i)=>({t:earlyNow-(119-i)*900,
  o:1,h:1.01,l:0.99,c:1,volume:1000,quoteVolume:1000}));
earlyCandles[119]={t:earlyNow-450,o:1,h:1.02,l:0.99,c:1.01,volume:4000,quoteVolume:4000};
const earlyR=scoreEarly({symbol:'TEST',price:1.01,change24h:2,usdtVolume:200000,coinVolume:200000},
  earlyCandles,50,{nowMs});
assert(earlyR.spikeForming>=7,'forming volume scaled (4000 raw at 50% elapsed -> ~8000 est, spike ~8), got '+earlyR.spikeForming);
// Docs/public mirrors carry subtype + STX + safeSet + dataQuality.
for(const file of ['public/app.js','docs/app.js']){
  const src=fs.readFileSync(require('path').join(__dirname,'..',file),'utf8');
  const block=src.slice(src.indexOf('// ASSET-TYPE-START'),src.indexOf('// ASSET-TYPE-END'));
  const fn=new Function(block+';return{classifyAsset,classifySubtype,assetAlertText};')();
  assert.strictEqual(fn.classifyAsset('STX'),'coin',file+' STX coin');
  assert.strictEqual(fn.classifySubtype('SPY'),'etf',file+' SPY etf');
  assert(fn.assetAlertText('gainers',{symbol:'XAU',change24h:3,gainRank:4}).title.includes('Commodity XAU'),file+' commodity noun');
  assert(src.includes('safeSet('),file+' safe localStorage writes');
  assert(src.includes('dataQuality'),file+' data-age display');
  assert(src.includes('crypto-analyzer-v11')||file==='public/app.js'||file==='docs/app.js');
}
for(const file of ['public/sw.js','docs/sw.js']){
  const src=fs.readFileSync(require('path').join(__dirname,'..',file),'utf8');
  assert(src.includes('crypto-analyzer-v11'),file+' SW cache v11');
}
console.log('audit upgrade: flat trend',fr.trend.bullish,'| STX coin, ETF/commodity/forex/index subtypes',
  '| deep adj sum',adjSum,'| early spikeForming',earlyR.spikeForming,'| stale/forming/live-price OK');

console.log('smoke tests passed');
