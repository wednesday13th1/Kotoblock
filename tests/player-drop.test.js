import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../engine.js';
import {chooseShape} from '../shapes.js';
import {CONFIG} from '../config.js';
import {pointerColumn,WheelRotation} from '../mouse.js';
const fresh=()=>{const g=new Game(()=>.01);g.start(0);return g;};
test('click drop fixes immediately at the ghost and awards placement once',()=>{
 const g=fresh();g.spawn(chooseShape(1,['花']));const y=g.ghostY();g.hardDrop();
 assert.equal(g.active,null);assert.equal(g.board[y][4].letter,'花');assert.equal(g.score,1);
 g.hardDrop();assert.equal(g.score,1);assert.equal(g.events.filter(e=>e.type==='placement').length,1);
});
test('natural descent and swept mouse movement reach underneath a roof with 1000ms to adjust',()=>{
 const g=fresh();for(let x=3;x<=6;x++)g.board[16][x]={id:100+x,pieceId:-1,letter:'屋',family:'I'};
 g.spawn(chooseShape(1,['花']));g.active.x=8;g.active.y=16;g.tick(1200);
 assert.equal(g.active.y,17);assert.equal(g.active.lockAt,2200);g.tick(2199);
 assert.equal(g.moveToColumn(4),true);assert.equal(g.active.x,4);assert.equal(g.active.lockAt,3199);
 assert.equal(g.ghostY(),17);g.hardDrop();assert.equal(g.board[17][4].letter,'花');assert.equal(g.board[16][4].letter,'屋');
});
test('pointer columns use the current CSS rectangle at multiple zoom sizes and center a wide piece',()=>{
 for(const scale of [.5,1,1.75,2]){
  const rect={left:40,width:300*scale,height:540*scale};
  assert.equal(pointerColumn(40+150*scale,rect,4),3);
  assert.equal(pointerColumn(-1000,rect,4),0);assert.equal(pointerColumn(9999,rect,4),6);
 }
 assert.equal(pointerColumn(20,{left:0,width:0,height:0},1),null);
});
test('wheel bursts rotate once with up clockwise and down counterclockwise',()=>{
 const wheel=new WheelRotation();assert.equal(wheel.accept(-1,0),1);
 for(let t=5;t<150;t+=5)assert.equal(wheel.accept(-1,t),0);
 assert.equal(wheel.accept(20,310),-1);assert.equal(wheel.accept(20,320),0);
 assert.equal(wheel.accept(0,600),0);assert.equal(wheel.accept(-10,600),1);
});
test('contact reset limit remains fifteen at the new delay and pause freezes time',()=>{
 const g=fresh();g.spawn(chooseShape(1,['花']));g.active.y=17;g.updateContact();
 for(let i=0;i<20;i++)g.move(i%2?-1:1,0);
 assert.equal(g.active.lockResets,15);assert.equal(CONFIG.lockDelayMilliseconds,1000);
 g.pause(0);g.tick(5000);assert.ok(g.active);g.resume(5000);g.tick(5999);assert.ok(g.active);g.tick(6000);assert.equal(g.active,null);
});

test('continuous wheel events cannot starve rotation forever and remain rate limited',()=>{
 const wheel=new WheelRotation();const accepted=[];
 for(let now=0;now<=500;now+=10)if(wheel.accept(-1,now))accepted.push(now);
 assert.deepEqual(accepted,[0,180,360]);
 assert.equal(wheel.accept(1,550),-1);
});

test('vertical mouse gestures rotate up clockwise and down counterclockwise without a button',async()=>{
 const {VerticalRotation}=await import('../mouse.js');const gesture=new VerticalRotation();
 assert.equal(gesture.accept(100,200,0,1),0);
 assert.equal(gesture.accept(100,170,10,1),1);
 assert.equal(gesture.accept(100,200,200,1),-1);
 gesture.reset();assert.equal(gesture.accept(100,100,400,1),0);
 assert.equal(gesture.accept(100,125,410,1),-1);
});
test('sideways jitter, rapid events, new pieces and reentry do not cause accidental rotations',async()=>{
 const {VerticalRotation}=await import('../mouse.js');const gesture=new VerticalRotation();
 gesture.accept(100,200,0,1);
 assert.equal(gesture.accept(200,210,10,1),0);
 assert.equal(gesture.accept(200,220,20,1),0);
 assert.equal(gesture.accept(200,180,200,1),1);
 assert.equal(gesture.accept(200,150,220,1),0);
 assert.equal(gesture.accept(200,100,500,2),0);
 gesture.reset();assert.equal(gesture.accept(200,500,700,2),0);
});
