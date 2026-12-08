'use strict';
const $=s=>document.querySelector(s);
const fmt=(n,d=5)=>n==null?'—':Number(n).toPrecision(d);
const money=n=>n==null?'—':'$'+Number(n).toLocaleString(undefined,{maximumFractionDigits:0});
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function api(path){const r=await fetch(path);const j=await r.json();if(!r.ok)throw new Error(j.error||r.status);return j;}

// Tabs
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{
  document.querySelectorAll('nav button').forEach(x=>x.classList.toggle('active',x===b));
  ['analyzer','levels','scan','revival','coins'].forEach(t=>$('#tab-'+t).hidden=t!==b.dataset.tab);
  if(b.dataset.tab==='levels')loadLevels();if(b.dataset.tab==='scan')loadScan();if(b.dataset.tab==='revival')loadRevival(false);if(b.dataset.tab==='coins')loadCoins();});

// Analyzer
let recent=JSON.parse(localStorage.getItem('recent')||'["BTC"]');
function renderRecent(){$('#recent').innerHTML=recent.map(s=>`<button class="chip" onclick="analyze('${s}')">${s}</button>`).join('');}
async function analyze(sym){
  sym=(sym||$('#symbol').value).toUpperCase().replace(/USDT$/,'');$('#symbol').value=sym;
  $('#result').textContent='Analyzing '+sym+'…';
  try{const d=await api(`/api/analyze?symbol=${encodeURIComponent(sym)}&tf=${$('#tf').value}`);
    recent=[sym,...recent.filter(x=>x!==sym)].slice(0,10);localStorage.setItem('recent',JSON.stringify(recent));renderRecent();
    const m=d.meta||{};
    const ladder=(rows,cls)=>rows.map(r=>`<tr><td>${fmt(r.price)}</td><td class="${cls}">${r.chance}%</td><td>${r.touches?r.touches+' touches':'ATR step'}</td></tr>`).join('');
    $('#result').innerHTML=`
    <h2>${esc(d.symbol)}/USDT — ${fmt(d.price)} <span class="badge">${esc(d.source)}</span></h2>
    <div class="bar"><div class="bull" style="width:${d.bullish}%">Bullish ${d.bullish}%</div><div class="bear" style="width:${d.bearish}%">Bearish ${d.bearish}%</div></div>
    <p>24h change: <b class="${m.change24h>=0?'pos':'neg'}">${m.change24h==null?'—':m.change24h.toFixed(2)+'%'}</b> ·
    USDT volume (money): <b>${money(m.usdtVolume)}</b> · Coin volume: <b>${m.coinVolume==null?'—':Number(m.coinVolume).toLocaleString(undefined,{maximumFractionDigits:0})} ${esc(d.symbol)}</b> ·
    Funding: <b>${d.funding==null?'—':(d.funding*100).toFixed(4)+'%'}</b></p>
    <p>RSI ${d.rsi.toFixed(1)} · ADX ${d.adx.toFixed(1)} · Stochastic ${d.stochK.toFixed(1)} · VWAP distance ${d.vwapDistPct.toFixed(2)}% ·
    Timeframes: ${Object.entries(d.timeframes).map(([t,v])=>`${t} ${v.bullish}% bullish`).join(' · ')}</p>
    <div class="grid"><div><h3>Bullish ladder — chance of reaching</h3><table><tr><th>Price</th><th>Chance</th><th>Basis</th></tr>${ladder(d.ladderUp,'pos')}</table></div>
    <div><h3>Bearish ladder — chance of reaching</h3><table><tr><th>Price</th><th>Chance</th><th>Basis</th></tr>${ladder(d.ladderDown,'neg')}</table></div></div>
    <h3>Signals (${d.signals.length})</h3><table><tr><th>Signal</th><th>Lean</th><th>Detail</th></tr>
    ${d.signals.map(s=>`<tr><td>${esc(s.name)}</td><td class="${s.vote>0.1?'pos':s.vote<-0.1?'neg':''}">${s.vote>0.1?'Bullish':s.vote<-0.1?'Bearish':'Neutral'}</td><td>${esc(s.detail)}</td></tr>`).join('')}</table>
    <p class="sub">${esc(d.disclaimer)}</p>`;
  }catch(e){$('#result').textContent='Error: '+e.message;}
}
const _analyzeCoin=analyze;window.analyze=sym=>{document.querySelector('[data-tab=analyzer]').click();_analyzeCoin(sym);};
$('#analyze-form').onsubmit=e=>{e.preventDefault();analyze();};

// Watchlist + breakout alerts feed (saved in your browser)
let watch=JSON.parse(localStorage.getItem('watchlist')||'[]');
let alerts=JSON.parse(localStorage.getItem('alerts')||'[]');
function saveWatch(){localStorage.setItem('watchlist',JSON.stringify(watch));renderWatch();}
function renderWatch(){$('#watchlist').innerHTML=watch.length?watch.map(s=>`<span class="chip" onclick="analyze('${s}')">${s}</span><button onclick="removeWatch('${s}')">×</button>`).join(' '):'No coins yet — add one from the Analyzer tab.';
  $('#alerts').innerHTML=alerts.length?alerts.slice(0,20).map(a=>`<div class="card"><b>${esc(a.symbol)}</b> broke ${esc(a.kind)} at ${fmt(a.levelPrice)} — volume ${a.volumeMultiple}× average (${a.volumeConfirmed?'confirmed':'low / unconfirmed'}), ${a.touches} touches. <span class="sub">${esc(a.time)}</span></div>`).join(''):'No breakout alerts yet. Open Level Watch or press Refresh — new confirmed breaks of watchlist and most-traded coins are saved here.';}
window.removeWatch=s=>{watch=watch.filter(x=>x!==s);saveWatch();};
$('#watch-add').onclick=()=>{const s=$('#symbol').value.toUpperCase().replace(/USDT$/,'');if(s&&!watch.includes(s))watch.push(s);saveWatch();alert(s+' added to watchlist');};

// Level Watch
async function loadLevels(){$('#levels').textContent='Scanning…';
  try{const d=await api('/api/levels');
    // save new breaks to the alerts feed
    let changed=false;
    for(const item of d.justBroke){const key=item.symbol+item.state.kind+item.state.levelPrice;
      if(!alerts.some(a=>a.key===key)){alerts.unshift({key,symbol:item.symbol,kind:item.state.levelType,levelPrice:item.state.levelPrice,
        volumeMultiple:item.state.volumeMultiple,volumeConfirmed:item.state.volumeConfirmed,touches:item.state.touches,time:new Date().toLocaleString()});changed=true;}}
    if(changed)localStorage.setItem('alerts',JSON.stringify(alerts.slice(0,100)));
    renderWatch();
    const table=(title,rows)=>`<h3>${title} (${rows.length})</h3>`+(rows.length?`<table><tr><th>Coin</th><th>Price</th><th>Level</th><th>Distance</th><th>Volume</th><th>Bullish</th><th>RSI</th></tr>
      ${rows.map(r=>`<tr><td><a href="#" onclick="analyze('${r.symbol}');return false">${r.symbol}</a></td><td>${fmt(r.price)}</td>
      <td>${r.state.levelType} ${fmt(r.state.levelPrice)} (${r.state.touches} touches)</td><td>${r.state.distanceAtr} ATR</td>
      <td>${r.state.volumeMultiple}× ${r.state.volumeConfirmed?'<span class="pos">confirmed</span>':'<span class="neg">low</span>'}</td>
      <td>${r.bullish}%</td><td>${r.rsi.toFixed(0)}</td></tr>`).join('')}</table>`:'<p>None right now.</p>');
    $('#levels').innerHTML=`<p class="sub">${esc(d.rules)} Scanned ${d.scanned} coins.</p>`+
      table('Just broke strong support / resistance',d.justBroke)+table('Retesting a broken level',d.retesting)+table('Near a strong level',d.nearLevel);
  }catch(e){$('#levels').textContent='Error: '+e.message;}}
$('#levels-refresh').onclick=loadLevels;

// Market Scan
async function loadScan(){$('#scan').textContent='Scanning…';
  try{const d=await api('/api/scan');
    const table=(title,rows)=>`<h3>${title} (${rows.length})</h3>`+(rows.length?`<table><tr><th>Coin</th><th>Price</th><th>24h</th><th>Bullish</th><th>RSI</th><th>Funding</th><th>Reasons</th></tr>
      ${rows.map(r=>`<tr><td><a href="#" onclick="analyze('${r.symbol}');return false">${r.symbol}</a></td><td>${fmt(r.price)}</td>
      <td class="${r.change24h>=0?'pos':'neg'}">${r.change24h.toFixed(2)}%</td><td>${r.bullish}%</td><td>${r.rsi.toFixed(0)}</td>
      <td>${r.funding==null?'—':(r.funding*100).toFixed(4)+'%'}</td><td>${r.reasons.map(esc).join('<br>')}</td></tr>`).join('')}</table>`:'<p>None right now.</p>');
    $('#scan').innerHTML=`<p class="sub">${esc(d.note)} Scanned ${d.scanned} coins.</p><div class="grid"><div>${table('Buying candidates',d.buying)}</div><div>${table('Selling pressure / overbought',d.selling)}</div></div>`;
  }catch(e){$('#scan').textContent='Error: '+e.message;}}
$('#scan-refresh').onclick=loadScan;

// All Coins
let coins=[];
async function loadCoins(){if(coins.length)return renderCoins();$('#coins').textContent='Loading coins…';
  try{const d=await api('/api/coins');coins=d.coins;$('#coins-note').textContent=`${coins.length} coins. ${d.note}`;renderCoins();}
  catch(e){$('#coins').textContent='Error: '+e.message;}}
function renderCoins(){const q=$('#coin-search').value.toUpperCase();
  const rows=coins.filter(c=>c.symbol.includes(q)).slice(0,300);
  $('#coins').innerHTML=`<table><tr><th>Coin</th><th>Price</th><th>24h</th><th>USDT volume</th><th>Coin volume</th><th>Markets</th></tr>
  ${rows.map(c=>`<tr><td><a href="#" onclick="analyze('${c.symbol}');return false">${c.symbol}</a></td><td>${fmt(c.price)}</td>
  <td class="${c.change24h>=0?'pos':'neg'}">${c.change24h==null?'—':c.change24h.toFixed(2)+'%'}</td><td>${money(c.usdtVolume)}</td>
  <td>${c.coinVolume==null?'—':Number(c.coinVolume).toLocaleString(undefined,{maximumFractionDigits:0})}</td>
  <td>${c.perp?'<span class="badge">PERP</span>':''} ${c.spot?'<span class="badge">SPOT</span>':''}</td></tr>`).join('')}</table>`;}
$('#coin-search').oninput=renderCoins;

// Dead Coin Revival / Top Gainers + browser notifications + PWA install
function revivalTable(title,rows,full){
  if(!rows.length)return `<h3>${title} (0)</h3><p>None right now.</p>`;
  return `<h3>${title} (${rows.length})</h3><table class="revival"><tr><th>Coin</th><th>Price</th><th>24h</th><th>Volume (USDT / coin)</th><th>Volume surge</th><th>Recent high</th>${full?'<th>Revival score</th><th>Reasons</th>':''}</tr>
  ${rows.map(r=>`<tr><td><a href="#" onclick="analyze('${r.symbol}');return false">${r.symbol}</a> ${r.perp?'<span class="badge">PERP</span>':''} ${r.spot?'<span class="badge">SPOT</span>':''}<br><span class="sub">gainer #${r.gainRank??'—'}</span></td>
  <td>${fmt(r.price)}</td><td class="${r.change24h>=0?'pos':'neg'}">${r.change24h==null?'—':'+'+r.change24h.toFixed(2)+'%'}</td>
  <td>${money(r.usdtVolume)}<br><span class="sub">${r.coinVolume==null?'—':Number(r.coinVolume).toLocaleString(undefined,{maximumFractionDigits:0})} ${r.symbol}</span></td>
  <td>${r.volumeMultiple==null?'—':'<b>'+r.volumeMultiple+'×</b> prior avg'}${full&&r.priorAvgDailyVolume!=null?`<br><span class="sub">was ~${money(r.priorAvgDailyVolume)}/day</span>`:''}</td>
  <td>${r.isNewRecentHigh?'<span class="pos"><b>New recent high</b></span>':r.distanceToRecentHighPct==null?'—':Math.abs(r.distanceToRecentHighPct).toFixed(1)+'% below recent high'}</td>
  ${full?`<td><span class="score ${r.revivalScore>=60?'hot':''}">${r.revivalScore}/100</span></td><td>${(r.reasons||[]).map(esc).join('<br>')}</td>`:''}</tr>`).join('')}</table>`;
}
function earlyTable(rows){
  if(!rows||!rows.length)return `<h3>Early activity — dead coins waking up (0)</h3><p>None right now. Quiet coins are checked automatically every 10 minutes while this page/app is open.</p>`;
  return `<h3>Early activity — dead coins waking up (${rows.length})</h3>
  <p class="sub">First 15m volume/activity in dead or quiet coins, before the top gainers page. Whale-size = one 15m candle with whale-size notional vs the coin's quiet average (volume proxy only, not verified whale-wallet tracking).</p>
  <table class="revival"><tr><th>Coin</th><th>Stage</th><th>Price</th><th>Move so far</th><th>15m volume spike</th><th>Volume (USDT / coin)</th><th>Early score</th><th>Reasons</th></tr>
  ${rows.map(r=>`<tr><td><a href="#" onclick="analyze('${r.symbol}');return false">${r.symbol}</a> ${r.perp?'<span class="badge">PERP</span>':''} ${r.spot?'<span class="badge">SPOT</span>':''}${r.whaleSize?'<br><span class="badge">WHALE-SIZE VOLUME</span>':''}</td>
  <td><b>${esc(r.stage)}</b></td><td>${fmt(r.price)}</td>
  <td class="${r.change24h>=0?'pos':'neg'}">${r.change24h==null?'—':(r.change24h>=0?'+':'')+r.change24h.toFixed(2)+'%'} 24h<br><span class="sub">${r.move1hPct>=0?'+':''}${r.move1hPct}% last hour</span></td>
  <td><b>${r.spikeMultiple}×</b> quiet 15m avg<br><span class="sub">peak candle ${money(r.peakCandleUsdt)} · was ~${money(r.quietBaseline15mUsdt)}/15m (~${money(r.priorDailyEstUsdt)}/day)</span></td>
  <td>${money(r.usdtVolume)}<br><span class="sub">${r.coinVolume==null?'—':Number(r.coinVolume).toLocaleString(undefined,{maximumFractionDigits:0})} ${r.symbol}</span></td>
  <td><span class="score ${r.earlyScore>=55?'hot':''}">${r.earlyScore}/100</span></td>
  <td>${(r.reasons||[]).map(esc).join('<br>')}</td></tr>`).join('')}</table>`;
}
function renderRevival(d){
  $('#revival').innerHTML=`<p class="sub">${esc(d.rules)} Early-scanned ${d.earlyScanned??'—'} quiet coins and ${d.scanned} revival candidates from ${d.listed} listed. ${esc(d.note||'')}</p>`+
    earlyTable(d.early)+
    revivalTable('Dead coin revival — quiet coins suddenly getting volume + hype',d.revival,true)+
    revivalTable('Top gainers (24h)',d.topGainers,false);
}
let revivalBusy=false;
async function loadRevival(notify){
  if(revivalBusy)return; revivalBusy=true;
  if(!notify)$('#revival').textContent='Scanning dead/quiet coins for first 15m volume/activity…';
  try{const d=await api('/api/revival'); lastRevivalCheck=Date.now(); renderRevival(d); await checkNewCoinAlerts(d);}
  catch(e){if(!notify)$('#revival').textContent='Error: '+e.message;}
  revivalBusy=false;
}
$('#revival-refresh').onclick=()=>loadRevival(true); // manual refresh also notifies on new coins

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
    ?'Browser alerts are ON (permission granted once — you will not be asked again). Automatic check every 10 minutes while the app/page is open or installed and running; a notification is sent when a NEW coin enters the Early activity or Dead coin revival list, or the Top gainers top 10. Use "Send test notification" to verify alerts reach your notification bar. No alerts can be sent when fully closed (no push server; Chrome may also limit periodic background sync).'
    :Notification.permission==='denied'
    ?'Browser alerts are blocked. In Chrome: tap the lock/site icon in the address bar (or ⋮ menu → Settings → Site settings → Notifications), allow notifications for this site, then press Enable browser alerts again and use Send test notification to verify.'
    :'Press Enable browser alerts to allow Chrome/browser notifications. You will immediately get a confirmation test notification, then automatic checks every 10 minutes notify you when new early/revival/gainer coins appear, while the app/page is open or installed and running. They cannot be sent when fully closed (no push server).';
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
    'Test notification: early dead-coin, revival and top-gainer alerts will appear here in your notification bar. Automatic check every 10 minutes while the app is open/installed.',
    'crypto-analyzer-test');
  setNotifyEvent(ok?'Test notification sent at '+new Date().toLocaleTimeString()+' — check your notification bar. If nothing appeared, allow notifications for this site in Chrome site settings and check Android notification settings for Chrome.'
    :'Test notification could not be shown — see the error above.');
  return ok;
}
// NOTIFY-SELECT-START (pure logic, no DOM — unit-tested in Node)
// Decide which coins are NEW in Early / Revival / Top-gainers-top-10 vs the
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
      if(last&&now-last.t<2*3600*1000&&score<(last.score||0)+15)continue; // 2h cooldown, score jump bypasses
      if(alerts.length>=(maxAlerts||3)){overflow[cat].push(r.symbol);continue;}
      picked.add(r.symbol); alerts.push({category:cat,row:r,score});
    }
  }
  const nextSeen={};
  for(const [cat] of cats)nextSeen[cat]=current[cat].filter(s=>!overflow[cat].includes(s));
  return{alerts,nextSeen,seeded:false};
}
// NOTIFY-SELECT-END
function alertText(a){
  const r=a.row;
  if(a.category==='early')return{title:`Early activity: ${r.symbol} dead coin waking up`,
    body:`15m volume ${r.spikeMultiple}× quiet average${r.whaleSize?' · whale-size volume':''} · price move so far ${r.change24h>=0?'+':''}${Number(r.change24h||0).toFixed(2)}% in 24h · Early score ${r.earlyScore}/100. Analysis only, not financial advice.`,
    tag:'early-'+r.symbol};
  if(a.category==='revival')return{title:`Revival alert: ${r.symbol} ${r.change24h>=0?'+':''}${Number(r.change24h||0).toFixed(1)}% in 24h`,
    body:`Volume ${r.volumeMultiple}× prior average · Revival score ${r.revivalScore}/100${r.isNewRecentHigh?' · New recent high':''}. Analysis only, not financial advice.`,
    tag:'revival-'+r.symbol};
  return{title:`Top gainer: ${r.symbol} ${r.change24h>=0?'+':''}${Number(r.change24h||0).toFixed(1)}% in 24h`,
    body:`New in the Top gainers top 10 (gainer #${r.gainRank??'—'})${r.volumeMultiple!=null?' · Volume '+r.volumeMultiple+'× prior average':''}. Analysis only, not financial advice.`,
    tag:'gainer-'+r.symbol};
}
async function checkNewCoinAlerts(d){
  let state=null; try{state=JSON.parse(localStorage.getItem('revivalSeenV2')||'null');}catch(e){}
  const now=Date.now();
  // Users of the old broken version already granted permission but have no
  // seen-list: treat current coins as new so the fixed alerts actually fire.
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
    // old coins; the confirmation test notification proves delivery.
  }
  try{localStorage.setItem('revivalSeenV2',JSON.stringify({seen:sel.nextSeen,notified,lastCheck:now}));}catch(e){}
  if(sent)setNotifyEvent(sent+' new-coin notification(s) sent at '+new Date(now).toLocaleTimeString()+'.');
  else if(granted)setNotifyEvent('Last automatic check '+new Date(now).toLocaleTimeString()+': no new early/revival/top-10 gainer coins since the previous check.');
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

renderRecent();renderWatch();analyze('BTC');
