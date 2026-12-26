import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {spawnSync} from 'node:child_process';
import {spec,compile,serial,replay,search,presets,count,encode,decode,flip,pair,orderForPreset,comparison} from './engine.js';
import {testSource,sqliteRun} from './proof.js';

test('Two buyers. Four double sales in six orders. One adjacent swap changes the result.',()=>{
  const c=spec(presets.stale.code),r=search(c);
  assert.deepEqual(r.orders,['AABB','ABAB','ABBA','BAAB','BABA','BBAA']);
  assert.deepEqual(r.totals,{pass:2,oversold:4,'lost count':0,unfilled:0});
  assert.equal(r.minimum,2);
  assert.equal(r.orders[r.witness],'ABBA');
  assert.equal(replay(c,serial(c)).at(-1).verdict,'pass');
  const x=pair(r);assert.deepEqual(x,{bad:1,good:0,at:1});
  assert.equal(flip(r,x.good).other,x.bad);
});
test('Checking twice and closing the office are both incorrect fixes',()=>{
  assert.equal(search(spec(presets.retry.code)).failed,12);
  assert.equal(search(spec(presets.shut.code)).totals.unfilled,6);
  assert.equal(search(spec(presets.stale.code,2,2)).totals['lost count'],4);
  assert.equal(replay(spec('read spend'),'ABAB').at(-1).left,-1);
});
test('Every schedule up to 34,650 distinct orders, including the two-seat case',()=>{
  for (const n of [2,3]) for(const k of [1,2]) for (const code of ['claim','wait claim','read wait claim','read read wait claim']) {
    const c=spec(code,n,k),r=search(c);
    assert.equal(r.failed,0);
    assert.equal(r.orders.length,count(c));
    assert.equal(new Set(r.orders).size,r.orders.length);
  }
  assert.equal(count(spec('read wait read save',3,1)),34650);
});
test('Shared links round trip. No execution of code, implicit dimensions or invalid orders',()=>{
  let c=spec('read\nsave',3,2),order='CBACBA';
  assert.deepEqual(decode(encode(c,order)),{c,order});
  for(const code of ['','read','save','wait','read cancel claim','eval(1)','read read read read save','__proto__','constructor']) assert.throws(()=>compile(code));
  for(const hash of ['#3/2/read.save/CCAABBCC','#2/2/read.save/BAAC','#1/1/read.save/AA','#2/1/alert/AB','#2/1/read.save/AAAB','#2/1/read.save//BAAB','%41']) assert.throws(()=>decode(hash));
});
test('Actual SQLite matches browser after EVERY turn and the guarded fix always passes',()=>{
  const db=new DatabaseSync(':memory:');
  let checked=0;
  try{
    for(const buyers of [2,3]) for(const stock of [1,2]) {
      for(const code of ['read save','read spend','read claim','read cancel','wait claim','claim','read wait save','read read save']) {
        const c=spec(code,buyers,stock),r=search(c);
        for(const [idx,order] of r.orders.entries()){
          const example={...c,order};
          const proof=sqliteRun(db,example);
          const frames=replay(c,order).slice(1);
          assert.deepEqual(proof.trace.map(x=>[x.sold,x.left,x.note,x.booked]),frames.map(x=>[x.sold,x.left,x.notes[x.i],x.tickets[x.i]===true]));
          assert.equal(proof.ok,r.kinds[idx]==='pass');
          assert.equal(sqliteRun(db,example,true).ok,true);
          checked++;
        }
      }
    }
    assert.equal(checked,7776);
  } finally {db.close()}
});
test('One-file evidence runs as advertised in a fresh Node process',()=>{
  for(const [order,fix,expected] of [['ABBA',false,1],['ABBA',true,0],['AABB',false,0]]){
    const data=testSource(spec('read save'),order);
    const x=spawnSync(process.execPath,['--input-type=module','-',...(fix?['--fix']:[])],{input:data,encoding:'utf8'});
    assert.equal(x.status,expected,x.stderr);
    assert.ok(x.stdout.includes(expected?'FAIL':'PASS'));
  }
});

test('Preset round-trip preserves every compatible buyer order',()=>{
  for(const buyers of [2,3]) for(const stock of [1,2]) {
    const c=spec('read save',buyers,stock);
    for(const order of search(c).orders){
      const a=orderForPreset(c,'guarded',order);
      const b=orderForPreset(a.next,'stale',a.order);
      assert.equal(b.order,order);assert.deepEqual(b.next.program,c.program);
      assert.equal(orderForPreset(c,'retry',order).order,null);
      const {left,right,first}=comparison(c,order);
      assert.equal(right.at(-1).verdict,'pass');
      assert.equal(left.at(-1).verdict==='pass',first===-1);
      if(first>=0) assert.ok(first>0 && right[first].text!==left[first].text);
    }
  }
});
test('Local adapter runs the selected schedule, consistent receipts are required',()=>{
  const dir=mkdtempSync(join(tmpdir(),'last-seat-test-'));
  try{
    writeFileSync(join(dir,'last-seat.mjs'),testSource(spec('read save',3,2),'ABCABC'));
    for(const [sale,expected] of [["db.prepare('UPDATE inventory SET stock=stock-1 WHERE stock>0').run().changes===1",0],['true',1],['false',1]]){
      writeFileSync(join(dir,'mine.mjs'),"export function checkout(db,{op}) { return op==='read'?db.prepare('SELECT stock FROM inventory').get().stock:"+sale+" }");
      const x=spawnSync(process.execPath,['last-seat.mjs','--adapter','mine.mjs'],{cwd:dir,encoding:'utf8'});
      assert.equal(x.status,expected,x.stderr);
      assert.ok(x.stdout.includes(expected?'FAIL':'PASS'));
      assert.ok(x.stdout.includes('3 connections'));
    }
  }finally{rmSync(dir,{recursive:true,force:true})}
});
test('Published adapter works, failing invariant and runtime errors are distinct',()=>{
  const dir=mkdtempSync(join(tmpdir(),'last-seat-test-'));
  try {
    writeFileSync(join(dir,'last-seat.mjs'),testSource(spec('read save'),'ABAB'));
    const run=(...args)=>spawnSync(process.execPath,['last-seat.mjs',...args],{cwd:dir,encoding:'utf8'});
    const original=run();
    assert.equal(original.status,1);
    assert.match(original.stdout,/FAIL 2 sold \/ 1 available · 0 remaining/);
    assert.match(original.stdout,/step 4 · oversold/);
    const actual=run('--adapter',fileURLToPath(new URL('./checkout.mjs',import.meta.url)));
    assert.equal(actual.status,0,actual.stderr);
    assert.match(actual.stdout,/PASS 1 sold/);
    assert.equal(run('--adapter','missing.mjs').status,2);
    writeFileSync(join(dir,'hold.mjs'),"export function checkout(db,{op}) { if(op==='read') { db.exec('UPDATE inventory SET stock=0'); return 0 } return false }");
    const changed=run('--adapter','hold.mjs');
    assert.equal(changed.status,1);
    assert.match(changed.stdout,/step 1 · stock and receipts disagree/);
  }finally{rmSync(dir,{recursive:true,force:true})}
});\n
