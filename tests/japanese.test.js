import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../engine.js';
import {inspectWord,wordMatchesMode} from '../input.js';
import {Records} from '../records.js';
import {findNewWords} from '../words.js';

test('Japanese is the default and accepts kanji, hiragana, katakana and mixtures only',()=>{
  const game=new Game(()=>.16);game.start();assert.equal(game.mode,'japanese');assert.equal(game.wordLengths.length,1);
  for(const word of ['図書館','さくら','サクラ','コーヒー','色々','ｶﾀｶﾅ','か\u3099く']) assert.equal(wordMatchesMode(inspectWord(word)),true,word);
  for(const word of ['春さク','ぬぷぬぷ','CAT','猫A','１２３','123','ねこ!','さ くら','☆','😀']) assert.equal(wordMatchesMode(inspectWord(word)),false,word);
  game.wordLengths=[3];assert.equal(game.submit('さくら').ok,true);assert.equal(game.active.cells.length,3);
});
test('the site can draw each length 1 to 8, and redraws only after a successful submission',()=>{
  const draws=[0,.06,.16,.31,.51,.71,.86,.96];
  const examples=['花','春風','さくら','ひまわり','さくらもち','どうぶつえん','しょうぼうしゃ','じどうはんばいき'];
  for(let n=1;n<=8;n++) {
    let calls=0;const game=new Game(()=>{calls++;return draws[n-1];});game.start();
    assert.equal(game.target,n);assert.equal(calls,1);
    assert.equal(game.submit('ABC').ok,false);assert.equal(calls,1);assert.equal(game.target,n);
    assert.equal(game.submit(examples[n-1]).ok,true);assert.equal(calls,2);
    assert.equal(game.wordLengths.length,1);assert.ok(game.target>=1 && game.target<=8);assert.notEqual(game.target,n);
  }
});
test('Japanese word records support kanji and katakana without importing other mode scores',()=>{
  const board=Array.from({length:18},()=>Array(10).fill(null));
  [...'図書館'].forEach((letter,x)=>board[17][x]={id:x+1,pieceId:x+1,letter});
  [...'サクラ'].forEach((letter,y)=>board[10+y][7]={id:y+4,pieceId:y+4,letter});
  assert.deepEqual(new Set(findNewWords(board,'japanese').map(w=>w.word)),new Set(['図書館','サクラ']));
  const values=new Map();const storage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)};
  const game=new Game();game.start(0,'japanese',true,'2026-12-07');game.score=2;game.discoveries=[{word:'図書館'},{word:'サクラ'}];game.maxWordsInMove=2;
  const records=new Records(storage);records.finish(game);
  const loaded=new Records(storage);assert.equal(loaded.best(),2);assert.equal(loaded.data.dailyBest['2026-12-07/japanese'],2);assert.equal(loaded.best('english'),0);
  assert.deepEqual(loaded.forMode().discoveredWords,['図書館','サクラ']);
});

test('screenshot: さくらもち above いちご creates vertical もち across the two pieces',async()=>{
  const game=new Game();game.start(0,'japanese');game.wordLengths=[3];
  assert.equal(game.submit('いちご').ok,true);game.moveToColumn(0);game.hardDrop();
  assert.equal(game.score,1);
  game.wordLengths=[5];assert.equal(game.submit('さくらもち').ok,true);game.moveToColumn(0);
  const predicted=game.previewPlacement().words;
  assert.deepEqual(predicted.map(w=>w.word),['くらい','もち','ちご']);
  assert.equal(predicted.find(w=>w.word==='もち').direction,'vertical');
  game.hardDrop();assert.equal(game.score,37);
  assert.deepEqual(game.discoveries.map(w=>w.word),['くらい','もち','ちご']);
  assert.equal(game.board[16][1].letter,'も');assert.equal(game.board[17][1].letter,'ち');
  assert.notEqual(game.board[16][1].pieceId,game.board[17][1].pieceId);
  assert.deepEqual(game.wordTracker.discover(game.board),[]);
});
test('everyday cross-piece words count horizontally but one input piece alone does not',()=>{
  for(const word of ['もち','くつ','かみ','みみ','おもち','モチ','焼き芋']) {
    const board=Array.from({length:18},()=>Array(10).fill(null));
    [...word].forEach((letter,x)=>board[17][x]={id:x+1,pieceId:x+1,letter});
    assert.ok(findNewWords(board,'japanese').some(w=>w.word===word),word);
    for(const cell of board[17].filter(Boolean))cell.pieceId=1;
    assert.deepEqual(findNewWords(board,'japanese'),[]);
  }
});
