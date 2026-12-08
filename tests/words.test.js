import {test} from 'node:test';
import assert from 'node:assert/strict';
import {findNewWords,WordTracker} from '../words.js';
import {Game} from '../engine.js';
let id=10000;
const board=()=>Array.from({length:18},()=>Array(10).fill(null));
const cell=(letter,pieceId)=>({id:id++,pieceId,letter,family:'I',color:'#414C60'});
function line(b,text,x,y,vertical=false,piece=undefined){[...text].forEach((letter,i)=>b[y+(vertical?i:0)][x+(vertical?0:i)]=cell(letter,piece??i+1));}
const shape=word=>({family:'I',color:'#414C60',cells:[...word].map((letter,x)=>({x,y:0,letter}))});
function fresh(mode='english'){const g=new Game(()=>.1);g.start(0,mode);return g;}

test('CAT/ARE/TEN square discovers exactly the three cross-piece vertical words',()=>{
  const b=board();line(b,'CAT',0,15,false,1);line(b,'ARE',0,16,false,2);line(b,'TEN',0,17,false,3);
  const words=findNewWords(b,'english');assert.deepEqual(words.map(w=>w.word),['cat','are','ten']);
  assert.ok(words.every(w=>w.direction==='vertical'));
});
test('horizontal and vertical matches use case-insensitive local dictionaries',()=>{
  const b=board();line(b,'cAt',0,17);line(b,'dOg',7,10,true);
  assert.deepEqual(new Set(findNewWords(b,'english').map(w=>w.word)),new Set(['cat','dog']));
  const ja=board();line(ja,'さくら',0,17);line(ja,'おちゃ',7,10,true);
  assert.deepEqual(new Set(findNewWords(ja,'hiragana').map(w=>w.word)),new Set(['さくら','おちゃ']));
  assert.equal(findNewWords(b,'free').length,0);
});
test('single-piece, two-letter English, gapped and backwards runs do not score',()=>{
  const b=board();line(b,'CAT',0,0,false,1);line(b,'AT',0,2);line(b,'TAC',0,4);
  b[6][0]=cell('C',1);b[6][2]=cell('A',2);b[6][3]=cell('T',3);
  assert.deepEqual(findNewWords(b,'english'),[]);
});
test('longest same-direction match wins, including after that match was already scored',()=>{
  const b=board();line(b,'STAR',0,17);
  const tracker=new WordTracker('english');assert.deepEqual(tracker.discover(b).map(w=>w.word),['star']);
  assert.deepEqual(tracker.discover(b),[]);
  assert.equal(findNewWords(b,'english').length,1);
});
test('crossing words both count; distinct cells may recreate the same word',()=>{
  const b=board();line(b,'CAT',1,15);line(b,'ART',2,15,true); // shared A
  const tracker=new WordTracker('english');
  assert.deepEqual(new Set(tracker.discover(b).map(w=>w.word)),new Set(['cat','art']));
  assert.deepEqual(tracker.discover(b),[]);
  const moved=board();b.forEach((row,y)=>row.forEach((c,x)=>{if(c)moved[y][x+3]=c;}));
  assert.deepEqual(tracker.discover(moved),[]);
  line(moved,'CAT',0,5);assert.deepEqual(tracker.discover(moved).map(w=>w.word),['cat']);
});
test('ghost uses the actual resolution including gravity, without changing state or ledgers',()=>{
  const g=fresh();for(let x=0;x<9;x++)g.board[17][x]=cell('%',1);
  g.board[12][0]=cell('C',2);g.board[14][1]=cell('A',3);g.board[10][2]=cell('T',4);
  g.spawn(shape('!'));g.active.x=9;
  const before=JSON.stringify({board:g.board,ids:g.nextCellId,score:g.score,words:[...g.wordTracker.seen],rects:[...g.rectangles.seen]});
  const predicted=g.previewPlacement();assert.equal(predicted.count,1);assert.deepEqual(predicted.words.map(w=>w.word),['cat']);
  for(let i=0;i<50;i++)assert.deepEqual(g.previewPlacement(),predicted);
  assert.equal(JSON.stringify({board:g.board,ids:g.nextCellId,score:g.score,words:[...g.wordTracker.seen],rects:[...g.rectangles.seen]}),before);
  g.hardDrop();assert.equal(g.score,16);assert.equal(g.lines,1);assert.equal(g.maxWordsInMove,1);
  assert.deepEqual(g.discoveries.map(w=>w.signature),predicted.words.map(w=>w.signature));
  assert.equal(g.board[17][0].letter,'C');
});
test('dictionary mode placement and line use additive points without perfect-clear multipliers',()=>{
  const g=fresh();g.wordLengths=[3,4,7];assert.ok(g.submit('CAT').ok);assert.equal(g.score,0);g.hardDrop();assert.equal(g.score,1);
  g.start(0,'english');for(let x=0;x<9;x++)g.board[17][x]=cell('%',1);
  g.spawn(shape('!'));g.active.x=9;g.hardDrop();
  assert.equal(g.lines,1);assert.equal(g.perfectClears,1);assert.equal(g.score,6);
});
test('new horizontal word counts before the line containing it is cleared',()=>{
  const g=fresh();line(g.board,'CA',0,17,false,-1);for(let x=3;x<10;x++)g.board[17][x]=cell('%',1);
  g.spawn(shape('T'));g.active.x=2;const predicted=g.previewPlacement();assert.equal(predicted.count,1);
  g.hardDrop();assert.equal(g.score,16);assert.equal(g.lines,1);assert.equal(g.board.flat().filter(Boolean).length,0);
});
test('multiple words in one placement score their exact count and survive as cells',()=>{
  const g=fresh();line(g.board,'ARE',0,16,false,1);line(g.board,'TEN',0,17,false,2);
  g.spawn(shape('CAT'));g.active.x=0;
  assert.equal(g.previewPlacement().count,3);g.hardDrop();
  assert.equal(g.score,36);assert.equal(g.discoveries.length,3);assert.equal(g.maxWordsInMove,3);
  assert.equal(g.board.flat().filter(Boolean).length,9);assert.equal(g.rectangles.bestArea,9);
});
test('free mode uses placement and line points and reset removes word history and predictions',()=>{
  const g=fresh('free');line(g.board,'CA',0,17);g.spawn(shape('T'));g.active.x=2;g.hardDrop();assert.equal(g.score,1);
  g.start(0,'english');line(g.board,'ARE',0,16,false,1);line(g.board,'TEN',0,17,false,2);g.spawn(shape('CAT'));g.active.x=0;g.hardDrop();
  assert.equal(g.score,36);g.start(0,'english');assert.equal(g.score,0);assert.equal(g.maxWordsInMove,0);
  assert.equal(g.wordTracker.seen.size,0);assert.deepEqual(g.discoveries,[]);assert.deepEqual(g.previewPlacement(),{count:0,words:[]});
});

test('normal CAT then EARS placement forecasts ATE and TEARS across the piece boundary',()=>{
  const g=fresh();g.wordLengths=[3,4,7];assert.ok(g.submit('CAT').ok);g.moveToColumn(0);g.hardDrop();assert.equal(g.score,1);
  assert.ok(g.submit('EARS').ok);g.moveToColumn(3);
  assert.deepEqual(g.previewPlacement().words.map(w=>w.word),['ate','tears']);g.hardDrop();
  assert.equal(g.score,22);assert.deepEqual(g.discoveries.map(w=>w.word),['ate','tears']);
});
test('rapid accepted input, reservation and rejected third submissions preserve board and word ledger',()=>{
  const g=fresh();g.wordLengths=[3,4,7];assert.ok(g.submit('CAT').ok);assert.ok(g.submit('MINT').ok);
  const before=JSON.stringify({board:g.board,ids:g.nextCellId,score:g.score,lengths:g.wordLengths,active:g.active,reserved:g.reserved});
  for(let i=0;i<100;i++)assert.equal(g.submit('VINTAGE').ok,false);
  assert.equal(JSON.stringify({board:g.board,ids:g.nextCellId,score:g.score,lengths:g.wordLengths,active:g.active,reserved:g.reserved}),before);
  assert.equal(g.wordTracker.seen.size,0);assert.equal(g.words.length,2);g.hardDrop();assert.equal(g.active.cells.length,4);
});

test('hiragana preview and committed score prefer the longest cross-piece Japanese word',()=>{
  const g=fresh('hiragana');line(g.board,'もち',3,17,false,-1);g.spawn(shape('さくら'));g.active.x=0;
  assert.deepEqual(g.previewPlacement().words.map(w=>w.word),['さくらもち']);g.hardDrop();
  assert.equal(g.score,11);assert.deepEqual(g.discoveries.map(w=>w.word),['さくらもち']);assert.equal(g.board.flat().filter(Boolean).length,5);
});

test('discovered words may exceed the eight-cell input limit',()=>{
  const b=board();line(b,'WATERFALL',0,17);const words=findNewWords(b,'english');
  assert.deepEqual(words.map(w=>w.word),['waterfall']);assert.equal(words[0].width,9);
});

test('diagonals are excluded by the current horizontal and vertical rule',()=>{
  const b=board();[...'さくら'].forEach((l,i)=>b[10+i][i]=cell(l,i+1));
  [...'きし'].forEach((l,i)=>b[12+i][8-i]=cell(l,i+10));
  assert.deepEqual(findNewWords(b,'japanese'),[]);
});
