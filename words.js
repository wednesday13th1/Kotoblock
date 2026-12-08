import { DICTIONARIES } from './dictionary.js?v=4.4.1';
const key = text => text.normalize('NFKC').toLowerCase();
const tries = new Map();
function dictionaryTrie(mode) {
  if (tries.has(mode)) return tries.get(mode);
  const root = new Map();
  for (const word of DICTIONARIES[mode] || []) {
    const letters = [...key(word)];
    if (letters.length < (mode === 'japanese' ? 2 : 3)) continue;
    let node = root;
    for (const letter of letters) {
      if (!node.has(letter)) node.set(letter, new Map());
      node = node.get(letter);
    }
    node.word = key(word);
  }
  tries.set(mode, root);
  return root;
}

// The same scan is used by committed placement and ghost simulation. Contained
// words are suppressed BEFORE the seen filter, so STAR cannot later farm TAR.
export function findNewWords(board, mode, seen = new Set()) {
  if (mode === 'free') return [];
  const root = mode === 'japanese' ? null : dictionaryTrie(mode), matches = [];
  const minimumLength = mode === 'japanese' ? 2 : 3;
  const rows = board.length, columns = board[0].length;
  // Only horizontal left-to-right and vertical top-to-bottom. Japanese uses a Set
  // to avoid building hundreds of thousands of Map nodes on the main thread.
  for (const [direction, dx, dy] of [['horizontal',1,0],['vertical',0,1]]) {
    for (let sy=0;sy<rows;sy++) for(let sx=0;sx<columns;sx++) {
      if(sx-dx>=0 && sx-dx<columns && sy-dy>=0 && sy-dy<rows) continue;
      const lane=`${sx},${sy}`;
      const positions=[];
      for(let x=sx,y=sy;x>=0&&x<columns&&y<rows;x+=dx,y+=dy) positions.push({x,y});
      for(let start=0;start<=positions.length-minimumLength;start++) {
        let node=root, candidate='';
        const cells=[],ids=[],pieces=new Set();
        for(let end=start;end<positions.length;end++) {
          const {x,y}=positions[end],cell=board[y][x];
          if(!cell) break;
          candidate+=key(cell.letter);
          if(root && !(node=node.get(key(cell.letter)))) break;
          cells.push({x,y});ids.push(cell.id);pieces.add(cell.pieceId);
          if((root ? node.word : DICTIONARIES.japanese.has(candidate)) && [...candidate].length>=minimumLength && pieces.size>=2) {
            const xs=cells.map(c=>c.x),ys=cells.map(c=>c.y);
            matches.push({word:root ? node.word : candidate,direction,lane,start,end,
              x:Math.min(...xs),y:Math.min(...ys),width:Math.max(...xs)-Math.min(...xs)+1,height:Math.max(...ys)-Math.min(...ys)+1,
              cells:[...cells],signature:[...ids].sort((a,b)=>a-b).join(',')});
          }
        }
      }
    }
  }
  return matches.filter(match => !matches.some(other =>
    other.direction === match.direction && other.lane === match.lane &&
    other.start <= match.start && other.end >= match.end && other.end-other.start > match.end-match.start
  )).filter(match => !seen.has(match.signature));
}

export class WordTracker {
  constructor(mode, seen = new Set()) { this.mode = mode; this.seen = new Set(seen); }
  discover(board) {
    const matches = findNewWords(board, this.mode, this.seen);
    for (const match of matches) this.seen.add(match.signature);
    return matches;
  }
  fork() { return new WordTracker(this.mode, this.seen); }
}
