// ForeUnder Shot Report renderer.
// Lifted from the claude.ai ForeUnder Shot Report (artifact PmgutssuS6rjzK2BFKH3zK) so members see the
// exact same report; data now comes from the portal API instead of being pasted into the page.
// Usage: FUShotReport({player, notes, rows}, {onRender(sessionDate){}})
window.FUShotReport=function(data,opts){opts=opts||{};

const PLAYER=data.player;
const NOTES=data.notes||{};
const K=["session","time","setup","mode","club","club_speed","ball_speed","smash","carry","total","offline","launch","spin","descent","apex","aoa","face_to_path","valid"];
const RAW=data.rows;
const D=RAW.map(a=>{const o=Object.fromEntries(K.map((k,i)=>[k,a[i]]));o.tab=/ · /.test(o.setup)?o.club+"|"+o.setup:o.club;return o});
const cl=t=>String(t).split("|")[0];
const lab=t=>{if(t==="__SUM__")return "Summary · compare";const [c,s]=String(t).split("|");return (NAMES[c]||c)+(s?" · "+s:"")};
const TOUR={DR:1.49,W3:1.47,W5:1.47,W7:1.46,H2:1.46,H3:1.46,H4:1.46,H5:1.45,I3:1.45,I4:1.43,I5:1.41,I6:1.38,I7:1.33,I8:1.32,I9:1.28,PW:1.23,GW:1.21,SW:1.20,LW:1.18};
const TOURCARRY={DR:275,W3:243,W5:230,H3:225,I3:212,I4:203,I5:194,I6:183,I7:172,I8:160,I9:148,PW:136};
const NAMES={DR:"Driver",W3:"3-wood",W5:"5-wood",W7:"7-wood",H2:"2-hybrid",H3:"3-hybrid",H4:"4-hybrid",H5:"5-hybrid",I3:"3-iron",I4:"4-iron",I5:"5-iron",I6:"6-iron",I7:"7-iron",I8:"8-iron",I9:"9-iron",PW:"PW",GW:"GW",SW:"SW",LW:"LW"};
const ORDER=Object.keys(NAMES);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const $=id=>document.getElementById(id);
const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
const sd=a=>{if(a.length<2)return null;const m=avg(a);return Math.sqrt(avg(a.map(x=>(x-m)**2)))};
const f=(x,d=1)=>x==null||isNaN(x)?"—":x.toFixed(d);
const fmtDate=s=>new Date(s+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
const sessions=[...new Set(D.map(r=>r.session))].sort().reverse();
let S=sessions[0],C=null;
$("sess").innerHTML=sessions.map(s=>{const n=D.filter(r=>r.session===s).length;return `<option value="${esc(s)}">${esc(fmtDate(s))} · ${n} shots</option>`}).join("");

function rowsFor(s,c){return D.filter(r=>r.session===s&&(!c||c==="__SUM__"||r.tab===c))}
function pickClub(){const tl=[...new Set(rowsFor(S).map(r=>r.tab))].sort((a,b)=>ORDER.indexOf(cl(a))-ORDER.indexOf(cl(b))||String(a).localeCompare(String(b)));tl.push("__SUM__");if(!tl.includes(C))C=tl.length>2?"__SUM__":(tl.includes("I7")?"I7":tl[0]);return tl}

function render(){
  $("sess").value=S;const tabsL=pickClub();const all=rowsFor(S),R=rowsFor(S,C),V=R.filter(r=>r.valid);
  const modes=[...new Set(all.map(r=>r.mode))].join(" and ");
  $("who").textContent=`${PLAYER} · ${fmtDate(S)} · ${modes==="Range"?"Practice range":modes==="Round"?"On course":"Range and course"}`;
  $("tabs").innerHTML=tabsL.map(c=>`<button type="button" data-c="${esc(c)}" aria-pressed="${c===C}">${esc(lab(c))} · ${rowsFor(S,c).length}</button>`).join("");
  const n=NOTES[S];$("note").hidden=!n;$("note").textContent=n||"";if(opts.onRender)opts.onRender(S);
  const sumOn=C==="__SUM__";$("clubview").hidden=sumOn;$("sumview").hidden=!sumOn;if(sumOn){renderSummary();try{history.replaceState(null,"","#s"+S.replace(/-/g,""))}catch(e){}return}
  const tour=TOUR[cl(C)],sm=V.map(r=>r.smash),car=V.map(r=>r.carry).filter(x=>x!=null);
  const best=V.reduce((b,r)=>!b||r.carry>b.carry?r:b,null);
  const mx=k=>V.length?Math.max(...V.map(r=>r[k]).filter(x=>x!=null)):null;
  $("kpis").innerHTML=[
    ["hero","Smash factor",f(avg(sm),2),tour?`Tour ${tour.toFixed(2)} · best ${f(mx("smash"),2)}`:`Best ${f(mx("smash"),2)}`],
    ["","Carry (yd)",f(avg(car)),`Best ${f(mx("carry"))}${TOURCARRY[cl(C)]?` · tour ${TOURCARRY[cl(C)]}`:""}`],
    ["","Ball speed (mph)",f(avg(V.map(r=>r.ball_speed))),`Best ${f(mx("ball_speed"))}`],
    ["","Club speed (mph)",f(avg(V.map(r=>r.club_speed))),`Best ${f(mx("club_speed"))}`]
  ].map(([c,l,v,s])=>`<div class="k ${c}"><small>${l}</small><b>${v}</b><small>${esc(s)}</small></div>`).join("");
  $("flightcap").textContent=`${V.length} valid of ${R.length} shots. Gold is the longest carry. Curves use each shot's launch, apex, descent and carry; dashed = roll to total.`;
  $("dispcap").textContent=n&&/aimed|align/i.test(n)?"Left/right is shifted this session (see note above). Use carry depth, not direction.":"Total distance vs offline (left above the line, right below), as in the GSPro Portal. Shaded area holds about 86% of shots.";
  drawAll(V,best);
  const M=[["Smash","smash",2],["Carry","carry",1],["Total","total",1],["Ball speed","ball_speed",1],["Club speed","club_speed",1],["Launch °","launch",1],["Spin rpm","spin",0],["Apex","apex",1],["Descent °","descent",1],["Attack °","aoa",1]];
  const stat=(k,fn)=>{const a=V.map(r=>r[k]).filter(x=>x!=null);return a.length?fn(a):null};
  $("mm").innerHTML=`<thead><tr><th>${esc(lab(C))}</th>${M.map(m=>`<th class="${m[1]==="smash"?"sm-col":""}">${m[0]}</th>`).join("")}</tr></thead><tbody>`+
   [["Min",a=>Math.min(...a)],["Average",avg],["Best",a=>Math.max(...a)]].map(([l,fn])=>`<tr><td>${l}</td>${M.map(m=>`<td class="${m[1]==="smash"?"sm-col":""}">${f(stat(m[1],fn),m[2])}</td>`).join("")}</tr>`).join("")+
   (tour?`<tr><td>Tour</td><td class="sm-col">${tour.toFixed(2)}</td><td>${TOURCARRY[cl(C)]||"—"}</td>${"<td>—</td>".repeat(M.length-2)}</tr>`:"")+"</tbody>";
  $("shots").innerHTML=`<thead><tr><th>#</th><th>Time</th><th class="sm-col">Smash</th><th>Carry</th><th>Total</th><th>Ball</th><th>Club</th><th>Launch</th><th>Spin</th><th>Offline</th></tr></thead><tbody>`+
   R.map((r,i)=>`<tr class="${r.valid?"":"bad"}"><td>${i+1}</td><td>${esc(r.time.slice(11,16))}</td><td class="sm-col">${f(r.smash,2)}</td><td>${f(r.carry)}</td><td>${f(r.total)}</td><td>${f(r.ball_speed)}</td><td>${f(r.club_speed)}</td><td>${f(r.launch)}</td><td>${f(r.spin,0)}</td><td>${f(r.offline)}</td></tr>`).join("")+"</tbody>";
  const work=[];
  if(tour&&sm.length){const g=tour-avg(sm);work.push(g<=0.02?`Strike is tour level: smash ${f(avg(sm),2)} against ${tour.toFixed(2)}. Contact is not the limiter.`:`Centre contact first: smash ${f(avg(sm),2)} against tour ${tour.toFixed(2)} leaves about ${Math.round(g/tour*100)}% of ball speed on the face.`)}
  const csd=sd(car);if(csd!=null)work.push(csd>8?`Distance control: carry spreads ±${f(csd)} yd. Aim to get that under 6.`:`Carry is tight (±${f(csd)} yd). Good.`);
  const prev=sessions.filter(s=>s<S&&D.some(r=>r.session===s&&r.club===cl(C)&&r.valid))[0];
  if(prev){const P=D.filter(r=>r.session===prev&&r.club===cl(C)&&r.valid);const dc=avg(car)-avg(P.map(r=>r.carry)),ds=avg(V.map(r=>r.club_speed))-avg(P.map(r=>r.club_speed));work.push(`Since ${fmtDate(prev)}: carry ${dc>=0?"+":""}${f(dc)} yd, club speed ${ds>=0?"+":""}${f(ds)} mph.`)}
  if(TOURCARRY[cl(C)]&&car.length){const gap=TOURCARRY[cl(C)]-avg(car);if(gap>10)work.push(`Speed is the next gain: ${Math.round(gap)} yd short of tour carry with this club.`)}
  $("work").innerHTML=work.map(w=>`<li>${esc(w)}</li>`).join("")||"<li>Not enough valid shots with this club yet.</li>";
  const PS=sessions.slice().reverse().map(s=>{const a=D.filter(r=>r.session===s&&r.club===cl(C)&&r.valid);return a.length?{s,c:avg(a.map(r=>r.carry)),m:avg(a.map(r=>r.smash)),n:a.length}:null}).filter(Boolean);
  PROG=PS;drawProg();
  $("progcap").textContent=PS.length>1?`Average carry per session (line) and smash factor (label), all shafts combined. ${PS.length} sessions with this club.`:"Progress appears after a second session with this club.";
  try{history.replaceState(null,"","#s"+S.replace(/-/g,""))}catch(e){}
}
let FL=[],BEST=null,PROG=[];
function drawAll(V,best){FL=V;BEST=best;drawFlight2();drawDisp2()}
function drawFlight(){const s=$("flight").firstElementChild,W=s.clientWidth,H=s.clientHeight;if(!W)return;
  const pad={l:40,r:44,t:14,b:30},mc=Math.max(50,...FL.map(r=>r.carry||0))*1.08,ma=Math.max(10,...FL.map(r=>r.apex||0))*1.25;
  const X=v=>pad.l+v/mc*(W-pad.l-pad.r),Y=v=>H-pad.b-v/ma*(H-pad.t-pad.b);
  let g="";const step=mc>200?50:25;for(let v=0;v<=mc;v+=step)g+=`<line x1="${X(v)}" x2="${X(v)}" y1="${pad.t}" y2="${H-pad.b}" stroke="var(--line)"/>`+(W>420||v%(step*2)===0?`<text x="${X(v)}" y="${H-10}" font-size="12" text-anchor="middle" fill="var(--mute)">${v}</text>`:"");
  g+=`<text x="${pad.l}" y="${pad.t+2}" font-size="12" fill="var(--mute)">apex ${Math.round(ma/1.25)} yd</text><line x1="${pad.l}" x2="${W-pad.r}" y1="${H-pad.b}" y2="${H-pad.b}" stroke="var(--mute)"/>`;
  const arc=(r,c,w)=>{const x0=X(0),x1=X(r.carry),xa=X(r.carry*.56),ya=Y(r.apex*2);return `<path d="M${x0} ${Y(0)} Q${xa} ${ya} ${x1} ${Y(0)}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`};
  g+=FL.filter(r=>r!==BEST&&r.carry&&r.apex).map(r=>arc(r,"var(--ink)",1.4)).join("").replace(/stroke="var\(--ink\)"/g,'stroke="var(--ink)" opacity=".35"');
  if(BEST&&BEST.apex)g+=arc(BEST,"#c9a94a",3)+`<text x="${X(BEST.carry)}" y="${Y(BEST.apex*.55)}" font-size="13" font-weight="600" text-anchor="start" dx="6" fill="var(--gold2)">${BEST.carry.toFixed(1)}</text>`;
  s.innerHTML=g}
function drawDisp(){const s=$("disp").firstElementChild,W=s.clientWidth,H=s.clientHeight;if(!W)return;
  const pad={l:34,r:12,t:12,b:28},mo=Math.max(15,...FL.map(r=>Math.abs(r.offline||0)))*1.15,cs=FL.map(r=>r.carry).filter(Boolean),lo=Math.max(0,Math.min(...cs,100)-15),hi=Math.max(...cs,lo+30)+10;
  const X=v=>pad.l+(v+mo)/(2*mo)*(W-pad.l-pad.r),Y=v=>H-pad.b-(v-lo)/(hi-lo)*(H-pad.t-pad.b);
  let g=`<line x1="${X(0)}" x2="${X(0)}" y1="${pad.t}" y2="${H-pad.b}" stroke="var(--gold2)" stroke-dasharray="4 4"/>`;
  const st=hi-lo>120?50:hi-lo>60?20:10;for(let v=Math.ceil(lo/st)*st;v<=hi;v+=st)g+=`<line x1="${pad.l}" x2="${W-pad.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${pad.l-6}" y="${Y(v)+4}" font-size="12" text-anchor="end" fill="var(--mute)">${v}</text>`;
  g+=`<text x="${pad.l}" y="${H-8}" font-size="12" fill="var(--mute)">left</text><text x="${W-pad.r}" y="${H-8}" font-size="12" text-anchor="end" fill="var(--mute)">right</text>`;
  g+=FL.filter(r=>r.carry!=null&&r.offline!=null).map(r=>`<circle cx="${X(r.offline)}" cy="${Y(r.carry)}" r="${r===BEST?7:5}" fill="${r===BEST?"#c9a94a":"var(--ink)"}" fill-opacity="${r===BEST?1:.55}"/>`).join("");
  s.innerHTML=g}
function drawProg(){const s=$("prog").firstElementChild,W=s.clientWidth,H=s.clientHeight;if(!W)return;const P=PROG;
  if(P.length<2){s.innerHTML=P.length?`<text x="${W/2}" y="${H/2}" text-anchor="middle" font-size="14" fill="var(--mute)">One session so far: ${P[0].c.toFixed(1)} yd carry</text>`:"";return}
  const pad={l:40,r:20,t:24,b:30},lo=Math.min(...P.map(p=>p.c))-10,hi=Math.max(...P.map(p=>p.c))+10;
  const X=i=>pad.l+i/(P.length-1)*(W-pad.l-pad.r),Y=v=>H-pad.b-(v-lo)/(hi-lo)*(H-pad.t-pad.b);
  let g=`<polyline points="${P.map((p,i)=>`${X(i)},${Y(p.c)}`).join(" ")}" fill="none" stroke="var(--green)" stroke-width="2.5"/>`.replace("var(--green)","var(--gold2)");
  g+=P.map((p,i)=>`<circle cx="${X(i)}" cy="${Y(p.c)}" r="${p.s===S?6:4}" fill="${p.s===S?"#c9a94a":"var(--ink)"}"/><text x="${X(i)}" y="${Y(p.c)-10}" font-size="12" text-anchor="middle" fill="var(--ink)">${p.c.toFixed(0)}</text>`+(W>460||i===0||i===P.length-1?`<text x="${X(i)}" y="${H-10}" font-size="11" text-anchor="${i===0?"start":i===P.length-1?"end":"middle"}" fill="var(--mute)">${new Date(p.s+"T12:00:00").toLocaleDateString("en-US",{month:"short"})} '${p.s.slice(2,4)} · ${p.m.toFixed(2)}</text>`:"")).join("");
  s.innerHTML=g}
let SCOPE="session";
const PAL=["#c9a94a","#2f7d5b","#a0453f","#2b5c8a","#7a6a9a","#6b6f6a"];
const grpName=r=>/ · /.test(r.setup)?r.setup:(r.session<"2026"?"Untagged · 2025 sessions":"Untagged · "+fmtDate(r.session));
const rad=d=>d*Math.PI/180;
function trajPath(o,X,Y){const c=o.carry,h=o.apex;if(!(c>0)||!(h>0))return "";const l=rad(Math.min(Math.max(o.launch||15,4),60)),d=rad(Math.min(Math.max(o.descent||40,8),70));
  let xa=c-2*h/Math.tan(d);xa=Math.min(Math.max(xa,c*.5),c*.8);const c1=Math.min(h/Math.tan(l),xa*.95),c2=Math.max(c-h/Math.tan(d),xa);
  return `M${X(0)} ${Y(0)} Q${X(c1)} ${Y(h)} ${X(xa)} ${Y(h)} Q${X(c2)} ${Y(h)} ${X(c)} ${Y(0)}`}
function ellPts(rows,X,Y,kx,ky,k){const p=rows.filter(r=>r[kx]!=null&&r[ky]!=null);if(p.length<3)return "";const mx=avg(p.map(r=>r[kx])),my=avg(p.map(r=>r[ky]));
  let sxx=0,syy=0,sxy=0;p.forEach(r=>{const a=r[kx]-mx,b=r[ky]-my;sxx+=a*a;syy+=b*b;sxy+=a*b});sxx/=p.length;syy/=p.length;sxy/=p.length;
  const t=Math.atan2(2*sxy,sxx-syy)/2,m=(sxx+syy)/2,q=Math.sqrt(((sxx-syy)/2)**2+sxy**2),l1=Math.sqrt(Math.max(m+q,0.25)),l2=Math.sqrt(Math.max(m-q,0.25));
  const pts=[];for(let i=0;i<48;i++){const a=i/48*2*Math.PI,u=k*l1*Math.cos(a),v=k*l2*Math.sin(a);pts.push(`${X(mx+u*Math.cos(t)-v*Math.sin(t)).toFixed(1)},${Y(my+u*Math.sin(t)+v*Math.cos(t)).toFixed(1)}`)}return pts.join(" ")}
function flightG(items,W,H,small){const pad={l:small?34:40,r:16,t:24,b:30};const mx=Math.max(50,...items.map(o=>Math.max(o.carry||0,o.total||0)))*1.06,mh=Math.max(10,...items.map(o=>o.apex||0))*1.3;
  const X=v=>pad.l+v/mx*(W-pad.l-pad.r),Y=v=>H-pad.b-v/mh*(H-pad.t-pad.b);let g="";const st=mx>200?50:20;
  for(let v=0;v<=mx;v+=st)g+=`<line x1="${X(v)}" x2="${X(v)}" y1="${pad.t}" y2="${H-pad.b}" stroke="var(--line)"/>`+(W>420||v%(st*2)===0?`<text x="${X(v)}" y="${H-10}" font-size="12" text-anchor="middle" fill="var(--mute)">${v}</text>`:"");
  const hs=mh>40?20:10;for(let v=hs;v<mh;v+=hs)g+=`<line x1="${pad.l}" x2="${W-pad.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${pad.l-6}" y="${Y(v)+4}" font-size="12" text-anchor="end" fill="var(--mute)">${v}</text>`;
  g+=`<line x1="${pad.l}" x2="${W-pad.r}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--mute)"/><text x="4" y="${pad.t-10}" font-size="11" fill="var(--mute)">height yd</text>`;
  items.forEach(o=>{const p=trajPath(o,X,Y);if(!p)return;g+=`<path d="${p}" fill="none" stroke="${o.col}" stroke-width="${o.w||1.5}" stroke-opacity="${o.op??1}" stroke-linecap="round"/>`;
    if(o.total>o.carry)g+=`<line x1="${X(o.carry)}" x2="${X(o.total)}" y1="${Y(0)-1.5}" y2="${Y(0)-1.5}" stroke="${o.col}" stroke-opacity="${o.op??1}" stroke-width="${Math.max(1,(o.w||1.5)-.5)}" stroke-dasharray="3 3"/>`;
    if(o.label)g+=`<text x="${X(o.carry)}" y="${Y(0)-8-(o.ly||0)}" font-size="12" font-weight="600" text-anchor="middle" fill="${o.col}">${o.label}</text>`});return g}
function dispG(sets,W,H){const pad={l:40,r:16,t:16,b:30};const all=sets.flatMap(s=>s.rows).filter(r=>r.total!=null&&r.offline!=null);if(!all.length)return "";
  const xs=all.map(r=>r.total),lo=Math.max(0,Math.floor((Math.min(...xs)-15)/10)*10),hi=Math.ceil((Math.max(...xs)+10)/10)*10,mo=Math.max(15,...all.map(r=>Math.abs(r.offline)))*1.2;
  const X=v=>pad.l+(v-lo)/(hi-lo)*(W-pad.l-pad.r),Y=v=>pad.t+(v+mo)/(2*mo)*(H-pad.t-pad.b);let g="";const st=hi-lo>100?20:10;
  for(let v=lo;v<=hi;v+=st)g+=`<line x1="${X(v)}" x2="${X(v)}" y1="${pad.t}" y2="${H-pad.b}" stroke="var(--line)"/>`+(W>420||(v-lo)%(st*2)===0?`<text x="${X(v)}" y="${H-10}" font-size="12" text-anchor="middle" fill="var(--mute)">${v}</text>`:"");
  const os=mo>40?20:10;for(let v=-Math.floor(mo/os)*os;v<=mo;v+=os)if(v&&Math.abs(v)<mo-os*.6)g+=`<text x="${pad.l-6}" y="${Y(v)+4}" font-size="11" text-anchor="end" fill="var(--mute)">${Math.abs(v)}</text>`;
  g+=`<line x1="${pad.l}" x2="${W-pad.r}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--gold2)" stroke-dasharray="4 4"/><text x="${pad.l-6}" y="${pad.t+10}" font-size="12" font-weight="600" text-anchor="end" fill="var(--mute)">L</text><text x="${pad.l-6}" y="${H-pad.b-2}" font-size="12" font-weight="600" text-anchor="end" fill="var(--mute)">R</text>`;
  sets.forEach(s=>{const e=ellPts(s.rows,X,Y,"total","offline",2);if(e)g+=`<polygon points="${e}" fill="${s.col}" fill-opacity=".14" stroke="${s.col}" stroke-opacity=".7" stroke-width="1.5"/>`});
  sets.forEach(s=>{g+=s.rows.filter(r=>r.total!=null&&r.offline!=null).map(r=>`<circle cx="${X(r.total)}" cy="${Y(r.offline)}" r="${r===s.hi?7:4.5}" fill="${s.col}" fill-opacity="${r===s.hi?1:.8}" stroke="var(--card)" stroke-width="1"/>`).join("")});return g}
function drawFlight2(){const s=$("flight").firstElementChild,W=s.clientWidth,H=s.clientHeight;if(!W)return;
  const items=FL.filter(r=>r!==BEST).map(r=>({...r,col:"var(--ink)",op:.35,w:1.3}));if(BEST)items.push({...BEST,col:"#c9a94a",w:3,label:BEST.carry.toFixed(1)});s.innerHTML=flightG(items,W,H)}
function drawDisp2(){const s=$("disp").firstElementChild,W=s.clientWidth,H=s.clientHeight;if(!W)return;s.innerHTML=dispG([{rows:FL,col:"var(--ink)",hi:BEST}],W,H).replace(/fill="var\(--ink\)" fill-opacity="1"/,'fill="#c9a94a" fill-opacity="1"')}
function stats(V){const g=k=>V.map(r=>r[k]).filter(x=>x!=null&&!isNaN(x));
  return {n:V.length,smash:avg(g("smash")),club:avg(g("club_speed")),ball:avg(g("ball_speed")),carry:avg(g("carry")),total:avg(g("total")),csd:sd(g("carry")),miss:avg(g("offline").map(Math.abs)),launch:avg(g("launch")),spin:avg(g("spin")),apex:avg(g("apex")),descent:avg(g("descent"))}}
function verdict(S2){const ok=S2.filter(s=>s.st.n>=5);if(ok.length<2)return S2.length>1?`<p class="cap">Hit at least 5 valid shots with each setup for a fair comparison.</p>`:"";
  const by=(k,dir)=>ok.slice().sort((a,b)=>dir*(b.st[k]-a.st[k]));const sm=by("smash",1),ca=by("carry",1),ti=by("csd",-1),mi=by("miss",-1);
  return `<ul class="work" style="margin-top:10px"><li><b>Best strike:</b> ${esc(sm[0].nm)}, smash ${f(sm[0].st.smash,2)} vs ${f(sm[1].st.smash,2)} for ${esc(sm[1].nm)}.</li><li><b>Longest carry:</b> ${esc(ca[0].nm)}, ${f(ca[0].st.carry)} yd, +${f(ca[0].st.carry-ca[1].st.carry)} over ${esc(ca[1].nm)}.</li><li><b>Most consistent distance:</b> ${esc(ti[0].nm)}, carry ±${f(ti[0].st.csd)} yd.</li><li><b>Straightest:</b> ${esc(mi[0].nm)}, average miss ${f(mi[0].st.miss)} yd offline.</li></ul>`}
function renderSummary(){
  $("scope").innerHTML=[["session","This session"],["all","All sessions"]].map(([k,l])=>`<button type="button" data-k="${k}" aria-pressed="${SCOPE===k}">${l}</button>`).join("");
  const pool=(SCOPE==="all"?D:D.filter(r=>r.session===S)).filter(r=>r.valid);
  const clubs=[...new Set(pool.map(r=>r.club))].sort((a,b)=>ORDER.indexOf(a)-ORDER.indexOf(b));
  if(!clubs.length){$("sumbody").innerHTML='<p class="cap">No valid shots in this view.</p>';return}
  SUMS=[];
  $("sumbody").innerHTML=clubs.map((c,ci)=>{const groups={};pool.filter(r=>r.club===c).forEach(r=>{const k=grpName(r);(groups[k]=groups[k]||[]).push(r)});
    const names=Object.keys(groups).sort((a,b)=>(a.startsWith("Untagged")-b.startsWith("Untagged"))||a.localeCompare(b));
    const S2=names.map((nm,i)=>{const rows=groups[nm];return {nm,col:PAL[i%PAL.length],st:stats(rows),rows,hi:rows.reduce((b,r)=>!b||r.carry>b.carry?r:b,null)}});SUMS.push(S2);
    const cols=[["Shots","n",0,0],["Smash","smash",2,1],["Club mph","club",1,1],["Ball mph","ball",1,1],["Carry","carry",1,1],["Total","total",1,1],["Carry ±","csd",1,-1],["Avg miss","miss",1,-1],["Launch °","launch",1,0],["Spin","spin",0,0],["Apex","apex",1,0],["Descent °","descent",1,0]];
    const best={};if(S2.length>1)cols.forEach(([,k,,dir])=>{if(!dir)return;const v=S2.map(s=>s.st[k]).filter(x=>x!=null);if(v.length)best[k]=dir>0?Math.max(...v):Math.min(...v)});
    const tbl=`<table><thead><tr><th>${esc(NAMES[c]||c)}</th>${cols.map(([l,k])=>`<th class="${k==="smash"?"sm-col":""}">${l}</th>`).join("")}</tr></thead><tbody>`+
      S2.map(s=>`<tr><td><span class="sw" style="background:${s.col}"></span>${esc(s.nm)}</td>${cols.map(([,k,d])=>{const v=s.st[k],b=best[k]!=null&&v!=null&&Math.abs(v-best[k])<1e-9;return `<td class="${k==="smash"?"sm-col":""}${b?" best":""}">${f(v,d)}</td>`}).join("")}</tr>`).join("")+
      (TOUR[c]?`<tr class="tour"><td>Tour average</td><td>—</td><td class="sm-col">${TOUR[c].toFixed(2)}</td><td>—</td><td>—</td><td>${TOURCARRY[c]||"—"}</td>${"<td>—</td>".repeat(7)}</tr>`:"")+`</tbody></table>`;
    return `<section class="panel" style="margin-top:12px"><h2>${esc(NAMES[c]||c)} · ${S2.length} setup${S2.length>1?"s":""} compared</h2><div class="scroll">${tbl}</div><p class="cap">Averages of valid shots. Gold cell = best in that column (higher smash, speed and distance; lower spread and miss).</p>${verdict(S2)}
      <div class="grid2"><div><h3 class="h3">Average ball flight</h3><div class="fig" id="sf${ci}"><svg></svg></div><p class="cap">One curve per setup from its average launch, apex, descent and carry; dashed = roll.</p></div><div><h3 class="h3">Dispersion</h3><div class="fig" id="sd${ci}"><svg></svg></div><p class="cap">Total distance vs offline, as in the GSPro Portal. Shaded area holds about 86% of each setup's shots.</p></div></div></section>`}).join("");
  drawSum()}
let SUMS=[];
function drawSum(){SUMS.forEach((S2,ci)=>{const a=$("sf"+ci),b=$("sd"+ci);if(!a||!b)return;const sa=a.firstElementChild,sb=b.firstElementChild;
  if(sa.clientWidth)sa.innerHTML=flightG(S2.map(s=>({carry:s.st.carry,total:s.st.total,apex:s.st.apex,launch:s.st.launch,descent:s.st.descent,col:s.col,w:3,label:f(s.st.carry,0)})).map((o,i)=>({...o,ly:i*15})),sa.clientWidth,sa.clientHeight);
  if(sb.clientWidth)sb.innerHTML=dispG(S2,sb.clientWidth,sb.clientHeight)})}

const ro=new ResizeObserver(()=>{drawFlight2();drawDisp2();drawProg();drawSum()});["flight","disp","prog","sumbody"].forEach(id=>ro.observe($(id)));
$("scope").addEventListener("click",e=>{const b=e.target.closest("button");if(b){SCOPE=b.dataset.k;renderSummary()}});
$("sess").addEventListener("change",e=>{S=e.target.value;render()});
$("tabs").addEventListener("click",e=>{const b=e.target.closest("button");if(b){C=b.dataset.c;render()}});
const fromHash=()=>{const m=location.hash.match(/^#s(\d{4})(\d{2})(\d{2})$/);if(m){const s=`${m[1]}-${m[2]}-${m[3]}`;if(sessions.includes(s))S=s}};
fromHash();window.addEventListener("hashchange",()=>{fromHash();render()});
render();

return {get session(){return S}};
};
