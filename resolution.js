import { CONFIG } from './config.js?v=4.4.1';

// Synchronous board transaction; visual timing never controls collisions or IDs.
// Preview passes a copied board and a forked word ledger through this SAME code.
export function resolveBoard(board, mode, wordTracker, rectangles, at = 0) {
  const result = { score: 0, lines: 0, chain: 0, maxSimultaneous: 0, perfectClear: false,
    discoveries: [], wordEffects: [], rectangleEffects: [], effects: [], gravityFrames: [], events: [], lastClear: null };
  function inspect(delay) {
    const words = wordTracker.discover(board);
    result.score += words.length * 10;
    for (const match of words) {
      const discovery = { ...match, at: at + delay };
      result.discoveries.push(discovery);
      result.wordEffects.push(discovery);
    }
    if (words.length) result.events.push({ type:'word', words:words.map(w=>w.word), count:words.length,
      label:`${words.map(w=>mode === 'english' ? w.word.toUpperCase() : w.word).join('・')} +${words.length * 10}`, at:at+delay });
    if (rectangles) for (const rectangle of rectangles.evaluate(board)) {
      result.score += 5;
      result.rectangleEffects.push({ ...rectangle, at:at+delay });
      result.events.push({ type:'rectangle',label:`${rectangle.label} +5`,at:at+delay });
    }
  }
  inspect(0);
  while (true) {
    const full = board.map((row,y)=>row.every(Boolean)?y:-1).filter(y=>y>=0);
    if (!full.length) break;
    result.chain++;
    const delay = (result.chain-1)*.18;
    for (const y of full) {
      board[y].forEach((cell,x)=>result.effects.push({...cell,x,y,at,delay}));
      board[y].fill(null);
    }
    const falling = [];
    for (let x=0;x<CONFIG.columns;x++) {
      const cells=board.flatMap((row,y)=>row[x]?[{cell:row[x],from:y}]:[]);
      for(let y=CONFIG.rows-1;y>=0;y--) {
        const entry=cells.pop();board[y][x]=entry?.cell || null;
        if(entry) falling.push({...entry.cell,x,from:entry.from,to:y});
      }
    }
    result.gravityFrames.push({at:at+delay,cells:falling});
    const count=full.length;
    // All modes use additive line points; chain depth only changes feedback.
    const points=count*5;
    result.score+=points;result.lines+=count;
    result.maxSimultaneous=Math.max(result.maxSimultaneous,count);
    const label=result.chain>1?`${result.chain}連鎖`:count===1?'1ライン消去':`${count}ライン同時消去`;
    result.lastClear={count,points,combo:result.chain,at:at+delay,label:`${label} +${points}`};
    result.events.push({type:'clear',chain:result.chain,label:`${label} +${points}`,at:at+delay});
    inspect(result.chain*.18);
  }
  if(result.chain && board.every(row=>row.every(cell=>!cell))) {
    result.perfectClear=true;
    result.lastClear.label='全消し';
    result.events.push({type:'perfect',label:'全消し',at:at+result.chain*.18});
  }
  return result;
}
