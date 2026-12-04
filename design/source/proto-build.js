// Builds "Church Ops Prototype.html": the real v2 mobile screens, wired together.
// Run in Node from the project folder: node proto-build.js
const fs = require('fs');
const rd = f => fs.readFileSync(f, 'utf8');
const K = new Function(rd('desktop-kit.js'))();
const V = new Function('K', rd('v13-kit.js'))(K);
const { defs, PROD, TBC } = new Function('K', 'V', rd('v2-kit.js'))(K, V);

// Where each tap goes. t = exact button or tab text, row = row title, i = which one if the label repeats.
// to = screen id, '@home' = the signed-in role's home, '@back' = previous screen. toast = message shown.
const NAV = {
  treasurer: [['Overview', 'T1'], ['Offering', 'T7'], ['Report', 'T8'], ['Expenses', 'T9'], ['More', 'T11']],
  pastor: [['Overview', 'P6'], ['Report', 'P2'], ['Expenses', 'P4'], ['Departments', 'P5']],
  secretary: [['Overview', 'S1'], ['Members', 'S2'], ['Attendance', 'S8'], ['Reports', 'S9'], ['More', 'S16']],
  leader: [['My reports', 'L1'], ['Notifications', 'N1']],
  usher: [['Attendance', 'U1'], ['Notifications', 'N1']],
  owner: [['Churches', 'O1'], ['WhatsApp', 'O5']],
};
const MAP = {
  A1: [{ t: 'Sign in', to: '@home' }, { t: 'Forgot password?', to: 'A2' }],
  A2: [{ t: 'Back to sign in', to: 'A1' }],
  O1: [{ t: 'Add church', to: 'O2' }, { t: 'Open', to: 'O3' }, { row: 'Foursquare TBC', to: 'O4' }],
  O2: [{ t: 'Create church', to: 'O3', toast: 'Grace Assembly created. Now connect its WhatsApp.' }, { t: 'Cancel', to: 'O1' }],
  O3: [{ t: 'Send reminder to Pastor Uche', toast: 'Reminder emailed to Pastor Uche.' }, { t: 'Copy setup instructions', toast: 'Setup instructions copied.' }],
  O4: [{ t: 'Send test', toast: 'Test message sent from 0809 114 2200.' }, { t: 'Turn off', toast: 'AI help turned off for Foursquare TBC.' }],
  O6: [{ t: 'Done', to: 'O1' }, { t: 'Copy setup link', toast: 'Setup link copied.' }],
  F1: [{ t: 'Set up my account', to: 'F2' }],
  F2: [{ t: 'Save and continue', to: 'F3' }],
  F3: [{ t: 'Install', to: 'T1a', toast: 'Installed. The church icon is on your home screen.' }, { t: 'Not now', to: 'T1a' }],
  F4: [{ t: 'Message Bisi on WhatsApp', toast: 'Opens a WhatsApp chat with Bisi Ade.' }],
  T1a: [{ t: 'Record offering', to: 'T2a' }, { t: 'Record', to: 'T2a' }, { t: 'Add', to: 'T9' }],
  T1: [{ t: 'Continue', to: 'T2' }, { t: 'Prepare', to: 'T8' }, { t: 'Review', to: 'T9' }],
  T2a: [{ t: 'Add category', to: 'T3' }],
  T2: [{ t: 'Finalize offering', to: 'T4' }, { t: 'Add category', to: 'T3' }, { row: 'Tithe', to: 'T3' }],
  T3: [{ t: 'Done', to: 'T2', toast: 'Tithe saved.' }],
  T4: [{ t: 'Yes, finalize', to: 'T5', toast: 'Offering finalized and locked.' }, { t: 'Keep editing', to: 'T2' }],
  T5: [{ t: 'Record a revision', to: 'T6' }, { t: 'PDF', toast: 'PDF downloaded.' }],
  T6: [{ t: 'Save revision', to: 'T5', toast: 'Revision saved. The original figures are kept.' }, { t: 'Cancel', to: 'T5' }],
  T7: [{ t: 'Record offering', to: 'T2a' }, { row: 'Sun 12 Jul · 2nd Service', to: 'T2' }, { row: 'Sun 5 Jul · 2nd Service', to: 'T5' }],
  T8: [{ t: 'Suggest a note', to: 'T14' }, { t: 'Submit to Pastor', toast: 'Sent. Rev. J. Okonkwo gets a WhatsApp message from the church.' }, { t: 'PDF', toast: 'PDF downloaded.' }],
  T14: [{ t: 'Use this note', to: 'T8', toast: 'Note added. You can still edit it.' }, { t: 'Write my own', to: 'T8' }, { t: 'Submit to Pastor', toast: 'Sent. Rev. J. Okonkwo gets a WhatsApp message from the church.' }],
  T9: [{ t: 'Scan a receipt', to: 'T12' }, { t: 'Submit for approval', toast: 'Sent to the Pastor for approval.' }],
  T12: [{ t: 'Take photo', to: 'T13' }, { t: 'Choose from gallery', to: 'T13' }],
  T13: [{ t: 'Add 2 lines', to: 'T9', toast: '2 lines added. The photo is kept with them.' }, { t: 'Retake photo', to: 'T12' }],
  T11: [{ t: 'Add rate', toast: 'Opens the rate form.' }],
  P6: [{ t: 'Review', i: 0, to: 'P2' }, { t: 'Review', i: 1, to: 'P4' }, { t: 'Read the reports', to: 'P5' }],
  P1: [{ t: 'Review', i: 0, to: 'P2' }, { t: 'Review', i: 1, to: 'P4' }],
  P2: [{ t: 'Approve', to: 'P3' }, { t: 'Comment', toast: 'Opens a comment box. The Treasurer is told on WhatsApp.' }, { t: 'PDF', toast: 'PDF downloaded.' }],
  P3: [{ t: 'Approve report', to: 'P6', toast: 'Approved. The Treasurer and Secretary are told on WhatsApp.' }, { t: 'Not yet', to: 'P2' }, { t: 'Send comment only', to: 'P2', toast: 'Comment sent. Not approved yet.' }],
  P4: [{ t: 'Approve', to: 'P6', toast: 'Expenses approved.' }, { t: 'Comment', toast: 'Opens a comment box.' }],
  P5: [{ row: 'Choir', to: 'L4' }],
  S1: [{ t: 'Review', to: 'S9' }, { t: 'Complete', to: 'S6' }],
  S2: [{ t: 'Add member', to: 'S4' }, { t: 'Import', to: 'S5' }, { row: 'Adebayo Ogunlesi', to: 'S3' }],
  S4: [{ t: 'Save member', to: 'S2', toast: 'Chinedu Eze added to the register.' }, { t: 'Cancel', to: 'S2' }],
  S5: [{ t: 'Check 486 rows', to: 'S19' }],
  S19: [{ t: 'Add 448 members', to: 'S2', toast: '448 members added. 38 set aside to complete.' }, { t: 'Finish later', to: 'S6' }, { t: 'Accept all 23', toast: '23 formatting fixes accepted.' }, { t: 'See all', toast: 'Shows all 23 fixes.' }, { t: 'Merge', toast: 'Merged into Emeka Obi.' }, { t: 'Keep both', toast: 'Kept as two people.' }, { t: 'Move it', toast: 'Moved to Date of birth.' }, { t: 'Leave it', toast: 'Left as it was.' }, { t: 'Set aside', toast: 'Set aside for you to complete.' }],
  S6: [{ t: 'Complete', i: 0, to: 'S4' }],
  S9: [{ row: 'Choir', to: 'S10' }],
  S10: [{ t: 'Start review', to: 'S10b' }],
  S10b: [{ t: 'Approve', to: 'S9', toast: 'Choir report approved. S. Nwosu is told on WhatsApp.' }, { t: 'Return', to: 'S11' }],
  S11: [{ t: 'Return report', to: 'S9', toast: 'Returned with your reason.' }, { t: 'Cancel', to: 'S10b' }],
  S16: [{ t: 'Add user', to: 'S17' }, { row: 'Grace Adekunle', to: 'S18' }],
  S17: [{ t: 'Send login on WhatsApp', to: 'S18', toast: 'Setup link sent to Grace from the church’s WhatsApp.' }, { t: 'Cancel', to: 'S16' }],
  S18: [{ t: 'Resend link', toast: 'New link sent. The old one no longer works.' }, { t: 'Copy link', toast: 'Link copied.' }, { t: 'Edit roles', toast: 'Opens the roles list.' }, { t: 'Disable user', toast: 'Asks you to confirm first.' }],
  L1: [{ t: 'New weekly report', to: 'L5' }],
  L5: [{ t: 'Draft my report', to: 'L6' }, { t: 'Fill it in myself', to: 'L2' }],
  L6: [{ t: 'Submit report', to: 'L1', toast: 'Report sent to the Secretary.' }, { t: 'Back to my notes', to: 'L5' }],
  L2: [{ t: 'Draft from my notes', to: 'L5' }, { t: 'Submit report', to: 'L1', toast: 'Report sent to the Secretary.' }],
  U1: [{ t: 'Add visitor', to: 'U2' }, { t: 'Mark present', i: 0, toast: 'Marked present. Saved on the phone, syncs when online.' }],
  U2: [{ t: 'Add visitor', i: 1, to: 'U1', toast: 'Visitor added.' }, { t: 'Cancel', to: 'U1' }],
  N1: [{ t: 'Mark all read', toast: 'All marked read.' }],
};
const ROLE_OF = { T: 'treasurer', P: 'pastor', S: 'secretary', L: 'leader', U: 'usher', O: 'owner' };
const STARTS = [
  ['Platform owner', 'You, adding and onboarding churches', 'owner', 'A1'],
  ['New Treasurer', 'Gets her login on WhatsApp and signs in for the first time', 'treasurer', 'F1'],
  ['Treasurer', 'Records the offering, expenses and weekly report', 'treasurer', 'A1'],
  ['Senior Pastor', 'Reads the week and approves money', 'pastor', 'A1'],
  ['Church Secretary', 'Members, imports, users and report reviews', 'secretary', 'A1'],
  ['Department Leader', 'Writes the weekly report', 'leader', 'A1'],
  ['Usher', 'Marks Sunday attendance', 'usher', 'A1'],
];
const HOME = { owner: 'O1', treasurer: 'T1a', pastor: 'P6', secretary: 'S1', leader: 'L1', usher: 'U1' };
const EXTRA = { // shortcuts to states the taps can't reach on their own
  O3: [['The church finished setup', 'O6']],
  F1: [['Open the link after 48 hours', 'F4']],
  T1a: [['Later that day: offering in progress', 'T1']],
  T8: [['See the notifications she receives', 'F5']],
};

const screens = {}, names = {}, problems = [];
const strip = h => h.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
for (const d of defs) {
  const ch = ['A', 'O'].includes(d.g) ? PROD : TBC;
  screens[d.id] = d.fn({ ch, m: 1 });
  names[d.id] = d.n;
}
for (const [id, list] of Object.entries(MAP)) {
  if (!screens[id]) { problems.push(`missing screen ${id}`); continue; }
  const txt = strip(screens[id]);
  for (const e of list) {
    const lab = e.t || e.row;
    if (!txt.includes(lab)) problems.push(`${id}: no "${lab}"`);
    if (e.to && !e.to.startsWith('@') && !screens[e.to]) problems.push(`${id}: target ${e.to} missing`);
  }
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }

const used = new Set(['A1', 'A2', ...Object.keys(MAP), ...Object.values(MAP).flat().map(e => e.to).filter(Boolean), ...Object.values(NAV).flat().map(n => n[1]), ...Object.values(EXTRA).flat().map(x => x[1])]);
const data = { screens: {}, names, MAP, NAV, ROLE_OF, STARTS, HOME, EXTRA };
for (const id of used) if (screens[id]) data.screens[id] = screens[id];

const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Church Ops prototype</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}
body{margin:0;background:#E9E6E0;font-family:'IBM Plex Sans',system-ui,sans-serif;color:#211F1C;-webkit-font-smoothing:antialiased}
.wrap{display:flex;gap:40px;justify-content:center;align-items:flex-start;padding:32px 24px;min-height:100vh}
.panel{width:320px;flex:none;position:sticky;top:32px;display:flex;flex-direction:column;gap:20px}
.h{font-size:12px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:#6B665E;margin:0 0 8px}
.card{background:#fff;border:1px solid #DDD9D2;border-radius:12px;padding:16px}
.start{display:block;width:100%;text-align:left;background:none;border:0;border-top:1px solid #EEECE7;padding:10px 0;font:inherit;cursor:pointer;color:inherit}
.start:first-of-type{border-top:0}
.start b{display:block;font-size:16px;font-weight:600}.start span{font-size:14px;color:#5F5B54}
.start:hover b,.start.on b{color:#2E5FA3}
.now{font-size:20px;font-weight:600;line-height:28px}.nowid{font-size:14px;color:#5F5B54}
.tries{margin:12px 0 0;padding:0;list-style:none;font-size:14px;line-height:20px;color:#3F3B35}
.tries li{padding:4px 0}.tries li::before{content:'→ ';color:#5F5B54}
.row{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.btn{height:40px;padding:0 14px;border-radius:8px;border:1.5px solid #D8D4CC;background:#fff;font:600 14px 'IBM Plex Sans',sans-serif;color:#211F1C;cursor:pointer}
.btn:disabled{opacity:.45;cursor:default}
.jump{display:block;width:100%;text-align:left;background:#F5F3EF;border:0;border-radius:8px;padding:10px 12px;margin-top:8px;font:600 14px 'IBM Plex Sans',sans-serif;color:#2E5FA3;cursor:pointer}
label.tog{display:flex;align-items:center;gap:8px;font-size:14px;margin-top:12px;cursor:pointer}
.phone{width:414px;flex:none;background:#1F1D1A;border-radius:44px;padding:12px;box-shadow:0 20px 50px rgba(0,0,0,.18)}
.screen{width:390px;height:780px;border-radius:34px;overflow:hidden;background:#FAF9F7;position:relative}
.scroll{height:100%;overflow-y:auto;overflow-x:hidden}
.scroll>.dv-card{border:0!important;border-radius:0!important;box-shadow:none!important;min-height:780px!important}
.hot{cursor:pointer}
body.show .hot{outline:2px dashed rgba(46,95,163,.55);outline-offset:2px;border-radius:8px}
.hot:active{filter:brightness(.92)}
.toast{position:absolute;left:16px;right:16px;bottom:24px;background:#211F1C;color:#fff;font-size:14px;line-height:20px;padding:12px 14px;border-radius:10px;opacity:0;transform:translateY(8px);transition:.2s;pointer-events:none}
.toast.on{opacity:1;transform:none}
.dead{position:absolute;left:16px;right:16px;top:16px;background:#FAE0DC;color:#8E2A20;font-size:14px;padding:10px 12px;border-radius:10px;opacity:0;transition:.2s;pointer-events:none}
.dead.on{opacity:1}
@media (max-width:820px){.wrap{flex-direction:column;align-items:center;padding:16px}.panel{position:static;width:100%;max-width:414px}.phone{order:-1}}
@media (max-width:440px){.phone{width:100%;padding:0;border-radius:0;background:none;box-shadow:none}.screen{width:100%;border-radius:0;height:85vh}}
</style></head>
<body class="show">
<div class="wrap">
  <div class="panel">
    <div class="card"><p class="h">Start as</p><div id="starts"></div></div>
    <div class="card">
      <p class="h">You are on</p>
      <div class="now" id="now"></div><div class="nowid" id="nowid"></div>
      <ul class="tries" id="tries"></ul>
      <div id="extra"></div>
      <div class="row"><button class="btn" id="back">Back</button><button class="btn" id="restart">Start again</button></div>
      <label class="tog"><input type="checkbox" id="showhot" checked> Outline what you can tap</label>
    </div>
    <p style="font-size:13px;line-height:18px;color:#5F5B54;margin:0">Sample data only. Typing and counting don’t change figures. Tapping something without an outline shows a note instead of going anywhere.</p>
  </div>
  <div class="phone"><div class="screen"><div class="scroll" id="scroll"></div><div class="toast" id="toast"></div><div class="dead" id="dead">Not wired in this prototype</div></div></div>
</div>
<script>
const D=${JSON.stringify(data)};
let role='treasurer',cur=null,hist=[];
const $=id=>document.getElementById(id);
function roleFor(id){return D.ROLE_OF[id[0]]||role}
function show(id,push=true){
  if(!D.screens[id]){toast('Screen '+id+' is not in the prototype');return}
  if(push&&cur)hist.push(cur);
  cur=id;$('scroll').innerHTML=D.screens[id];$('scroll').scrollTop=0;
  wire();panel();
}
function findLabel(root,label){
  const out=[];const all=root.querySelectorAll('div,span,a,label,nav>div');
  for(const el of all){if(el.innerText&&el.innerText.trim()===label){
    let top=el;while(top.parentElement&&top.parentElement!==root&&top.parentElement.innerText.trim()===label)top=top.parentElement;
    if(!out.includes(top))out.push(top)}}
  const f=out.filter(e=>!out.some(o=>o!==e&&o.contains(e)));
  return f.map((e,k)=>[e,k]).sort((x,y)=>((x[0].style.borderRadius?0:1)-(y[0].style.borderRadius?0:1))||x[1]-y[1]).map(x=>x[0]);
}
function findRow(root,title){
  return findLabel(root,title).map(el=>{let r=el;while(r&&r!==root&&!(r.style&&r.style.borderBottom&&r.style.display==='flex'))r=r.parentElement;return r&&r!==root?r:el});
}
function wire(){
  const root=$('scroll').firstElementChild;const items=[];
  const list=(D.MAP[cur]||[]).slice();
  const r=roleFor(cur);
  if(root.querySelector('nav'))for(const [t,to] of D.NAV[r]||[])list.push({t,to,nav:1});
  for(const e of list){
    const els=e.row?findRow(root,e.row):findLabel(e.nav?root.querySelector('nav'):root,e.t);
    const el=els[e.i||0];if(!el)continue;
    el.classList.add('hot');el.onclick=ev=>{ev.stopPropagation();go(e)};
    if(!e.nav)items.push((e.t||e.row)+(e.to?'':' (shows a note)'));
  }
  const crumb=[...root.querySelectorAll('div')].find(d=>d.firstElementChild&&d.firstElementChild.tagName==='svg'&&d.style.color&&d.style.fontWeight==='600'&&d.style.minHeight==='32px');
  if(crumb){crumb.classList.add('hot');crumb.onclick=ev=>{ev.stopPropagation();back()};items.push('Back link: '+crumb.innerText.trim())}
  root.onclick=()=>{const d=$('dead');d.classList.add('on');clearTimeout(d._t);d._t=setTimeout(()=>d.classList.remove('on'),1200)};
  $('tries').innerHTML=items.map(t=>'<li>'+t+'</li>').join('')||'<li>Nothing to tap here. Use Back.</li>';
}
function go(e){
  if(e.toast)toast(e.toast);
  if(!e.to)return;
  if(e.to==='@home')return show(D.HOME[role]);
  if(e.to==='@back')return back();
  show(e.to);
}
function back(){if(hist.length)show(hist.pop(),false)}
function toast(t){const el=$('toast');el.textContent=t;el.classList.add('on');clearTimeout(el._t);el._t=setTimeout(()=>el.classList.remove('on'),2600)}
function panel(){
  $('now').textContent=D.names[cur];$('nowid').textContent='Screen '+cur;
  $('back').disabled=!hist.length;
  $('extra').innerHTML=(D.EXTRA[cur]||[]).map(([l,to])=>'<button class="jump" data-to="'+to+'">Skip ahead: '+l+'</button>').join('');
  $('extra').querySelectorAll('button').forEach(b=>b.onclick=()=>show(b.dataset.to));
}
function start(i){const s=D.STARTS[i];role=s[2];hist=[];cur=null;show(s[3]);
  document.querySelectorAll('.start').forEach((b,j)=>b.classList.toggle('on',j===i));try{localStorage.setItem('proto-start',i)}catch(e){}}
$('starts').innerHTML=D.STARTS.map((s,i)=>'<button class="start" data-i="'+i+'"><b>'+s[0]+'</b><span>'+s[1]+'</span></button>').join('');
document.querySelectorAll('.start').forEach(b=>b.onclick=()=>start(+b.dataset.i));
$('back').onclick=back;
$('restart').onclick=()=>{let i=2;try{i=+(localStorage.getItem('proto-start')||2)}catch(e){}start(i)};
$('showhot').onchange=e=>document.body.classList.toggle('show',e.target.checked);
let first=2;try{first=+(localStorage.getItem('proto-start')||2)}catch(e){}
start(first);
</script>
</body></html>`;
fs.writeFileSync('Church Ops Prototype.html', html);
console.log('screens', Object.keys(data.screens).length, 'bytes', html.length);
