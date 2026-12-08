import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../engine.js';
import { CONFIG } from '../config.js';
import { SHAPES, bounds } from '../shapes.js';

const fixed = () => ({ letter: '壁', family: 'O', color: '#344C40' });
const single = () => ({ family: 'I', cells: [{ x: 0, y: 0, letter: '字' }] });
function fresh(shape = single()) {
  const game = new Game(() => .01);
  game.start(0);
  game.spawn(shape);
  return game;
}
function floor(game, x = 4) {
  game.active.x = x;
  game.active.y = CONFIG.rows - bounds(game.active.cells).height;
  game.updateContact();
}

test('natural contact starts an 800ms delay at the landing event, including slow frames', () => {
  const game = fresh();
  const landing = 17 * CONFIG.fallMilliseconds;
  const deadline = landing + CONFIG.lockDelayMilliseconds;
  game.tick(landing);
  assert.equal(game.active.y, 17);
  assert.ok(Math.abs(game.active.lockAt - deadline) < .000001);
  assert.equal(game.board[17][4], null);
  game.tick(deadline - 1);
  assert.ok(game.active);
  game.tick(deadline);
  assert.equal(game.active, null);
  assert.equal(game.board[17][4].letter, '字');

  const slow = fresh();
  slow.tick(deadline + 200);
  assert.equal(slow.active, null);
  assert.equal(slow.board[17][4].letter, '字');
});

test('soft drop contact and repeated blocked inputs never bypass or reset the delay', () => {
  const game = fresh();
  game.active.x = 0;
  game.active.y = 16;
  game.softDrop();
  assert.equal(game.active.y, 17);
  assert.equal(game.active.lockAt, CONFIG.lockDelayMilliseconds);
  game.tick(300);
  game.softDrop();
  assert.equal(game.move(-1, 0), false);
  assert.equal(game.active.lockAt, CONFIG.lockDelayMilliseconds);
  assert.equal(game.active.lockResets, 0);
  game.tick(CONFIG.lockDelayMilliseconds - 1);
  assert.ok(game.active);
  game.tick(CONFIG.lockDelayMilliseconds);
  assert.equal(game.active, null);
});

test('grounded movement and rotation reset the timer at most 15 times', () => {
  const game = fresh();
  floor(game);
  for (let n = 1; n <= 15; n++) {
    game.tick(n * 250);
    assert.equal(game.move(n % 2 ? 1 : -1, 0), true);
    assert.equal(game.active.lockResets, n);
    assert.equal(game.active.lockAt, n * 250 + CONFIG.lockDelayMilliseconds);
  }
  game.tick(4000);
  assert.equal(game.rotate(), true);
  assert.equal(game.active.lockResets, 15);
  assert.equal(game.active.lockAt, 3750 + CONFIG.lockDelayMilliseconds);
  assert.equal(game.move(-1, 0), true);
  assert.equal(game.active.lockAt, 3750 + CONFIG.lockDelayMilliseconds);
  game.tick(3750 + CONFIG.lockDelayMilliseconds - 1);
  assert.ok(game.active);
  game.tick(3750 + CONFIG.lockDelayMilliseconds);
  assert.equal(game.active, null);
});

test('a grounded piece slides under an overhang without considering cells above it', () => {
  const game = fresh();
  for (let x = 3; x <= 6; x++) game.board[16][x] = fixed();
  floor(game, 1);
  game.tick(400);
  assert.equal(game.moveToColumn(4), true);
  assert.equal(game.active.x, 4);
  assert.equal(game.active.y, 17);
  assert.equal(game.active.lockAt, 400 + CONFIG.lockDelayMilliseconds);
  assert.equal(game.ghostY(), 17);
  game.hardDrop();
  assert.equal(game.active, null);
  assert.equal(game.board[16][4].letter, '壁');
  assert.equal(game.board[17][4].letter, '字');
});

test('a concave piece fits around occupied cells inside its bounding box', () => {
  const game = fresh({ family: 'L', cells: [
    { x: 0, y: 0, letter: 'あ' }, { x: 0, y: 1, letter: 'い' }, { x: 1, y: 1, letter: 'う' },
  ] });
  game.board[15][4] = fixed();
  game.board[15][5] = fixed();
  game.board[16][5] = fixed();
  floor(game, 2);
  game.tick(400);
  assert.equal(game.moveToColumn(4), true);
  assert.equal(game.active.x, 4);
  assert.equal(game.fits(game.active.cells, 4, 16), true);
  assert.equal(game.moveToColumn(9), false);
  assert.equal(game.active.x, 4);
  const ghost = game.ghostY();
  assert.equal(ghost, 16);
  game.hardDrop();
  assert.equal(game.board[16][4].letter, 'あ');
  assert.equal(game.board[17][4].letter, 'い');
  assert.equal(game.board[17][5].letter, 'う');
  assert.equal(game.board[16][5].letter, '壁');
});

test('grounded horizontal I can rotate with a two-row floor kick', () => {
  const game = fresh({ family: 'I', cells: Array.from({ length: 4 }, (_, x) => ({ x, y: 0, letter: String(x) })) });
  floor(game);
  game.tick(400);
  assert.equal(game.rotate(), true);
  assert.equal(bounds(game.active.cells).height, 4);
  assert.equal(game.active.y, 14);
  assert.equal(game.isGrounded(), true);
  assert.equal(game.active.lockAt, 400 + CONFIG.lockDelayMilliseconds);
  game.tick(400 + CONFIG.lockDelayMilliseconds - 1);
  assert.ok(game.active);
  game.tick(400 + CONFIG.lockDelayMilliseconds);
  assert.equal(game.active, null);
});

test('wall kicks can combine horizontal and upward offsets around fixed cells', () => {
  const game = fresh({ family: 'L', cells: [
    { x: 0, y: 0, letter: 'あ' }, { x: 0, y: 1, letter: 'い' }, { x: 1, y: 1, letter: 'う' },
  ] });
  game.active.x = 4;
  game.active.y = 15;
  for (let y = 12; y < 18; y++) {
    for (let x = 1; x <= 8; x++) game.board[y][x] = fixed();
  }
  for (const [x, y] of [[4, 15], [4, 16], [5, 16], [4, 14], [3, 14], [3, 15]]) game.board[y][x] = null;
  game.updateContact();
  assert.equal(game.rotate(), true);
  assert.equal(game.active.x, 3);
  assert.equal(game.active.y, 14);
  assert.equal(game.fits(game.active.cells, 3, 14), true);
});

test('all template orientations rotate legally at both walls and on the floor', () => {
  for (const [length, families] of Object.entries(SHAPES)) {
    for (const shape of families) {
      for (const variant of shape.variants) {
        for (const direction of [-1, 1]) {
          for (const edge of ['left', 'right']) {
            const piece = { family: shape.family, cells: variant.map((c, i) => ({ ...c, letter: String(i) })) };
            const game = fresh(piece);
            floor(game, edge === 'left' ? 0 : 10 - bounds(piece.cells).width);
            assert.equal(game.rotate(direction), true, `${length}/${shape.family}/${edge}/${direction}`);
            assert.equal(game.fits(game.active.cells, game.active.x, game.active.y), true);
            assert.equal(game.active.cells.length, Number(length));
          }
        }
      }
    }
  }
});

test('leaving a ledge gets a fresh landing delay until the reset cap is exhausted', () => {
  const game = fresh();
  game.board[15][4] = fixed();
  game.active.y = 14;
  game.updateContact();
  game.move(-1, 0);
  assert.equal(game.active.lockResets, 1);
  const landing = 3 * CONFIG.fallMilliseconds;
  game.tick(landing);
  assert.equal(game.active.y, 17);
  assert.equal(game.active.lockAt, landing + CONFIG.lockDelayMilliseconds);
  game.tick(landing + CONFIG.lockDelayMilliseconds - 1);
  assert.ok(game.active);
  game.tick(landing + CONFIG.lockDelayMilliseconds);
  assert.equal(game.active, null);

  const capped = fresh();
  capped.board[15][4] = fixed();
  capped.active.y = 14;
  capped.updateContact();
  for (let n = 0; n < 14; n++) capped.rotate();
  capped.move(-1, 0);
  assert.equal(capped.active.lockResets, 15);
  capped.tick(CONFIG.fallMilliseconds + 100);
  assert.ok(capped.active);
  assert.equal(capped.active.y, 15);
  capped.tick(landing);
  assert.equal(capped.active, null);
  assert.equal(capped.board[17][3].letter, '字');
});

test('pause freezes the contact deadline and reserved pieces get their own delay', () => {
  const game = fresh();
  floor(game);
  game.reserved = single();
  game.tick(300);
  game.pause(300);
  game.tick(9000);
  game.resume(10000);
  game.tick(10000 + CONFIG.lockDelayMilliseconds - 300 - 1);
  assert.equal(game.active.y, 17);
  game.tick(10000 + CONFIG.lockDelayMilliseconds - 300);
  assert.equal(game.active.y, 0);
  assert.equal(game.active.lockResets, 0);
  assert.equal(game.active.lockAt, null);
  assert.equal(game.reserved, null);

  const slow = fresh();
  slow.reserved = single();
  const firstLock = 17 * CONFIG.fallMilliseconds + CONFIG.lockDelayMilliseconds;
  slow.tick(firstLock + 700);
  assert.equal(slow.active.y, 0);
  assert.ok(Math.abs(slow.fall - 700) < .000001);
  slow.tick(firstLock + CONFIG.fallMilliseconds);
  assert.equal(slow.active.y, 1);
});

test('a rejected rotation neither moves the piece nor renews its lock deadline', () => {
  const game = fresh({ family: 'L', cells: [
    { x: 0, y: 0, letter: 'あ' }, { x: 0, y: 1, letter: 'い' }, { x: 1, y: 1, letter: 'う' },
  ] });
  game.active.x = 4;
  game.active.y = 15;
  for (let y = 12; y < 18; y++) {
    for (let x = 1; x <= 8; x++) game.board[y][x] = fixed();
  }
  for (const [x, y] of [[4, 15], [4, 16], [5, 16]]) game.board[y][x] = null;
  game.updateContact();
  const before = structuredClone(game.active);
  assert.equal(game.rotate(), false);
  assert.deepEqual(game.active, before);
});

test('wall kick cannot teleport a vertical domino across a wall into a sealed room',()=>{
  const game=fresh({family:'I',cells:[{x:0,y:0,letter:'A'},{x:0,y:1,letter:'B'}]});
  game.active.x=2;game.active.y=14;
  for(let y=0;y<18;y++) for(const x of [1,3,6]) game.board[y][x]=fixed();
  for(let x=3;x<=6;x++){game.board[13][x]=fixed();game.board[17][x]=fixed();}
  const before=JSON.stringify(game.active);
  game.rotate(); // An upward kick may rotate outside, but never enter x=4..5.
  assert.ok(game.active.cells.every(c=>game.active.x+c.x<3));
  assert.ok(game.fits(game.active.cells,game.active.x,game.active.y));
});
test('landing calculation cannot cross a ceiling; lateral sliding can reach the space below it',()=>{
  const game=fresh();for(let x=3;x<=6;x++)game.board[16][x]=fixed();
  game.active.x=4;assert.equal(game.landingY(),15);
  game.active.x=1;game.active.y=17;game.updateContact();
  assert.ok(game.moveToColumn(4));assert.equal(game.landingY(),17);
  assert.equal(game.move(4,0),false);game.hardDrop();assert.equal(game.board[17][4].letter,'字');
});

test('T rotation enters a side-connected slot without overlapping its surrounding fixed cells',async()=>{
  const {loadScenario}=await import('./scenarios.js');const game=new Game();game.start();loadScenario(game,'tslot');
  const fixedBefore=game.board.flat().filter(Boolean).map(c=>c.id);
  assert.equal(game.rotate(),true);assert.equal(game.active.x,4);assert.equal(game.active.y,14);assert.equal(game.isGrounded(),true);
  assert.equal(game.active.lockResets,1);game.hardDrop();
  assert.equal(game.board.flat().filter(Boolean).length,fixedBefore.length+4);
  assert.ok(fixedBefore.every(id=>game.board.flat().some(cell=>cell?.id===id)));
});
