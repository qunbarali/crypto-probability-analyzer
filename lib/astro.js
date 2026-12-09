'use strict';
/* Astronomical positions computed in code (no API key).
   Sun/Moon: low-precision Meeus-style formulas. Planets: JPL Keplerian
   elements (J2000 + rates/century), heliocentric -> geocentric ecliptic
   longitude. Accuracy is approximate (arcminutes to a fraction of a degree
   for the outer planets) — good enough for sign/aspect display, NOT for
   navigation or scientific work.
   IMPORTANT: astrology has no scientific evidence for predicting markets.
   The astro score here is an experimental/entertainment lean, kept separate
   from the evidence-based probability. */
const RAD=Math.PI/180, DEG=180/Math.PI;
const norm360=x=>((x%360)+360)%360;
const angDiff=(a,b)=>{let d=norm360(a-b);return d>180?d-360:d;};
const SIGNS=['Aries','Taurus','Gemini','Cancer','Leo','Virgo','Libra','Scorpio','Sagittarius','Capricorn','Aquarius','Pisces'];
const ELEMENTS=['Fire','Earth','Air','Water'];
const signOf=lon=>{const s=Math.floor(norm360(lon)/30);return{sign:SIGNS[s],element:ELEMENTS[s%4],degreeInSign:+(norm360(lon)%30).toFixed(2)};};
function julianDate(date){return date.getTime()/86400000+2440587.5;}
function sunLongitude(date){
  const T=(julianDate(date)-2451545)/36525;
  const L0=norm360(280.46646+T*(36000.76983+0.0003032*T));
  const M=357.52911+T*(35999.05029-0.0001537*T);
  const C=(1.914602-T*(0.004817+0.000014*T))*Math.sin(M*RAD)
    +(0.019993-0.000101*T)*Math.sin(2*M*RAD)+0.000289*Math.sin(3*M*RAD);
  return norm360(L0+C);
}
function moonPosition(date){
  const T=(julianDate(date)-2451545)/36525;
  const Lp=norm360(218.3164477+481267.88123421*T);
  const D=norm360(297.8501921+445267.1114034*T);
  const M=norm360(357.5291092+35900.0502909*T);
  const Mp=norm360(134.9633964+477198.8675055*T);
  const F=norm360(93.2720950+483202.0175233*T);
  const lon=norm360(Lp+6.289*Math.sin(Mp*RAD)+1.274*Math.sin((2*D-Mp)*RAD)
    +0.658*Math.sin(2*D*RAD)+0.214*Math.sin(2*Mp*RAD)-0.186*Math.sin(M*RAD)
    -0.114*Math.sin(2*F*RAD));
  const lat=5.128*Math.sin(F*RAD)+0.281*Math.sin((Mp+F)*RAD)+0.278*Math.sin((Mp-F)*RAD)
    +0.173*Math.sin((2*D-F)*RAD);
  const distKm=385000.56-20905*Math.cos(Mp*RAD)-3699*Math.cos((2*D-Mp)*RAD)-2956*Math.cos(2*D*RAD);
  return{longitude:lon,latitude:lat,distanceKm:Math.round(distKm)};
}
// JPL Keplerian elements: [a(AU), e, I(deg), L(deg), longPeri(deg), longNode(deg)] + rates/century
const ELEMENTS_TABLE={
  Mercury:{el:[0.38709927,0.20563593,7.00497902,252.25032350,77.45779628,48.33076593],
           rate:[0.00000037,0.00001906,-0.00594749,149472.67411175,0.16047689,-0.12534081]},
  Venus:{el:[0.72333566,0.00677672,3.39467605,181.97909950,131.60246718,76.67984255],
         rate:[0.00000390,-0.00004107,-0.00078890,58517.81538729,0.00268329,-0.27769418]},
  Earth:{el:[1.00000261,0.01671123,-0.00001531,100.46457166,102.93768193,0],
         rate:[0.00000562,-0.00004392,-0.01294668,35999.37244981,0.32327364,0]},
  Mars:{el:[1.52371034,0.09339410,1.84969142,-4.55343205,-23.94362959,49.55953891],
        rate:[0.00001847,0.00007882,-0.00813131,19140.30268499,0.44441088,-0.29257343]},
  Jupiter:{el:[5.20288700,0.04838624,1.30439695,34.39644051,14.72847983,100.47390909],
           rate:[-0.00011607,-0.00013253,-0.00183714,3034.74612775,0.21252668,0.20469106]},
  Saturn:{el:[9.53667594,0.05386179,2.48599187,49.95424423,92.59887831,113.66242448],
          rate:[-0.00125060,-0.00050991,0.00193609,1222.49362201,-0.41897216,-0.28867794]},
  Uranus:{el:[19.18916464,0.04725744,0.77263783,313.23810451,170.95427630,74.01692503],
          rate:[-0.00196176,-0.00004397,-0.00242939,428.48202785,0.40805281,0.04240589]},
  Neptune:{el:[30.06992276,0.00859048,1.77004347,-55.12002969,44.96476227,131.78422574],
           rate:[0.00026291,0.00005105,0.00035372,218.45945325,-0.32241464,-0.00508664]},
};
function heliocentric(name,date){
  const T=(julianDate(date)-2451545)/36525;
  const {el,rate}=ELEMENTS_TABLE[name];
  const [a,e,I,L,peri,node]=el.map((v,i)=>v+rate[i]*T);
  const w=peri-node;                       // argument of perihelion
  const M=norm360(L-peri);                 // mean anomaly
  let E=M+e*DEG*Math.sin(M*RAD);
  for(let i=0;i<8;i++){const dE=(M-(E-e*DEG*Math.sin(E*RAD)))/(1-e*Math.cos(E*RAD));E+=dE;if(Math.abs(dE)<1e-8)break;}
  const xp=a*(Math.cos(E*RAD)-e), yp=a*Math.sqrt(1-e*e)*Math.sin(E*RAD);
  const v=Math.atan2(yp,xp), r=Math.hypot(xp,yp);
  const u=v+w*RAD;                          // argument of latitude
  const x=r*(Math.cos(node*RAD)*Math.cos(u)-Math.sin(node*RAD)*Math.sin(u)*Math.cos(I*RAD));
  const y=r*(Math.sin(node*RAD)*Math.cos(u)+Math.cos(node*RAD)*Math.sin(u)*Math.cos(I*RAD));
  const z=r*(Math.sin(u)*Math.sin(I*RAD));
  return{x,y,z,r};
}
function planetLongitude(name,date,earth){
  const p=heliocentric(name,date), e=earth||heliocentric('Earth',date);
  return norm360(Math.atan2(p.y-e.y,p.x-e.x)*DEG);
}
const PLANETS=['Mercury','Venus','Mars','Jupiter','Saturn','Uranus','Neptune'];
function bodiesAt(date){
  const earth=heliocentric('Earth',date);
  const sun=sunLongitude(date), moon=moonPosition(date);
  const bodies=[{name:'Sun',longitude:+sun.toFixed(3),...signOf(sun)},
                {name:'Moon',longitude:+moon.longitude.toFixed(3),latitude:+moon.latitude.toFixed(3),
                 distanceKm:moon.distanceKm,...signOf(moon.longitude)}];
  const tomorrow=new Date(date.getTime()+86400000);
  const earthNext=heliocentric('Earth',tomorrow);
  for(const name of PLANETS){
    const lon=planetLongitude(name,date,earth);
    const lonNext=planetLongitude(name,tomorrow,earthNext);
    bodies.push({name,longitude:+lon.toFixed(3),...signOf(lon),
      retrograde:angDiff(lonNext,lon)<0,
      motionDegPerDay:+angDiff(lonNext,lon).toFixed(4)});
  }
  return bodies;
}
function moonPhase(date,bodies){
  const b=bodies||bodiesAt(date);
  const sun=b.find(x=>x.name==='Sun').longitude, moon=b.find(x=>x.name==='Moon').longitude;
  const elong=norm360(moon-sun);                       // 0 new, 90 first quarter, 180 full
  const illumination=Math.round((1-Math.cos(elong*RAD))/2*1000)/10;
  const ageDays=+(elong/360*29.530589).toFixed(1);
  const names=['New Moon','Waxing Crescent','First Quarter','Waxing Gibbous','Full Moon','Waning Gibbous','Last Quarter','Waning Crescent'];
  const idx=Math.floor(((elong+22.5)%360)/45);
  return{elongationDeg:+elong.toFixed(2),illuminationPct:illumination,ageDays,
    phaseName:names[idx],waxing:elong<180};
}
const ASPECTS=[{name:'conjunction',angle:0,symbol:'☌'},{name:'sextile',angle:60,symbol:'⚹'},
  {name:'square',angle:90,symbol:'□'},{name:'trine',angle:120,symbol:'△'},
  {name:'opposition',angle:180,symbol:'☍'}];
function aspectsBetween(bodies,extra){
  const out=[];
  const list=extra?[...bodies,...extra]:bodies;
  for(let i=0;i<bodies.length;i++)for(let j=i+1;j<list.length;j++){
    const a=bodies[i],b=list[j];
    const sep=Math.abs(angDiff(a.longitude,b.longitude));
    for(const asp of ASPECTS){
      const orb=Math.abs(sep-asp.angle);
      const maxOrb=(a.name==='Sun'||a.name==='Moon'||b.name==='Sun'||b.name==='Moon')?8:6;
      if(orb<=maxOrb)out.push({a:a.name,b:b.name,aspect:asp.name,symbol:asp.symbol,
        separationDeg:+sep.toFixed(2),orbDeg:+orb.toFixed(2)});
    }
  }
  return out.sort((x,y)=>x.orbDeg-y.orbDeg);
}
/* Experimental astrological lean. Transparent heuristic weights, NOT evidence.
   Benefic (Jupiter/Venus) harmonious aspects to Sun/Moon score positive;
   malefic (Mars/Saturn) hard aspects score negative; Mercury retrograde and
   waning moon score mildly negative in traditional financial-astrology lore. */
function astroScore(bodies,aspects,phase,transitAspects){
  let score=50;const reasons=[];
  const add=(pts,text)=>{score+=pts;reasons.push({points:pts,text});};
  for(const asp of aspects){
    const pair=[asp.a,asp.b];
    const luminary=pair.includes('Sun')||pair.includes('Moon');
    const benefic=pair.includes('Jupiter')||pair.includes('Venus');
    const malefic=pair.includes('Mars')||pair.includes('Saturn');
    const tight=1-asp.orbDeg/8;
    if(luminary&&benefic&&(asp.aspect==='trine'||asp.aspect==='sextile'||asp.aspect==='conjunction'))
      add(+(6*tight).toFixed(1),`${asp.a} ${asp.symbol} ${asp.b} (${asp.aspect}, orb ${asp.orbDeg}°) — traditionally benefic`);
    else if(luminary&&malefic&&(asp.aspect==='square'||asp.aspect==='opposition'))
      add(+(-6*tight).toFixed(1),`${asp.a} ${asp.symbol} ${asp.b} (${asp.aspect}, orb ${asp.orbDeg}°) — traditionally malefic`);
    else if(pair.includes('Jupiter')&&pair.includes('Saturn')&&asp.aspect==='conjunction')
      add(3,`Jupiter ☌ Saturn — traditionally expansion meets structure`);
  }
  const merc=bodies.find(b=>b.name==='Mercury');
  if(merc&&merc.retrograde)add(-5,'Mercury retrograde (apparent backward motion) — traditionally caution/whipsaw');
  if(phase)add(phase.waxing?3:-3,`${phase.phaseName}, ${phase.illuminationPct}% illuminated, ${phase.waxing?'waxing':'waning'} moon`);
  if(transitAspects)for(const asp of transitAspects.slice(0,6)){
    if((asp.b==='Natal Sun'||asp.b==='Natal Moon')&&(asp.a==='Jupiter'||asp.a==='Venus')&&
       (asp.aspect==='trine'||asp.aspect==='sextile'||asp.aspect==='conjunction'))
      add(3,`Transit ${asp.a} ${asp.symbol} ${asp.b} (orb ${asp.orbDeg}°)`);
    else if((asp.b==='Natal Sun'||asp.b==='Natal Moon')&&(asp.a==='Mars'||asp.a==='Saturn')&&
       (asp.aspect==='square'||asp.aspect==='opposition'))
      add(-3,`Transit ${asp.a} ${asp.symbol} ${asp.b} (orb ${asp.orbDeg}°)`);
  }
  score=Math.max(5,Math.min(95,Math.round(score)));
  if(!reasons.length)reasons.push({points:0,text:'No major luminary aspects within orb — astro lean neutral'});
  return{leanBullishPct:score,leanBearishPct:100-score,reasons,
    method:'Heuristic traditional-aspect weights (benefic/malefic aspects to Sun/Moon, Mercury retrograde, moon phase, transits to first-data chart). Experimental/entertainment only — astrology has no scientific evidence for predicting markets.'};
}
function upcomingEvents(fromDate,days=30,opts={}){
  const events=[];const stepMs=6*3600*1000;
  const start=fromDate.getTime(),end=start+days*86400000;
  let prev=bodiesAt(new Date(start));
  let prevPhase=moonPhase(new Date(start),prev).elongationDeg;
  const prevMercRetro=prev.find(b=>b.name==='Mercury').retrograde;
  let mercRetro=prevMercRetro;
  for(let t=start+stepMs;t<=end;t+=stepMs){
    const date=new Date(t),bodies=bodiesAt(date);
    // Moon phase quarters: elongation crossing 0/90/180/270
    const elong=moonPhase(date,bodies).elongationDeg;
    for(const target of[0,90,180,270]){
      const crossed=target===0?(prevPhase>270&&elong<90)
        :(prevPhase<target&&elong>=target);
      if(crossed)events.push({date:new Date(t).toISOString(),
        event:target===0?'New Moon':target===90?'First Quarter Moon':target===180?'Full Moon':'Last Quarter Moon',
        kind:'moon-phase'});
    }
    prevPhase=elong;
    // Sign ingresses
    for(const b of bodies){
      if(opts.excludeMoonIngress&&b.name==='Moon')continue;
      const p=prev.find(x=>x.name===b.name);
      if(p&&p.sign!==b.sign)events.push({date:new Date(t).toISOString(),
        event:`${b.name} enters ${b.sign}`,kind:'ingress'});
    }
    // Mercury retrograde start/end
    const mr=bodies.find(b=>b.name==='Mercury').retrograde;
    if(mr!==mercRetro){events.push({date:new Date(t).toISOString(),
      event:mr?'Mercury retrograde begins (approx)':'Mercury retrograde ends (approx)',kind:'mercury'});
      mercRetro=mr;}
    prev=bodies;
  }
  // Exact major aspects (separation crossing the aspect angle), daily sampling
  const watched=[['Sun','Jupiter'],['Sun','Saturn'],['Sun','Mars'],['Moon','Jupiter'],
    ['Venus','Jupiter'],['Mars','Jupiter'],['Mars','Saturn'],['Jupiter','Saturn'],['Sun','Mercury'],['Sun','Venus']];
  const dayCache=new Map();
  const bodiesOnDay=t=>{if(!dayCache.has(t))dayCache.set(t,bodiesAt(new Date(t)));return dayCache.get(t);};
  for(const [an,bn] of watched){
    let prevSep=null;
    for(let t=start;t<=end;t+=86400000){
      const bodies=bodiesOnDay(t);
      const a=bodies.find(x=>x.name===an),b=bodies.find(x=>x.name===bn);
      const sep=Math.abs(angDiff(a.longitude,b.longitude));
      if(prevSep!==null)for(const asp of ASPECTS){
        if(asp.angle===0)continue;
        if((prevSep-asp.angle)*(sep-asp.angle)<0&&Math.abs(sep-prevSep)<5)
          events.push({date:new Date(t).toISOString(),
            event:`${an} ${asp.symbol} ${bn} exact (${asp.name}, approx)`,kind:'aspect'});
      }
      prevSep=sep;
    }
  }
  const seen=new Set();
  return events.filter(e=>{const k=e.event+e.date.slice(0,10);if(seen.has(k))return false;seen.add(k);return true;})
    .sort((a,b)=>a.date.localeCompare(b.date)).slice(0,opts.limit||24);
}

const CYCLES={Mercury:0.2408,Venus:0.6152,Mars:1.8808,Jupiter:11.862,Saturn:29.447,Uranus:84.017,Neptune:164.79};
function planetaryCycles(launchDate,now){
  const ageYears=(now-launchDate)/(365.25*86400000);
  const cycles=Object.entries(CYCLES).map(([planet,periodYears])=>{
    const completed=Math.floor(ageYears/periodYears);
    const fraction=(ageYears/periodYears)-completed;
    const nextReturn=new Date(launchDate.getTime()+(completed+1)*periodYears*365.25*86400000);
    return{planet,periodYears,ageYears:+ageYears.toFixed(3),returnsCompleted:completed,
      cycleFractionPct:+(fraction*100).toFixed(1),nextReturnApprox:nextReturn.toISOString(),
      note:planet+' return = transiting '+planet+' back near its launch longitude (cycle timing only, approximate period)'};
  });
  // Solar return: next anniversary of launch date
  const nextSolar=new Date(Date.UTC(now.getUTCFullYear(),launchDate.getUTCMonth(),launchDate.getUTCDate()));
  if(nextSolar<=now)nextSolar.setUTCFullYear(nextSolar.getUTCFullYear()+1);
  return{ageYears:+ageYears.toFixed(3),ageDays:Math.floor((now-launchDate)/86400000),
    nextSolarReturnApprox:nextSolar.toISOString(),cycles};
}
function upcomingTransitAspects(natalBodies,fromDate,days=90){
  const out=[];const start=fromDate.getTime(),end=start+days*86400000;
  const natal=natalBodies.filter(b=>b.name!=='Moon'||true);
  let prev=null,prevDate=null;
  for(let t=start;t<=end;t+=86400000){
    const bodies=bodiesAt(new Date(t));
    if(prev){
      for(const tr of bodies)for(const na of natal){
        if(tr.name==='Moon')continue; // Moon transits are daily noise at this sampling
        const sep=Math.abs(angDiff(tr.longitude,na.longitude));
        const pTr=prev.find(x=>x.name===tr.name);
        const prevSep=Math.abs(angDiff(pTr.longitude,na.longitude));
        for(const asp of ASPECTS){
          if((prevSep-asp.angle)*(sep-asp.angle)<0&&Math.abs(sep-prevSep)<4)
            out.push({date:new Date(t).toISOString(),kind:'transit-aspect',
              event:`Transit ${tr.name} ${asp.symbol} natal ${na.name} exact (${asp.name}, approx)`});
        }
      }
    }
    prev=bodies;prevDate=t;
  }
  const seen=new Set();
  return out.filter(e=>{const k=e.event;if(seen.has(k))return false;seen.add(k);return true;})
    .sort((a,b)=>a.date.localeCompare(b.date)).slice(0,30);
}
function astroAnalysis(now,launch){
  const bodies=bodiesAt(now);
  const phase=moonPhase(now,bodies);
  const aspects=aspectsBetween(bodies);
  let natal=null,transitAspects=null,cycles=null,upcomingTransits=null;
  const launchDate=launch instanceof Date?launch:(launch&&launch.date?new Date(launch.date):null);
  if(launchDate&&!isNaN(launchDate)&&launchDate<=now){
    const natalBodies=bodiesAt(launchDate);
    natal={basis:(launch&&launch.source)||'First available daily candle in fetched exchange history — a proxy chart, NOT a verified coin launch/genesis date',
      date:launchDate.toISOString(),bodies:natalBodies,
      moonPhaseAtLaunch:moonPhase(launchDate,natalBodies),
      natalAspects:aspectsBetween(natalBodies).slice(0,16),
      ascendantAndHouses:'Unavailable — exact launch time and location are not known from public data, so Ascendant/houses are not invented. Date-only launch dates also make the natal Moon position approximate (Moon moves ~13°/day).'};
    const natalPoints=natalBodies.map(b=>({name:'Natal '+b.name,longitude:b.longitude}));
    transitAspects=aspectsBetween(bodies,natalPoints)
      .filter(a=>a.b.startsWith('Natal'));
    cycles=planetaryCycles(launchDate,now);
    upcomingTransits=upcomingTransitAspects(natalBodies,now,90);
  }
  const score=astroScore(bodies,aspects,phase,transitAspects);
  return{asOf:now.toISOString(),bodies,moonPhase:phase,aspects:aspects.slice(0,16),
    natal,transitAspects:transitAspects?transitAspects.slice(0,16):null,planetaryCycles:cycles,
    upcomingTransitAspects90d:upcomingTransits,
    upcomingEvents:upcomingEvents(now,30),upcomingEvents90d:upcomingEvents(now,90,{excludeMoonIngress:true,limit:40}),score,
    accuracyNote:'Positions are approximate (low-precision Sun/Moon formulas, JPL Keplerian planet elements, tropical zodiac). Event dates are approximate to within about a day.',
    disclaimer:'Astrology has no scientific evidence for predicting markets. This section is experimental/entertainment and must not be treated as a success method or financial advice.'};
}
module.exports={bodiesAt,moonPhase,aspectsBetween,astroScore,upcomingEvents,upcomingTransitAspects,planetaryCycles,astroAnalysis,signOf,norm360,angDiff,SIGNS};
