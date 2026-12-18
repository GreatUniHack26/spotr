/* ---------- workout ops ---------- */
function ensureWorkout(name='Workout'){if(!S.workout){S.workout={id:uid(),name,startedAt:Date.now(),blocks:[],active:0};log('Workout started')}return S.workout}
function startExercise(name,src='Typed'){const w=ensureWorkout();let i=w.blocks.findIndex(b=>b.name===name);if(i<0){w.blocks.push({id:uid(),name,rest:90,sets:[]});i=w.blocks.length-1}w.active=i;log('Exercise selected · '+name,src)}
function logSet(w,r,src='Typed',unit=S.prefs.unit){const W=ensureWorkout();if(!W.blocks.length)startExercise('Barbell Bench Press - Medium Grip',src);const b=W.blocks[W.active];
const check=toKg(w,unit)>400||r>50||r<1;const planned=b.sets.find(s=>s.status==='planned');let s;
if(planned){Object.assign(planned,{w,r,u:unit,status:'completed',check,synced:false,t:Date.now()});s=planned}else{s={id:uid(),w,r,u:unit,status:'completed',check,synced:false,t:Date.now()};b.sets.push(s)}
log(check?'Set logged · check this set':'Set logged',src);beep(check?440:988);haptic();if(b.rest&&!check)startRest(b.rest);return s}
function startRest(sec){S.rest={endsAt:Date.now()+sec*1000,total:sec,complete:false}}
function lastSet(){const W=S.workout;if(!W)return null;const b=W.blocks[W.active];if(!b)return null;const c=b.sets.filter(s=>s.status==='completed');return c.length?{b,s:c[c.length-1]}:null}
function finishWorkout(){const w=S.workout;w.blocks.forEach(b=>b.sets=b.sets.filter(s=>s.status==='completed'));w.blocks=w.blocks.filter(b=>b.sets.length);w.finishedAt=Date.now();if(w.blocks.length)S.history.unshift(w);S.workout=null;S.rest=null;log('Workout finished');U.finished=true;beep(1175,.2)}
function startRoutine(r,di){const d=r.days[di];if(S.workout&&savedCount(S.workout)){toast('Finish your current workout first');return}
S.workout={id:uid(),name:r.days.length>1?`${r.name} · ${d.name}`:r.name,startedAt:Date.now(),active:0,blocks:d.exercises.map(e=>{const tr=e.failure?'Fail':e.max?`${e.reps}–${e.max}`:String(e.reps);return{id:uid(),name:e.name,rest:e.rest||90,sets:Array.from({length:+e.sets||1},()=>({id:uid(),w:null,r:null,u:S.prefs.unit,status:'planned',target:tr}))}})};log('Workout started · '+r.name);S.route='workout'}
/* ---------- voice parser (simulated) ---------- */
const NUMW={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
function words2num(t){t=t.replace(/(\d+) and a half/g,(m,a)=>String(+a+.5)).replace(/a hundred/g,'100');
t=t.replace(/\b(one|two|three|four|five|six|seven|eight|nine) hundred(?: and)?(?: (twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety))?(?: (one|two|three|four|five|six|seven|eight|nine))?/g,(m,h,te,o)=>String(NUMW[h]*100+(NUMW[te]||0)+(NUMW[o]||0)));
t=t.replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[ -](one|two|three|four|five|six|seven|eight|nine)\b/g,(m,a,b)=>String(NUMW[a]+NUMW[b]));
return t.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b/g,m=>NUMW[m])}
function findExercise(t){for(const [k,v] of ALIASES)if(t.includes(k)&&EX[v])return v;const hit=CAT.find(c=>c[5]==='strength'&&t.includes(c[0].toLowerCase()));return hit&&hit[0]}
function handle(raw,src='Voice'){let t=' '+words2num(raw.toLowerCase()).replace(/[.,!?]/g,' ').replace(/\s+/g,' ')+' ';const wake=S.prefs.wake.toLowerCase();t=t.replace(' '+wake+' ',' ').replace(/ (hey|ok|okay) spotr /,' ');
const unit=S.prefs.unit;let reply;
const wM=t.match(/(\d+(?:\.\d+)?)\s*(kg|kilos?|kilograms?|lbs?|pounds?)?\s*(?:for|x|times|by)\s*(\d+)/)||null;
const wOnly=t.match(/(\d+(?:\.\d+)?)\s*(kg|kilos?|kilograms?|lbs?|pounds?)/);const rOnly=t.match(/(\d+)\s*reps?/);
const say=t.trim();
if(/\b(undo|delete (that|last)|scratch that|remove (that|last))\b/.test(t)){const l=lastSet();if(l){l.b.sets=l.b.sets.filter(s=>s!==l.s);log('Set undone',src);reply='Removed that set. The original is kept in your activity log.'}else reply='There’s nothing to undo yet.'}
else if(/\b(finish|end|done with) (the )?workout\b/.test(t)){if(S.workout){U.modal='finish';reply='Want me to finish and save the workout?'}else reply='No workout in progress.'}
else if(/\bskip (the )?rest\b/.test(t)){S.rest=null;reply='Rest skipped.'}
else if(/\brest\b/.test(t)&&/(\d+)\s*(s|sec|seconds?|min|minutes?)/.test(t)){const m=t.match(/(\d+)\s*(s|sec|seconds?|min|minutes?)/);const sec=/min/.test(m[2])?+m[1]*60:+m[1];startRest(Math.min(sec,600));reply=`Rest timer: ${restLabel(sec)}.`}
else if(/\b(actually|that was|make (it|that)|correct|change (it|that))\b/.test(t)&&(rOnly||wOnly||/\d/.test(t))){const l=lastSet();if(!l)reply='There’s no set to correct yet.';else{const n=t.match(/(\d+(?:\.\d+)?)/);if(wOnly&&!rOnly){l.s.w=+wOnly[1];l.s.u=/lb|pound/.test(wOnly[2])?'lb':/k/.test(wOnly[2])?'kg':unit}else{l.s.r=+(rOnly?rOnly[1]:n[1])}l.s.check=toKg(l.s.w,l.s.u)>400||l.s.r>50;l.s.synced=false;log('Set corrected',src);reply=`Corrected: ${dispW(l.s.w,l.s.u)} ${unit} × ${l.s.r}.`}}
else if(/\b(switch to|start|next exercise|do|move to|change to)\b/.test(t)&&findExercise(t)&&!wM){const ex=findExercise(t);startExercise(ex,src);reply=`Switched to ${ex}.`}
else if(wM||(wOnly&&rOnly)){const ex=findExercise(t);if(ex&&(!S.workout||S.workout.blocks[S.workout.active]?.name!==ex))startExercise(ex,src);
let w,r,u=unit;if(wM){w=+wM[1];r=+wM[3];if(wM[2])u=/lb|pound/.test(wM[2])?'lb':'kg'}else{w=+wOnly[1];r=+rOnly[1];u=/lb|pound/.test(wOnly[2])?'lb':'kg'}
const s=logSet(w,r,src,u);const b=S.workout.blocks[S.workout.active];reply=s.check?`Saved, but ${fmtW(w)} ${u} for ${r} looks unusual. I marked it “check this set”.`:`Logged ${b.name.split(' - ')[0]}: ${fmtW(w)} ${u} × ${r}.${b.rest?` Rest ${restLabel(b.rest)}.`:''}`}
else if(rOnly&&lastSet()){const l=lastSet();logSet(l.s.w,+rOnly[1],src,l.s.u);reply=`Logged ${dispW(l.s.w,l.s.u)} ${unit} × ${rOnly[1]}.`}
else if(findExercise(t)){const ex=findExercise(t);startExercise(ex,src);reply=`Started ${ex}. Say the weight and reps when you’re done.`}
else if(/\b(how|what|progress|doing|summary|suggest|should)\b/.test(t)){const W=S.workout;const n=W?savedCount(W):0;const l=lastSet();
reply=W?`${n} ${n===1?'set':'sets'} saved so far${l?`. Last: ${l.b.name.split(' - ')[0]} ${dispW(l.s.w,l.s.u)} ${unit} × ${l.s.r}`:''}. ${l&&l.s.r>=8?'Strong set, try adding 2.5 '+unit+' next.':'Keep the same weight for the next set.'}`:`No workout today yet. Your last session was ${S.history[0]?S.history[0].name:'none'}. Say an exercise to start.`}
else reply='I didn’t catch a set. Try “bench, 60 kilos for 8”.';
S.voice.chat.push({me:true,t:raw},{me:false,t:reply});S.voice.chat=S.voice.chat.slice(-20);speak(reply);return reply}
/* ---------- actions ---------- */
let listenTimer,typeTimer,sayIdx=0;
function listen(phrase){clearTimeout(listenTimer);clearInterval(typeTimer);U.listening=true;U.heard='';render();const target=phrase||SAY[sayIdx++%SAY.length];let i=0;
typeTimer=setInterval(()=>{i+=2;U.heard=target.slice(0,i);const h=$('#heard');if(h)h.textContent=U.heard;if(i>=target.length){clearInterval(typeTimer);listenTimer=setTimeout(()=>{U.listening=false;handle(target,'Voice');render()},350)}},45)}
const A={
go(d){S.route=d.v;U.modal=null;if(d.v!=='workout')U.finished=false;render()},
tab(d){S.route=d.v==='workout'?(S.workout&&S.route!=='workout'&&TABOF[S.route]!=='workout'?'workout':'routines'):d.v;if(d.v==='workout'&&TABOF[lastRoute]==='workout')S.route='routines';U.modal=null;U.editor=null;render()},
obNext(){if(S.obStep<8)S.obStep++;render()},obBack(){if(S.obStep>1)S.obStep--;render()},
obMic(){S.ob.mic=true;toast('Microphone allowed');render()},obSpeech(){S.ob.speech=true;render()},
obCheck(){S.ob.check='listening';render();setTimeout(()=>{S.ob.check='ok';beep(988);render()},1800)},
obFinish(){S.route='routines';toast('Setup complete');render()},
tutSay(){if(S.tut>=3)return;U.tutListen=true;render();setTimeout(()=>{U.tutListen=false;S.tut++;beep(988);render()},900)},
unit(d){S.prefs.unit=d.v;render()},toggleUnit(){S.prefs.unit=S.prefs.unit==='kg'?'lb':'kg';render()},
pref(d){S.prefs[d.k]=!S.prefs[d.k];render()},
persona(d){S.prefs.persona=d.v;const p=PERSONAS.find(x=>x[0]===d.v);if(p){S.prefs.wake=p[1];S.prefs.voice={Spotr:'Jessica',Coach:'Roger',River:'River'}[d.v]}render()},
voice(d){S.prefs.voice=d.v;render()},
play(d,e){e.stopPropagation();U.playing=d.v;render();speak(`Hi, I'm ${d.v==='System default'?'your spotter':d.v}. Logged: bench press, 60 kilos for 8.`);if(!S.prefs.sounds)toast('Sound is off');setTimeout(()=>{U.playing=null;render()},1800)},
startEmpty(){if(!S.workout){S.workout={id:uid(),name:'Workout',startedAt:Date.now(),blocks:[],active:0};log('Workout started')}S.route='workout';render()},
openLib(d){U.lib={mode:d.v,i:+d.i,j:+d.j,q:''};U.modal='library';render();setTimeout(()=>$('#libq')?.focus(),50)},
pickEx(d){const m=U.lib.mode;if(m==='editor'){U.editor.days[U.lib.i].exercises.push({name:d.v,sets:'3',repText:'8–12',rest:90})}else if(m==='replace'){U.editor.days[U.lib.i].exercises[U.lib.j].name=d.v}else{startExercise(d.v);S.route='workout'}U.modal=null;render()},
createEx(){A.pickEx({v:U.lib.q.trim().replace(/\b\w/g,c=>c.toUpperCase())});toast('Custom exercise created')},
closeModal(){U.modal=null;render()},
modal(d){U.modal=d.v;render()},
toggleSuggest(){U.suggest=!U.suggest;render()},split(d){U.split=d.v;render()},style(d){U.style=d.v;render()},
savePreset(){const p=presetPlan();S.routines.unshift({id:uid(),...p});U.suggest=false;toast('Routine saved');render()},
editPreset(){const p=presetPlan();U.editor={name:p.name,days:p.days.map(d=>({...d,exercises:d.exercises.map(e=>({...e,sets:String(e.sets)}))}))};U.suggest=false;render()},
createRoutine(){U.editor={name:'',days:[{name:'Day 1',exercises:[]}]};U.editErr='';render()},
editRoutine(d){const r=S.routines.find(x=>x.id===d.v);U.editor=JSON.parse(JSON.stringify(r));U.editor.days.forEach(day=>day.exercises.forEach(e=>{e.sets=String(e.sets)}));U.editErr='';render()},
deleteRoutine(d){S.routines=S.routines.filter(x=>x.id!==d.v);toast('Routine deleted');render()},
expand(d){U.expanded=U.expanded===d.v?null:d.v;render()},
startRoutine(d){startRoutine(S.routines.find(x=>x.id===d.v),+d.d);render()},
addDay(){U.editor.days.push({name:`Day ${U.editor.days.length+1}`,exercises:[]});render()},
removeDay(d){U.editor.days.splice(+d.i,1);render()},
moveDay(d){const a=U.editor.days,i=+d.i,o=+d.o;[a[i],a[i+o]]=[a[i+o],a[i]];render()},
moveEx(d){const a=U.editor.days[+d.i].exercises,j=+d.j,o=+d.o;[a[j],a[j+o]]=[a[j+o],a[j]];render()},
removeEx(d){U.editor.days[+d.i].exercises.splice(+d.j,1);render()},
cancelEditor(){U.editor=null;render()},
saveRoutine(){const e=U.editor;if(!e.name.trim()){U.editErr='Give the routine a name.';return render()}
for(const day of e.days){if(!day.exercises.length){U.editErr=`Add at least one exercise to ${day.name||'each day'}.`;return render()}for(const x of day.exercises){if(!/^\d+$/.test(String(x.sets).trim())||+x.sets<1){U.editErr=`Enter a whole number of sets for ${x.name}.`;return render()}const t=parseTarget(x.repText);if(!t){U.editErr=`Enter reps, a range, or “failure” for ${x.name}.`;return render()}Object.assign(x,t,{sets:+x.sets})}}
const r={id:e.id||uid(),name:e.name.trim(),days:e.days};const i=S.routines.findIndex(x=>x.id===r.id);if(i>=0)S.routines[i]=r;else S.routines.unshift(r);U.editor=null;U.editErr='';toast('Routine saved');render()},
restPick(d){if(d.ctx==='block'){U.restCtx={ctx:'block',name:S.workout.blocks[S.workout.active].name}}else{U.restCtx={ctx:'editor',i:+d.i,j:+d.j,name:U.editor.days[+d.i].exercises[+d.j].name}}U.modal='rest';render()},
setRest(d){const v=+d.v||0;if(U.restCtx.ctx==='block')S.workout.blocks[S.workout.active].rest=v;else U.editor.days[U.restCtx.i].exercises[U.restCtx.j].rest=v;U.modal=null;render()},
restAdj(d){const r=S.rest;r.endsAt=Math.min(Date.now()+600000,Math.max(Date.now(),r.endsAt+15000*d.v));r.total=Math.max(r.total,Math.ceil((r.endsAt-Date.now())/1000));render()},
restSkip(){S.rest=null;render()},
addSet(){const W=S.workout,b=W.blocks[W.active];const last=b.sets.filter(s=>s.status==='completed').slice(-1)[0];U.draft={b:b.id,w:last?dispW(last.w,last.u):'',r:last?String(last.r):''};render();setTimeout(()=>$('#dw')?.focus(),30)},
cancelDraft(){U.draft=null;render()},
saveDraft(){const w=parseFloat(($('#dw').value||'').replace(',','.')),r=parseInt($('#dr').value);if(!(w>=0)||!(r>0)){toast('Enter weight and reps');return}U.draft=null;logSet(w,r,'Typed');render()},
selectBlock(d){S.workout.active=+d.v;U.draft=null;render()},
equip(){U.equip=null;U.modal='equip';render()},setEquip(d){U.equip=d.v.toLowerCase();const c=EX[S.workout.blocks[S.workout.active].name];if(c)c[4]=U.equip;U.modal=null;toast('Equipment saved');render()},
editSet(d){const b=S.workout.blocks.find(x=>x.id===d.b);const s=b.sets.find(x=>x.id===d.s);U.es={b:d.b,s:d.s,n:b.sets.indexOf(s)+1,name:b.name,w:s.w!=null?dispW(s.w,s.u):'',r:s.r??'',check:s.check,planned:s.status==='planned'};U.modal='editSet';render()},
saveEdit(){const e=U.es;const b=S.workout.blocks.find(x=>x.id===e.b);const s=b.sets.find(x=>x.id===e.s);const w=parseFloat($('#esw').value.replace(',','.')),r=parseInt($('#esr').value);if(!(w>=0)||!(r>0)){toast('Enter weight and reps');return}
if(s.status==='planned'){S.workout.active=S.workout.blocks.indexOf(b);U.modal=null;logSet(w,r,'Typed');return render()}
s.w=w;s.u=S.prefs.unit;s.r=r;s.check=false;s.synced=false;log(e.check?'Set confirmed':'Set corrected');U.modal=null;toast(e.check?'Set confirmed':'Correction saved');render()},
deleteSet(){const e=U.es;const b=S.workout.blocks.find(x=>x.id===e.b);b.sets=b.sets.filter(x=>x.id!==e.s);if(!e.planned)log('Set undone');U.modal=null;render()},
finishAsk(){U.modal='finish';render()},
finish(){finishWorkout();U.modal=null;S.route='workout';toast('Workout saved');render()},
discard(){S.workout=null;S.rest=null;U.modal=null;log('Workout discarded');render()},
mic(){if(U.listening){clearInterval(typeTimer);clearTimeout(listenTimer);U.listening=false;render();return}if(!S.ob.mic)S.ob.mic=true;listen()},
say(d){listen(d.v)},
voiceClose(){clearInterval(typeTimer);U.listening=false;S.route=S.workout?'workout':'routines';render()},
voiceSettings(){U.modal='voice';render()},
ptab(d){S.profile.tab=d.v;render()},phist(d){S.profile.hist=d.v;render()},hopen(d){U.hopen=U.hopen===d.v?null:d.v;render()},
openCompare(){U.cat=null;U.modal='compare';render()},cat(d){U.cat=d.v;render()},
saveCompare(){const v=parseFloat($('#bw').value.replace(',','.'));if(!(v>20&&v<400)){toast('Enter a bodyweight');return}S.profile.bw=v;S.profile.cat=U.cat||S.profile.cat||'male';U.modal=null;render()},
cloud(){if(S.prefs.cloud){A.signOut()}else{U.modal='signin';render()}},
signIn(){const em=$('#em').value.trim(),pw=$('#pw').value;if(!/.+@.+\..+/.test(em)){$('#sierr').textContent='Enter a valid email.';return}if(pw.length<8){$('#sierr').textContent='Password needs 8+ characters.';return}S.prefs.cloud=true;S.prefs.email=em;U.modal=null;toast('Cloud backup on');render()},
signOut(){S.prefs.cloud=false;toast('Signed out. Data kept on this device');render()},
syncNow(){if(!S.online){toast('You’re offline. Sets are safe on this device');return}doSync(true)},
rerun(){S.obStep=1;S.tut=0;S.route='onboarding';render()},
clearAsk(){U.modal='clear';render()},
clearData(){const keep=S.online;S=defaults();S.online=keep;U={};S.route='onboarding';toast('Data deleted');render()},
openImport(){U.imp={src:null,preview:null,sel:[]};U.modal='import';render()},
impSrc(d){U.imp={src:d.v||null,preview:null,sel:[]};render()},
impLoad(){if(U.imp.src==='hevy'&&!$('#hevykey').value.trim()){toast('Paste your Hevy API key');return}U.imp.busy=true;render();setTimeout(()=>{U.imp.busy=false;U.imp.preview=[
{name:'Push A',days:[{name:'Push A',exercises:[{name:'Barbell Bench Press - Medium Grip',sets:4,repText:'6–8',reps:6,max:8,rest:150},{name:'Incline Dumbbell Press',sets:3,repText:'8–10',reps:8,max:10,rest:90},{name:'Side Lateral Raise',sets:3,repText:'12–15',reps:12,max:15,rest:60},{name:'Triceps Pushdown',sets:3,repText:'10–12',reps:10,max:12,rest:60}]}]},
{name:'Pull A',days:[{name:'Pull A',exercises:[{name:'Barbell Deadlift',sets:3,repText:'5',reps:5,rest:180},{name:'Wide-Grip Lat Pulldown',sets:3,repText:'8–10',reps:8,max:10,rest:90},{name:'Seated Cable Rows',sets:3,repText:'10–12',reps:10,max:12,rest:90},{name:'Barbell Curl',sets:3,repText:'10',reps:10,rest:60}]}]},
{name:'Legs A',days:[{name:'Legs A',exercises:[{name:'Barbell Full Squat',sets:4,repText:'5–8',reps:5,max:8,rest:180},{name:'Romanian Deadlift',sets:3,repText:'8–10',reps:8,max:10,rest:120},{name:'Leg Extensions',sets:3,repText:'12',reps:12,rest:60}]}]}];U.imp.sel=[0,1,2];render()},1100)},
impSel(d){const i=+d.v,s=U.imp.sel;U.imp.sel=s.includes(i)?s.filter(x=>x!==i):[...s,i];render()},
impConfirm(){U.imp.preview.filter((_,i)=>U.imp.sel.includes(i)).forEach(r=>S.routines.push({...JSON.parse(JSON.stringify(r)),id:uid()}));const n=U.imp.sel.length;U.modal=null;toast(`Imported ${n} ${n===1?'routine':'routines'}`);render()},
jump(d){if(d.v==='onboarding'){S.obStep=1}S.route=d.v;U.modal=null;render()},
reset(){localStorage.removeItem(KEY);S=defaults();U={};render();toast('Demo reset')},
seed(){seedDemo();render();toast('Sample history added')},
offline(){S.online=!S.online;toast(S.online?'Back online':'Offline: sets stay on this device');render()}};
function parseTarget(t){t=String(t||'').trim().toLowerCase();if(/^fail(ure)?$/.test(t))return{failure:true,reps:undefined,max:undefined};const m=t.match(/^(\d+)\s*(?:[-–]|to)\s*(\d+)$/);if(m&&+m[2]>=+m[1])return{reps:+m[1],max:+m[2],failure:false};if(/^\d+$/.test(t)&&+t>0)return{reps:+t,max:undefined,failure:false};return null}
function presetPlan(){const sp=U.split||'Full body',st=U.style||'Rep range';return{name:sp,days:SPLITS[sp].map(([n,ex])=>({name:n,exercises:ex.map(e=>st==='Failure'?{name:e,sets:2,repText:'Failure',failure:true,rest:90}:{name:e,sets:3,repText:'8–12',reps:8,max:12,rest:90})}))}}
function seedDemo(){const day=86400000;const mk=(name,ago,blocks)=>({id:uid(),name,startedAt:Date.now()-ago*day,finishedAt:Date.now()-ago*day+3600000,active:0,blocks:blocks.map(([n,sets])=>({id:uid(),name:n,rest:90,sets:sets.map(([w,r])=>({id:uid(),w,r,u:'kg',status:'completed',check:false,synced:true}))}))});
S.history.push(mk('Push A',2,[['Barbell Bench Press - Medium Grip',[[60,8],[62.5,8],[62.5,7]]],['Incline Dumbbell Press',[[24,10],[24,9]]],['Triceps Pushdown',[[30,12],[30,11]]]]),mk('Legs A',4,[['Barbell Full Squat',[[80,6],[85,5],[85,5]]],['Romanian Deadlift',[[70,8],[70,8]]]]),mk('Pull A',6,[['Barbell Deadlift',[[110,5],[120,3]]],['Wide-Grip Lat Pulldown',[[55,10],[55,9]]],['Barbell Curl',[[30,10],[30,9]]]]));
S.history.sort((a,b)=>b.startedAt-a.startedAt);if(!S.profile.bw){S.profile.bw=80;S.profile.cat='male'}}
/* ---------- sync + timers ---------- */
function doSync(manual){if(!S.prefs.cloud||!S.online)return;let n=0;const all=[...(S.workout?[S.workout]:[]),...S.history];all.forEach(w=>w.blocks.forEach(b=>b.sets.forEach(s=>{if(s.status==='completed'&&!s.synced&&n<5){s.synced=true;n++}})));S.activity.forEach(a=>a.synced=true);if(n||manual){S.lastSync=Date.now();render();if(manual&&!n)toast('Already up to date')}}
setInterval(()=>doSync(false),1500);
setInterval(()=>{const r=S.rest;if(!r||r.complete)return;const left=Math.max(0,Math.ceil((r.endsAt-Date.now())/1000));if(left<=0){r.complete=true;beep(1320,.25);setTimeout(()=>beep(1568,.3),180);haptic();render();return}
document.querySelectorAll('[data-tleft]').forEach(e=>e.textContent=`${Math.floor(left/60)}:${String(left%60).padStart(2,'0')}`);document.querySelectorAll('[data-tbar]').forEach(e=>e.style.width=Math.min(100,left/r.total*100)+'%')},250);
/* ---------- events ---------- */
document.addEventListener('click',e=>{const el=e.target.closest('[data-a]');if(!el)return;const f=A[el.dataset.a];if(f){e.preventDefault();f(el.dataset,e)}});
document.addEventListener('input',e=>{const el=e.target;if(el.id==='libq'){U.lib.q=el.value;$('#liblist').innerHTML=libList();return}
const m=el.dataset.m;if(m){const parts=m.split('.');let o=parts[0]==='U'?U:S;parts.slice(parts[0]==='U'?1:0,-1).forEach(p=>o=o[p]);o[parts.at(-1)]=el.value;save();if(m==='prefs.wake'){document.querySelectorAll('.caption').forEach(c=>{if(c.textContent.startsWith('Active wake phrase'))c.textContent=`Active wake phrase: “${el.value}”`})}}});
document.addEventListener('keydown',e=>{if(e.key!=='Enter')return;const id=e.target.id;if(id==='vmsg'&&e.target.value.trim()){const v=e.target.value.trim();e.target.value='';handle(v,'Typed');render();setTimeout(()=>$('#vmsg')?.focus(),0)}if(id==='dr'||id==='dw')A.saveDraft();if(id==='esr'||id==='esw')A.saveEdit();if(id==='bw')A.saveCompare();if(id==='pw')A.signIn()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&U.modal){U.modal=null;render()}});
render();
