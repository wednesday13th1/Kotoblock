import { WordTracker } from './words.js?v=4.4.1';
import { resolveBoard } from './resolution.js?v=4.4.1';
import { RectangleTracker } from './rectangles.js?v=4.4.1';
import { availableLengths } from './dictionary.js?v=4.4.1';
import { CONFIG } from './config.js?v=4.4.1';
import { bounds, chooseShape, rotate } from './shapes.js?v=4.4.1';
import { inspectWord, wordMatchesMode } from './input.js?v=4.4.1';

export class Game {
  constructor(random = Math.random) {
    this.random = random;
    this.phase = 'ready';
  }

  start(now = 0, mode = 'japanese', daily = false, date = new Date().toLocaleDateString('en-CA')) {
    this.runId = (this.runId || 0) + 1;
    this.mode = mode;
    this.daily = daily;
    this.date = date;
    if (!this.baseRandom) this.baseRandom = this.random;
    let seed = [...`${date}/${mode}`].reduce((n,c) => Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
    this.random = daily ? () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; } : this.baseRandom;
    this.nextPieceId = 1;
    this.nextCellId = 1;
    this.rectangles = new RectangleTracker();
    this.wordTracker = new WordTracker(mode);
    this.discoveries = [];
    this.wordEffects = [];
    this.maxWordsInMove = 0;
    this.boardVersion = 0;
    this.rectangleEffects = [];
    this.landEffects = [];
    this.maxSimultaneous = 0;
    this.board = Array.from({ length: CONFIG.rows }, () => Array(CONFIG.columns).fill(null));
    this.phase = 'playing';
    this.active = null;
    this.reserved = null;
    this.wordLengths = [];
    this.wordLengths.push(this.nextLength());
    this.bestChain = 0;
    this.perfectClears = 0;
    this.resolving = false;
    this.events = [];
    this.gravityFrames = [];
    if (daily) {
      for (let x = 0; x < CONFIG.columns; x++) {
        const height = x % 5 === 4 ? 0 : Math.floor(this.random() * 4);
        const alphabet = ['hiragana','japanese'].includes(mode) ? 'あいうえおかきくけこさしすせそたちつてと' : mode === 'english' ? 'AEIRSTNOC' : '・';
        for (let y = CONFIG.rows - height; y < CONFIG.rows; y++) this.board[y][x] = { id: this.nextCellId++, pieceId: -x-1, letter: alphabet[Math.floor(this.random()*alphabet.length)], family: 'I', color: '#85836A' };
      }
    }
    this.wordTracker.discover(this.board); // Initial daily words are not player discoveries.
    this.rectangles.evaluate(this.board);
    this.rectangles.count = 0;
    this.score = 0;
    this.lines = 0;
    this.combo = 0;
    this.words = [];
    this.elapsed = 0;
    this.lastTime = now;
    this.fall = 0;
    this.effects = [];
    this.lastClear = null;
    this.reason = '';
  }

  nextLength(exclude = this.wordLengths) {
    const choices = availableLengths(this.mode).filter(n => !exclude.includes(n));
    const weights = choices.map(n => CONFIG.lengthWeights[n - 1]);
    let pick = this.random() * weights.reduce((a,b) => a+b, 0);
    return choices.find((n,i) => (pick -= weights[i]) < 0) ?? choices.at(-1);
  }

  drainEvents() { return this.events.splice(0); }

  get target() {
    return this.wordLengths[0];
  }

  get level() {
    return Math.floor(this.lines / CONFIG.linesPerLevel) + 1;
  }

  get fallMilliseconds() {
    return Math.max(CONFIG.minimumFallMilliseconds,
      Math.round(CONFIG.fallMilliseconds * CONFIG.speedMultiplier ** (this.level - 1)));
  }

  end(reason) {
    this.phase = 'ended';
    this.reason = reason;
  }

  tick(now) {
    if (this.phase !== 'playing') return;
    const delta = Math.max(0, now - this.lastTime);
    this.lastTime = Math.max(now, this.lastTime);
    let pending = delta;
    // Advance to each gravity or lock event in chronological order.
    // A slow frame must still account for contact time and any reserved piece.
    while (this.phase === 'playing') {
      this.updateContact();
      const grounded = this.isGrounded();
      const fallWait = this.active && !grounded ? Math.max(0, this.fallMilliseconds - this.fall) : Infinity;
      const lockWait = grounded ? Math.max(0, this.active.lockAt - this.elapsed * 1000) : Infinity;
      const step = Math.min(pending, fallWait, lockWait);
      this.elapsed += step / 1000;
      if (this.active && !grounded) this.fall += step;
      pending = Math.max(0, pending - step);
      // Sub-microsecond tolerance avoids missing an event at a floating-point boundary.
      if (lockWait - step < .000001) {
        this.lock();
      } else if (fallWait - step < .000001) {
        this.fall = 0;
        this.move(0, 1);
      } else {
        break;
      }
    }
    this.landEffects = this.landEffects.filter(effect => this.elapsed < effect.at + .16);
    this.gravityFrames = this.gravityFrames.filter(frame => this.elapsed < frame.at + .18);
    this.wordEffects = this.wordEffects.filter(effect => this.elapsed < effect.at + .85);
    this.rectangleEffects = this.rectangleEffects.filter(effect => this.elapsed < effect.at + .85);
    this.effects = this.effects.filter(effect => this.elapsed - effect.at < .45 + (effect.delay || 0));
  }

  pause(now) {
    this.tick(now);
    if (this.phase === 'playing') this.phase = 'paused';
  }

  resume(now) {
    if (this.phase !== 'paused') return;
    this.lastTime = now;
    this.phase = 'playing';
  }

  fits(cells, x, y) {
    return cells.every(cell => {
      const bx = x + cell.x;
      const by = y + cell.y;
      return bx >= 0 && bx < CONFIG.columns && by < CONFIG.rows &&
        (by < 0 || !this.board[by][bx]);
    });
  }

  isGrounded() {
    return Boolean(this.active && !this.fits(this.active.cells, this.active.x, this.active.y + 1));
  }

  updateContact(reset = false, wasGrounded = false) {
    const piece = this.active;
    if (!piece) return;
    const grounded = this.isGrounded();
    if (reset && piece.hasTouchedGround && (wasGrounded || grounded) && piece.lockResets < CONFIG.maxLockResets) {
      piece.lockResets++;
      piece.lockAt = this.elapsed * 1000 + CONFIG.lockDelayMilliseconds;
    }
    if (grounded) {
      piece.hasTouchedGround = true;
      if (piece.lockAt === null) piece.lockAt = this.elapsed * 1000 + CONFIG.lockDelayMilliseconds;
      this.fall = 0;
    } else if (piece.lockResets < CONFIG.maxLockResets) {
      // A legal move off a ledge permits a fresh landing delay while resets remain.
      piece.lockAt = null;
    }
    // Once the reset cap is reached, retain the last deadline even in mid-air.
    // An expired piece locks upon its next contact, never while unsupported.
  }

  spawn(shape) {
    this.active = { ...shape, pieceId: this.nextPieceId++, x: Math.floor((CONFIG.columns - bounds(shape.cells).width) / 2),
      y: 0, born: this.elapsed, turned: -1,
      lockAt: null, lockResets: 0, hasTouchedGround: false };
    this.fall = 0;
    if (!this.fits(this.active.cells, this.active.x, this.active.y)) this.end('ブロックが天井に到達');
    else this.updateContact();
  }

  submit(raw) {
    if (this.phase !== 'playing') return { ok: false, message: 'プレイ中に入力してください。' };
    if (this.reserved) return { ok: false, message: '予約は1個まで。いまのブロックを置こう。' };
    const word = inspectWord(raw);
    if (!word.valid) return { ok: false, message: '1〜8文字で入力してください。空白や絵文字は使えません。' };
    if (!wordMatchesMode(word, this.mode)) return { ok: false, message: this.mode === 'japanese' ? '判定辞書に登録された日本語を入力してください。未登録の言葉は生成できません。' : this.mode === 'english' ? 'ローカル辞書にある英単語を入力してください。' : this.mode === 'hiragana' ? '辞書にある日本語をひらがなで入力してください。' : 'フリーでは、ひらがな・漢字は使えません。' };
    if (!this.wordLengths.includes(word.letters.length)) return { ok: false, message: `${this.wordLengths.join('・')}文字の言葉を入力してください。` };
    const shape = chooseShape(word.letters.length, word.letters);
    shape.color = CONFIG.colors[shape.family];
    this.words.push({ word: word.word, length: word.letters.length, family: shape.family, color: shape.color });
    const slot = this.wordLengths.indexOf(word.letters.length);
    this.wordLengths[slot] = this.nextLength();
    if (this.active) this.reserved = shape;
    else this.spawn(shape);
    return { ok: true, shape };
  }

  move(dx, dy) {
    if (this.phase !== 'playing' || !this.active || !Number.isInteger(dx) || !Number.isInteger(dy) || Math.abs(dx)+Math.abs(dy) !== 1) return false;
    const { cells, x, y } = this.active;
    const wasGrounded = this.isGrounded();
    if (!this.fits(cells, x + dx, y + dy)) return false;
    this.active.x += dx;
    this.active.y += dy;
    this.updateContact(dx !== 0, wasGrounded);
    return true;
  }

  moveToColumn(column) {
    if (this.phase !== 'playing' || !this.active || !Number.isInteger(column)) return false;
    const width = bounds(this.active.cells).width;
    const target = Math.max(0, Math.min(CONFIG.columns - width, column));
    const direction = Math.sign(target - this.active.x);
    let moved = false;
    // Sweep through every column, stopping at the first collision.
    while (this.active.x !== target && this.move(direction, 0)) {
      moved = true;
      if (this.isGrounded() && this.active.lockAt <= this.elapsed * 1000) break;
    }
    return moved;
  }

  rotate(direction = 1) {
    if (this.phase !== 'playing' || !this.active) return false;
    const piece = this.active;
    const wasGrounded = this.isGrounded();
    const rotated = rotate(piece.cells, direction);
    const oldSize = bounds(piece.cells);
    const newSize = bounds(rotated);
    // Keep the approximate center stable for 1–4-cell-wide custom shapes.
    const x = piece.x + Math.trunc((oldSize.width - newSize.width) / 2);
    const y = piece.y + Math.trunc((oldSize.height - newSize.height) / 2);
    const kicks = [
      [0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0],
      [0, -1], [-1, -1], [1, -1], [-2, -1], [2, -1],
      [0, -2], [-1, -2], [1, -2], [-2, -2], [2, -2],
    ];
    // Kicks may adjust a rotation, but must never cross a sealed wall into a
    // disconnected pocket. Flood only actual empty cells, never column heights.
    const region = { left:Math.max(0,Math.min(piece.x,x)-2), right:Math.min(CONFIG.columns,Math.max(piece.x+oldSize.width,x+newSize.width)+2),
      top:Math.max(-4,Math.min(piece.y,y)-2), bottom:Math.min(CONFIG.rows,Math.max(piece.y+oldSize.height,y+newSize.height)+2) };
    const reachable = new Set();
    const queue = piece.cells.map(cell=>({x:piece.x+cell.x,y:piece.y+cell.y}));
    for(let i=0;i<queue.length;i++) {
      const p=queue[i], key=`${p.x},${p.y}`;
      if(reachable.has(key) || p.x<region.left || p.x>=region.right || p.y<region.top || p.y>=region.bottom || (p.y>=0 && this.board[p.y][p.x])) continue;
      reachable.add(key);
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) queue.push({x:p.x+dx,y:p.y+dy});
    }
    for (const [dx, dy] of kicks) {
      if (!this.fits(rotated, x + dx, y + dy) || !rotated.every(cell=>reachable.has(`${x+dx+cell.x},${y+dy+cell.y}`))) continue;
      piece.cells = rotated;
      piece.x = x + dx;
      piece.y = y + dy;
      piece.turned = this.elapsed;
      this.updateContact(true, wasGrounded);
      return true;
    }
    return false;
  }

  softDrop() {
    if (this.phase !== 'playing' || !this.active) return;
    this.move(0, 1);
    this.updateContact();
    this.fall = 0;
  }

  hardDrop() {
    if (this.phase !== 'playing' || !this.active) return;
    this.active.y = this.landingY(this.active);
    this.lock();
  }

  landingY(piece = this.active) {
    if (!piece) return 0;
    let y = piece.y;
    while (this.fits(piece.cells, piece.x, y + 1)) y++;
    return y;
  }

  ghostY() { return this.landingY(); }

  placementBoard(y, board = this.board.map(row=>[...row])) {
    this.active.cells.forEach((cell,i)=>{
      board[y+cell.y][this.active.x+cell.x] = { id:this.nextCellId+i, pieceId:this.active.pieceId,
        letter:cell.letter, family:this.active.family, color:this.active.color };
    });
    return board;
  }

  previewPlacement() {
    if (!this.active || this.mode === 'free' || this.phase !== 'playing') return { count:0, words:[] };
    const y=this.landingY();
    if(this.active.cells.some(cell=>y+cell.y<0)) return {count:0,words:[]};
    const result=resolveBoard(this.placementBoard(y),this.mode,this.wordTracker.fork(),null);
    return {count:result.discoveries.length,points:result.discoveries.length*10,words:result.discoveries};
  }

  lock() {
    if (this.phase !== 'playing' || this.resolving) return;
    const piece = this.active;
    if (!piece) return;
    if (!this.fits(piece.cells, piece.x, piece.y) || piece.cells.some(cell => piece.y + cell.y < 0)) {
      this.end('ブロックが天井に到達');
      return;
    }
    this.gravityFrames = []; // A subsequent placement supersedes old visual snapshots.
    if (!piece.dropSoundPlayed) this.landEffects.push({ x:piece.x, y:piece.y, ...bounds(piece.cells), at:this.elapsed });
    this.placementBoard(piece.y, this.board);
    this.nextCellId += piece.cells.length;
    this.active = null;
    this.resolving = true;
    if (!piece.dropSoundPlayed) this.events.push({type:'land',at:this.elapsed});
    const result=resolveBoard(this.board,this.mode,this.wordTracker,this.rectangles,this.elapsed);
    this.boardVersion++;
    this.score+=1+result.score;
    this.events.push({type:'placement',label:'配置 +1',at:this.elapsed});
    this.lines+=result.lines;
    this.combo=result.chain;
    this.bestChain=Math.max(this.bestChain,result.chain);
    this.maxSimultaneous=Math.max(this.maxSimultaneous,result.maxSimultaneous);
    this.maxWordsInMove=Math.max(this.maxWordsInMove,result.discoveries.length);
    this.perfectClears+=Number(result.perfectClear);
    this.discoveries.push(...result.discoveries);
    this.wordEffects.push(...result.wordEffects);
    this.rectangleEffects.push(...result.rectangleEffects);
    this.effects.push(...result.effects);
    this.gravityFrames.push(...result.gravityFrames);
    this.events.push(...result.events);
    if(result.lastClear) this.lastClear=result.lastClear;
    this.resolving = false;
    if (this.reserved) {
      const next = this.reserved;
      this.reserved = null;
      this.spawn(next);
    }
  }
}
