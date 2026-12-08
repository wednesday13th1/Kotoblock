// Rectangle detection is independent of rendering and never mutates board occupancy.
export function findRectangles(board) {
  const rows = board.length, columns = board[0].length, candidates = [];
  for (let top = 0; top < rows-1; top++) {
    const solid = Array(columns).fill(true);
    for (let bottom = top; bottom < rows; bottom++) {
      for (let x = 0; x < columns; x++) solid[x] &&= Boolean(board[bottom][x]);
      if (bottom === top) continue;
      for (let left = 0; left < columns; left++) {
        if (!solid[left]) continue;
        let right = left;
        while (right+1 < columns && solid[right+1]) right++;
        const width = right-left+1, height = bottom-top+1;
        if (width >= 2 && height >= 2 && width*height >= 6) {
          const cells = board.slice(top,bottom+1).flatMap(row=>row.slice(left,right+1));
          if (new Set(cells.map(cell=>cell.pieceId)).size >= 2) {
            candidates.push({ x:left, y:top, width, height, area:width*height, cells });
          }
        }
        left = right;
      }
    }
  }
  // Largest first, top-left breaks ties. A cell participates in one award per lock.
  candidates.sort((a,b)=>b.area-a.area || a.y-b.y || a.x-b.x || b.width-a.width);
  const occupied = new Set(), result = [];
  for (const rectangle of candidates) {
    if (rectangle.cells.some(cell=>occupied.has(cell.id))) continue;
    rectangle.cells.forEach(cell=>occupied.add(cell.id));
    result.push(rectangle);
  }
  return result;
}

export class RectangleTracker {
  constructor() {
    this.seen = new Set();
    this.knownCells = new Set();
    this.bestArea = 0;
    this.count = 0;
  }
  evaluate(board) {
    const completions = [];
    for (const rectangle of findRectangles(board)) {
      this.bestArea = Math.max(this.bestArea, rectangle.area);
      const signature = rectangle.cells.map(cell=>cell.id).sort((a,b)=>a-b).join(',');
      if (this.seen.has(signature)) continue;
      this.seen.add(signature);
      const updated = rectangle.cells.some(cell=>this.knownCells.has(cell.id));
      rectangle.cells.forEach(cell=>this.knownCells.add(cell.id));
      this.count++;
      const name=rectangle.width === rectangle.height ? '正方形' : '長方形';
      completions.push({ ...rectangle, cells: undefined, updated,
        label: updated ? `${name}が成長 ${rectangle.width}×${rectangle.height}` : `${name}完成 ${rectangle.width}×${rectangle.height}` });
    }
    return completions;
  }
}
