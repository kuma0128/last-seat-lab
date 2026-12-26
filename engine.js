// Last Seat Lab. This module has no UI or database dependencies.
// A schedule is a word in A, B, C. Every operation is an indivisible turn.
// All walkers (preview, exhaustive search and downloads) use this instruction set.
export const names = ['A', 'B', 'C'];
export const ops = {
  read:   ['Read', 'Read the number of seats left into this buyer’s private note.'],
  save:   ['Book', 'If the note is positive, set stock to note − 1 and issue a ticket.'],
  spend:  ['Subtract', 'If the note is positive, subtract 1 from live stock and issue a ticket.'],
  claim:  ['Claim', 'Check live stock and sell one if available, all in the same turn.'],
  wait:   ['Wait', 'Yield one turn without changing the box office.'],
  cancel: ['Cancel', 'Do nothing. Used to test an office that never sells a seat.']
};
export const presets = {
  stale:   {title:'Read, then book', code:'read\nsave', hint:'Each cashier writes back a private copy of the seat count.'},
  retry:   {title:'Check twice', code:'read\nread\nsave', hint:'Refresh the count right before the sale. Can another buyer slip in?'},
  guarded: {title:'Atomic claim', code:'read\nclaim', hint:'Move the stock check inside the write. Only a successful claim prints a ticket.'},
  shut:    {title:'Stop all sales', code:'read\ncancel', hint:'Zero double sales. Will a buyer actually get the seat?'}
};
export function compile(input) {
  if (typeof input !== 'string' || input.length > 128) throw new Error('Use up to four instructions.');
  const program = input.toLowerCase().trim().split(/\s+/);
  if (program.length < 1 || !program[0] || program.length > 4) throw new Error('Use one to four instructions.');
  let seen = false;
  for (let i = 0; i < program.length; ++i) {
    const op = program[i];
    if (!Object.hasOwn(ops, op)) throw new Error('Unknown instruction at step '+(i+1)+'. Choose a word from the list.');
    if (op === 'read') seen = true;
    if ((op === 'save' || op === 'spend') && !seen) throw new Error('Step '+(i+1)+' needs a read first.');
    if (i < program.length-1 && !['read','wait'].includes(op)) throw new Error('The sale or cancellation must come last.');
  }
  if (['read','wait'].includes(program.at(-1))) throw new Error('End with save, spend, claim or cancel.');
  return program;
}
export function spec(code, buyers=2, stock=1) {
  if (![2,3].includes(buyers) || ![1,2].includes(stock)) throw new Error('Choose 2–3 buyers and 1–2 seats.');
  return Object.freeze({program:Object.freeze(compile(code)), buyers, stock, code:code.trim()});
}
export function initial({buyers,stock}) {
  return {left:stock, sold:0, notes:Array(buyers).fill(null), tickets:Array(buyers).fill(null), pc:Array(buyers).fill(0)};
}
function step(s, program, i) {
  const op=program[s.pc[i]++];
  if (op==='read') s.notes[i]=s.left;
  else if (op==='wait') return;
  else {
    const ok=op!=='cancel' && (op==='claim'?s.left:s.notes[i])>0;
    s.tickets[i]=ok;
    if (ok) {
      s.left=(op==='save'?s.notes[i]:s.left)-1;
      s.sold++;
    }
  }
}
export function verdict(s,c) {
  if (s.sold>c.stock || s.left<0) return 'oversold';
  if (s.sold+s.left!==c.stock) return 'lost count';
  if (s.sold!==Math.min(c.stock,c.buyers)) return 'unfilled';
  return 'pass';
}
function validateOrder(c, order) {
  const letters=names.slice(0,c.buyers);
  if (typeof order!=='string'||order.length!==c.buyers*c.program.length ||
      letters.some(n=>order.split(n).length-1!==c.program.length)) {
    throw new Error('Each buyer must take one turn per instruction.');
  }
}
export function replay(c,order) {
  validateOrder(c,order);
  const s=initial(c);
  const copy=()=>({left:s.left,sold:s.sold,notes:[...s.notes],tickets:[...s.tickets],pc:[...s.pc]});
  let frames=[{...copy(),op:null,i:null,text:'The box office opens.'}];
  for (const letter of order) {
    const i=names.indexOf(letter), op=c.program[s.pc[i]], before=s.left, note=s.notes[i];
    step(s,c.program,i);
    const stale= (op==='save'||op==='spend') && note!==before;
    let text;
    if (op==='read') text='reads '+s.left+' left';
    else if(op==='wait') text='waits';
    else if(op==='cancel') text='cancels the sale';
    else if(!s.tickets[i]) text=op==='claim'?'finds no stock · denied':'sees an empty note · denied';
    else if(stale) text='sells using stale '+note+' · live '+before;
    else text=(op==='claim'?'claims':'sells')+' a seat · '+s.left+' left';
    frames.push({...copy(),i,op,stale,before,text:letter+' '+text});
  }
  frames.at(-1).verdict=verdict(s,c);
  return frames;
}
function factorial(n) { return n<2?1:n*factorial(n-1); }
export const count=c=>factorial(c.program.length*c.buyers)/factorial(c.program.length)**c.buyers;
export const serial=c=>names.slice(0,c.buyers).map(n=>n.repeat(c.program.length)).join('');
function switches(order) {
  let x=0;
  for(let i=1;i<order.length;i++) if(order[i]!==order[i-1])x++;
  return x;
}
// DFS over immutable program order; states can coincide but schedules are distinct.
export function search(c) {
  const orders=[], kinds=[], totals={pass:0,oversold:0,'lost count':0,unfilled:0};
  let witness=-1, minimum=Infinity;
  function walk(s,order) {
    if (order.length===c.buyers*c.program.length) {
      const result=verdict(s,c);
      if (result!=='pass') {
        const cost=switches(order);
        if (cost<minimum) { minimum=cost;witness=orders.length; }
      }
      orders.push(order);kinds.push(result);totals[result]++;
      return;
    }
    for(let i=0;i<c.buyers;i++) {
      if (s.pc[i]>=c.program.length) continue;
      const next={left:s.left,sold:s.sold,pc:s.pc.slice(),notes:s.notes.slice(),tickets:s.tickets.slice()};
      step(next,c.program,i);
      walk(next,order+names[i]);
    }
  }
  walk(initial(c),'');
  if (orders.length!==count(c)) throw new Error('Enumeration failed.');
  return {orders,kinds,totals,witness,minimum,failed:orders.length-totals.pass};
}
// Find a direction-reversing adjacent swap, when one exists for the selected order.
export function flip(res,idx) {
  const word=res.orders[idx];
  for(let i=0;i+1<word.length;i++) if(word[i]!==word[i+1]) {
    const s=word.slice(0,i)+word[i+1]+word[i]+word.slice(i+2);
    const j=res.orders.indexOf(s);
    if(j>=0 && (res.kinds[idx]==='pass')!==(res.kinds[j]==='pass')) return {other:j,at:i};
  }
  return null;
}
export function pair(res) {
  if (res.witness<0 || !res.totals.pass) return null;
  // Bubble the witness toward a serial order; the first verdict change is evidence.
  let idx=res.witness;
  for(let n=0;n<=res.orders[idx].length**2;n++) {
    const found=flip(res,idx);
    if (found) return {bad:idx,good:found.other,at:found.at};
    const s=res.orders[idx];
    let j=0;
    while(j<s.length-1 && s[j]<=s[j+1])j++;
    if (j>=s.length-1)break;
    idx=res.orders.indexOf(s.slice(0,j)+s[j+1]+s[j]+s.slice(j+2));
  }
  return null;
}
export function encode(c,order) {
  validateOrder(c,order);
  return '#'+[c.buyers,c.stock,c.program.join('.'),order].join('/');
}
export function decode(hash) {
  if(hash.length>100 || !/^#[23]\/[12]\/[a-z.]+\/[ABC]+$/.test(hash))throw new Error('Invalid replay link.');
  const [b,n,recipe,order]=hash.slice(1).split('/');
  const c=spec(recipe.replaceAll('.','\n'),+b,+n);
  validateOrder(c,order);
  return {c,order};
}

// Compare exactly the same schedule. A one-step claim has no prior observation
// to write back, so the comparison panel only appears for unsafe recipes.
export function withGuard(c) {
  return spec([...c.program.slice(0,-1),'claim'].join('\n'),c.buyers,c.stock);
}
export function comparison(c, order) {
  const fixed=withGuard(c);
  const left=replay(c,order),right=replay(fixed,order);
  const first=left.findIndex((x,i)=>x.sold!==right[i].sold||x.left!==right[i].left);
  return {left,right,first,fixed};
}
export function orderForPreset(c, key, order) {
  const next=spec(presets[key].code,c.buyers,c.stock);
  if(order?.length===next.buyers*next.program.length) {
    validateOrder(next,order);
    return {next,order};
  }
  return {next,order:null};
}\n
