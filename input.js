import { DICTIONARIES } from './dictionary.js?v=4.4.1';
import { CONFIG } from './config.js?v=4.4.1';

export const supportsGraphemes = typeof Intl.Segmenter === 'function';
const segmenter = supportsGraphemes ? new Intl.Segmenter('ja', { granularity: 'grapheme' }) : null;
const allowed = /^[\p{L}\p{N}\p{P}\p{S}ー][\p{M}]*$/u;
const prohibited = /[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Cf}\p{Cc}\s]/u;

export function inspectWord(raw) {
  if (typeof raw !== 'string' || raw.length > 128) return {word:'',letters:[],key:'',valid:false};
  const word = raw.normalize('NFKC').trim();
  const letters = segmenter ? [...segmenter.segment(word)].map(segment => segment.segment) : [];
  return { word, letters, key: word.toLocaleLowerCase('en-US'),
    valid: supportsGraphemes && letters.length > 0 && letters.length <= 8 && letters.every(letter => allowed.test(letter) && !prohibited.test(letter)) };
}

export function wordMatchesMode(info, mode = 'japanese') {
  if (!info.valid) return false;
  if (mode === 'japanese') return info.letters.every(letter => /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々〆]\p{M}*$/u.test(letter)) && DICTIONARIES.japanese.has(info.word);
  if (mode === 'english') return DICTIONARIES.english.has(info.key);
  if (mode === 'hiragana') return DICTIONARIES.hiragana.has(info.word);
  return mode === 'free' && info.letters.every(letter => !/[\p{Script=Hiragana}\p{Script=Han}]/u.test(letter));
}

export class WordInput {
  constructor({ form, input, onSubmit, onChange, isPlaying, onControl, onPause }) {
    this.input = input;
    this.composing = false;
    this.compositionEnded = -Infinity;
    this.imeBlockedUntil = -Infinity;
    this.held = new Map();
    this.onControl = onControl;
    this.isPlaying = isPlaying;
    input.addEventListener('compositionstart', () => {
      this.composing = true;
      this.resetControls();
    });
    input.addEventListener('compositionend', () => {
      this.composing = false;
      this.compositionEnded = performance.now();
      onChange(inspectWord(input.value));
    });
    input.addEventListener('input', () => onChange(inspectWord(input.value)));
    input.addEventListener('blur', () => {
      this.composing = false;
      this.resetControls();
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!isPlaying() || this.isImeActive(event)) return;
      onSubmit(input.value);
    });
    document.addEventListener('keydown', event => {
      if (!isPlaying()) return;
      if (this.composing || event.isComposing || event.keyCode === 229) {
        this.imeBlockedUntil = performance.now() + 90;
        this.resetControls();
        return;
      }
      if (this.isImeActive(event) && (event.code === 'Space' || ['Enter',' ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Escape'].includes(event.key))) { event.preventDefault(); return; }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // Game movement is mouse-only. Preserve native caret, space and IME behavior.
      if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' ','Escape'].includes(event.key) || event.code === 'Space') return;
      if (event.key === 'Enter' && (event.target === input || !event.target.closest('button, a'))) {
        event.preventDefault();
        if (!event.repeat && performance.now() - this.compositionEnded >= 90) onSubmit(input.value);
        return;
      }
      if (event.target !== input && (event.key === 'Backspace' || event.key.length === 1)) {
        event.preventDefault();
        this.focus();
        let start = input.selectionStart;
        const end = input.selectionEnd;
        if (event.key === 'Backspace' && start === end) {
          const previous = [...segmenter.segment(input.value.slice(0, start))].at(-1);
          start = previous?.index ?? start;
        }
        input.setRangeText(event.key === 'Backspace' ? '' : event.key, start, end, 'end');
        onChange(inspectWord(input.value));
      }
    });
    document.addEventListener('keyup', event => {
      const wasHorizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
      this.held.delete(event.key);
      if (wasHorizontal) {
        const other = this.held.get(event.key === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft');
        if (other) other.next = performance.now() + CONFIG.arrMilliseconds;
      }
    });
    window.addEventListener('blur', () => this.resetControls());
    window.addEventListener('focus', () => { if (isPlaying()) this.focus(); });
    document.addEventListener('visibilitychange', () => this.resetControls());
    document.addEventListener('pointerup', event => {
      if (isPlaying() && !this.composing && !event.target.closest('button, a, input') && !window.getSelection()?.toString()) this.focus();
    });
  }

  isImeActive(event = {}) {
    return this.composing || event.isComposing || event.keyCode === 229 ||
      performance.now() < this.imeBlockedUntil || performance.now() - this.compositionEnded < 90;
  }

  get isMoving() {
    return this.held.has('ArrowLeft') || this.held.has('ArrowRight');
  }

  resetControls() {
    this.held.clear();
  }

  update(now) {
    if (!this.isPlaying() || this.composing) return;
    const horizontal = [...this.held.values()].filter(key => key.action !== 'soft').at(-1);
    for (const key of [horizontal, this.held.get('ArrowDown')]) {
      if (!key || now < key.next) continue;
      const interval = key.action === 'soft' ? CONFIG.softFallMilliseconds : CONFIG.arrMilliseconds;
      // Catch up within a bounded number of cells after a delayed frame.
      const count = Math.min(CONFIG.rows, Math.floor((now - key.next) / interval) + 1);
      for (let i = 0; i < count; i++) this.onControl(key.action);
      if (count > 0) key.next += count * interval;
    }
  }

  placeCaret(letterIndex) {
    let offset = this.input.value.length;
    for (const part of segmenter.segment(this.input.value)) {
      const prefix = this.input.value.slice(0, part.index + part.segment.length);
      if (inspectWord(prefix).letters.length > letterIndex) {
        offset = part.index;
        break;
      }
    }
    this.input.setSelectionRange(offset, offset);
  }

  focus() { this.input.focus({ preventScroll: true }); }
  clear() { this.input.value = ''; }
}
