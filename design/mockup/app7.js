/* ---------- workout layouts (toggle) ---------- */
const WKL=[['table','Table','Hevy-style set table'],['focus','Focus','One big set at a time'],['compare','Overload','Beat last time, drag numbers'],['stack','Stack','Whole workout on one page']];
function wkL(){return S.prefs.wkLayout||'table'}
const wkStep=()=>S.prefs.unit==='lb'?5:2.5;
const _ghostFor=ghostFor;
function sugFor(b,i){const s=b.sets[i];const g=_ghostFor(b,i);const pv=prevFor(b.name,i);if(!pv||!s)return{...g,up:''};
 const m=String(s.target||'').match(/(\d+)\D+(\d+)/);const lo=m?+m[1]:null,top=m?+m[2]:null;const pw=+dispW(pv.w,pv.u);
 if(top&&pv.r>=top)return{w:fmtW(pw+wkStep()),r:String(lo),up:'w'};return{w:fmtW(pw),r:String(pv.r+1),up:'r'}}
ghostFor=function(b,i){const s=b.sets[i];const g=wkL()==='compare'?sugFor(b,i):_ghostFor(b,i);if(s&&(s.gw!=null||s.gr!=null))return{...g,w:s.gw??g.w,r:s.gr??g.r,up:''};return g};
function wkHeader(w){const sets=savedCount(w);const exDone=w.blocks.filter(x=>x.sets.length&&x.sets.every(s=>s.status==='completed')).length;
 const tot=w.blocks.reduce((a,x)=>a+x.sets.length,0),dn=w.blocks.reduce((a,x)=>a+x.sets.filter(q=>q.status==='completed').length,0),pc=tot?Math.round(dn/tot*100):0;
 return `<header class="wkhead"><div class="wkbar"><button class="gicon" data-a="go" data-v="routines" aria-label="Back to routines">${WI.back}</button><div class="wkt"><div class="wkname">${esc(w.name)}</div><div class="wkdur num" data-dur>${fmtDur(Date.now()-w.startedAt)}</div></div><button class="gbtn lime sm" data-a="finishAsk">Finish</button></div>
 ${tot?`<div class="wkprog" role="progressbar" aria-valuenow="${dn}" aria-valuemax="${tot}"><i style="width:${pc}%"></i><b class="num" style="left:clamp(22px,${pc}%,calc(100% - 22px))">${dn}/${tot}</b></div>`:''}<div class="wkstats"><div><b class="num">${wkVolume(w).toLocaleString()}</b><span>${S.prefs.unit} volume</span></div><div><b class="num">${sets}</b><span>sets</span></div><div><b class="num">${exDone}/${w.blocks.length}</b><span>exercises</span></div></div></header>`}
function exTop(b,sub){const eq=((EX[b.name]&&EX[b.name][4])||'Equipment').replace(/^./,c=>c.toUpperCase());
 return `<div class="exhead">${thumb(b.name,52)}<div class="exmeta"><button class="exname" data-a="openLib" data-v="pick" title="Switch exercise">${esc(b.name)}</button>
 <div class="exsub">${sub||''}<button class="mini" data-a="equip">${esc(eq)}</button><button class="mini" data-a="restPick" data-ctx="block">${WI.clock}<span>${b.rest?fmtT(b.rest):'Off'}</span></button></div></div>${mmap(b.name)}</div>`}
const blkDone=b=>b.sets.length&&b.sets.every(s=>s.status==='completed');
function nextUp(w){const n=w.blocks[w.active+1];return blkDone(w.blocks[w.active])&&n?`<button class="glass nextup" data-a="selectBlock" data-v="${w.active+1}"><div><div class="rlab">Next up</div><div class="body">${esc(n.name)}</div></div><span class="gicon lime">${WI.back.replace('M15 5l-7 7 7 7','M9 5l7 7-7 7')}</span></button>`:''}

/* Focus: one set at a time */
function fvInit(b,i){if(U.fv&&U.fv.b===b.id&&U.fv.i===i)return;let w,r;if(b.sets[i]){const g=ghostFor(b,i);w=parseFloat(g.w);r=parseInt(g.r)}
 const last=b.sets.filter(x=>x.status==='completed').slice(-1)[0];if(!(w>=0))w=last?+dispW(last.w,last.u):20;if(!(r>0))r=last?last.r:8;U.fv={b:b.id,i,w,r}}
function focusCard(w,b){const unit=S.prefs.unit;const idx=b.sets.findIndex(s=>s.status==='planned');const i=idx<0?b.sets.length:idx;fvInit(b,i);const v=U.fv;
 const done=b.sets.filter(s=>s.status==='completed');const last=done.slice(-1)[0];const resting=S.rest&&!S.rest.complete;const pv=prevFor(b.name,i);
 const dots=b.sets.map((s,k)=>`<span class="fdot ${s.status==='completed'?(s.check?'warn':'done'):''} ${k===i&&!resting?'cur':''} ${U.flash===s.id?'pop':''}"><b class="num">${s.status==='completed'?`${dispW(s.w,s.u)}×${s.r}`:k+1}</b></span>`).join('')+(idx<0&&!resting?`<span class="fdot cur"><b class="num">${i+1}</b></span>`:'');
 const total=Math.max(b.sets.length,i+1);
 if(resting){const r=S.rest;const left=Math.max(0,Math.ceil((r.endsAt-Date.now())/1000));const pct=Math.min(1,left/r.total);
  const nx=idx>=0?`Set ${idx+1} · <b class="num">${_ghostFor(b,idx).w||'—'} ${unit} × ${_ghostFor(b,idx).r||'—'}</b>`:w.blocks[w.active+1]?`<b>${esc(w.blocks[w.active+1].name.replace(/ - .*$/,''))}</b>`:'Finish when you’re ready';
  return `<section class="glass excard fcard">${exTop(b)}<div class="fdots">${dots}</div>
  <div class="frest"><div class="fring"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20" class="trk"/><circle cx="24" cy="24" r="20" class="prg" data-tring style="stroke-dasharray:${RC};stroke-dashoffset:${RC*(1-pct)}"/></svg><div class="fring-t"><span class="rlab">Rest</span><b class="num" data-tleft>${fmtT(left)}</b></div></div>
  <div class="frow"><button class="gicon txt" data-a="restAdj" data-v="-1">−15</button><button class="gbtn" data-a="restSkip">${WI.skip}<span>Skip rest</span></button><button class="gicon txt" data-a="restAdj" data-v="1">+15</button></div></div>
  ${last?`<div class="flast"><span class="fck">${WI.check}</span><span class="num">Set ${done.length} · ${dispW(last.w,last.u)} ${unit} × ${last.r}</span><button class="link" data-a="fUndo">Undo</button></div>`:''}
  <div class="fnext"><span class="rlab">Next</span><span>${nx}</span></div></section>`}
 const cur=toKg(v.w,unit)*(1+v.r/30),pe=pv?wkE1(pv):0;const badge=!pv?'':cur>pe+1e-6?'<span class="fbadge up">▲ Beats last time</span>':Math.abs(cur-pe)<1e-6?'<span class="fbadge eq">= Matches last time</span>':'<span class="fbadge dn">▼ Below last time</span>';
 return `<section class="glass excard fcard">${exTop(b)}<div class="fdrow"><div class="fdots">${dots}</div><span class="fsetof num">Set ${i+1} of ${total}</span></div>
 ${blkDone(b)&&w.blocks[w.active+1]?`<div class="fdone"><span>All ${b.sets.length} sets done.</span><button class="link" data-a="selectBlock" data-v="${w.active+1}">Next exercise ›</button></div>`:''}
 <div class="fsteps"><div class="fstep"><div class="fval"><b class="num">${fmtW(v.w)}</b><span>${unit}</span></div><div class="fpm"><button class="fbtn" data-a="fStep" data-v="w-" aria-label="Less weight">−</button><button class="fbtn" data-a="fStep" data-v="w+" aria-label="More weight">+</button></div></div>
 <div class="fstep"><div class="fval"><b class="num">${v.r}</b><span>reps</span></div><div class="fpm"><button class="fbtn" data-a="fStep" data-v="r-" aria-label="Fewer reps">−</button><button class="fbtn" data-a="fStep" data-v="r+" aria-label="More reps">+</button></div></div></div>
 <div class="fcmp"><span>${pv?`Last time <b class="num">${dispW(pv.w,pv.u)} × ${pv.r}</b>`:'No previous set'}</span>${badge}</div>
 <button class="gbtn lime big flog" data-a="fLog">${WI.check}<span>Log set ${i+1}</span></button>
 ${last?`<button class="gbtn big" data-a="fSame">Same as last · <span class="num">${dispW(last.w,last.u)} × ${last.r}</span></button>`:''}</section>`}
function focusRest(w){return w.blocks.map((b,i)=>i<=w.active?'':`<button class="glass fup" data-a="selectBlock" data-v="${i}">${thumb(b.name,36)}<span class="body">${esc(b.name.replace(/ - .*$/,''))}</span><span class="caption num">${b.sets.length} sets</span></button>`).join('')}

/* Overload: beat last time */
function volOf(sets){return sets.filter(s=>s.status==='completed'&&!s.check).reduce((a,s)=>a+toKg(s.w,s.u)*s.r,0)}
function lastVol(name){for(const h of S.history){const b=h.blocks.find(x=>x.name===name);if(b)return volOf(b.sets)}return 0}
function cmpRows(b){const prs=prIds(b);return b.sets.map((s,i)=>{const pv=prevFor(b.name,i);const planned=s.status==='planned';const g=planned?ghostFor(b,i):null;const cls=planned?'planned':s.check?'warn':'done';
 let dl='';if(!planned&&pv&&!s.check){const a=wkE1(s),p=wkE1(pv);dl=a>p+1e-6?'<i class="dl up">▲</i>':Math.abs(a-p)<1e-6?'<i class="dl eq">=</i>':'<i class="dl dn">▼</i>'}
 const num=(k,val,up)=>`<span class="m num"><i class="ghost dn2 ${up?'sug':''}" data-drag="${k}" data-b="${b.id}" data-s="${s.id}" data-val="${esc(val)}">${val||'—'}${up?'<sup>↑</sup>':''}</i></span>`;
 return `<div class="srow ${cls} ${U.flash===s.id?'flash':''}" data-a="editSet" data-b="${b.id}" data-s="${s.id}" role="button" tabindex="0" aria-label="Set ${i+1}">
 <span class="n num">${i+1}</span><span class="p num">${pv?`${dispW(pv.w,pv.u)} × ${pv.r}`:'—'}${dl}</span>
 ${planned?num('w',g.w,g.up==='w')+num('r',g.r,g.up==='r'):`<span class="m num">${dispW(s.w,s.u)}</span><span class="m num">${s.r}</span>`}
 <button class="ck" data-a="quickDone" data-b="${b.id}" data-s="${s.id}" aria-label="${planned?'Complete':'Edit'} set ${i+1}">${s.check?'!':WI.check}</button>${prs.has(s.id)?'<i class="prb">PR</i>':''}</div>`}).join('')}
function cmpCard(b){const unit=S.prefs.unit;const lv=lastVol(b.name),tv=volOf(b.sets);const cv=v=>Math.round(unit==='lb'?v/0.45359237:v);const pct=lv?Math.round((tv/lv-1)*100):0;const d=U.draft&&U.draft.b===b.id?U.draft:null;
 return `<section class="glass excard">${exTop(b)}
 ${lv?`<div class="ometer"><div class="spread"><span class="rlab">vs last time</span><span class="num ${tv>lv?'good':''}">${cv(tv).toLocaleString()} / ${cv(lv).toLocaleString()} ${unit} ${tv>lv?`<b>+${pct}%</b>`:''}</span></div><div class="obar"><i style="width:${Math.min(100,tv/lv*100)}%"></i><u></u></div></div>`:'<div class="hint">First time here. Start light and log your first set.</div>'}
 <div class="hint ohint">↑ Suggested to beat last time. Drag a number up or down, swipe a set right to log it.</div>
 <div class="stable"><div class="shead"><span class="n">Set</span><span class="p">Last</span><button class="m uflip" data-a="toggleUnit">${unit} ${WI.swap}</button><span class="m">Reps</span><span class="t"></span></div>
 ${cmpRows(b)}${!b.sets.length&&!d?'<div class="sempty">No sets yet. Say one, or tap Add set.</div>':''}
 ${d?`<div class="srow draft"><span class="n">${b.sets.length+1}</span><span class="p">New</span><input class="numin m" id="dw" inputmode="decimal" placeholder="${unit}" value="${esc(d.w)}"><input class="numin m" id="dr" inputmode="numeric" placeholder="Reps" value="${esc(d.r)}"><button class="ck go" data-a="saveDraft">${WI.check}</button></div>`:''}</div>
 <div class="exfoot"><button class="gbtn" data-a="${d?'cancelDraft':'addSet'}">${d?'Cancel':`${WI.plus}<span>Add set</span>`}</button></div></section>`}

/* Stack: whole workout */
function stackRow(b,i){const t=b.sets.length,c=b.sets.filter(s=>s.status==='completed').length;
 return `<button class="glass stkrow ${t&&c===t?'full':''}" data-a="selectBlock" data-v="${i}">${thumb(b.name,40)}<div class="stkm"><div class="body">${esc(b.name.replace(/ - .*$/,''))}</div><div class="stkchips">${b.sets.map(s=>s.status==='completed'?`<i class="on num">${dispW(s.w,s.u)}×${s.r}</i>`:`<i class="num">${esc(s.target||'—')}</i>`).join('')}</div></div><span class="pring" style="--p:${t?c/t*360:0}deg"><i class="num">${t&&c===t?WI.check:c}</i></span></button>`}

function wkLayoutScreen(){const L=wkL();const w=S.workout;if(L==='table'||!w)return workoutScreen();const b=w.blocks[w.active];
 const empty=`<section class="glass excard wkempty"><div class="heading">No exercises yet</div><p class="muted" style="margin:0">Add one, or say “switch to squat”.</p><button class="gbtn lime big" data-a="openLib" data-v="pick">${WI.plus}<span>Add exercise</span></button></section>`;
 let body;
 if(L==='focus')body=`${w.blocks.length>1?exStrip(w):''}${b?focusCard(w,b):empty}${b&&w.blocks.length>w.active+1?`<div class="caption fcap">Later</div>${focusRest(w)}`:''}`;
 else if(L==='compare')body=`${w.blocks.length?exStrip(w):''}${nextUp(w)}${b?cmpCard(b):empty}`;
 else body=`${w.blocks.map((x,i)=>i===w.active?exCard(x):stackRow(x,i)).join('')||empty}<button class="gbtn big stkadd" data-a="openLib" data-v="pick">${WI.plus}<span>Add exercise</span></button>`;
 const dock=L==='focus'&&S.rest&&!S.rest.complete?'':restDock();
 return `<div class="scroll wk wkl-${L}">${wkHeader(w)}<div class="wkbody">${body}${wkSync()}</div></div>${dock}`}
SCREENS.workout=wkLayoutScreen;

Object.assign(A,{
wkLayout(d){S.prefs.wkLayout=d.v;U.fv=null;if(!S.workout){const r={id:'demo',name:'Push A',days:[{name:'Day 1',exercises:[{name:'Barbell Bench Press - Medium Grip',sets:4,reps:6,max:8,rest:120},{name:'Incline Dumbbell Press',sets:3,reps:8,max:10,rest:90},{name:'Side Lateral Raise',sets:3,reps:12,max:15,rest:60}]}]};if(!S.history.length)seedDemo();startRoutine(r,0)}
 S.route='workout';render();toast(WKL.find(x=>x[0]===d.v)[1]+' layout')},
fStep(d){const v=U.fv;if(!v)return;if(d.v==='w+')v.w=+(v.w+wkStep()).toFixed(2);if(d.v==='w-')v.w=Math.max(0,+(v.w-wkStep()).toFixed(2));if(d.v==='r+')v.r=Math.min(100,v.r+1);if(d.v==='r-')v.r=Math.max(1,v.r-1);haptic();render()},
fLog(){const v=U.fv;if(!v)return;const s=logSet(v.w,v.r,'Typed');U.fv=null;flash(s.id);render()},
fSame(){const W=S.workout,b=W.blocks[W.active];const l=b.sets.filter(s=>s.status==='completed').slice(-1)[0];if(!l)return;const s=logSet(+dispW(l.w,l.u),l.r,'Typed');U.fv=null;flash(s.id);render()},
fUndo(){const W=S.workout,b=W.blocks[W.active];const l=b.sets.filter(s=>s.status==='completed').slice(-1)[0];if(!l)return;
 if(l.target)Object.assign(l,{status:'planned',w:null,r:null,check:false});else b.sets=b.sets.filter(s=>s!==l);S.rest=null;U.fv=null;log('Set undone');render();toast('Set removed')}});

/* Overload gestures: drag numbers, swipe rows */
let PG=null,noClick=0;
document.addEventListener('pointerdown',e=>{if(wkL()!=='compare'||S.route!=='workout')return;const d=e.target.closest('[data-drag]');const row=e.target.closest('.srow.planned');if(!d&&!row||e.target.closest('.ck'))return;
 PG={x:e.clientX,y:e.clientY,d,row,moved:false,base:d?parseFloat(d.dataset.val)||0:0};if(d)try{d.setPointerCapture(e.pointerId)}catch(_){}});
document.addEventListener('pointermove',e=>{if(!PG)return;const dx=e.clientX-PG.x,dy=e.clientY-PG.y;
 if(PG.d){if(Math.abs(dy)>6)PG.moved=true;if(!PG.moved)return;e.preventDefault();const k=PG.d.dataset.drag,st=Math.round(-dy/16);
  PG.val=k==='w'?Math.max(0,+(PG.base+st*wkStep()).toFixed(2)):Math.max(1,Math.min(100,Math.round(PG.base)+st));PG.d.textContent=fmtW(PG.val);PG.d.classList.add('dragging')}
 else{if(!PG.moved&&Math.abs(dx)>10&&Math.abs(dx)>Math.abs(dy))PG.moved=true;if(!PG.moved)return;const x=Math.max(0,Math.min(160,dx));PG.row.style.transform=`translateX(${x}px)`;PG.row.classList.toggle('armed',x>90)}});
document.addEventListener('pointerup',e=>{const p=PG;PG=null;if(!p||!p.moved)return;noClick=Date.now();
 if(p.d){const b=S.workout.blocks.find(x=>x.id===p.d.dataset.b);const i=b.sets.findIndex(x=>x.id===p.d.dataset.s);const s=b.sets[i];const g=ghostFor(b,i);s.gw=g.w;s.gr=g.r;if(p.d.dataset.drag==='w')s.gw=fmtW(p.val);else s.gr=String(p.val);haptic();render();return}
 const dx=e.clientX-p.x;if(dx>90){const r=p.row;A.quickDone({b:r.dataset.b,s:r.dataset.s})}else{p.row.style.transform='';p.row.classList.remove('armed')}});
document.addEventListener('click',e=>{if(Date.now()-noClick<350){e.stopPropagation();e.preventDefault()}},true);

/* panel + keyboard */
const _render7=render;render=function(){_render7();document.documentElement.dataset.wkl=wkL();document.querySelectorAll('#wklayouts button').forEach(b=>b.classList.toggle('on',b.dataset.v===wkL()))};
document.addEventListener('keydown',e=>{if(e.target.closest&&e.target.closest('input,textarea'))return;if(e.key==='l'||e.key==='L'){const i=WKL.findIndex(x=>x[0]===wkL());A.wkLayout({v:WKL[(i+1)%WKL.length][0]})}});
render();
