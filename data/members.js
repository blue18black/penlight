/* メンバー22人。全員、このゲームのための架空のアイドルです。並び順=ペンライトの発光順(1〜22)。ゲームには、この中から毎回10人が出ます。
   名前・メンカラ・髪型などは、ここを書きかえるだけで変わります。同じ色のメンバーは作らないでください。
   見た目を変えたら、 node tools/make-photos.mjs --photos で写真を作り直し、下の photoVersion を1つ増やしてください。

   1人ぶん:[ID, 名前, メンカラの名前, 色, 髪型, 髪の色, 目, 口]
   髪型 long ロング / wave ウェーブ / semi セミロング / hime 姫カット / half ハーフアップ / bob ボブ / shortbob ショートボブ / perm ふんわりパーマ
        high ポニーテール / pony 低めのポニーテール / twin ツインテール / twinlow おさげ / odango ツインおだんご / topbun おだんご / bun まとめ髪
   髪の色 black / dark / brown / chest / beige / ash
   目 big / tall / dot / smile / sleepy   口 open / smile / grin / cat / o */
window.IDOLS = (() => {
  const HAIR = { black:'#23202a', dark:'#3a2a26', brown:'#5d3d2c', chest:'#7c4d30', beige:'#a87d55', ash:'#93796a' };
  return { photoVersion:1, members:[
    ['hiyori', '春野ひより', 'レッド', '#e70033', 'high', 'dark', 'big', 'open'],
    ['ema', '花宮えま', 'ホットピンク', '#da1884', 'wave', 'beige', 'big', 'grin'],
    ['mayu', '冬木まゆ', 'ピンク', '#f57eb6', 'twin', 'brown', 'big', 'cat'],
    ['hinata', '七瀬ひなた', 'ピーチ', '#f99fc9', 'twinlow', 'dark', 'big', 'smile'],
    ['yume', '桜庭ゆめ', 'ライトピンク', '#f2d4d7', 'perm', 'chest', 'big', 'open'],
    ['nagisa', '白波なぎさ', 'オレンジ', '#fc4c02', 'semi', 'brown', 'smile', 'open'],
    ['rara', '音羽らら', 'マスタード', '#ffcd00', 'odango', 'beige', 'big', 'o'],
    ['saki', '小鳥遊さき', 'ミルクティー', '#d3bba8', 'half', 'dark', 'big', 'grin'],
    ['tsumugi', '星乃つむぎ', 'デイジー', '#fdda24', 'topbun', 'chest', 'big', 'smile'],
    ['miku', '胡桃沢みく', 'イエロー', '#f7ea48', 'odango', 'dark', 'tall', 'grin'],
    ['rin', '夏目りん', 'グリーン', '#007749', 'shortbob', 'dark', 'dot', 'grin'],
    ['akari', '東雲あかり', 'ブライトグリーン', '#00b140', 'long', 'chest', 'smile', 'smile'],
    ['yuzuki', '御子柴ゆづき', 'ライトグリーン', '#d0df00', 'bob', 'beige', 'big', 'open'],
    ['chisato', '柚木ちさと', 'ミントグリーン', '#00c7b1', 'wave', 'dark', 'big', 'smile'],
    ['kotone', '月島ことね', 'ロイヤルブルー', '#0033a0', 'hime', 'black', 'tall', 'smile'],
    ['noa', '天音のあ', 'ブルー', '#005eb8', 'pony', 'black', 'tall', 'open'],
    ['runa', '水城るな', 'シーブルー', '#59cbe8', 'long', 'black', 'big', 'smile'],
    ['sora', '三日月そら', 'ライトブルー', '#b9d9eb', 'shortbob', 'ash', 'dot', 'smile'],
    ['anna', '結城あんな', 'パープル', '#582c83', 'wave', 'ash', 'sleepy', 'smile'],
    ['mio', '朝比奈みお', 'ラベンダー', '#a05eb5', 'semi', 'black', 'smile', 'smile'],
    ['nene', '九重ねね', 'ライトパープル', '#c1a7e2', 'twin', 'black', 'sleepy', 'cat'],
    ['koharu', '秋月こはる', 'ホワイト', '#ffffff', 'bob', 'black', 'big', 'o']
  ].map(([id, name, color, code, style, hair, eye, mouth]) => ({ id, name, color, code, style, hair:HAIR[hair], eye, mouth })) };
})();
