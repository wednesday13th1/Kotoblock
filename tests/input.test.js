import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WordInput, inspectWord, wordMatchesMode } from '../input.js';
import { availableLengths, DICTIONARIES } from '../dictionary.js';
class Target {
  constructor(){this.listeners=new Map();this.value='';this.selectionStart=0;this.selectionEnd=0;}
  addEventListener(name,handler){this.listeners.set(name,handler);}
  emit(name,extra={}) {const event={key:'',target:this,preventDefault(){this.prevented=true;},...extra};this.listeners.get(name)?.(event);return event;}
  closest(){return null;} focus(){} setSelectionRange(){}
}
test('IME composition blocks game keys, submissions and held movement',()=>{
  const originalDocument=globalThis.document,originalWindow=globalThis.window;
  const document=new Target(),window=new Target(),input=new Target(),form=new Target();
  globalThis.document=document;globalThis.window=window;
  const controls=[],submissions=[];
  try {
    const wordInput=new WordInput({form,input,isPlaying:()=>true,onControl:a=>controls.push(a),onSubmit:w=>submissions.push(w),onChange:()=>{},onPause:()=>controls.push('pause')});
    document.emit('keydown',{key:'ArrowLeft'});assert.deepEqual(controls,[]);
    input.emit('compositionstart');assert.equal(wordInput.held.size,0);
    for(const key of ['Enter',' ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Escape']) document.emit('keydown',{key,target:input});
    form.emit('submit');wordInput.update(1e6);
    assert.deepEqual(controls,[]);assert.deepEqual(submissions,[]);
    input.emit('compositionend');document.emit('keydown',{key:'Enter',target:input});
    assert.equal(submissions.length,0);
    wordInput.compositionEnded=-Infinity;wordInput.imeBlockedUntil=-Infinity;input.value='さくら';document.emit('keydown',{key:'Enter',target:input});
    assert.deepEqual(submissions,['さくら']);
    document.emit('keydown',{key:' ',code:'Space',target:input});assert.deepEqual(controls,[]);
    document.emit('keydown',{key:'ArrowUp',isComposing:true});assert.deepEqual(controls,[]);
    document.emit('keydown',{key:'ArrowRight',keyCode:229});assert.deepEqual(controls,[]);
  } finally {globalThis.document=originalDocument;globalThis.window=originalWindow;}
});
test('free accepts numbers, punctuation and katakana while dictionary modes validate words',()=>{
  for(const word of ['A12!','カタカナ','1234','+-*/','ＡＢ１２']) assert.ok(wordMatchesMode(inspectWord(word),'free'),word);
  for(const word of ['日本語','ひらがな','a 1','👩‍💻','a\u200bb','123456789']) assert.equal(wordMatchesMode(inspectWord(word),'free'),false,word);
  assert.ok(wordMatchesMode(inspectWord('BOOK'),'english'));assert.ok(!wordMatchesMode(inspectWord('zzzz'),'english'));
  assert.ok(wordMatchesMode(inspectWord('おちゃ'),'hiragana'));assert.equal(inspectWord('きゃっ').letters.length,3);
  assert.ok(!wordMatchesMode(inspectWord('カタカナ'),'hiragana'));
});
test('offered dictionary lengths all have sufficient usable words',()=>{
  for(const mode of ['english','hiragana']) for(const n of availableLengths(mode)) {
    const words=[...DICTIONARIES[mode]].filter(word=>inspectWord(word).letters.length===n && wordMatchesMode(inspectWord(word),mode));
    assert.ok(words.length>=6,`${mode}/${n}`);
  }
});

test('arrows, space and escape retain native behavior and never control a piece',()=>{
  const oldDocument=globalThis.document,oldWindow=globalThis.window;
  const document=new Target(),window=new Target(),input=new Target(),form=new Target();globalThis.document=document;globalThis.window=window;
  const controls=[];
  try {
    const w=new WordInput({form,input,isPlaying:()=>true,onControl:a=>controls.push(a),onSubmit:()=>{},onChange:()=>{},onPause:()=>controls.push('pause')});
    for(const key of ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' ','Escape']){
      const event=document.emit('keydown',{key,target:input});assert.equal(event.prevented,undefined);
    }
    w.update(100000);assert.deepEqual(controls,[]);assert.equal(w.held.size,0);
  }finally{globalThis.document=oldDocument;globalThis.window=oldWindow;}
});

test('IME keyCode 229 without compositionstart cannot leak into implicit form submit',()=>{
  const oldDocument=globalThis.document,oldWindow=globalThis.window;
  const document=new Target(),window=new Target(),input=new Target(),form=new Target();globalThis.document=document;globalThis.window=window;
  const submissions=[],controls=[];
  try {
    const w=new WordInput({form,input,isPlaying:()=>true,onControl:a=>controls.push(a),onSubmit:a=>submissions.push(a),onChange:()=>{},onPause:()=>controls.push('pause')});
    input.value='さくら';document.emit('keydown',{key:'Enter',keyCode:229,target:input});form.emit('submit');
    assert.equal(submissions.length,0);assert.equal(w.isImeActive(),true);
    for(const key of ['Enter',' ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Escape']) {
      const event=document.emit('keydown',{key,target:input});assert.equal(event.prevented,true);
    }
    document.emit('keydown',{key:'Unidentified',code:'Space',target:input});
    assert.deepEqual(controls,[]);
    w.imeBlockedUntil=-Infinity;document.emit('keydown',{key:'Enter',target:input});assert.deepEqual(submissions,['さくら']);
  } finally {globalThis.document=oldDocument;globalThis.window=oldWindow;}
});
test('malformed and oversized raw input is rejected without throwing',()=>{
  for(const raw of [null,undefined,42,{},'a'.repeat(100000)]) assert.equal(inspectWord(raw).valid,false);
  assert.equal(inspectWord('さくら').valid,true);
});
