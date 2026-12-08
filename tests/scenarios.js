import { chooseShape } from '../shapes.js';
const piece = text => ({family:'I',color:'#414C60',cells:[...text].map((letter,x)=>({x,y:0,letter}))});
function screenshotBoard(g,put) {
  const pieces=[
    ['じどうはんばいき',2,9,false],['さくらもち',5,9,false],
    ['しょうぼうしゃ',1,13,false],['どうぶつえん',0,14,false],['きあ',1,15,true],
  ];
  pieces.forEach(([word,x,y,vertical],i)=>{
    let cells=chooseShape([...word].length,[...word]).cells;
    if(vertical) cells=cells.map(c=>({...c,x:0,y:c.x}));
    for(const cell of cells)put(x+cell.x,y+cell.y,cell.letter,-i-1);
  });
}
export const scenarios = {
  strict:{label:'辞書入力の検証・4文字',mode:'japanese',setup(g){g.wordLengths=[4];}},
  mochi:{label:'画像のもち・縦の得点',mode:'japanese',setup(g,put){
    [...'いちご'].forEach((letter,x)=>put(x,17,letter,-1));
    g.spawn(chooseShape(5,[...'さくらもち']));g.active.x=0;
  }},
  diagonal:{label:'斜め・予告と確定',mode:'japanese',setup(g,put){
    put(1,15,'さ',-1);put(2,16,'く',-2);g.spawn(piece('ら'));g.active.x=3;
  }},
  descent:{label:'屋根の脇から降下して横入れ',mode:'japanese',setup(g,put){
    for(let x=3;x<=6;x++)put(x,16,'屋',-1);
    g.spawn(piece('花'));g.active.x=8;g.active.y=14;
  }},
  screenshotSlide:{label:'画像の盤面・落下後に屋根下へ',mode:'japanese',setup(g,put){
    screenshotBoard(g,put);g.wordTracker.discover(g.board);g.spawn(chooseShape(2,[...'うみ']));g.active.x=8;g.wordLengths=[2];
  }},
  screenshotWords:{label:'画像の盤面・うきときし',mode:'japanese',setup(g,put){
    screenshotBoard(g,put);g.spawn(chooseShape(2,[...'うみ']));g.active.x=8;g.wordLengths=[2];
  }},
  words:{label:'縦3語・予告',mode:'english',setup(g,put){
    [...'ARE'].forEach((l,x)=>put(x,16,l,-1));[...'TEN'].forEach((l,x)=>put(x,17,l,-2));
    g.spawn(piece('CAT'));g.active.x=0;
  }},
  dedup:{label:'得点済みのセルを再加点しない',mode:'english',setup(g,put){
    ['CAT','ARE','TEN'].forEach((word,row)=>[...word].forEach((l,x)=>put(x,15+row,l,-row-1)));
    g.discoveries=g.wordTracker.discover(g.board);g.score=g.discoveries.length;
    g.spawn(piece('ICE'));g.active.x=7;
  }},
  longest:{label:'STARを優先してTARを除外',mode:'english',setup(g,put){
    [...'STA'].forEach((l,x)=>put(x,17,l,-1));g.spawn(piece('RIM'));g.active.x=3;
  }},
  japanese:{label:'ひらがなの新しい単語',mode:'hiragana',setup(g,put){
    put(3,17,'も',-1);put(4,17,'ち',-1);g.spawn(piece('さくら'));g.active.x=0;
  }},
  slide:{label:'屋根の下へ横移動',mode:'free',setup(g,put){
    for(let x=3;x<=6;x++)put(x,16,'屋',-1);g.spawn(piece('A'));g.active.x=1;g.active.y=17;g.updateContact();
  }},
  lslot:{label:'L型の空洞充填',mode:'free',setup(g,put){
    for(const [x,y] of [[4,15],[5,15],[5,16]])put(x,y,'壁',-1);
    g.spawn({family:'L',cells:[{x:0,y:0,letter:'A'},{x:0,y:1,letter:'B'},{x:1,y:1,letter:'C'}]});g.active.x=2;g.active.y=16;g.updateContact();
  }},
  tslot:{label:'T型の回転差し込み',mode:'free',setup(g,put){
    for(let y=12;y<18;y++)for(let x=1;x<=8;x++)put(x,y,'壁',-1);
    for(const [x,y]of [[2,15],[3,15],[4,15],[3,16],[5,14],[5,15],[5,16]])g.board[y][x]=null;
    g.spawn(chooseShape(4,[...'NOON']));g.active.x=2;g.active.y=15;g.phase='playing';g.updateContact();
  }},
  blocked:{label:'高速マウス・壁衝突',mode:'free',setup(g,put){
    put(4,8,'壁',-1);g.spawn(piece('A'));g.active.x=1;g.active.y=8;
  }},
  sealed:{label:'閉じた空洞への侵入防止',mode:'free',setup(g,put){
    for(let y=0;y<18;y++)for(const x of [1,3,6])put(x,y,'壁',-1);
    for(let x=3;x<=6;x++){put(x,13,'壁',-1);put(x,17,'壁',-1);}
    g.spawn({family:'I',cells:[{x:0,y:0,letter:'A'},{x:0,y:1,letter:'B'}]});g.active.x=2;g.active.y=14;g.phase='playing';g.updateContact();
  }},
  gravity:{label:'重力で新しい単語',mode:'english',setup(g,put){
    for(let x=0;x<9;x++)put(x,17,'%',-1);
    put(0,12,'C',-2);put(1,14,'A',-3);put(2,10,'T',-4);
    g.spawn(piece('!'));g.active.x=9;
  }},
  chain:{label:'2連鎖・単語・全消し',mode:'english',setup(g,put){
    for(let x=0;x<9;x++)put(x,17,'%',-1);
    for(let x=0;x<10;x++)put(x,x%2?12:14,'CAT%%%%%%%'[x],-x-2);
    g.spawn(piece('!'));g.active.x=9;g.active.y=17;g.updateContact();
  }},
  rectangle:{label:'長方形を完成',mode:'free',setup(g,put){
    for(let y=16;y<18;y++)for(let x=0;x<2;x++)put(x,y,'ABCD'[(y-16)*2+x],-1);
    g.spawn(piece('TEA'));g.active.x=0;
  }},
  growth:{label:'長方形を拡張',mode:'free',setup(g,put){
    for(let y=15;y<18;y++)for(let x=0;x<2;x++)put(x,y,'A',y===15?-2:-1);
    g.rectangles.evaluate(g.board);g.spawn(piece('MINT'));g.active.x=0;
  }},
  eight:{label:'8セルの移動と回転',mode:'free',setup(g){g.spawn(chooseShape(8,[...'ABACDEFG']));}},
  osquare:{label:'O型の移動と回転',mode:'free',setup(g){g.spawn(chooseShape(4,[...'BOOK']));}},
  xcross:{label:'X型の移動と回転',mode:'free',setup(g){g.spawn(chooseShape(5,[...'RADAR']));}},
  six:{label:'6セルの移動と回転',mode:'free',setup(g){g.spawn(chooseShape(6,[...'COFFEE']));}},
  empty:{label:'先行入力・IME',mode:'english',setup(){}},
};
export function loadScenario(game,name) {
  let id=10000;
  const s=scenarios[name];
  s.setup(game,(x,y,letter,pieceId)=>{game.board[y][x]={id:id++,pieceId,letter,family:'I',color:'#85836A'};});
  game.boardVersion++;
  game.lastTime=performance.now();
}
