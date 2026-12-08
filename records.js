import { DICTIONARIES } from './dictionary.js?v=4.4.1';
const KEY = 'kotoblock.records.v4';
const numeric = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
const modes = ['japanese','free','english','hiragana'];
function readStored(storage, key) {
  const value = storage.getItem(key);
  if (value && value.length > 1024*1024) throw new Error('Record payload too large');
  return JSON.parse(value || 'null');
}
const blank = () => ({best:0,bestMove:0,bestChain:0,bestRectangle:0,rectangleCount:0,maxSimultaneous:0,totalLines:0,perfectClears:0,discoveredWords:[]});
export class Records {
  constructor(storage) {
    this.storage=storage;this.saved=true;this.finished=new WeakMap();
    this.data={modes:Object.fromEntries(modes.map(mode=>[mode,blank()])),dailyBest:{},legacy:null};
    try {
      const raw=readStored(storage,KEY)||{};
      for(const mode of modes) {
        const source=raw.modes?.[mode] || {}, target=this.data.modes[mode];
        for(const field of Object.keys(target).filter(k=>k!=='discoveredWords')) target[field]=numeric(source[field]);
        if(Array.isArray(source.discoveredWords)) target.discoveredWords=[...new Set(source.discoveredWords.filter(word=>typeof word==='string' && DICTIONARIES[mode]?.has(word)))];
      }
      if(raw.dailyBest && typeof raw.dailyBest==='object') for(const [key,value] of Object.entries(raw.dailyBest)) {
        if(/^\d{4}-\d{2}-\d{2}\/(japanese|free|english|hiragana)$/.test(key)) this.data.dailyBest[key]=numeric(value);
      }
      // Preserve old point records without comparing them with new word counts.
      this.data.legacy=raw.legacy || readStored(storage,'kotoblock.records.v3') || readStored(storage,'kotoblock.records.v2');
      this.data.dailyBest=Object.fromEntries(Object.entries(this.data.dailyBest).sort(([a],[b])=>b.localeCompare(a)).slice(0,180));
    } catch {this.saved=false;}
  }
  forMode(mode='japanese') {return this.data.modes[mode];}
  best(mode='japanese') {return this.forMode(mode).best;}
  finish(game) {
    const d=this.forMode(game.mode),previous=d.best;
    if(this.finished.get(game)===game.runId) return {previous,record:false,saved:this.saved};
    this.finished.set(game,game.runId);
    d.best=Math.max(d.best,game.score);d.bestMove=Math.max(d.bestMove,game.maxWordsInMove);
    d.bestChain=Math.max(d.bestChain,game.bestChain);d.bestRectangle=Math.max(d.bestRectangle,game.rectangles.bestArea);
    d.rectangleCount+=game.rectangles.count;d.maxSimultaneous=Math.max(d.maxSimultaneous,game.maxSimultaneous);
    d.totalLines+=game.lines;d.perfectClears+=game.perfectClears;
    d.discoveredWords=[...new Set([...d.discoveredWords,...game.discoveries.map(match=>match.word)])];
    if(game.daily) {
      const key=`${game.date}/${game.mode}`;this.data.dailyBest[key]=Math.max(this.data.dailyBest[key]||0,game.score);
      this.data.dailyBest=Object.fromEntries(Object.entries(this.data.dailyBest).sort(([a],[b])=>b.localeCompare(a)).slice(0,180));
    }
    try {this.storage.setItem(KEY,JSON.stringify(this.data));this.saved=true;} catch {this.saved=false;}
    return {previous,record:game.score>previous,saved:this.saved};
  }
}
