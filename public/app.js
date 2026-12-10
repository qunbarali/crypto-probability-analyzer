'use strict';
const $=s=>document.querySelector(s);
const fmt=n=>{if(n==null||!isFinite(n))return '—';const a=Math.abs(n);return a>=1000?Number(n).toLocaleString(undefined,{maximumFractionDigits:2}):a>=1?Number(n).toFixed(4):a>=0.01?Number(n).toFixed(6):Number(n).toPrecision(4);};
const safeParse=(key,fallback)=>{try{const v=JSON.parse(localStorage.getItem(key)||'null');return v==null?fallback:v;}catch(e){return fallback;}};
const safeSet=(key,value)=>{try{localStorage.setItem(key,typeof value==='string'?value:JSON.stringify(value));}catch(e){}};
const validSym=s=>/^[A-Z0-9]{1,20}$/.test(s||'');
const money=n=>(n==null||!isFinite(n))?'—':(n<0?'-$':'$')+Math.abs(Number(n)).toLocaleString(undefined,{maximumFractionDigits:Math.abs(n)<1?4:0});
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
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

async function api(path,externalSignal){const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),45000);
  if(externalSignal){if(externalSignal.aborted)ctrl.abort();else externalSignal.addEventListener('abort',()=>ctrl.abort(),{once:true});}
  try{const r=await fetch(path,{signal:ctrl.signal});const text=await r.text();
    let j=null;try{j=JSON.parse(text);}catch(e){}
    if(!r.ok)throw new Error((j&&j.error)||('Request failed ('+r.status+') — please retry.'));
    if(j==null)throw new Error('Unexpected server response — please retry.');
    return j;
  }catch(e){if(e.name==='AbortError')throw new Error('Request timed out — check connection and retry.');throw e;}
  finally{clearTimeout(timer);}}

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
let analyzeSeq=0,analyzeAbort=null;
async function analyze(sym){const seq=++analyzeSeq;if(analyzeAbort)analyzeAbort.abort();analyzeAbort=new AbortController();
  sym=(sym||$('#symbol').value).trim().toUpperCase().replace(/USDT$/,'');$('#symbol').value=sym;
  if(!validSym(sym)&&!/^[A-Z0-9 ]{2,30}$/.test(sym)){$('#result').textContent='Enter a valid instrument symbol or name, e.g. BTC, bitcoin, EDEN or NVDA.';return;}
  $('#result').setAttribute('aria-busy','true');if(!$('#result').innerHTML.trim())$('#result').textContent='Analyzing '+sym+'…';
  try{const d=await api(`/api/analyze?symbol=${encodeURIComponent(sym)}&tf=${$('#tf').value}`,analyzeAbort.signal);if(seq!==analyzeSeq)return;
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
  }catch(e){if(seq===analyzeSeq&&e.name!=='AbortError')$('#result').innerHTML='Error: '+esc(e.message)+' <button onclick="analyze()">Retry</button>';}finally{if(seq===analyzeSeq)$('#result').removeAttribute('aria-busy');}
}
const _analyzeCoin=analyze;window.analyze=sym=>{document.querySelector('[data-tab=analyzer]').click();_analyzeCoin(sym);};
$('#analyze-form').onsubmit=e=>{e.preventDefault();analyze();};
$('#tf').onchange=()=>analyze();

// Watchlist + breakout alerts feed (saved in your browser)
let watch=safeParse('watchlist',[]);if(!Array.isArray(watch))watch=[];watch=[...new Set(watch.filter(s=>validSym(s)))].slice(0,50);
let alerts=safeParse('alerts',[]);if(!Array.isArray(alerts))alerts=[];alerts=alerts.filter(a=>a&&validSym(a.symbol)).slice(0,100);
function saveWatch(){safeSet('watchlist',watch);renderWatch();}
function renderWatch(){$('#watchlist').innerHTML=watch.length?watch.map(s=>`<span class="chip" onclick="analyze('${esc(s)}')">${esc(s)} ${assetBadge(s)}</span><button onclick="removeWatch('${esc(s)}')">×</button>`).join(' '):'No instruments yet — add one from the Analyzer tab.';
  $('#alerts').innerHTML=alerts.length?alerts.slice(0,20).map(a=>`<div class="card"><b>${esc(assetName(a.symbol,a))}</b> ${assetBadge(a.symbol,a)} broke ${esc(a.kind)} at ${fmt(a.levelPrice)} — volume ${a.volumeMultiple}× average (${a.volumeConfirmed?'confirmed':'low / unconfirmed'}), ${a.touches} touches. <span class="sub">${esc(a.time)}</span></div>`).join(''):'No breakout alerts yet. Open Level Watch or press Refresh — new confirmed breaks of watchlist and most-traded instruments are saved here.';}
window.removeWatch=s=>{watch=watch.filter(x=>x!==s);saveWatch();};
$('#watch-add').onclick=()=>{const s=$('#symbol').value.trim().toUpperCase().replace(/USDT$/,'');if(!validSym(s)){$('#result').textContent='Enter a valid instrument symbol first, then add it to the watchlist.';return;}if(!watch.includes(s))watch.push(s);saveWatch();$('#result').insertAdjacentHTML('afterbegin',`<p class="sub">${esc(assetName(s))} added to watchlist.</p>`);};

// Level Watch
let levelsBusy=false,levelsLoadedAt=0;
async function loadLevels(force){if(levelsBusy)return;if(!force&&levelsLoadedAt&&Date.now()-levelsLoadedAt<60000)return;levelsBusy=true;$('#levels').setAttribute('aria-busy','true');if(!$('#levels').innerHTML.trim())$('#levels').textContent='Scanning…';
  try{const d=await api('/api/levels'+(watch.length?'?watch='+encodeURIComponent(watch.join(',')):''));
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
  try{const d=await api('/api/scan');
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
  try{const d=await api('/api/coins');coins=d.coins;coinsLoadedAt=Date.now();$('#coins-note').textContent=`${assetCountsText(coins)}. ${d.note}`;renderCoins();}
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
  try{const d=await api('/api/deep?symbol='+encodeURIComponent(q));if(seq!==deepSeq)return;
    $('#deep-symbol').value=d.symbol;renderDeep(d);}
  catch(e){if(seq===deepSeq)$('#deep-result').innerHTML='Error: '+esc(e.message)+' <button onclick="loadDeep()">Retry</button>';}
}
window.loadDeep=loadDeep;$('#deep-form').onsubmit=e=>{e.preventDefault();loadDeep();};
$('#deep-symbol').addEventListener('focus',async()=>{
  if(coins.length)return;
  try{const d=await api('/api/coins');coins=d.coins;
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
  try{const d=await api('/api/revival'); renderRevival(d); await checkNewCoinAlerts(d);}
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
  const d=await api('/api/coins'); const c=(d.coins||[]).find(x=>x.symbol===sym);
  if(c&&c.price>0)return{price:c.price,funding:c.funding??null};
  const a=await api('/api/analyze?symbol='+encodeURIComponent(sym)+'&tf=4h');
  return{price:a.price,funding:a.funding??null};
}
async function fetchLivePrice(sym){return (await fetchLiveMarket(sym)).price;}

initLiquidation();
renderRecent();renderWatch();analyze('BTC');
