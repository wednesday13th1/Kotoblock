import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Records } from '../records.js';
const run=()=>({runId:1,score:3,maxWordsInMove:3,bestChain:2,rectangles:{bestArea:16,count:2},maxSimultaneous:3,lines:5,perfectClears:1,daily:true,date:'2026-12-06',mode:'english',discoveries:[{word:'cat'},{word:'are'},{word:'ten'}]});
function memory(initial={}) {const data=new Map(Object.entries(initial));return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};}
test('word records, best move, rectangles and vocabulary persist separately for each mode',()=>{
  const storage=memory(),records=new Records(storage),g=run();
  assert.deepEqual(records.finish(g),{previous:0,record:true,saved:true});
  records.finish(g); // A finished run cannot be counted twice.
  const next=run();next.score=1;next.maxWordsInMove=1;records.finish(next);
  const free={...run(),mode:'free',score:800,discoveries:[],maxWordsInMove:0};records.finish(free);
  const loaded=new Records(storage),d=loaded.forMode('english');
  assert.equal(d.best,3);assert.equal(d.bestMove,3);assert.equal(d.bestChain,2);assert.equal(d.bestRectangle,16);
  assert.equal(d.rectangleCount,4);assert.equal(d.totalLines,10);assert.deepEqual(d.discoveredWords,['cat','are','ten']);
  assert.equal(loaded.best('free'),800);assert.equal(loaded.best('hiragana'),0);
  assert.equal(loaded.data.dailyBest['2026-12-06/english'],3);
});
test('legacy point records remain preserved without contaminating word scores',()=>{
  const old={best:5000,bestChain:3};const storage=memory({'kotoblock.records.v2':JSON.stringify(old)});
  const records=new Records(storage);assert.equal(records.best('english'),0);assert.deepEqual(records.data.legacy,old);
  records.finish(run());assert.deepEqual(new Records(storage).data.legacy,old);
});
test('malformed, disabled or full storage does not interrupt a run',()=>{
  for(const storage of [undefined,{getItem:()=>null,setItem:()=>{throw Error('full');}}]) {
    const records=new Records(storage);records.finish(run());assert.equal(records.best('english'),3);assert.equal(records.saved,false);
  }
  const recovered=new Records(memory({'kotoblock.records.v4':'{'}));assert.equal(recovered.finish(run()).saved,true);
  const records=new Records(memory({'kotoblock.records.v4':JSON.stringify({modes:{english:{best:-1,bestMove:'bad',discoveredWords:[23,'cat','cat']}},dailyBest:{bad:999,'2026-12-06/english':-2}})}));
  assert.equal(records.best('english'),0);assert.equal(records.forMode('english').bestMove,0);
  assert.deepEqual(records.forMode('english').discoveredWords,['cat']);assert.deepEqual(records.data.dailyBest,{'2026-12-06/english':0});
});

test('tampered vocabulary is filtered and excessive saved payload is rejected',()=>{
  const records=new Records(memory({'kotoblock.records.v4':JSON.stringify({modes:{english:{discoveredWords:['<img src=x onerror=alert(1)>','cat','cat','not-in-dictionary']},free:{discoveredWords:['cat']}}})}));
  assert.deepEqual(records.forMode('english').discoveredWords,['cat']);assert.deepEqual(records.forMode('free').discoveredWords,[]);
  const huge=new Records(memory({'kotoblock.records.v4':' '.repeat(1024*1024+1)}));
  assert.equal(huge.saved,false);assert.equal(huge.best('english'),0);assert.equal(huge.finish(run()).saved,true);
});
