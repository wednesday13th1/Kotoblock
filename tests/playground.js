import { game,start,updateUI } from '../game.js?v=4.4.1';
import {scenarios,loadScenario} from './scenarios.js?v=4.4.1';
const panel=document.createElement('aside');
panel.id='verification';panel.style.cssText='border-bottom:1px solid #A5A39E;padding:8px;font:11px monospace;background:#F4F2ED;position:relative;z-index:5';
const title=document.createElement('strong');title.textContent='ローカル動作検証・本番と同じ描画／入力／エンジン';panel.append(title);
const buttons=document.createElement('div');panel.append(buttons);
for(const [name,scenario] of Object.entries(scenarios)) {
  const button=document.createElement('button');button.textContent=scenario.label;button.dataset.scenario=name;
  button.style.cssText='font:11px sans-serif;padding:4px;min-height:26px;margin:2px';
  button.addEventListener('click',()=>{
    document.querySelector('#daily').checked=false;start(scenario.mode);loadScenario(game,name);updateUI();
    document.querySelector('#word').focus();
  });buttons.append(button);
}
const compose=document.createElement('button');compose.textContent='合成イベント開始';compose.id='compose-start';
const end=document.createElement('button');end.textContent='合成イベント終了';end.id='compose-end';
for(const [button,type] of [[compose,'compositionstart'],[end,'compositionend']]){
  button.style.cssText='font-size:11px;min-height:26px;padding:4px';
  button.addEventListener('click',()=>{document.querySelector('#word').dispatchEvent(new CompositionEvent(type,{bubbles:true}));document.querySelector('#word').focus();});panel.append(button);
}
for(const [label,dy] of [['マウス上移動を再現',-40],['マウス下移動を再現',40]]) {
  const button=document.createElement('button');button.textContent=label;
  button.addEventListener('click',()=>{
    const canvas=document.querySelector('#board'),r=canvas.getBoundingClientRect();
    canvas.dispatchEvent(new PointerEvent('pointerleave',{pointerType:'mouse'}));
    for(const y of [r.top+r.height/2,r.top+r.height/2+dy])canvas.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',clientX:r.left+r.width/2,clientY:y,bubbles:true}));
  });panel.append(button);
}
const output=document.createElement('output');output.id='inspection';output.style.cssText='display:block;white-space:pre-wrap';panel.append(output);
document.body.prepend(panel);
function inspect(){
  if(game.board)output.textContent=JSON.stringify({phase:game.phase,active:game.active?{x:game.active.x,y:game.active.y,cells:game.active.cells.length,shape:game.active.cells.map(c=>[c.x,c.y,c.letter]),dropArmed:Boolean(game.active.dropArmed),grounded:game.isGrounded(),resets:game.active.lockResets}:null,ghost:game.ghostY(),score:game.score,lines:game.lines,chain:game.bestChain,rectangles:game.rectangles.count,area:game.rectangles.bestArea,found:game.discoveries.map(w=>w.word),cells:game.board.flat().filter(Boolean).length,bottomRows:game.board.slice(-4).map(row=>row.map(cell=>cell?.letter||'・').join('')),input:document.querySelector('#word').value});
  requestAnimationFrame(inspect);
}inspect();
