// CSS-pixel coordinates use current rendered dimensions, independent of DPR/zoom.
export function pointerColumn(clientX, rect, pieceWidth, columns=10, rows=18) {
  const size=Math.min(rect.width/columns,rect.height/rows);
  if(!Number.isFinite(clientX)||size<=0) return null;
  const left=rect.left+(rect.width-size*columns)/2;
  return Math.max(0,Math.min(columns-pieceWidth,Math.round((clientX-left)/size-pieceWidth/2)));
}
export class WheelRotation {
  constructor(){this.last=-Infinity;}
  accept(deltaY,now){
    if(!Number.isFinite(deltaY)||deltaY===0) return 0;
    const fresh=now-this.last>=180;
    if(fresh)this.last=now;
    return fresh ? (deltaY<0?1:-1) : 0;
  }
  reset(){this.last=-Infinity;}
}

// A deliberate vertical gesture rotates once. Jitter while moving sideways is ignored.
export class VerticalRotation {
  constructor(){this.reset();}
  reset(){this.x=null;this.y=null;this.last=-Infinity;this.pieceId=null;}
  accept(x,y,now,pieceId,cellSize=30){
    if(!Number.isFinite(x)||!Number.isFinite(y))return 0;
    if(this.pieceId!==pieceId || this.y===null){this.x=x;this.y=y;this.pieceId=pieceId;return 0;}
    const dx=x-this.x,dy=y-this.y,threshold=Math.max(24,Math.min(48,cellSize*.8));
    if(Math.abs(dx)>Math.max(threshold,Math.abs(dy)*1.5)){this.x=x;this.y=y;return 0;}
    if(Math.abs(dy)<threshold)return 0;
    this.x=x;this.y=y;
    if(now-this.last<180)return 0;
    this.last=now;
    return dy<0?1:-1;
  }
}
