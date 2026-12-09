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
console.log('smoke tests passed');
