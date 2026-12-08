import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DICTIONARIES} from '../dictionary.js';
import {Game} from '../engine.js';
import {resolveBoard} from '../resolution.js';
import {WordTracker} from '../words.js';
import {RectangleTracker} from '../rectangles.js';
const blank=()=>Array.from({length:18},()=>Array(10).fill(null));
let id=1000;
const cell=(letter,pieceId)=>({letter,pieceId,id:id++,family:'I'});
test('JMdict production spellings match metadata and cover the requested Japanese examples',()=>{
 const meta=JSON.parse(readFileSync(new URL('../assets/jmdict-metadata.json',import.meta.url)));
 assert.equal(DICTIONARIES.japanese.size,meta.playableSpellings);assert.equal(meta.spellings,829763);
 for(const word of ['消しゴム','雪だるま','電子レンジ','図書館','コーヒー','人工知能','学生','もち'])assert.ok(DICTIONARIES.japanese.has(word),word);
 assert.equal(meta.license,'CC-BY-SA-4.0');assert.match(meta.archiveSourceSHA256,/^[a-f0-9]{64}$/);
});
test('学校 over 生活 makes exactly 学生, +10 and placement +1, with no same-piece awards',()=>{
 const g=new Game();g.start(0,'japanese');
 [...'生活'].forEach((l,x)=>g.board[17][x]=cell(l,-1));
 g.wordLengths=[2];assert.equal(g.submit('学校').ok,true);g.moveToColumn(0);
 assert.deepEqual(g.previewPlacement().words.map(w=>w.word),['学生']);assert.equal(g.previewPlacement().points,10);assert.equal(g.score,0);
 g.hardDrop();assert.equal(g.score,11);assert.equal(g.discoveries.length,1);
 g.hardDrop();assert.equal(g.score,11);assert.deepEqual(g.wordTracker.discover(g.board),[]);
});
test('word and rectangle awards do not repeat on unchanged cell configurations',()=>{
 const b=blank();['CAT','ARE','TEN'].forEach((word,y)=>[...word].forEach((l,x)=>b[15+y][x]=cell(l,-y-1)));
 const words=new WordTracker('english'),rects=new RectangleTracker();
 const first=resolveBoard(b,'english',words,rects);
 assert.equal(first.score,35);assert.equal(first.discoveries.length,3);assert.equal(first.rectangleEffects.length,1);
 assert.equal(resolveBoard(b,'english',words,rects).score,0);
});
test('two gravity clears and their word sum to 21 with one placement and no multipliers',async()=>{
 const {loadScenario}=await import('./scenarios.js');const g=new Game();g.start(0,'english');loadScenario(g,'chain');
 g.hardDrop();assert.equal(g.lines,2);assert.equal(g.bestChain,2);assert.equal(g.score,21);
 assert.deepEqual(g.events.filter(e=>e.type==='placement').map(e=>e.label),['配置 +1']);
 assert.equal(g.discoveries.length,1);assert.equal(g.perfectClears,1);
});

test('expanded archive is preserved but named-entity-only forms cannot generate or score',()=>{
 const meta=JSON.parse(readFileSync(new URL('../assets/jmdict-metadata.json',import.meta.url)));
 assert.equal(meta.playableSpellings,424607);assert.equal(meta.playableScoreSpellings,421311);
 assert.equal(meta.spellings,829763);
 const archive=new Set(JSON.parse(readFileSync(new URL('../assets/jmdict-words.json',import.meta.url))));
 for(const word of ['新宿駅','渋谷駅','東京駅','横浜市','札幌市']){
  assert.ok(archive.has(word));assert.equal(DICTIONARIES.japanese.has(word),false,word);
  const g=new Game();g.start(0,'japanese');g.wordLengths=[[...word].length];
  assert.equal(g.submit(word).ok,false);assert.equal(g.active,null);assert.equal(g.score,0);
 }
 const b=blank();[...'横浜市'].forEach((letter,x)=>b[17][x]=cell(letter,x<2?-1:-2));
 assert.deepEqual(new WordTracker('japanese').discover(b),[]);
});
test('unregistered input does not consume a prompt, IDs, reservation, score or random draw',()=>{
 let calls=0;const g=new Game(()=>{calls++;return .3;});g.start(0,'japanese');g.wordLengths=[4];
 const before=JSON.stringify({lengths:g.wordLengths,ids:g.nextCellId,piece:g.nextPieceId,score:g.score,board:g.board,reserved:g.reserved,words:g.words}),draws=calls;
 for(const word of ['ぬぷぬぷ','春さク','サクヌプ'])assert.equal(g.submit(word).ok,false);
 assert.equal(calls,draws);assert.equal(g.active,null);
 assert.equal(JSON.stringify({lengths:g.wordLengths,ids:g.nextCellId,piece:g.nextPieceId,score:g.score,board:g.board,reserved:g.reserved,words:g.words}),before);
 assert.equal(g.submit('ひまわり').ok,true);
});
test('unknown horizontal or vertical strings cannot earn word points',()=>{
 for(const vertical of [false,true]){
  const b=blank();[...'ぬぷぬぷ'].forEach((letter,i)=>b[vertical?i:17][vertical?0:i]=cell(letter,i+1));
  assert.deepEqual(new WordTracker('japanese').discover(b),[]);
 }
});

test('the supplied filtered dictionary is used exactly after normalization and its licence is packaged',()=>{
 const supplied=JSON.parse(readFileSync(new URL('../assets/japanese_dictionary.json',import.meta.url)));
 const normalized=new Set(supplied.map(word=>word.normalize('NFKC')));
 assert.equal(normalized.size,424607);assert.deepEqual(DICTIONARIES.japanese,normalized);
 const licence=readFileSync(new URL('../licenses/japanese_dictionary_LICENSE.txt',import.meta.url),'utf8');
 assert.match(licence,/CC BY-SA 4.0/);assert.match(licence,/erroneous-form/);
 for(const word of ['ぬぷぬぷ','春さク','サクヌプ'])assert.equal(DICTIONARIES.japanese.has(word),false);
 const meta=JSON.parse(readFileSync(new URL('../assets/jmdict-metadata.json',import.meta.url)));
 assert.equal(meta.playableInputSpellings,386313);assert.match(meta.filteredDictionary.fileSHA256,/^[a-f0-9]{64}$/);
});
