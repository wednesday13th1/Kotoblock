import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findRectangles, RectangleTracker } from '../rectangles.js';
import { Game } from '../engine.js';
let id=1000;
const empty=()=>Array.from({length:18},()=>Array(10).fill(null));
function fill(board,x,y,width,height,pieceId) {
  for(let yy=y;yy<y+height;yy++) for(let xx=x;xx<x+width;xx++) board[yy][xx]={id:id++,pieceId:pieceId??(yy%2),letter:'A',family:'O'};
}

test('single-piece rectangles, narrow strips, holes and undersized shapes earn nothing',()=>{
  for(const [w,h,piece] of [[2,3,1],[4,2,1],[1,8,undefined],[2,2,undefined]]) {
    const board=empty();fill(board,0,18-h,w,h,piece);
    assert.equal(new RectangleTracker().evaluate(board).length,0);
  }
  const board=empty();fill(board,0,15,3,3);board[16][1]=null;
  assert.equal(findRectangles(board).length,0);
});

test('largest overlapping rectangle wins; separate rectangles both count',()=>{
  const board=empty();fill(board,0,14,4,4);fill(board,6,15,3,3);
  const tracker=new RectangleTracker(), before=structuredClone(board);
  const awards=tracker.evaluate(board);
  assert.deepEqual(awards.map(a=>a.area),[16,9]);
  assert.equal(tracker.count,2);
  assert.ok(awards.every(a=>a.points===undefined));
  assert.deepEqual(board,before);assert.equal(tracker.bestArea,16);
});

test('growth is recorded separately without awarding score',()=>{
  const board=empty();fill(board,0,15,2,3);
  const tracker=new RectangleTracker();
  assert.equal(tracker.evaluate(board)[0].area,6);
  for(let i=0;i<20;i++) assert.deepEqual(tracker.evaluate(board),[]);
  fill(board,0,14,2,1,3);
  const growth=tracker.evaluate(board)[0];
  assert.equal(growth.area,8);assert.equal(growth.updated,true);
  assert.equal(tracker.evaluate(board).length,0);
  fill(board,2,14,2,4,4);
  assert.equal(tracker.evaluate(board)[0].area,16);
  assert.equal(tracker.count,3);
  assert.equal(tracker.bestArea,16);
});

test('translation, gravity and rearranging the same cells cannot farm points',()=>{
  const board=empty();fill(board,0,10,2,4);
  const tracker=new RectangleTracker();assert.equal(tracker.evaluate(board)[0].area,8);
  const cells=board.flat().filter(Boolean), moved=empty();
  cells.forEach((cell,i)=>moved[14+Math.floor(i/2)][7+i%2]=cell);
  assert.deepEqual(tracker.evaluate(moved),[]);
  const square=empty();cells.forEach((cell,i)=>square[16+Math.floor(i/4)][i%4]=cell);
  assert.deepEqual(tracker.evaluate(square),[]);
  square[16][0]=null;square[17][0]=null;
  assert.equal(tracker.evaluate(square)[0].area,6);
});

test('merging two rectangles records a larger area without points',()=>{
  const board=empty();fill(board,0,14,2,4);fill(board,4,14,2,4);
  const tracker=new RectangleTracker();assert.equal(tracker.evaluate(board).length,2);
  fill(board,2,14,2,4,5);
  assert.equal(tracker.evaluate(board)[0].area,24);
  assert.equal(tracker.count,3);
});

test('lock assigns unique cell and piece IDs; rectangle detection precedes clearing',()=>{
  const game=new Game(()=>.1);game.start(0,'free');
  function place(x){game.spawn({family:'O',cells:[{x:0,y:0,letter:'A'},{x:1,y:0,letter:'B'},{x:0,y:1,letter:'C'},{x:1,y:1,letter:'D'}]});game.active.x=x;game.hardDrop();}
  place(0);assert.equal(game.score,1);
  place(2);assert.equal(game.score,7);assert.equal(game.board.flat().filter(Boolean).length,8);
  place(4);place(6);place(8);
  assert.equal(game.lines,2);assert.equal(game.perfectClears,1);assert.equal(game.rectangles.bestArea,20);
  assert.equal(game.score,35);
  assert.equal(game.events.filter(e=>e.type==='rectangle').at(-1).at,game.events.find(e=>e.type==='clear').at);
  const all=game.effects;
  assert.equal(new Set(all.map(c=>c.id)).size,20);
  assert.equal(new Set(all.map(c=>c.pieceId)).size,5);
});

test('normal lock preserves unsupported cells and reset clears bonus history',()=>{
  const game=new Game();game.start();
  game.board[10][0]={id:999,pieceId:999,letter:'X',family:'I'};
  game.spawn({family:'I',cells:[{x:0,y:0,letter:'a'}]});game.active.x=9;game.hardDrop();
  assert.equal(game.board[10][0].id,999);assert.equal(game.board[17][0],null);
  game.rectangles.bestArea=20;game.start();assert.equal(game.rectangles.bestArea,0);assert.equal(game.rectangles.seen.size,0);
});
