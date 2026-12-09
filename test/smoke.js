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

console.log('smoke tests passed');
