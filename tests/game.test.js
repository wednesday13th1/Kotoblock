import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG, chooseLength } from '../config.js';
import { SHAPES, chooseShape, validateShape, rotate, bounds } from '../shapes.js';
import { inspectWord } from '../input.js';
import { Game } from '../engine.js';

function fresh() {
  const game = new Game(() => .01);
  game.start(0, 'free');
  return game;
}
let fixtureId = -1000;
const cell = () => ({ id:fixtureId--, pieceId:-1, family: 'I', letter: 'あ' });

 test('every template and orientation meets the geometry constraints', () => {
  const expected = { 1: ['I'], 2: ['I'], 3: ['I', 'L'], 4: ['I', 'L', 'O', 'T'],
    5: ['L', 'T', 'X'], 6: ['L', 'O', 'T', 'X'], 7: ['L', 'X'], 8: ['L','O','T','X'] };
  for (let length = 1; length <= 8; length++) {
    assert.deepEqual(SHAPES[length].map(s => s.family), expected[length]);
    for (const shape of SHAPES[length]) {
      const signatures = new Set();
      for (const variant of shape.variants) {
        assert.ok(validateShape(variant, length));
        const signature = variant.map(c => `${c.x},${c.y}`).join(';');
        assert.ok(!signatures.has(signature));
        signatures.add(signature);
        let rotated = variant;
        for (let turn = 0; turn < 4; turn++) {
          rotated = rotate(rotated);
          assert.ok(validateShape(rotated, length));
        }
      }
    }
  }
  assert.ok(!validateShape([{ x: 0, y: 0 }, { x: 1, y: 1 }], 2));
  assert.ok(!validateShape([{ x: 0, y: 0 }, { x: 0, y: 0 }], 2));
  const ring = Array.from({ length: 9 }, (_, n) => ({ x: n % 3, y: Math.floor(n / 3) })).filter(c => !(c.x === 1 && c.y === 1));
  assert.ok(!validateShape(ring, 8));
 });

 test('weighted character lengths have the configured distribution', () => {
  const counts = Array(8).fill(0);
  for (let i = 0; i < 1000; i++) counts[chooseLength(() => (i + .5) / 1000) - 1]++;
  assert.deepEqual(counts, CONFIG.lengthWeights.map(w => w * 10));
 });

 test('graphemes, normalized duplicates and prohibited input', () => {
  assert.equal(inspectWord('ありがとう').letters.length, 5);
  assert.equal(inspectWord('か\u3099く').letters.length, 2);
  assert.equal(inspectWord('ｶﾞ').letters.length, 1);
  assert.equal(inspectWord('cafe\u0301').letters.length, 4);
  for (const word of ['こーひー', '漢字', 'English', 'é', '𠮷', '12', 'あ！', 'a_b']) assert.ok(inspectWord(word).valid, word);
  for (const word of ['', '   ', 'あ い', '👩‍💻', 'a\u200bb']) assert.ok(!inspectWord(word).valid, word);
  assert.equal(inspectWord('ＡＢＣ').key, inspectWord('abc').key);
 });

 test('one random Japanese length advances only after acceptance and permits word reuse', () => {
  const game = new Game(()=>.01);game.start();game.wordLengths=[3];
  assert.equal(game.mode,'japanese');
  assert.equal(game.submit('tea').ok,false);assert.deepEqual(game.wordLengths,[3]);
  assert.equal(game.submit('さくら').ok,true);assert.equal(game.wordLengths.length,1);
  assert.notEqual(game.target,3);
  game.wordLengths=[3];assert.equal(game.submit('さくら').ok,true);assert.ok(game.reserved);
  const current=[...game.wordLengths];assert.equal(game.submit('図書館').ok,false);assert.deepEqual(game.wordLengths,current);
  game.hardDrop();assert.equal(game.active.cells.length,3);assert.equal(game.reserved,null);
 });

 test('walls, floor, collision and rotation wall kicks keep letters upright', () => {
  const game = fresh();
  const shape = { family: 'I', cells: ['a', 'b', 'c', 'd'].map((letter, y) => ({ x: 0, y, letter })) };
  game.spawn(shape);
  game.active.x = 9;
  assert.ok(!game.move(1, 0));
  assert.ok(game.rotate());
  assert.equal(game.active.x, 6);
  assert.equal(bounds(game.active.cells).width, 4);
  assert.deepEqual(game.active.cells.map(c => c.letter), ['a', 'b', 'c', 'd']);
  game.hardDrop();
  assert.equal(game.board[17].filter(Boolean).length, 4);
  game.spawn({ family: 'I', cells: [{ x: 0, y: 0, letter: 'e' }] });
  game.active.x = 7;
  assert.equal(game.ghostY(), 16);
 });

 test('one to four simultaneous line clears score; combos reset', () => {
  for (let rows = 1; rows <= 4; rows++) {
    const game = fresh();
    for (let y = 18 - rows; y < 18; y++) game.board[y] = Array.from({ length: 10 }, (_, x) => x === 4 ? null : cell());
    game.spawn({ family: 'I', cells: Array.from({ length: rows }, (_, y) => ({ x: 0, y, letter: '字' })) });
    game.active.x = 4;
    game.hardDrop();
    assert.equal(game.lines, rows);
    assert.equal(game.score, 1+rows*5+(rows>=2?5:0));
    assert.ok(game.board.every(row => row.every(c => c === null)));
    game.board[17] = Array.from({ length: 10 }, (_, x) => x === 4 ? null : cell());
    game.spawn({ family: 'I', cells: [{ x: 0, y: 0, letter: '次' }] });
    game.active.x = 4;
    game.hardDrop();
    assert.equal(game.combo, 1);
    assert.equal(game.score, 1+rows*5+(rows>=2?5:0)+1+5);
    game.spawn({ family: 'I', cells: [{ x: 0, y: 0, letter: '終' }] });
    game.hardDrop();
    assert.equal(game.combo, 0);
  }
 });

 test('elapsed time is unlimited and freezes while paused', () => {
  const game = fresh();
  game.tick(12000);
  assert.equal(game.elapsed, 12);
  game.pause(15000);
  game.tick(95000);
  assert.equal(game.elapsed, 15);
  game.resume(100000);
  game.tick(105000);
  assert.equal(game.elapsed, 20);
  game.tick(205000);
  assert.equal(game.phase, 'playing');
  assert.equal(game.elapsed, 120);
  game.tick(3705000);
  assert.equal(game.phase, 'playing');
  assert.equal(game.elapsed, 3620);
  assert.equal(game.active, null);
 });

 test('top-out and restart reset every gameplay field', () => {
  const game = fresh();
  game.wordLengths = [1,2,3];
  game.board[0].fill(cell());
  game.submit('a');
  assert.equal(game.phase, 'ended');
  game.start(20000);
  assert.equal(game.phase, 'playing');
  assert.equal(game.words.length, 0);
  assert.equal(game.score, 0);
  assert.equal(game.elapsed, 0);
  assert.equal(game.reserved, null);
  assert.equal(game.active, null);
  assert.ok(game.board.every(row => row.every(c => c === null)));
  assert.equal(game.elapsed, 0);
 });

 test('all generated pieces have one matching character per cell', () => {
  for (let n = 1; n <= 8; n++) {
    const letters = Array.from({ length: n }, (_, i) => String(i));
    for (let pick = 0; pick < 100; pick++) {
      const shape = chooseShape(n, letters, () => pick / 100);
      assert.ok(validateShape(shape.cells, n));
      assert.deepEqual(shape.cells.map(c => c.letter), letters);
    }
  }
 });


test('mouse sweeps stop at occupied cells even when the destination is clear', () => {
  const game = fresh();
  game.spawn({ family: 'I', cells: [{ x: 0, y: 0, letter: 'a' }] });
  game.active.x = 1;
  game.active.y = 8;
  game.board[8][4] = cell();
  assert.equal(game.moveToColumn(9), true);
  assert.equal(game.active.x, 3);
  assert.equal(game.active.y, 8);
  assert.equal(game.board[8][4].letter, 'あ');
  assert.equal(game.moveToColumn(9), false);
  assert.equal(game.moveToColumn(-100), true);
  assert.equal(game.active.x, 0);
  game.active.y = 9;
  assert.equal(game.moveToColumn(100), true);
  assert.equal(game.active.x, 9);
  assert.equal(game.moveToColumn(NaN), false);
});

test('clockwise and counterclockwise rotations are inverse and kick away from both walls', () => {
  const game = fresh();
  const seed = { family: 'L', cells: [
    { x: 0, y: 0, letter: 'a' }, { x: 0, y: 1, letter: 'b' }, { x: 1, y: 1, letter: 'c' },
  ] };
  game.spawn(seed);
  const initial = JSON.stringify(game.active.cells);
  assert.equal(game.rotate(1), true);
  assert.equal(game.rotate(-1), true);
  assert.equal(JSON.stringify(game.active.cells), initial);
  for (const direction of [-1, 1]) {
    for (const x of [0, 9]) {
      game.spawn({ family: 'I', cells: Array.from({ length: 4 }, (_, y) => ({ x: 0, y, letter: String(y) })) });
      game.active.x = x;
      assert.equal(game.rotate(direction), true);
      assert.equal(game.fits(game.active.cells, game.active.x, game.active.y), true);
      assert.equal(game.active.x, x === 9 ? 6 : 0);
    }
  }
});

test('ghost landing agrees with hard drop and does not occupy board cells', () => {
  const game = fresh();
  game.board[15][6] = cell();
  game.spawn({ family: 'L', cells: [
    { x: 0, y: 0, letter: 'a' }, { x: 0, y: 1, letter: 'b' }, { x: 1, y: 1, letter: 'c' },
  ] });
  for (const direction of [1, -1]) {
    game.rotate(direction);
    game.moveToColumn(6);
    const original = JSON.stringify(game.board);
    const ghost = game.ghostY();
    assert.equal(JSON.stringify(game.board), original);
    assert.equal(game.fits(game.active.cells, game.active.x, ghost), true);
    assert.equal(game.fits(game.active.cells, game.active.x, ghost + 1), false);
  }
  const landing = game.ghostY();
  const expected = game.active.cells.map(c => ({ x: game.active.x + c.x, y: landing + c.y, letter: c.letter }));
  game.hardDrop();
  for (const c of expected) assert.equal(game.board[c.y][c.x].letter, c.letter);
});

test('language modes restrict character type without changing queue or scoring rules', () => {
  for (const [mode, accepted, rejected] of [
    ['free', 'A', '字'], ['english', 'at', 'zz'], ['hiragana', 'あい', 'ア'],
  ]) {
    const game = new Game(() => .01);
    game.start(0, mode);
    game.wordLengths = [1,2,3];
    const queue = [...game.wordLengths];
    assert.equal(game.submit(rejected).ok, false);
    assert.deepEqual(game.wordLengths, queue);
    assert.equal(game.words.length, 0);
    assert.equal(game.submit(accepted).ok, true);
    assert.equal(game.score, 0);
    assert.equal(game.elapsed, 0);
    assert.equal(game.mode, mode);
  }
});


test('line clears gently increase gravity speed while keeping the minimum and lock delay', () => {
  const game = fresh();
  assert.equal(game.level, 1);
  assert.equal(game.fallMilliseconds, 1200);
  game.lines = 9;
  game.board[17] = Array.from({ length: 10 }, (_, x) => x === 4 ? null : cell());
  game.spawn({ family: 'I', cells: [{ x: 0, y: 0, letter: '字' }] });
  game.hardDrop();
  assert.equal(game.lines, 10);
  assert.equal(game.level, 2);
  assert.equal(game.fallMilliseconds, 1080);
  game.spawn({ family: 'I', cells: [{ x: 0, y: 0, letter: '次' }] });
  game.tick(1079);
  assert.equal(game.active.y, 0);
  game.tick(1080);
  assert.equal(game.active.y, 1);
  game.lines = 10000;
  assert.equal(game.fallMilliseconds, 400);
  assert.equal(CONFIG.lockDelayMilliseconds, 1000);
});

test('word repetition determines shape without case or random dependence', () => {
  for (const [word, family] of [['MINT','I'],['BOOK','O'],['NOON','T']]) {
    const shape = chooseShape(4, [...word]);
    assert.equal(shape.family, family);
    assert.deepEqual(shape.cells.map(({x,y})=>({x,y})), chooseShape(4,[...word.toLowerCase()]).cells.map(({x,y})=>({x,y})));
  }
});

test('gravity creates a distinct second clear and preserves remaining cell identities', () => {
  const game = fresh();
  const survivor = { letter: 'survivor', family: 'I' };
  game.board[17] = Array.from({length:10}, (_,x) => x === 4 ? null : cell());
  for (let x=0; x<10; x++) game.board[x % 2 ? 14 : 12][x] = { letter: String(x), family:'I' };
  game.board[10][0] = survivor;
  game.spawn({family:'I',cells:[{x:0,y:0,letter:'a'}]});
  game.active.x=4; game.active.y=17; game.hardDrop();
  assert.equal(game.lines,2);
  assert.equal(game.bestChain,2);
  assert.deepEqual(game.events.filter(e=>e.type==='clear').map(e=>e.label), ['1ライン消去 +5','2連鎖 +5']);
  assert.equal(game.board.flat().filter(Boolean).length,1);
  assert.equal(game.board[17][0],survivor);
  assert.equal(game.perfectClears,0);
});

test('every legal shape can move, drop and resolve without losing cells', () => {
  for (const [length,families] of Object.entries(SHAPES)) for (const family of families) for (const variant of family.variants) {
    const game=fresh();
    game.spawn({family:family.family,cells:variant.map((c,i)=>({...c,letter:String(i)}))});
    game.moveToColumn(0); game.moveToColumn(9); game.rotate(); game.rotate(-1);
    game.hardDrop();
    assert.equal(game.board.flat().filter(Boolean).length,Number(length));
  }
});

test('daily initial conditions and replacement draws repeat per local date and mode', () => {
  for (const mode of ['japanese','free','english','hiragana']) {
    const a=fresh(), b=fresh();
    a.start(0,mode,true,'2026-12-06'); b.start(0,mode,true,'2026-12-06');
    assert.deepEqual(a.board,b.board); assert.deepEqual(a.wordLengths,b.wordLengths);
    for(let i=0;i<50;i++) assert.equal(a.nextLength(),b.nextLength());
    assert.equal(new Set(a.wordLengths).size,1);
  }
});

test('all shape families have reachable word-pattern conditions',()=>{
  const examples={1:['A'],2:['AB'],3:['ABC','ABA'],4:['MINT','MAMA','BOOK','NOON'],5:['ABCDE','AABCD','ABCBA'],6:['ABCDEF','AABCDE','ABACDE','ABCCBA'],7:['ABCDEFG','ABCDCBA'],8:['ABCDEFGH','AABCDEFG','ABACDEFG','ABCDDCBA']};
  for(const [length,words] of Object.entries(examples)) {
    assert.deepEqual(new Set(words.map(w=>chooseShape(Number(length),[...w]).family)),new Set(SHAPES[length].map(s=>s.family)));
  }
});
