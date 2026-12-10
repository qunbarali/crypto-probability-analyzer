'use strict';
/* Asset-type classification: coin vs token vs stock/TradeFi.
   Perp listings mix native crypto coins, crypto tokens, and tokenized
   stocks / ETF / index / commodity / FX contracts (NVDA, QCOM, SPY, XAU…).
   Calling all of them "coins" in notifications and lists is wrong, so every
   instrument is classified and named by its type. Classification is
   best-effort from symbol lists below: known stock/TradeFi tickers, a
   tokenized-stock suffix pattern (NVDAB, TSLAX = base ticker + B/X), known
   native blockchain coins, and token as the default for other crypto.
   A symbol shared by a stock and a crypto token can be misclassified —
   the badge shows the classification used so it is never hidden. */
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
module.exports={classifyAsset,classifySubtype,assetInfo,assetFields,assetAlertText,ASSET_INFO,
  STOCK_TRADEFI,NATIVE_COINS};
