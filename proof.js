import {replay,withGuard} from './engine.js';

// Hooks run on the buyer's own connection, once per model step.
// A custom sale returns a boolean. The runner records the receipt atomically.
export function checkout(db,{op,note}) {
  switch(op) {
    case 'read':
      return db.prepare('SELECT stock FROM inventory').get().stock;
    case 'save':
      return note>0 && db.prepare('UPDATE inventory SET stock = ?').run(note-1).changes===1;
    case 'spend':
      return note>0 && db.prepare('UPDATE inventory SET stock = stock - 1').run().changes===1;
    case 'claim':
      return db.prepare('UPDATE inventory SET stock = stock - 1 WHERE stock > 0').run().changes===1;
    case 'cancel':return false;
    default:throw Error('Unexpected instruction');
  }
}
export function sqliteRun(connections,example,fixed=false,step=checkout) {
  // Only call with empty, disposable SQLite connections.
  const pool=Array.isArray(connections)?connections:[connections];
  if(pool.length!==1 && pool.length!==example.buyers)throw Error('Need one connection per buyer');
  const db=pool[0];
  db.exec('DROP TABLE IF EXISTS tickets; DROP TABLE IF EXISTS inventory;'+
    'CREATE TABLE inventory (stock INTEGER NOT NULL); CREATE TABLE tickets (buyer TEXT PRIMARY KEY);');
  db.prepare('INSERT INTO inventory VALUES (?)').run(example.stock);
  const get=db.prepare('SELECT stock FROM inventory');
  const count=db.prepare('SELECT COUNT(*) AS total FROM tickets');
  const notes={},pos={},trace=[];
  let failure=null;
  for (const who of example.order) {
    const conn=pool.length===1?db:pool[who.charCodeAt(0)-65];
    const pc=pos[who]??0;
    pos[who]=pc+1;
    const op=fixed && pc===example.program.length-1?'claim':example.program[pc];
    const call=()=>step(conn,{who,op,note:notes[who]??null});
    let booked=false;
    if(op==='read') {
      notes[who]=call();
      if(!Number.isSafeInteger(notes[who])) throw Error('read must return an integer');
    } else if(op!=='wait'){
      conn.exec('BEGIN IMMEDIATE');
      try {
        booked=call();
        if(typeof booked!=='boolean')throw Error('Sale must return true or false');
        if(booked)conn.prepare('INSERT INTO tickets VALUES (?)').run(who);
        conn.exec('COMMIT');
      } catch(error) {
        conn.exec('ROLLBACK');
        throw error;
      }
    }
    const left=get.get().stock,sold=count.get().total;
    if(!failure){
      if(!Number.isSafeInteger(left)) failure='stock must be an integer';
      else if(sold>example.stock || left<0) failure='oversold';
      else if(sold+left!==example.stock) failure='stock and receipts disagree';
      if(failure) failure='step '+(trace.length+1)+' · '+failure;
    }
    trace.push({who,op,note:notes[who]??null,booked,left,sold});
  }
  const {sold,left}=trace.at(-1);
  if(!failure && sold!==Math.min(example.stock,example.buyers))failure='end · willing buyers left unserved';
  return {trace,sold,left,ok:failure===null,failure};
}

export function testSource(c,order) {
  const expected=config=>replay(config,order).slice(1).map(f=>[f.left,f.sold]);
  const example={buyers:c.buyers,stock:c.stock,program:c.program,order};
  return [
    '// Last Seat Lab · one temporary SQLite file, a connection for each buyer.',
    '// Node 22.13+. Run: node last-seat.mjs   |   node last-seat.mjs --fix',
    '// Or: node last-seat.mjs --adapter ./checkout.mjs   (trusted local code only)',
    '// Export function checkout(db,{who,op,note}) just like the example below.',
    '// Keep reads side-effect free. Return a boolean for each sale. The runner',
    '// owns tickets and transactions. Never use a production database here.',
    '// This controls statement order. It does not simulate lock timing or load.',
    "import { DatabaseSync } from 'node:sqlite';",
    "import assert from 'node:assert/strict';",
    "import { mkdtempSync,rmSync } from 'node:fs';",
    "import { tmpdir } from 'node:os';",
    "import { join,resolve } from 'node:path';",
    "import { pathToFileURL } from 'node:url';",
    'const example = '+JSON.stringify(example)+';',
    'const baseline = '+JSON.stringify(expected(c))+';',
    'const guarded = '+JSON.stringify(expected(withGuard(c)))+';',
    checkout.toString(),
    sqliteRun.toString(),
    "async function run(){",
    "const args=process.argv.slice(2);",
    "const fixed=args.length===1 && args[0]==='--fix';",
    "const custom=args.length===2 && args[0]==='--adapter' && args[1];",
    "if(args.length && !fixed && !custom)throw Error('Use --fix or --adapter ./checkout.mjs');",
    "const step=custom?(await import(pathToFileURL(resolve(custom)).href)).checkout:checkout;",
    "if(typeof step!=='function')throw Error('Export a checkout function');",
    "const dir=mkdtempSync(join(tmpdir(),'last-seat-'));",
    "const pool=[];",
    "try {",
    "  for(let i=0;i<example.buyers;i++)pool.push(new DatabaseSync(join(dir,'lab.sqlite')));",
    "  console.log(example.order,'·',pool.length,'connections ·',custom?'custom checkout':fixed?'guarded sale':'original sale');",
    "  const actual=sqliteRun(pool,example,fixed,step);",
    "  console.table(actual.trace);",
    "  if(!custom)assert.deepEqual(actual.trace.map(f=>[f.left,f.sold]),fixed?guarded:baseline,'Browser and SQLite replay disagree');",
    "  console.log(actual.ok?'PASS':'FAIL',actual.sold,'sold /',example.stock,'available ·',actual.left,'remaining');",
    "  if(!actual.ok) { console.log(actual.failure); process.exitCode=1; }",
    "} finally {",
    "  for(const db of pool)db.close();",
    "  rmSync(dir,{force:true,recursive:true});",
    "}",
    "}",
    "run().catch(error=>{ console.error('ERROR',error.message); process.exitCode=2; });",''
  ].join('\n');
}\n
