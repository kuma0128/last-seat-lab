import {spec,replay,search,names,presets,ops,encode,decode,pair,flip,serial,comparison,withGuard,orderForPreset} from './engine.js';
import {testSource} from './proof.js';
const $=s=>document.getElementById(s);
const str=n=>n.toLocaleString('en-US');
const word=(n,name)=>n+' '+name+(n===1?'':'s');
const byName=n=>names[n];
const jobs=[
  ['read','Read remaining seats'],['wait','Yield to another request'],['save','Write back note − 1 and sell'],
  ['spend','Sell from note, decrement live stock'],['claim','Sell only if stock > 0'],['cancel','Cancel without a sale']
];
let c,results,index,order,frames,turn=0,timer=null,page=0,chosen,pivot,toastTimer;
const pageSize=24;
function el(tag,txt,cl=''){
  const n=document.createElement(tag);n.className=cl;
  if(txt!=null)n.textContent=txt;
  return n;
}
function toast(t) {
  clearTimeout(toastTimer); $('toast').textContent=t;
  toastTimer=setTimeout(()=>$('toast').textContent='',2100);
}
function drawTickets(frame,animate) {
  $('ticketRack').classList.toggle('three',c.buyers===3);
  $('ticketRack').replaceChildren();
  for (let i=0;i<c.buyers;i++){
    const ok=frame.tickets[i], note=frame.notes[i];
    const printed=ok===true, stale=note!=null && (ok==null?note!==frame.left:frames.slice(1,turn+1).some(f=>f.i===i&&f.stale));
    const ticket=el('div',null,'ticket'+(stale?' stale':'')+(animate&&printed&&frame.i===i?' new':''));
    ticket.dataset.state=printed?'sold':ok===false?'denied':'waiting';
    const strip=el('div',null,'stripe');
    strip.append(el('strong','Buyer '+byName(i)),el('b','NO. 0'+(i+1)));
    const stub=el('div',null,'stub');
    stub.append(el('strong',printed?'ADMIT ONE':ok===false?(frame.pc[i]&&c.program.at(-1)==='cancel'?'CANCELLED':'SOLD OUT'):'WAITING'),el('div',null,'bars'));
    ticket.append(strip,stub,el('div',note==null?'Note: —':stale?'Stale: '+note:'Read: '+note,'note'));
    $('ticketRack').append(ticket);
  }
}
function renderFrame(animate=false) {
  const f=frames[turn],done=turn===order.length,v=f.verdict;
  $('left').textContent=f.left;$('sold').textContent=f.sold;
  $('sold').classList.toggle('danger',f.sold>c.stock);
  $('opened').textContent=c.stock;
  $('step').textContent=turn+'/'+order.length;
  $('scrub').value=turn;
  $('scrub').setAttribute('aria-valuetext','Step '+turn+' of '+order.length+'. '+f.text);
  $('turnNo').textContent=order;
  $('start').disabled=$('back').disabled=turn===0;
  $('next').disabled=done;
  drawTickets(f,animate);
  let label='Ready · step through the sale';
  if (done) label=({oversold:'Oversold · '+word(f.sold,'ticket')+' for '+word(c.stock,'seat'),
    'lost count':'Count mismatch · '+f.sold+' sold, '+f.left+' still on record',
    unfilled:'Sale missed · willing buyers turned away',pass:'Pass · '+word(f.sold,'ticket')+' issued, '+f.left+' left'})[v];
  else if(f.sold>c.stock) label='Too many tickets already';
  else if(f.sold+f.left!==c.stock) label='Counter and tickets disagree';
  else if(f.notes.some((n,i)=>f.tickets[i]===null&&n!==null&&n!==f.left))label='A saved count is now stale';
  else if(turn)label=f.text;
  $('warning').textContent=label;
  $('warning').dataset.state=done?(v==='pass'?'pass':'fail'):(f.sold>c.stock||f.sold+f.left!==c.stock)?'fail':'live';
  [...$('flow').children].forEach((b,i)=>{
    b.setAttribute('aria-current',String(i+1===turn));b.classList.toggle('future',i+1>turn);
  });
}
function stop() {
  clearInterval(timer);timer=null;
  $('run').textContent='▶';$('run').setAttribute('aria-label','Play');$('run').title='Play';
  $('play').innerHTML='<span aria-hidden="true">▶</span> Replay '+(results?.kinds[index]==='pass'?'this order':'the race');
}
function jump(i) { stop(); turn=Math.max(0,Math.min(order.length,i));renderFrame(); }
function play(fromStart=false) {
  if(timer) {stop();return;}
  if(fromStart||turn>=order.length)turn=0;
  $('run').textContent='Ⅱ';$('run').title='Pause';$('run').setAttribute('aria-label','Pause');
  $('play').innerHTML='<span aria-hidden="true">Ⅱ</span> Pause replay';
  renderFrame();
  timer=setInterval(()=>{
    ++turn;
    renderFrame(true);
    if(turn===order.length)stop();
  },order.length>6?860:1130);
}
function showTiles(){
  const begin=page*pageSize,end=Math.min(results.orders.length,begin+pageSize);
  const grid=$('tiles');
  grid.classList.toggle('wide',order.length>6||results.orders.length>12);
  grid.classList.toggle('long',order.length>9);grid.replaceChildren();
  for(let i=begin;i<end;i++){
    const bad=results.kinds[i]!=='pass';
    const b=el('button',null,bad?'bad':'');
    b.append(el('span',bad?'×':'✓'),el('span',results.orders[i]));
    b.setAttribute('aria-label',results.orders[i].split('').join(' ')+', '+results.kinds[i]);
    b.setAttribute('aria-pressed',String(i===index)); b.onclick=()=>{
      select(i);
      $('demo').focus({preventScroll:true});
      reveal();
    };
    grid.append(b);
  }
  $('pager').hidden=results.orders.length<=pageSize;
  $('pageNo').textContent=str(begin+1)+'–'+str(end)+' of '+str(results.orders.length);
  $('nextSet').disabled=end>=results.orders.length;$('prevSet').disabled=!page;
}
function reveal(){
  const rect=$('demo').getBoundingClientRect();
  if(rect.top<0||rect.bottom>innerHeight)$('demo').scrollIntoView({block:'start'});
}
function select(idx,announce=false) {
  index=idx; order=results.orders[idx];frames=replay(c,order);
  page=Math.floor(idx/pageSize);
  stop(); $('scrub').max=order.length;turn=order.length;
  $('runName').textContent='Replay '+str(index+1)+' of '+str(results.orders.length);
  const link=flip(results,idx);
  const flow=$('flow');flow.classList.toggle('long',order.length>5);flow.replaceChildren();
  frames.slice(1).forEach((f,i)=>{
    const b=el('button',null,(f.stale?'stale ':'')+(link&&(link.at===i||link.at+1===i)?'traced':''));
    const badge=el('b',byName(f.i),'who');badge.dataset.n=f.i;
    b.append(el('i',String(i+1).padStart(2,'0')),badge,el('span',f.text.slice(2)));
    b.title='Jump to step '+(i+1);b.onclick=()=>jump(i+1);flow.append(b);
  });
  const v=results.kinds[index],good=v==='pass';
  const msg=({oversold:'More tickets were issued than there are seats.',unfilled:'A buyer could have taken this seat.', 'lost count':'One write erased another sale from the count.',pass:'This order sells exactly the right number of tickets.'})[v];
  const headline=good?(results.failed?'SAFE ORDER.':'SALES MATCH.'):v==='oversold'?(c.stock===1&&c.buyers===2?'TWO TICKETS.':'OVERBOOKED.'):v==='unfilled'?'NO SALES.':'BAD COUNT.';
  $('title').replaceChildren(document.createTextNode(c.stock===1?'ONE SEAT.':'TWO SEATS.'),el('br'),el('span',headline));
  $('title').classList.toggle('pass',good);
  $('lead').textContent=good?(results.failed?'This order works. Other legal orders fail. Watch which buyer gets to read the count first.':
     'A single guarded sale keeps the count honest. Try changing the last step in the checkout.'):
     v==='unfilled'?'The office prevents double sales by selling nothing. That also fails the test.':
     v==='oversold'&&c.stock===1&&c.buyers===2?'Two buyers. Both see a seat. Both get a ticket. A test that runs one buyer at a time misses the bug.':
     'What happens when buyers share a seat count but act on private copies? Pick an order and follow each write.';
  $('comparison').hidden=c.program.at(-1)==='claim';
  let explain=msg;
  let action,button;
  if (link) {
    button='Swap steps '+(link.at+1)+' & '+(link.at+2)+' ↔';
    explain+=' Swap two turns and it '+(good?'fails.':'passes.');
    action=()=>{select(link.other,true);play(true)};
  } else if(!good&&pivot){
    button='Show a one-swap failure →';action=()=>{select(pivot.bad,true);play(true)};
  } else if(results.failed && good) {
    button='Find a failing order →';action=()=>{select(results.witness,true);play(true)};
  } else if(!good){
    button='Fix the sale →';action=()=>fix();
    explain+=' Changing the order alone cannot fix this recipe.';
  } else if(chosen==='guarded'){
    button='Try a stale write →';action=()=>usePreset('stale');
    explain='A ticket prints only if the same operation checks and decrements live stock. All '+str(results.orders.length)+' orders pass.';
  } else {
    button='Edit checkout steps →';action=openEditor;
  }
  $('swap').textContent=button;$('swap').onclick=action;$('explain').textContent=explain;
  $('runCopy').textContent='Run '+order+' in Node 22.13+ with one SQLite connection per buyer. A failed check exits with code 1. Use --adapter to test your own checkout.';
  renderFrame(); showTiles();
  if(announce)toast('Selected '+order+' · '+v);
}
function fix() {
  load(withGuard(c),order);
  play(true);
}
function usePreset(key) {
  const selection=orderForPreset(c,key,order);
  load(selection.next,selection.order);
}
function load(config,requested) {
  stop(); $('problem').textContent=''; c=config; results=search(c);pivot=pair(results);
  chosen=Object.keys(presets).find(k=>presets[k].code===c.program.join('\n'));
  $('buyers').value=c.buyers;$('seats').value=c.stock;
  const n=results.orders.length,m=results.failed;
  document.body.toggleAttribute('data-ok',!m);
  $('result').replaceChildren(el('span',str(m)+' of '+str(n)),document.createTextNode(' orders fail'));
  document.querySelector('.meter div').style.width=(100*m/n)+'%';
  $('scope').textContent=word(c.buyers,'buyer')+' × '+word(c.program.length,'step')+' each. Every legal order is checked. These counts are not real-world odds.';
  $('method').textContent=chosen?presets[chosen].title:'Custom checkout';
  $('hint').textContent=chosen?presets[chosen].hint:'Each instruction is one indivisible turn. Every buyer runs this same sequence.';
  $('lines').replaceChildren();
  c.program.forEach((op,i)=>{
    const line=el('div');line.append(el('span',i+1),el('b',op),el('em',jobs.find(r=>r[0]===op)[1]));
    $('lines').append(line);
  });
  [...$('examples').children].forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.key===chosen)));
  $('edit').textContent=chosen?'</> Edit steps':'</> Custom steps';
  $('worst').disabled=m===0;$('pair').disabled=!pivot;
  const idx=requested?results.orders.indexOf(requested):-1;
  select(idx>=0?idx:pivot?pivot.bad:results.witness>=0?results.witness:Math.max(0,results.orders.indexOf('ABBA')));
}
function openEditor() {
  stop();$('code').value=c.program.join('\n');$('parseErr').textContent='';
  $('editor').showModal();$('code').focus();
}
for(const [key,preset] of Object.entries(presets)) {
  const b=el('button',preset.title);b.dataset.key=key;
  b.onclick=()=>usePreset(key);$('examples').append(b);
}
for(const [op,info] of Object.entries(ops))$('ops').append(el('b',op),el('span',info[1]));
$('buyers').onchange=$('seats').onchange=()=>load(spec(c.code,+$('buyers').value,+$('seats').value));
$('run').onclick=()=>play();
$('play').onclick=()=>{if(!timer)reveal();play(true)};
$('start').onclick=()=>jump(0);
$('back').onclick=()=>jump(turn-1);
$('next').onclick=()=>jump(turn+1);
$('scrub').oninput=e=>jump(+e.target.value);
$('nextSet').onclick=()=>{page++;showTiles()};
$('prevSet').onclick=()=>{page--;showTiles()};
$('normal').onclick=()=>{select(results.orders.indexOf(serial(c)),true);reveal();play(true)};
$('worst').onclick=()=>{select(results.witness);reveal();toast('Minimum changes of buyer: '+results.minimum)};
$('pair').onclick=()=>{select(pivot.bad);reveal();toast('Try swapping the marked pair')};
$('edit').onclick=$('change').onclick=openEditor;
$('edForm').onsubmit=e=>{
  e.preventDefault();
  try {
    const next=spec($('code').value,c.buyers,c.stock);
    load(next);$('editor').close();reveal();
  } catch(error){$('parseErr').textContent=error.message;$('code').focus()}
};
$('loadFix').onclick=()=>{$('code').value=c.program.slice(0,-1).concat('claim').join('\n');$('parseErr').textContent=''};
$('how').onclick=()=>{stop();$('info').showModal()};
$('view').onclick=()=>{stop();$('sourceText').textContent=testSource(c,order);$('source').showModal()};
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('save').onclick=$('download').onclick=()=>{
  const a=el('a');const url=URL.createObjectURL(new Blob([testSource(c,order)],{type:'text/javascript'}));
  a.href=url; a.download='last-seat.mjs'; document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),6000);
};
$('share').onclick=async()=>{
  const url=location.href.split('#')[0]+encode(c,order);
  try {await navigator.clipboard.writeText(url);toast('Replay link copied')}
  catch {window.prompt('Copy replay link',url)}
};
let duelTimer;
function showCompare(){
  stop();
  const {left,right,first,fixed}=comparison(c,order);
  const last=order.length;
  $('beforeName').textContent=chosen?presets[chosen].title.toUpperCase():c.program.at(-1).toUpperCase();
  $('duelDesc').textContent=order+' · Only the last instruction changes. A single write now checks live stock and takes the seat.';
  function draw(n) {
    for(const [key,f] of [['before',left[n]],['after',right[n]]]) {
      $(key+'Total').textContent=f.sold+' sold · '+f.left+' left';
      $(key+'Action').textContent=f.text;
    }
    [...$('diffGrid').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===n)));
    $('diffCopy').textContent='Step '+n+' of '+last+' · '+(n===first?
      'The ledgers first diverge here.':first<0?
      'Both checkouts give the same totals in this order.':n<first?
      'The same totals so far. Look at step '+first+'.':'Totals first differed at step '+first+'.');
  }
  function halt() { clearInterval(duelTimer);duelTimer=null;$('duelPlay').textContent='Replay both' }
  $('diffGrid').replaceChildren(...left.map((f,i)=>{
    const b=el('button',i?order[i-1]+i:'0',i===first?'first':'');
    b.setAttribute('aria-label','Step '+i+(i?', buyer '+order[i-1]:'')+(i===first?', first difference':''));
    b.onclick=()=>{halt();draw(i)};
    return b;
  }));
  $('duelPlay').onclick=()=>{
    if(duelTimer){halt();return}
    let n=0;draw(n);$('duelPlay').textContent='Pause';
    duelTimer=setInterval(()=>{draw(++n);if(n===last)halt()},last>6?920:1230);
  };
  $('apply').onclick=()=>{$('duel').close();load(fixed,order);$('demo').focus({preventScroll:true});reveal()};
  $('duel').onclose=halt;
  draw(first<0?last:first);
  $('duel').showModal();
}
$('compare').onclick=showCompare;
function boot(){
  $('problem').textContent='';
  if(location.hash && location.hash!=='#demo') {
    try{const decoded=decode(location.hash);load(decoded.c,decoded.order);return}
    catch{load(spec(presets.stale.code));return $('problem').textContent='This link is invalid. Showing the original race.'}
  }
  load(spec(presets.stale.code));
}
addEventListener('hashchange',()=>{if(location.hash!=='#demo')boot()});
boot();\n
