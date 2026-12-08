import {pointerColumn,WheelRotation,VerticalRotation} from './mouse.js?v=4.4.1';
import { Records } from './records.js?v=4.4.1';
import { CONFIG } from './config.js?v=4.4.1';
import { bounds, chooseShape } from './shapes.js?v=4.4.1';
import { Game } from './engine.js?v=4.4.1';
import { inspectWord, wordMatchesMode, supportsGraphemes, WordInput } from './input.js?v=4.4.1';

const $ = selector => document.querySelector(selector);
const canvas = $('#board');
const context = canvas.getContext('2d');
const reserveCanvas = $('#reserved');
const reserveContext = reserveCanvas.getContext('2d');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const game = new Game();
const number = new Intl.NumberFormat('ja-JP');
let storage;
try { storage = window.localStorage; } catch {}
if(document.documentElement.dataset.verification) storage={getItem:()=>null,setItem:()=>{}};
const records = new Records(storage);
let best = records.best('japanese');
const japaneseExamples=['','花','春風','さくら','ひまわり','さくらもち','どうぶつえん','しょうぼうしゃ','じどうはんばいき'];
let prediction = {count:0,words:[]};
let predictionSignature = '';
let displayedScore = 0;
let scoreTween = null;
let motionPreference = false;
try { motionPreference = storage.getItem('kotoblock.reduce-motion') === 'true'; } catch {}
const motionReduced = () => motionPreference || reducedMotion.matches;
let pendingSounds = [];
// Sound is disabled for the minimal interface. No audio context is created.
function sound() {}

$('#best').textContent = number.format(best);

let cellSize = 20;
let boardWidth = 200;
let boardHeight = 360;
let lastQueue;
let lastActive;
let mouseX = null;
let mouseNeedsRebase = true;
let mouseColumnOffset = 0;
let lastReserve;
let reportedPhase = 'ready';
let statusError = '';
let inputInfo = inspectWord('');
let heldControl = null;
let uiSignature = '';
let previewSignature = '';
let wordListSignature = '';

function setStatus(message, error = false) {
  const node = $('#input-status');
  if (node.textContent !== message) node.textContent = message;
  node.classList.toggle('error', error);
}

function refreshInput(info = inputInfo) {
  inputInfo = info;
  const full = Boolean(game.reserved);
  const count = info.letters.length;
  const matching = game.wordLengths.includes(count);
  const previewable = info.valid && (game.mode !== 'japanese' || wordMatchesMode(info,game.mode));
  $('#input-count').textContent = `${count} / ${game.target}文字`;
  for (const item of $('#upcoming').children) item.classList.toggle('matched', Number(item.textContent) === count && previewable);
  const unknown = info.valid && count===game.target && !wordMatchesMode(info,game.mode);
  const dictionaryError=unknown ? '判定辞書にありません。別の言葉を入力してください。' : '';
  setStatus(statusError || dictionaryError || '', Boolean(statusError || dictionaryError));
  const signature = JSON.stringify([info.letters, full]);
  reserveCanvas.setAttribute('aria-label', previewable ? `形状プレビュー ${info.word}` : game.reserved ? '次のブロック' : '形状プレビュー');
  if (signature !== previewSignature) {
    previewSignature = signature;
    drawReserved();
  }
  $('#generate').disabled = game.phase !== 'playing' || wordInput.composing || full || !wordMatchesMode(info, game.mode) || !matching;
}

const wordInput = new WordInput({
  form: $('#word-form'), input: $('#word'),
  isPlaying: () => game.phase === 'playing',
  onSubmit: raw => {
    if (game.phase !== 'playing' || wordInput.isImeActive()) return;
    game.tick(performance.now());
    if (game.phase !== 'playing') return updateUI();
    const result = game.submit(raw);
    if (!result.ok) {
      statusError = result.message;
      refreshInput();
      return;
    }
    wordInput.clear();
    inputInfo = inspectWord('');
    statusError = '';
    updateUI();
    wordInput.focus();
  },
  onChange: info => {
    if (!wordInput.composing) sound('type');
    statusError = '';
    refreshInput(info);
  },
  onControl: control,
  onPause: togglePause,
});

function start(mode = game.mode || 'japanese') {
  if (!supportsGraphemes) return;
  if (game.phase === 'paused' || game.phase === 'playing') { records.finish(game); best=records.best(game.mode); }
  game.start(performance.now(), mode, $('#daily').checked);
  best=records.best(mode);
  predictionSignature=''; prediction={count:0,words:[]}; displayedScore=0; scoreTween=null;
  $('#score').textContent='0';
  $('#score-label').textContent = 'スコア';
  $('#result-score-label').textContent = '今回のスコア';
  $('#recent-words').hidden=mode === 'free';
  pendingSounds = [];
  $('#live-best').textContent = number.format(best);
  // All per-run presentation and held inputs reset together with the engine.
  game.lastClear = null;
  heldControl = null;
  lastQueue = undefined;
  lastActive = undefined;
  mouseX = null;
  mouseNeedsRebase = true;
  mouseColumnOffset = 0;
  wordInput.resetControls();
  gesture = null;
  wordInput.composing = false;
  wordInput.compositionEnded = -Infinity;
  wordInput.imeBlockedUntil = -Infinity;
  lastReserve = undefined;
  uiSignature = '';
  previewSignature = '';
  statusError = '';
  inputInfo = inspectWord('');
  wordInput.clear();
  $('#clear-feedback').classList.remove('show');
  $('#rectangle-feedback').classList.remove('show');
  $('#word-feedback').classList.remove('show');
  for(const el of [$('#word-feedback'),$('#clear-feedback'),$('#rectangle-feedback')]) {el.textContent='';el.dataset.until='0';}
  $('#word').disabled = false;
  $('#word').readOnly = false;
  $('.header').hidden = false;
  $('#current-mode').textContent = ({ japanese:'日本語', free: 'フリー', english: '英単語', hiragana: 'ひらがな' }[mode]) + (game.daily ? '・今日のパズル' : '');
  $('#word').placeholder = mode === 'japanese' ? `例：${japaneseExamples[game.target]}` : mode === 'hiragana' ? '例：さくら、ひまわり' : mode === 'english' ? '例：MINT、BOOK、NOON' : '例：MINT、A12!、カタカナ';
  $('#pause').hidden = false;
  $('#start').hidden = true;
  $('#result').hidden = true;
  $('#game').hidden = false;
  window.scrollTo(0,0);
  $('#pause-panel').hidden = true;
  $('#pause').setAttribute('aria-label', '一時停止');
  $('#pause').textContent = 'Ⅱ';
  document.body.classList.add('playing');
  reportedPhase = 'playing';
  updateUI();
  wordInput.focus();
  requestAnimationFrame(resize);
}

function control(action) {
  if (game.phase !== 'playing' || wordInput.isImeActive()) return;
  mouseNeedsRebase = true;
  game.tick(performance.now());
  if (game.phase !== 'playing') return updateUI();
  if (action === 'left') game.move(-1, 0);
  if (action === 'right') game.move(1, 0);
  if (action === 'rotate') game.rotate();
  if (action === 'rotate-ccw') game.rotate(-1);
  if (action === 'soft') game.softDrop();
  if (action === 'hard') game.hardDrop();
  updateUI();
}

function togglePause() {
  wordInput.resetControls();
  mouseNeedsRebase = true;
  heldControl = null;
  gesture = null;
  if (game.phase === 'playing') {
    game.pause(performance.now());
    if (game.phase === 'ended') return updateUI();
    $('#pause-panel').hidden = false;
    $('#word').disabled = true;
    $('#pause').setAttribute('aria-label', '再開');
    $('#pause').textContent = '▶';
    $('#resume').focus();
  } else if (game.phase === 'paused') {
    game.resume(performance.now());
    $('#pause-panel').hidden = true;
    $('#word').disabled = false;
    $('#pause').setAttribute('aria-label', '一時停止');
    $('#pause').textContent = 'Ⅱ';
    wordInput.focus();
  }
  updateUI();
}

function finish() {
  wordInput.resetControls();
  heldControl = null;
  document.body.classList.remove('playing', 'keyboard');
  $('#game').hidden = true;
  $('#pause').hidden = true;
  $('#result').hidden = false;
  window.scrollTo(0,0);
  const outcome = records.finish(game);
  best = records.best(game.mode);
  $('#best').textContent = number.format(best);
  $('#new-record').hidden = !outcome.record;
  $('#new-record').textContent = '自己ベスト更新';
  $('#end-reason').textContent = game.daily ? '今日のパズル・おつかれさまでした' : 'おつかれさまでした';
  $('#final-score').textContent = number.format(game.score);
  $('#final-lines').textContent = game.lines;
  $('#final-chain').textContent = `${game.bestChain}連鎖`;
  $('#final-rectangle').textContent = game.rectangles.bestArea;
  const difference = game.score-outcome.previous;
  $('#score-difference').textContent = `これまでの自己ベストとの差 ${difference>=0?'+':''}${number.format(difference)}`;
  $('#record-detail').textContent = `一手の最多発見 ${game.maxWordsInMove}語・長方形の完成と成長 ${game.rectangles.count}回`;
  const found=[...new Set(game.discoveries.map(match=>match.word))];
  $('#found-list').hidden=game.mode==='free';
  $('#found-summary').textContent=`今回発見した言葉 ${found.length}種類`;
  $('#found-words').textContent=found.length?found.map(word=>game.mode==='english'?word.toUpperCase():word).join('・'):'次のひらめきは、次の一手に。';
  if (game.daily) $('#record-detail').textContent += `・今日の自己ベスト ${number.format(records.data.dailyBest[`${game.date}/${game.mode}`])}`;
  if (!outcome.saved) $('#record-detail').textContent += '（記録はこの画面でのみ保持）';
  refreshHome();
  $('#again').focus({ preventScroll: true });
}

function updateUI() {
  if (game.phase === 'ended' && reportedPhase !== 'ended') {
    reportedPhase = 'ended';
    finish();
    return;
  }
  if (game.phase === 'ready' || game.phase === 'ended') return;
  const signature = `${game.score}/${game.lines}/${game.phase}`;
  if (signature !== uiSignature) {
    uiSignature = signature;
    if (motionReduced()) { displayedScore=game.score; scoreTween=null; $('#score').textContent=number.format(game.score); }
    else if (displayedScore !== game.score) scoreTween={from:displayedScore,to:game.score,at:performance.now()};
    $('#line-count').textContent = `${game.lines}ライン`;
    $('#pause').disabled = game.phase === 'ended';
    for (const button of document.querySelectorAll('[data-control]')) button.disabled = game.phase !== 'playing';
  }
  if (lastActive !== game.active) {
    lastActive = game.active;
    mouseNeedsRebase = true;
  }
  const queueSignature = game.wordLengths.join(',');
  if (lastQueue !== queueSignature) {
    lastQueue = queueSignature;
    $('#word-label').textContent = `${game.target}文字`;
    if(game.mode==='japanese') $('#word').placeholder=`例：${japaneseExamples[game.target]}`;
    const upcoming = game.wordLengths.map(count => {
      const item = document.createElement('li');
      item.textContent = count;
      item.setAttribute('aria-label', `${count}文字`);
      return item;
    });
    $('#upcoming').replaceChildren(...upcoming);
    statusError = '';
  }
  if (lastReserve !== game.reserved) {
    lastReserve = game.reserved;
    statusError = '';
    reserveCanvas.setAttribute('aria-label', game.reserved ? `予約 ${game.reserved.cells.map(cell => cell.letter).join('')}` : '予約ブロックなし');
    drawReserved();
  }
  const pose=game.active;
  const forecastSignature=JSON.stringify([game.boardVersion,game.phase,pose?.pieceId,pose?.x,pose?.y,pose?.cells]);
  if(predictionSignature !== forecastSignature) {
    predictionSignature=forecastSignature;
    prediction=game.previewPlacement();
    $('#word-projection').textContent=prediction.count ? `${prediction.words.map(match=>game.mode==='english'?match.word.toUpperCase():match.word).join('・')}　+${prediction.points}` : '';
  }
  const discoverySignature=`${game.runId}:${game.discoveries.length}`;
  if(discoverySignature!==wordListSignature){
    wordListSignature=discoverySignature;
    const words=[...new Set([...game.discoveries].reverse().map(match=>game.mode==='english'?match.word.toUpperCase():match.word))];
    $('#recent-found').replaceChildren(...words.map(word=>{
      const item=document.createElement('li');item.textContent=word;return item;
    }));
    $('#found-count').textContent=words.length ? String(words.length) : '';
  }
  refreshInput();
}

function fitCanvas(node, ctx) {
  const rect = node.getBoundingClientRect();
  const ratio = Math.min(devicePixelRatio || 1, 2);
  if (rect.width <= 0 || rect.height <= 0) return null;
  const width = Math.round(rect.width * ratio), height = Math.round(rect.height * ratio);
  if (node.width !== width || node.height !== height) { node.width = width; node.height = height; }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return rect;
}
function resize() {
  if ($('#game').hidden) return;
  const rect = fitCanvas(canvas, context);
  if (!rect) return;
  mouseNeedsRebase = true;
  boardWidth = rect.width;
  boardHeight = rect.height;
  cellSize = Math.min(rect.width / CONFIG.columns, rect.height / CONFIG.rows);
  drawReserved();
  render();
}

function blockInk(color) {
  const rgb = color.match(/[a-f\d]{2}/gi).map(value => parseInt(value, 16) / 255);
  const linear = rgb.map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  const luminance = .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2];
  // Choose the more legible of the two base inks for each muted background.
  const lightContrast = (.888 + .05) / (luminance + .05);
  const darkContrast = (luminance + .05) / (.0185 + .05);
  return lightContrast >= darkContrast ? '#F4F2ED' : '#252525';
}

function tile(ctx, letter, family, x, y, size, alpha = 1, outline = false, color = CONFIG.colors[family]) {
  const gap = .8;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.rect(x + gap, y + gap, size - 2 * gap, size - 2 * gap);
  if (outline) {
    ctx.fill();
    ctx.globalAlpha = .5;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.setLineDash([Math.max(2, size * .1), Math.max(2, size * .08)]);
    ctx.stroke();
  } else {
    ctx.fill();
    ctx.fillStyle = blockInk(color);
    ctx.font = `600 ${Math.max(9, size * .54)}px 'Helvetica Neue', 'Noto Sans JP', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letter, x + size / 2, y + size / 2 + size * .035, size * .83);
  }
  ctx.restore();
}

function drawReserved() {
  const rect = fitCanvas(reserveCanvas, reserveContext);
  if (!rect) return;
  reserveContext.clearRect(0, 0, rect.width, rect.height);
  const preview = inputInfo.valid && inputInfo.letters.length <= 8 && (game.mode !== 'japanese' || wordMatchesMode(inputInfo,game.mode)) ? chooseShape(inputInfo.letters.length, inputInfo.letters) : game.reserved;
  if (!preview) {
    reserveContext.fillStyle = '#77756F';
    reserveContext.font = '14px system-ui, sans-serif';
    reserveContext.textAlign = 'center';
    reserveContext.fillText('—', rect.width / 2, rect.height / 2);
    return;
  }
  const piece = preview;
  const { width, height } = bounds(piece.cells);
  $('#preview-label').textContent = inputInfo.letters.length ? '言葉のかたち' : game.reserved ? '次のブロック' : '言葉のかたち';
  const size = Math.min(32, (rect.width - 12) / width, (rect.height - 12) / height);
  const x = (rect.width - width * size) / 2;
  const y = (rect.height - height * size) / 2;
  for (const cell of piece.cells) tile(reserveContext, cell.letter, piece.family,
    x + cell.x * size, y + cell.y * size, size, 1, false, piece.color);
}

function render() {
  if (!game.board || $('#game').hidden) return;
  context.clearRect(0, 0, boardWidth, boardHeight);
  const ox = (boardWidth - cellSize * CONFIG.columns) / 2;
  const oy = (boardHeight - cellSize * CONFIG.rows) / 2;
  context.strokeStyle = '#DCD9D2';
  context.lineWidth = .6;
  context.beginPath();
  for (let x = 0; x <= CONFIG.columns; x++) {
    context.moveTo(ox + x * cellSize, oy);
    context.lineTo(ox + x * cellSize, oy + cellSize * CONFIG.rows);
  }
  for (let y = 0; y <= CONFIG.rows; y++) {
    context.moveTo(ox, oy + y * cellSize);
    context.lineTo(ox + cellSize * CONFIG.columns, oy + y * cellSize);
  }
  context.stroke();
  const gravity = !motionReduced() && game.gravityFrames.find(frame => game.elapsed >= frame.at && game.elapsed < frame.at + .18);
  if (gravity) {
    const progress = Math.min(1, (game.elapsed - gravity.at) / .18);
    for (const cell of gravity.cells) tile(context, cell.letter, cell.family, ox + cell.x * cellSize,
      oy + (cell.from + (cell.to-cell.from)*progress*progress) * cellSize, cellSize, 1, false, cell.color);
  } else game.board.forEach((row, y) => row.forEach((cell, x) => {
    if (cell) tile(context, cell.letter, cell.family, ox + x * cellSize, oy + y * cellSize, cellSize, 1, false, cell.color);
  }));
  if (!motionReduced()) for (const landing of game.landEffects) {
    context.save(); context.strokeStyle='#252525'; context.lineWidth=1.5;
    context.globalAlpha=Math.max(0,1-(game.elapsed-landing.at)/.16)*.6;
    context.beginPath();context.moveTo(ox+landing.x*cellSize,oy+(landing.y+landing.height)*cellSize-1);
    context.lineTo(ox+(landing.x+landing.width)*cellSize,oy+(landing.y+landing.height)*cellSize-1);context.stroke();context.restore();
  }
  // Fine gold outlines are presentation only; they never alter collision data.
  for (const rectangle of game.rectangleEffects) {
    const age = game.elapsed-rectangle.at;
    if (age < 0) continue;
    context.save(); context.strokeStyle = '#B39A65'; context.lineWidth = 1.5;
    context.globalAlpha = motionReduced() ? .9 : Math.min(1,(.85-age)*3);
    context.strokeRect(ox+rectangle.x*cellSize+1,oy+rectangle.y*cellSize+1,rectangle.width*cellSize-2,rectangle.height*cellSize-2);
    context.restore();
  }
  function wordFrame(word, alpha, dashed=false) {
    context.save(); context.strokeStyle='#B39A65'; context.lineWidth=1.4; context.globalAlpha=alpha;
    if(dashed) context.setLineDash([3,3]);
    if(word.direction.startsWith('diagonal')) {
      for(const cell of word.cells) context.strokeRect(ox+cell.x*cellSize+2,oy+cell.y*cellSize+2,cellSize-4,cellSize-4);
    } else context.strokeRect(ox+word.x*cellSize+2,oy+word.y*cellSize+2,word.width*cellSize-4,word.height*cellSize-4);context.restore();
  }
  for (const word of prediction.words) wordFrame(word,.7,true);
  for (const word of game.wordEffects) {
    const age=game.elapsed-word.at;
    if(age>=0) wordFrame(word,motionReduced()?1:Math.min(1,(.85-age)*3));
  }
  const active = game.active;
  if (active && game.phase !== 'ended') {
    const ghost = game.ghostY();
    for (const cell of active.cells) tile(context, '', active.family,
      ox + (active.x + cell.x) * cellSize, oy + (ghost + cell.y) * cellSize, cellSize, .08, true, active.color);
    const age = game.elapsed - active.born;
    const pop = !motionReduced() && age < .15 ? .88 + .12 * Math.min(1, age / .15) : 1;
    const drop = 0;
    const turnAge = game.elapsed - active.turned;
    const turnAlpha = !motionReduced() && turnAge < .08 ? .72 + .28 * turnAge / .08 : 1;
    for (const cell of active.cells) {
      const x = ox + (active.x + cell.x) * cellSize;
      const y = oy + (active.y + cell.y + drop) * cellSize;
      const inset = cellSize * (1 - pop) / 2;
      tile(context, cell.letter, active.family, x + inset, y + inset, cellSize * pop, turnAlpha, false, active.color);
    }
  }
  if (!motionReduced()) {
    for (const effect of game.effects) {
      const age = (game.elapsed - effect.at - (effect.delay || 0)) / .45;
      if (age < 0 || age > 1) continue;
      for (let shard=0; shard<4; shard++) {
        const sx=shard%2, sy=Math.floor(shard/2);
        context.save();
        const drift=(sx ? 1 : -1)*age*cellSize*.22;
        const px=ox+effect.x*cellSize+drift, py=oy+effect.y*cellSize+age*cellSize*.3;
        context.beginPath(); context.rect(px+sx*cellSize/2,py+sy*cellSize/2,cellSize/2,cellSize/2); context.clip();
        tile(context,effect.letter,effect.family,px,py,cellSize,Math.max(0,1-age),false,effect.color);
        context.restore();
      }
    }
  }
}

function frame(now) {
  if (game.phase === 'playing') {
    wordInput.update(now);
    game.tick(now);
    pendingSounds.push(...game.drainEvents());
    pendingSounds = pendingSounds.filter(event => {
      if (game.elapsed < event.at) return true;
      if(event.type==='word') for(let i=0;i<event.count;i++) sound('word',i+1,i*.065);
      else if(event.type!=='placement') sound(event.type, event.chain);
      if (event.label) {
        const el = $(event.type === 'rectangle' ? '#rectangle-feedback' : event.type === 'word' ? '#word-feedback' : '#clear-feedback');
        el.textContent = event.label;
        el.classList.toggle('perfect',event.type === 'perfect');
        el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
        el.dataset.until = String(game.elapsed+.85);
      }
      return false;
    });
    if (heldControl && now >= heldControl.next) {
      control(heldControl.action);
      if (heldControl) heldControl.next = now + (heldControl.action === 'soft' ? CONFIG.softFallMilliseconds : CONFIG.arrMilliseconds);
    }
    updateUI();
    for (const el of [$('#clear-feedback'),$('#rectangle-feedback'),$('#word-feedback')]) if (Number(el.dataset.until)<game.elapsed) el.classList.remove('show');
  }
  if(scoreTween) {
    const t=Math.min(1,(now-scoreTween.at)/180);
    displayedScore=Math.round(scoreTween.from+(scoreTween.to-scoreTween.from)*(1-(1-t)**2));
    $('#score').textContent=number.format(displayedScore);
    if(t===1) scoreTween=null;
  }
  render();
  requestAnimationFrame(frame);
}

for (const button of document.querySelectorAll('[data-mode]')) {
  button.addEventListener('click', () => start(button.dataset.mode));
}
function refreshHome() {
  $('#home-best').textContent=`${records.best('japanese')}点`;
  const vocabulary=records.forMode('japanese').discoveredWords;
  $('#vocabulary-summary').textContent=`これまでに発見した言葉 ${vocabulary.length}種類`;
  $('#vocabulary-words').textContent=vocabulary.length?vocabulary.join('・'):'最初の発見を、ここから。';
  const today=new Date().toLocaleDateString('en-CA');
  const values=Object.entries(records.data.dailyBest).filter(([key])=>key===`${today}/japanese`);
  const names={japanese:'日本語',english:'英単語',hiragana:'ひらがな',free:'フリー'};
  $('#today-best').textContent=values.length ? values.map(([key,value])=>`今日の${names[key.split('/')[1]]} ${value}点`).join('・') : '今日の記録：まだありません';
}
for (const input of [$('#reduce-motion'),$('#help-reduce-motion')]) input.addEventListener('change',()=>{
  motionPreference=input.checked; updateMotion();
  try { storage.setItem('kotoblock.reduce-motion',String(motionPreference)); } catch {}
});
function updateMotion() {
  document.body.classList.toggle('reduced-motion',motionReduced());
  $('#reduce-motion').checked=motionPreference;
  $('#help-reduce-motion').checked=motionPreference;
}
reducedMotion.addEventListener('change',updateMotion);
$('#help-open').addEventListener('click',()=>$('#help').showModal());
$('#help-close').addEventListener('click',()=>$('#help').close());
function home() {
  if (game.phase==='playing' || game.phase==='paused') records.finish(game);
  best=records.best(game.mode);
  game.phase='ready'; wordInput.resetControls(); heldControl=null; gesture=null;
  $('#game').hidden=true; $('#result').hidden=true; $('.header').hidden=true; $('#start').hidden=false;
  document.body.classList.remove('playing','keyboard');
  refreshHome(); $('#play').focus({preventScroll:true});
}
for (const button of [$('#home'),$('#pause-home')]) button.addEventListener('click',home);
$('.wordmark').addEventListener('click',event=>{event.preventDefault();home();});
refreshHome(); updateMotion();
$('#again').addEventListener('click', () => start());
$('#restart').addEventListener('click', () => start());
$('#pause').addEventListener('click', togglePause);
$('#resume').addEventListener('click', togglePause);
document.addEventListener('keydown', event => {
  if (!event.defaultPrevented && game.phase === 'ended' && event.key === 'Enter' && !wordInput.isImeActive(event) && !event.repeat) { event.preventDefault(); start(); return; }

});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.phase === 'playing') togglePause();
});
window.addEventListener('blur', () => {
  heldControl = null;
  mouseX = null;
  mouseNeedsRebase = true;
});

for (const button of document.querySelectorAll('[data-control]')) {
  button.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    const action = button.dataset.control;
    control(action);
    if (['left', 'right', 'soft'].includes(action) && game.phase === 'playing') {
      heldControl = { action, next: performance.now() + (action === 'soft' ? CONFIG.softFallMilliseconds : CONFIG.dasMilliseconds) };
      button.setPointerCapture(event.pointerId);
    }
  });
  const release = () => { heldControl = null; };
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
  // Keyboard and assistive activation send click without a pointerdown.
  button.addEventListener('click', event => { if (event.detail === 0) control(button.dataset.control); });
}
// Keep input focus when generating with a mouse; touch keyboards manage their own focus.
$('#generate').addEventListener('mousedown', event => event.preventDefault());
for (const event of ['select', 'keyup', 'focus', 'blur']) {
  $('#word').addEventListener(event, () => { if (game.phase !== 'ready') refreshInput(); });
}

const wheelRotation=new WheelRotation();
const verticalRotation=new VerticalRotation();
let gesture=null;
function mouseReady(){return game.phase==='playing' && Boolean(game.active);}
function positionFromMouse(clientX){
  if(!mouseReady()) return;
  const target=pointerColumn(clientX,canvas.getBoundingClientRect(),bounds(game.active.cells).width);
  if(target!==null) game.moveToColumn(target);
}
canvas.addEventListener('pointermove',event=>{
  if(event.pointerType!=='mouse' || !mouseReady()) return;
  const now=performance.now();game.tick(now);
  if(!game.active)return;
  positionFromMouse(event.clientX);
  const rect=canvas.getBoundingClientRect();
  const direction=verticalRotation.accept(event.clientX,event.clientY,now,game.active.pieceId,Math.min(rect.width/10,rect.height/18));
  if(direction)game.rotate(direction);
  updateUI();
});
canvas.addEventListener('pointerleave',()=>verticalRotation.reset());
let rightPressAt=-Infinity;
canvas.addEventListener('pointerdown',event=>{
  if(!mouseReady() || ![0,2].includes(event.button)) return;
  event.preventDefault();
  verticalRotation.reset();
  const now=performance.now();
  game.tick(now);
  const right=event.button===2 || (event.button===0 && event.ctrlKey);
  if(right){rightPressAt=now;game.rotate(1);}
  else {positionFromMouse(event.clientX);game.hardDrop();}
  updateUI();
});
canvas.addEventListener('contextmenu',event=>{
  if(game.phase!=='playing')return;
  event.preventDefault();
  // Some trackpads expose only contextmenu. A normal right press must not rotate twice.
  const now=performance.now();
  if(now-rightPressAt<=500){rightPressAt=-Infinity;return;}
  if(mouseReady()){game.tick(now);game.rotate(1);updateUI();}
});
canvas.addEventListener('wheel',event=>{
  if(!mouseReady())return;
  event.preventDefault();
  verticalRotation.reset();
  const direction=wheelRotation.accept(event.deltaY,performance.now());
  if(direction){game.tick(performance.now());game.rotate(direction);updateUI();}
},{passive:false});
canvas.addEventListener('mousedown',event=>{if(game.phase==='playing')event.preventDefault();});

function viewportChanged() {
  const height = window.visualViewport?.height || window.innerHeight;
  document.documentElement.style.setProperty('--app-height', `${Math.round(height)}px`);
  const keyboard = window.innerHeight - height > 120 || screen.height - height > 300 && document.activeElement === $('#word');
  document.body.classList.toggle('keyboard', game.phase !== 'ready' && keyboard);
  requestAnimationFrame(resize);
}
window.visualViewport?.addEventListener('resize', viewportChanged);
window.addEventListener('resize', viewportChanged);
new ResizeObserver(resize).observe($('.board-frame'));
new ResizeObserver(drawReserved).observe(reserveCanvas);
viewportChanged();
document.fonts.ready.then(resize);
if (!supportsGraphemes) {
  for (const button of document.querySelectorAll('[data-mode]')) button.disabled = true;
  $('#support-error').hidden = false;
  $('#support-error').textContent = 'このブラウザーは文字数の計算に対応していません。最新版の Chrome・Safari・Firefox で開いてください。';
}
requestAnimationFrame(frame);

// The local verification page imports these exact production handlers.
export { game, start, updateUI };
