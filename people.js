/* =====================================================================
   PolyPeople  ―  重複なしで呼び出せる3Dの人たち（Three.js用・素材ファイル不要）

   const people = PolyPeople(THREE, { seed: 1 });
   const p = people.spawn();                  // まだ出ていない人を1人
   const s = people.spawn({ type:'suit' });   // タイプを指定
   const o = people.spawn({ group:'otaku' }); // グループを指定（配列も可）
   const c = people.spawn({ trolley:true });  // キャリーケースを引いた人
   scene.add(p.object);
   p.object.position.set(x, 0, z);            // 足元が原点、+Z向き、1単位=1m
   p.object.rotation.y = 向き;
   p.speed = 1.2;                             // 0なら立ち、>0なら歩きモーション（m/s）
   p.cheer = 1;                               // ペンライト・うちわを振る（0〜1）
   people.update(dt, camera);                 // 毎フレーム1回。距離で細かさも自動切替
   people.remove(p);                          // 退場（同じ人は二度と出ない）
   people.reset(seed);                        // 全員リセット。seedが同じなら同じ人たち
   ===================================================================== */
(function (root) {
'use strict';
/* 形を組み立てる部分。裏側のスレッド(Web Worker)にもこの関数ごと渡す */
function CORE() {
const TAU = Math.PI * 2, PI = Math.PI;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const gs = (x, s) => Math.exp(-(x * x) / (s * s));
const spow = (c, e) => Math.sign(c) * Math.pow(Math.abs(c), e);
/* スマホは手に対して斜めに持つ（前から見てスマホがまっすぐ立つ角度）。スマホの中心から [右, 上] の位置を、手首から [横, 下] に直す */
const PB = .01, PH = .48, onPh = (a, b) => [a * Math.cos(PH) - b * Math.sin(PH), -.0993 - a * Math.sin(PH) - b * Math.cos(PH)];
function rng(seed) {
  let a = seed >>> 0;
  const f = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.r = (a, b) => a + (b - a) * f();
  f.p = arr => arr[Math.floor(f() * arr.length)];
  f.is = p => f() < p;
  return f;
}

/* ---------- 色 ---------- */
const C = {
  white:[0xf6f5f1,'白'], ivory:[0xeee4cf,'アイボリー'], beige:[0xd3bd9a,'ベージュ'], camel:[0xb98549,'キャメル'], brown:[0x6b4a34,'ブラウン'],
  black:[0x22232a,'黒'], charcoal:[0x43464f,'チャコール'], gray:[0x8d929b,'グレー'], lgray:[0xc3c7cc,'ライトグレー'],
  navy:[0x26335a,'ネイビー'], blue:[0x2f66c8,'青'], sax:[0x8fb8df,'サックス'], sky:[0x6cc3ee,'水色'], teal:[0x1f8a8c,'ティール'],
  red:[0xd3303c,'赤'], wine:[0x7b2740,'ワイン'], orange:[0xee7f2d,'オレンジ'], yellow:[0xf4c92e,'黄色'], mustard:[0xc99a2c,'マスタード'],
  green:[0x2f9a55,'緑'], mint:[0x8fdac0,'ミント'], khaki:[0x77774f,'カーキ'], olive:[0x55593a,'オリーブ'],
  pink:[0xf39ac0,'ピンク'], hot:[0xea4c91,'濃いピンク'], pale:[0xf8cfdc,'淡いピンク'], purple:[0x7d4cc0,'紫'], lav:[0xbda9e2,'ラベンダー'],
  denim:[0x4a6a98,'デニム'], indigo:[0x2c3f66,'濃紺デニム'], wash:[0x86a6ca,'色落ちデニム'], blackd:[0x34363d,'黒デニム']
};
const hx = n => C[n][0], jn = n => C[n][1];
const OSHI = ['red','pink','hot','orange','yellow','green','mint','sky','blue','purple','lav','white'];
const SKIN = [0xffd9b0, 0xfbd0a6, 0xf4c397, 0xffdfc0, 0xe9b488, 0xd79f72, 0xb97f56, 0x8a5a3c];
const HAIRC = { black:0x23202a, dark:0x3a2a26, brown:0x5d3d2c, chest:0x7c4d30, beige:0xb48a60, blond:0xe2c072, ash:0x857f80, gray:0x9b9b9f, silver:0xd9d9dc, pinkH:0xe79ab8, blueH:0x6a8cc9, redH:0x9b3a34, lavH:0xa694cb };
function jitter(c, r, a) {
  a = a || 10; const f = s => clamp(((c >> s) & 255) + Math.round(r.r(-a, a)), 0, 255);
  return f(16) << 16 | f(8) << 8 | f(0);
}
const shade = (c, k) => { const f = s => clamp(Math.round(((c >> s) & 255) * k), 0, 255); return f(16) << 16 | f(8) << 8 | f(0); };

/* ---------- 模様ID（シェーダーと対応） ---------- */
const P = { plain:0, check:1, border:2, pin:3, denim:4, knit:5, dots:6, flower:7, hair:8, skin:9, decal:10, metal:11, glow:12, leather:13, nylon:14, gingham:15, eye:16, wool:17, towel:18, glass:19, mc:20, mcD:21, mcL:22, skinL:23 };

/* ---------- プリント・缶バッジなどの絵（実行時に描く） ---------- */
const CELL = { star:0, heart:1, tour:2, cat:3, bear:4, moon:5, flame:6, crown:7, box:8, wave:9, note:10, tokyo:11, bolt:41, flower:42, stripes:43, tail:40 };
const TEE = ['star','heart','tour','cat','bear','moon','flame','crown','box','wave','note','tokyo','bolt','flower','stripes'];
const BADGEC = [0xff6fa5, 0x5fb8ff, 0xffd23f, 0x8be0a4, 0xb28dff, 0xff8a4c, 0xffffff, 0xf0476b, 0x7ae0e0, 0xffb3d1, 0x3f6fe0, 0xffe98a, 0xc5f08a, 0xd9c5ff, 0x2b2d3a, 0xffcfa6];
function drawAtlas() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 2048; const x = cv.getContext('2d');
  const at = (i, f) => { x.save(); x.translate((i % 8) * 256 + 128, Math.floor(i / 8) * 256 + 128); x.beginPath(); x.rect(-126, -126, 252, 252); x.clip(); x.fillStyle = x.strokeStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = x.lineCap = 'round'; f(); x.restore(); };
  const F = s => { x.font = `900 ${s}px "M PLUS Rounded 1c","Hiragino Sans","Yu Gothic UI","Noto Sans JP",sans-serif`; };
  const star = (cx, cy, R, r, n) => { x.beginPath(); for (let i = 0; i < n * 2; i++) { const a = i * PI / n - PI / 2, q = i % 2 ? r : R; x.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); } x.closePath(); };
  const heart = (cx, cy, s) => { x.beginPath(); x.moveTo(cx, cy + s * .9); x.bezierCurveTo(cx - s * 1.5, cy - s * .1, cx - s * .8, cy - s * 1.1, cx, cy - s * .35); x.bezierCurveTo(cx + s * .8, cy - s * 1.1, cx + s * 1.5, cy - s * .1, cx, cy + s * .9); };
  const eyes = (d, y, r) => { x.fillStyle = '#222'; for (const s of [-1, 1]) { x.beginPath(); x.arc(s * d, y, r, 0, TAU); x.fill(); } };
  at(0, () => { star(0, -20, 90, 40, 5); x.fill(); F(38); x.fillText('STARLIGHT', 0, 96); });
  at(1, () => { heart(0, -15, 78); x.fill(); F(40); x.fillText('oshi', 0, 95); });
  at(2, () => { F(58); x.fillText('LIVE', 0, -80); x.fillText('TOUR', 0, -24); F(30); x.fillText('夏の陣 2026', 0, 26); x.fillRect(-100, 50, 200, 6); F(20); x.fillText('札幌 仙台 東京 横浜', 0, 74); x.fillText('名古屋 大阪 福岡', 0, 100); });
  at(3, () => { x.beginPath(); x.ellipse(0, 10, 82, 70, 0, 0, TAU); x.fill(); for (const s of [-1, 1]) { x.beginPath(); x.moveTo(s * 78, -10); x.lineTo(s * 70, -95); x.lineTo(s * 20, -50); x.fill(); } eyes(32, 5, 9); x.lineWidth = 6; x.strokeStyle = '#222'; x.beginPath(); x.arc(-9, 28, 9, 0, PI); x.stroke(); x.beginPath(); x.arc(9, 28, 9, 0, PI); x.stroke(); });
  at(4, () => { for (const s of [-1, 1]) { x.beginPath(); x.arc(s * 58, -58, 30, 0, TAU); x.fill(); } x.beginPath(); x.arc(0, 0, 82, 0, TAU); x.fill(); eyes(30, -8, 8); x.beginPath(); x.ellipse(0, 20, 13, 9, 0, 0, TAU); x.fill(); });
  at(5, () => { x.beginPath(); x.arc(0, 0, 88, .6, TAU - .6); x.arc(34, 0, 66, TAU - .95, .95, true); x.fill(); star(58, 0, 26, 11, 5); x.fill(); });
  at(6, () => { x.beginPath(); x.moveTo(0, 100); x.bezierCurveTo(-110, 70, -70, -20, -30, -50); x.bezierCurveTo(-30, -10, -8, -10, -8, -30); x.bezierCurveTo(-14, -70, 20, -100, 24, -110); x.bezierCurveTo(24, -50, 90, -20, 70, 50); x.bezierCurveTo(60, 90, 30, 100, 0, 100); x.fill(); });
  at(7, () => { x.beginPath(); x.moveTo(-90, 50); x.lineTo(-100, -50); x.lineTo(-45, -5); x.lineTo(0, -80); x.lineTo(45, -5); x.lineTo(100, -50); x.lineTo(90, 50); x.fill(); x.fillRect(-90, 62, 180, 20); });
  at(8, () => { x.fillRect(-115, -34, 230, 68); x.globalCompositeOperation = 'destination-out'; F(50); x.fillText('ENCORE', 0, 3); });
  at(9, () => { x.lineWidth = 13; for (let k = -2; k < 3; k++) { x.beginPath(); for (let i = -110; i <= 110; i += 5) x.lineTo(i, k * 34 + Math.sin(i / 24) * 14); x.stroke(); } });
  at(10, () => { x.lineWidth = 15; x.beginPath(); x.moveTo(-35, 60); x.lineTo(-35, -70); x.lineTo(65, -90); x.lineTo(65, 40); x.stroke(); for (const [a, b] of [[-58, 62], [42, 42]]) { x.beginPath(); x.ellipse(a, b, 32, 23, -.3, 0, TAU); x.fill(); } });
  at(11, () => { F(56); x.fillText('SAIZEN', 0, -26); F(27); x.fillText('front row club', 0, 24); x.fillRect(-105, 48, 210, 8); });
  ['1', '7', '10', '24'].forEach((n, i) => at(12 + i, () => { F(38); x.fillText('ONRYO', 0, -92); F(170); x.fillText(n, 0, 32); }));
  [['こっち', '見て'], ['指ハート', 'して'], ['今日も', '最高'], ['生まれて', 'ありがとう']].forEach((t, i) => at(16 + i, () => { t.forEach((s, j) => { F(Math.min(82, 230 / s.length)); x.lineWidth = 16; x.strokeText(s, 0, -38 + j * 78); x.fillStyle = ['#e8347f', '#7a3bd0', '#e8662a', '#1477d4'][i]; x.fillText(s, 0, -38 + j * 78); }); }));
  at(20, () => { x.fillStyle = '#f2f6ff'; x.fillRect(-126, -126, 252, 252); x.fillStyle = '#3a86ff'; x.fillRect(-126, -126, 252, 44); for (let i = 0; i < 4; i++) { x.fillStyle = ['#ff8fb3', '#ffd166', '#7bdff2', '#b8a1ff'][i]; x.fillRect(-108 + (i % 2) * 112, -66 + (i >> 1) * 95, 100, 82); } });
  at(21, () => { x.fillStyle = '#1b1e2b'; x.fillRect(-126, -126, 252, 252); for (let i = 0; i < 6; i++) { x.fillStyle = i % 2 ? '#59d499' : '#e8ebf5'; x.fillRect(i % 2 ? -10 : -110, -110 + i * 38, 118, 26); } });
  const bc = BADGEC.map(c => '#' + c.toString(16).padStart(6, '0')), hc = ['#5b3a2a', '#2a2733', '#e6bf62', '#f08db3', '#7d8fd8'];
  for (let i = 0; i < 16; i++) at(24 + i, () => {
    x.fillStyle = bc[i]; x.fillRect(-126, -126, 252, 252); const m = i % 4;
    if (m === 3) { const st = i % 8 === 3; x.fillStyle = st ? '#fff' : i === 7 ? '#ffe98a' : '#ff4f8b'; if (st) star(0, 0, 80, 36, 5); else heart(0, 0, 66); x.fill(); return; }
    x.fillStyle = hc[i % 5]; x.beginPath(); x.arc(0, 6, 86, 0, TAU); x.fill(); if (m) for (const s of [-1, 1]) { x.beginPath(); x.ellipse(s * 88, 30, 22, 50, 0, 0, TAU); x.fill(); }
    x.fillStyle = '#ffe3c8'; x.beginPath(); x.ellipse(0, 28, 62, 56, 0, 0, TAU); x.fill(); x.fillStyle = hc[i % 5]; x.beginPath(); x.ellipse(0, -16, 72, 30, 0, 0, TAU); x.fill();
    x.fillStyle = '#2b2430'; for (const s of [-1, 1]) { x.beginPath(); x.ellipse(s * 26, 34, 8, 13, 0, 0, TAU); x.fill(); } x.fillStyle = '#ff9db5'; for (const s of [-1, 1]) { x.beginPath(); x.ellipse(s * 40, 54, 11, 6, 0, 0, TAU); x.fill(); }
  });
  at(40, () => { x.fillRect(-126, -126, 252, 252); x.fillStyle = '#d8232f'; F(76); x.fillText('最後尾', 0, -26); F(30); x.fillText('こちらです', 0, 46); });
  at(41, () => { x.beginPath(); x.moveTo(30, -115); x.lineTo(-65, 15); x.lineTo(-8, 15); x.lineTo(-30, 115); x.lineTo(68, -25); x.lineTo(8, -25); x.closePath(); x.fill(); });
  at(42, () => { for (let i = 0; i < 6; i++) { const a = i * TAU / 6; x.beginPath(); x.ellipse(Math.cos(a) * 52, Math.sin(a) * 52, 40, 26, a, 0, TAU); x.fill(); } x.fillStyle = '#ffd23f'; x.beginPath(); x.arc(0, 0, 27, 0, TAU); x.fill(); });
  at(43, () => { ['#ff6f91', '#ffd166', '#5fd0b0', '#6f9bff'].forEach((c, i) => { x.fillStyle = c; x.fillRect(-110, -80 + i * 42, 220, 30); }); });
  return cv;
}

/* ---------- 物を持つ手（phone=スマホ grip=棒や持ち手を握る） ----------
   骨に沿った丸い棒をなめらかに溶け合わせ、持つ物の形にへこませて、継ぎ目のない1つの面にする。形は全員共通なので1回だけ作る */
const HANDS = {};
function heldHand(kind, cell) {
  const key = kind + cell; if (HANDS[key]) return HANDS[key];
  const smin = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * .25; };
  const bone = (a, b, r0, r1) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2]; return (x, y, z) => { const X = x - a[0], Y = y - a[1], Z = z - a[2], t = clamp((X * d[0] + Y * d[1] + Z * d[2]) / l, 0, 1); return Math.hypot(X - d[0] * t, Y - d[1] * t, Z - d[2] * t) - r0 - (r1 - r0) * t; }; };
  const Q = (a, b, z) => [...onPh(a, b), z], chain = (pts, rs) => pts.slice(1).map((q, i) => bone(pts[i], q, rs[i], rs[i + 1]));
  let wrist = bone([0, .05, 0], [0, -.004, 0], .0187, .0208);
  let K, FG, TH, hull, lo, size, J;
  if (kind === 'phone') {
  K = [[-.014, -.0095, .0006], [-.0065, -.021, -.0002], [-.0045, -.0365, 0], [-.0095, -.0515, .001]].map(k => Q(...k));
  FG = [[[.013, .0006, -.0022], [.0335, .0046, .0008], [.0432, .0044, .0135]], [[.0185, -.0138, -.0026], [.0365, -.0122, .001], [.0436, -.0132, .0165]], [[.0195, -.0308, -.002], [.0365, -.0296, .0012], [.0434, -.0304, .0155]], [[.012, -.0478, -.0004], [.029, -.0462, .0014], [.0418, -.0466, .0095]]].map((f, i) => chain([K[i], ...f.map(q => Q(...q))], [[.0092, .0083, .0073, .0063], [.0095, .0086, .0075, .0064], [.0092, .0082, .0072, .0062], [.0083, .0073, .0064, .0055]][i]));
  TH = chain([[-.004, -.012, .001], Q(-.0465, -.052, .006), Q(-.048, -.018, .0135), Q(-.0445, .005, .0235)], [.0118, .0114, .0091, .0074]); const C = onPh(0, PB), co = Math.cos(PH), si = Math.sin(PH);
  lo = [-.065, -.142, -.032]; size = [.145, .162, .068];
  hull = (x, y, z) => { const X = x - C[0], Y = -(y - C[1]), a = Math.abs(X * co + Y * si) - .0315, b = Math.abs(Y * co - X * si) - .071, c = Math.abs(z - .0165) - .0012; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - .0047; };
  } else if (kind === 'peace') { // 人差し指と中指を立て、残りは親指で押さえる
  K = [[-.0005, -.066, .0245], [-.0015, -.0695, .0082], [-.001, -.068, -.0082], [.0005, -.0625, -.0235]];
  FG = [[[-.0005, -.1005, .0305], [.0008, -.1235, .0352], [.0032, -.1425, .039]], [[-.0012, -.1075, .0045], [.0002, -.1325, .0015], [.0028, -.1525, -.0008]], [[.0085, -.0985, -.0085], [.0285, -.0965, -.0085], [.0315, -.077, -.0082], [.0225, -.066, -.008]], [[.0085, -.0895, -.0238], [.0265, -.0875, -.0236], [.029, -.071, -.023], [.021, -.0615, -.0225]]].map((f, i) => chain([K[i], ...f], [[.0094, .0086, .0077, .0066], [.0097, .0088, .0078, .0067], [.0094, .0088, .0083, .0077, .0068], [.0085, .0079, .0074, .0069, .0062]][i]));
  TH = chain([[.001, -.012, .003], [.0075, -.027, .018], [.0265, -.049, .0235], [.0425, -.0655, .0095], [.0435, -.0765, -.0075]], [.0118, .0124, .0108, .0091, .0074]);
  lo = [-.034, -.168, -.042]; size = [.096, .188, .1]; hull = () => 1;
  } else if (kind === 'rest') { // 力を抜いて、小指側ほど少し深く曲がる
  K = [[-.0005, -.066, .024], [-.0015, -.0695, .008], [-.001, -.068, -.008], [.0005, -.0625, -.0232]];
  FG = K.map((k, i) => { const l = [.93, 1.04, 1, .84][i], c = .8 + i * .18, y = k[1], z = k[2]; return chain([k, [.0012 * c, y - .034 * l, z * 1.05], [.0075 * c, y - .057 * l, z * 1.05], [.0178 * c, y - .074 * l, z * 1.02]], [.0093, .0085, .0076, .0063].map(v => v * [1, 1.03, 1, .9][i])); });
  TH = chain([[.001, -.012, .003], [.0065, -.028, .019], [.0145, -.05, .0365], [.0195, -.068, .0415], [.0235, -.0825, .0405]], [.0118, .0122, .0104, .0088, .007]);
  lo = [-.034, -.162, -.042]; size = [.076, .182, .098]; hull = () => 1;
  } else if (kind === 'open') { // アイドルの「パー」。指は短くふっくらさせ、扇のように軽く開く
  K = [[-.0005, -.056, .0225], [-.001, -.0585, .0078], [-.001, -.0575, -.0075], [0, -.053, -.0215]];
  FG = K.map((k, i) => { const a = [.26, .08, -.1, -.32][i], l = [.036, .041, .037, .029][i], P = (t, x) => [x, k[1] - Math.cos(a) * l * t, k[2] + Math.sin(a) * l * t]; return chain([k, P(.5, .0002), P(1, .0032)], [.0112, .0106, .0094].map(v => v * [1, 1.02, 1, .92][i])); });
  TH = chain([[.001, -.012, .003], [.004, -.024, .02], [.0065, -.036, .0355], [.0075, -.0475, .0465]], [.013, .0135, .0114, .0098]);
  lo = [-.034, -.122, -.052]; size = [.068, .142, .118]; hull = () => 1;
  } else if (kind === 'stick') {
  const cx = .0275, cy = -.078; K = [[-.0015, -.066, .0245], [-.0025, -.0695, .0082], [-.002, -.068, -.0082], [-.0005, -.0625, -.0235]];
  FG = K.map((k, i) => { const z = k[2] * .98, s = [1, 1.03, 1, .95][i], r = [1, 1.04, 1, .9][i], P = (a, q) => [cx + Math.cos(a * PI / 180) * q * s, cy + Math.sin(a * PI / 180) * q * s, z]; return chain([k, P(212, .0268), P(262, .0268), P(312, .0265), P(352, .0258), P([30, 34, 28, 18][i], .0246)], [.0095, .0092, .0088, .0083, .0077, .0068].map(v => v * r)); });
  /* 親指は手首からの線をそのまま伸ばし、根元ほど太くする。目立つ曲がりは先の関節の1か所だけ */ J = [[0.00800, -0.01400, 0.01200], [0.02377, -0.02500, 0.03185], [0.03578, -0.03870, 0.05011], [0.03950, -0.05350, 0.06200]]; {
    /* 節ごとに棒をつなぐと関節がふくらむので、なめらかな1本の曲線にそって、根元から先へだんだん細くする */
    const p = [[-.006, .006, -.006], ...J], R = [.0186, .0158, .0129, .0111, .0088], S = 20, P = [], r = []; for (let i = 0; i < 4; i++) for (let j = 0; j < S + (i === 3); j++) { const t = j / S, a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(4, i + 2)], cr = (a, b, c, d) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); P.push(b.map((_, k) => cr(a[k], b[k], c[k], d[k]))); r.push(cr(R[Math.max(0, i - 1)], R[i], R[i + 1], R[Math.min(4, i + 2)])); }
    TH = chain(P, r); }
  wrist = bone([-.028, .062, -.058], [0, -.004, 0], .0225, .0208);
  lo = [-.062, -.124, -.092]; size = [.142, .214, .174]; hull = (x, y) => Math.hypot(x - cx, y - cy) - .0175;
  } else { // 4本が棒を巻き、親指が反対側から人差し指の上へかかる
  K = [[-.0015, -.066, .0245], [-.0025, -.0695, .0082], [-.002, -.068, -.0082], [-.0005, -.0625, -.0235]];
  FG = K.map((k, i) => { const z = k[2], s = [1, 1.02, 1, .93][i], r = [1, 1.04, 1, .9][i], P = (x, y) => [.021 + (x - .021) * s, -.083 + (y + .083) * s, z * .98]; return chain([k, P(.0045, -.1015), P(.02, -.1048), P(.0352, -.099), P(.0415, -.083), P(.0355, -.0685)], [.0094, .0088, .0083, .0079, .0074, .0066].map(v => v * r)); });
  TH = chain([[.001, -.012, .003], [.006, -.026, .018], [.021, -.047, .031], [.0425, -.0645, .031], [.0535, -.0815, .0185]], [.0118, .0124, .0108, .0091, .0074]);
  lo = [-.034, -.122, -.042]; size = [.1, .142, .092]; hull = (x, y) => Math.hypot(x - .021, y + .083) - .0112;
  }
  const kr = [.0098, .01, .0097, .0089], palm = [...K.map((k, i) => bone(kind === 'phone' ? [-.0066 + i * .0044, -.012, .0003] : [0, -.012, .0066 - i * .0044], k, .0125, kr[i])), ...(kind === 'phone' ? [bone(Q(-.046, -.027, .0075), Q(-.031, -.0165, .0015), .0086, .0086), bone(Q(-.031, -.0165, .0015), K[0], .0086, .0094), bone(Q(-.0405, -.062, .0005), Q(-.029, -.027, -.0006), .0128, .0108)] : []), /* 親指と人差し指の間の皮膚 */ kind === 'phone' ? bone([.0055, -.014, .0005], [(K[3][0] + .007) / 2 + .001, (K[3][1] - .008) / 2, .001], .0125, .0115) : bone([.001, -.014, -.006], [.0035, -.04, -.0175], .0125, .0112)];
  const fold = (L, k, x, y, z) => { let d = L[0](x, y, z); for (let i = 1; i < L.length; i++) d = smin(d, L[i](x, y, z), k); return d; };
  const f = (x, y, z) => {
    let g = 1; for (const c of FG) g = smin(g, fold(c, .0012, x, y, z), .0036);
    const b = smin(fold(palm, .009, x, y, z), wrist(x, y, z), .014), t = smin(b, fold(TH, kind === 'stick' ? .00001 : .0018, x, y, z), kind === 'stick' ? .022 : .014); return Math.max(smin(smin(b, g, .009), t, .002), -hull(x, y, z));
  };
  const n = size.map(v => Math.ceil(v / cell)), W = n[0] + 1, H = n[1] + 1, D = n[2] + 1, V = new Float32Array(W * H * D).fill(1), S = 4, at = (i, j, k) => f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  for (let k = 0; k < D; k += S) for (let j = 0; j < H; j += S) for (let i = 0; i < W; i += S) { // 面から遠いかたまりは中心だけ調べて飛ばす
    const m = at(i + 1.5, j + 1.5, k + 1.5), far = Math.abs(m) > cell * 4.5; for (let c = k; c < Math.min(D, k + S); c++) for (let b = j; b < Math.min(H, j + S); b++) for (let a = i; a < Math.min(W, i + S); a++) V[(c * H + b) * W + a] = far ? m : at(a, b, c);
  }
  const id = new Int32Array(W * H * D).fill(-1), pos = [], nor = [], ix = [], step = [1, W, W * H], e = .0004;
  for (let k = 0; k < D - 1; k++) for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const o = (k * H + j) * W + i; let x = 0, y = 0, z = 0, c = 0;
    for (let ax = 0; ax < 3; ax++) for (let q = 0; q < 4; q++) { const u = (ax + 1) % 3, v = (ax + 2) % 3, A = [0, 0, 0]; A[u] = q & 1; A[v] = q >> 1; const s = o + A[0] + A[1] * W + A[2] * W * H, v0 = V[s], v1 = V[s + step[ax]]; if (v0 < 0 !== v1 < 0) { A[ax] = v0 / (v0 - v1); x += A[0]; y += A[1]; z += A[2]; c++; } }
    if (!c) continue; id[o] = pos.length / 3; x = lo[0] + (i + x / c) * cell; y = lo[1] + (j + y / c) * cell; z = lo[2] + (k + z / c) * cell; pos.push(x, y, z);
    const g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)], l = Math.hypot(...g) || 1; nor.push(g[0] / l, g[1] / l, g[2] / l);
  }
  for (let k = 1; k < D - 1; k++) for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) for (let ax = 0; ax < 3; ax++) {
    const o = (k * H + j) * W + i, a = V[o] < 0; if (a === V[o + step[ax]] < 0) continue; const u = step[(ax + 1) % 3], v = step[(ax + 2) % 3], q = [id[o - u - v], id[o - v], id[o], id[o - u]]; if (q.some(t => t < 0)) continue; if (!a) q.reverse(); ix.push(q[0], q[1], q[2], q[0], q[2], q[3]);
  }
  return HANDS[key] = { pos, nor, ix, J };
}

/* ---------- 骨（17本） ---------- */
const B = { hips:0, spine:1, chest:2, neck:3, head:4, uaL:5, faL:6, haL:7, uaR:8, faR:9, haR:10, thL:11, shL:12, ftL:13, thR:14, shR:15, ftR:16 };
const PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 0, 14, 15];

/* ---------- 形を組む道具。すべて格子(grid)で作る ----------
   o: c=色 c2=2色目 pat=模様 ex=絵の番号 w=骨の重み closed=輪 su,sv=布の実寸(m) d=これより粗い時は省く */
class Mesher {
  constructor(q) { this.q = q; this.p = []; this.n = []; this.a = []; this.b = []; this.t = []; this.si = []; this.sw = []; this.ix = []; }
  grid(nu, nv, f, o) {
    const q = this.q; if (o.d && q < o.d) return;
    const k = Math.pow(q, o.k === undefined ? .75 : o.k);
    nu = Math.max(o.mu || 3, Math.round(nu * k)); nv = Math.max(o.mv || 1, Math.round(nv * k));
    const base = this.p.length / 3, W = nu + 1, N = W * (nv + 1), pos = new Float64Array(N * 3), nor = new Float64Array(N * 3);
    for (let j = 0, i3 = 0; j <= nv; j++) for (let i = 0; i <= nu; i++, i3 += 3) { const p = f(i / nu, j / nv); pos[i3] = p[0]; pos[i3 + 1] = p[1]; pos[i3 + 2] = p[2]; }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
      const ex = pos[d * 3] - pos[a * 3], ey = pos[d * 3 + 1] - pos[a * 3 + 1], ez = pos[d * 3 + 2] - pos[a * 3 + 2], gx = pos[c * 3] - pos[b * 3], gy = pos[c * 3 + 1] - pos[b * 3 + 1], gz = pos[c * 3 + 2] - pos[b * 3 + 2];
      const nx = ey * gz - ez * gy, ny = ez * gx - ex * gz, nz = ex * gy - ey * gx;
      for (const m of [a, b, c, d]) { nor[m * 3] += nx; nor[m * 3 + 1] += ny; nor[m * 3 + 2] += nz; }
      this.ix.push(base + a, base + b, base + d, base + a, base + d, base + c);
    }
    if (o.closed) for (let j = 0; j <= nv; j++) for (let c = 0; c < 3; c++) { const a = j * W * 3 + c, b = (j * W + nu) * 3 + c, s = nor[a] + nor[b]; nor[a] = nor[b] = s; }
    for (const j of [0, nv]) { // 1点に潰れた輪は法線をまとめる
      const a = j * W * 3, m = a + Math.floor(nu / 2) * 3, m2 = a + Math.floor(nu / 4) * 3; let e = 0;
      for (let c = 0; c < 3; c++) e += Math.abs(pos[a + c] - pos[m + c]) + Math.abs(pos[a + c] - pos[m2 + c]);
      if (e < 1e-5) { const s = [0, 0, 0]; for (let i = 0; i <= nu; i++) for (let c = 0; c < 3; c++) s[c] += nor[a + i * 3 + c]; for (let i = 0; i <= nu; i++) for (let c = 0; c < 3; c++) nor[a + i * 3 + c] = s[c]; }
    }
    const pat = o.pat || 0, ex = o.ex || 0, su = o.su || 1, sv = o.sv || 1, c = o.c, c2 = o.c2 === undefined ? c : o.c2, w = o.w;
    for (let j = 0, m = 0; j <= nv; j++) for (let i = 0; i <= nu; i++, m++) {
      const x = pos[m * 3], y = pos[m * 3 + 1], z = pos[m * 3 + 2], l = Math.hypot(nor[m * 3], nor[m * 3 + 1], nor[m * 3 + 2]) || 1;
      this.p.push(x, y, z); this.n.push(nor[m * 3] / l * 127, nor[m * 3 + 1] / l * 127, nor[m * 3 + 2] / l * 127, 0);
      this.a.push(c >> 16 & 255, c >> 8 & 255, c & 255, pat); this.b.push(c2 >> 16 & 255, c2 >> 8 & 255, c2 & 255, ex);
      if (o.disc) { const an = i / nu * TAU, r = j / nv * .47; this.t.push(.5 + Math.sin(an) * r, .5 + Math.cos(an) * r); }
      else this.t.push((pat === P.decal ? i / nu : i / nu - .5) * su, j / nv * sv);
      if (typeof w === 'number') { this.si.push(w, 0, 0, 0); this.sw.push(255, 0, 0, 0); }
      else { const bw = w(x, y, z); let s = 0; const I = [0, 0, 0, 0], V = [0, 0, 0, 0]; for (let e = 0; e < bw.length / 2; e++) { I[e] = bw[e * 2]; V[e] = Math.round(bw[e * 2 + 1] * 255); s += V[e]; } V[0] += 255 - s; this.si.push(I[0], I[1], I[2], I[3]); this.sw.push(V[0], V[1], V[2], V[3]); }
    }
  }
  /* 角丸の箱・球・円柱。e1=縦 e2=横の丸み（1で球、.2で箱） */
  sup(x, y, z, rx, ry, rz, e1, e2, o) {
    const R = o.rot, s = o.seg || 1; let m = null;
    if (R) { const [a, b, c] = R.map(Math.cos), [d, e, f] = R.map(Math.sin); m = [b * c, -b * f, e, a * f + d * e * c, a * c - d * e * f, -d * b, d * f - a * e * c, d * c + a * e * f, a * b]; }
    this.grid(16 * s, 10 * s, (u, v) => {
      const a = u * TAU, b = (v - .5) * PI, cb = spow(Math.cos(b), e1); let X = rx * cb * spow(Math.sin(a), e2), Y = ry * spow(Math.sin(b), e1), Z = rz * cb * spow(Math.cos(a), e2);
      if (o.warp) [X, Y, Z] = o.warp(X, Y, Z);
      return m ? [x + m[0] * X + m[1] * Y + m[2] * Z, y + m[3] * X + m[4] * Y + m[5] * Z, z + m[6] * X + m[7] * Y + m[8] * Z] : [x + X, y + Y, z + Z];
    }, Object.assign({ closed: 1, mu: 6, mv: 4, su: TAU * Math.max(rx, rz), sv: 2 * ry }, o));
  }
  /* 点列に沿った管 */
  tube(pts, r, o) {
    const n = pts.length - 1, at = v => { const s = clamp(v, 0, 1) * n, i = Math.min(n - 1, Math.floor(s)), t = s - i, g = k => pts[clamp(k, 0, n)], a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2); return [0, 1, 2].map(k => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t)); };
    const rf = typeof r === 'function' ? r : () => r, flat = o.flat || 1;
    this.grid(o.nu || 8, (o.nv || n * 4) + 2, (u, v) => {
      const e = clamp((v - .06) / .88, 0, 1), cap = v < .06 ? Math.sqrt(v / .06) : v > .94 ? Math.sqrt((1 - v) / .06) : 1, p = at(e), q0 = at(e - .01), q1 = at(e + .01);
      let tx = q1[0] - q0[0], ty = q1[1] - q0[1], tz = q1[2] - q0[2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
      const hx0 = Math.abs(tz) > .9 ? 1 : 0, hz0 = 1 - hx0; let ax = ty * hz0, ay = tz * hx0 - tx * hz0, az = -ty * hx0; const m = Math.hypot(ax, ay, az) || 1; ax /= m; ay /= m; az /= m;
      const bx = ty * az - tz * ay, by = tz * ax - tx * az, bz = tx * ay - ty * ax, a = u * TAU, R = rf(e, a) * cap, ca = Math.cos(a) * R, sa = Math.sin(a) * R * flat;
      return [p[0] + ax * ca + bx * sa, p[1] + ay * ca + by * sa, p[2] + az * ca + bz * sa];
    }, Object.assign({ closed: 1, mu: 4, mv: n + 2, su: .1, sv: .3 }, o));
  }
}
/* 杖を握る手首の角度。取っ手が水平になるように起こす */
const caneWrist = s => -(POSE.cane.r[0] + POSE.cane.r[2]) - 1.6 * (s.stoop || 0);
/* ---------- 寸法 ---------- */
function dims(s) {
  const f = s.sex === 'f', kid = s.age === 'child', H = s.H, sc = H / 1.7, wf = s.build, D = { H, sc, wf };
  D.R = kid ? .15 : .157 * lerp(1, sc, .5); const neck = .046 * sc, av = H - 2 * D.R - neck;
  D.leg = av * (kid ? .57 : f ? .61 : .6); D.tor = av - D.leg;
  D.shX = (f ? .15 : .178) * sc * (kid ? 1.1 : 1) * lerp(1, wf, .55); D.shA = D.shX + .004;
  D.hip = (f ? .15 : .143) * sc * wf * (kid ? 1.02 : 1); D.waist = (f ? .114 : .133) * sc * wf * (kid ? 1.12 : 1); D.chest = (f ? .132 : .155) * sc * lerp(1, wf, .8) * (kid ? 1.05 : 1); D.dep = (f ? .092 : .1) * sc * lerp(1, wf, .9) * (kid ? 1.12 : 1);
  D.hipX = D.hip * .55; D.armY = D.leg + D.tor * .872; const A = .5 * sc; D.elbY = D.armY - A * .5; D.wrY = D.armY - A * .97; D.kneeY = D.leg * .53; D.ankY = .072 * lerp(1, sc, .6) + Math.max(0, (s.shoe.sole || .022) - .022); D.headY = D.leg + D.tor + neck + D.R * .95;
  /* 杖。体つきと背中の丸みも入れて腕の先の位置を求め、握りこぶしの真ん中に取っ手を通す */
  { const a = POSE.cane, st = s.stoop || 0, h = sc * (f ? .92 : 1.03), rx = (v, t, y = 0) => { const Y = v[1] - y, c = Math.cos(t), n = Math.sin(t); return [v[0], y + Y * c - v[2] * n, Y * n + v[2] * c]; }, out = a.r[1] + (wf - 1) * .35 + (s.belly || 0) * .9;
    let v = rx([.021 * h, -.083 * h, 0], caneWrist(s)); v = rx([v[0], v[1] - (D.elbY - D.wrY), v[2]], a.r[2]); v = [v[0], v[1] - (D.armY - D.elbY), v[2]]; v = rx([v[0] * Math.cos(out) + v[1] * Math.sin(out), v[1] * Math.cos(out) - v[0] * Math.sin(out), v[2]], a.r[0]);
    v = rx([v[0] - D.shA, v[1] + D.armY, v[2]], st * .6, D.leg + D.tor * .56); v = rx(v, st, D.leg + D.tor * .3); D.cane = [v[0], v[1] - .004, v[2] + .034]; }
  return D;
}
/* 腕の構え [上腕の前後, 外への開き, ひじ, 内ひねり] h=うつむき */
const HANG = [.04, .12, -.24, 0], UP = [-.3, .42, -1.95, -.42], PHONE = [-.5, .04, -1.62, .6], STRAP = [-.12, .16, -2.25, .06], TOTE = [-.22, .15, -.6, 0], LOAD = [.02, .15, -.08, 0];
const POSE = {
  hang: { l:HANG, r:HANG, h:0 }, phone: { l:HANG, r:PHONE, h:.3 }, light: { l:HANG, r:UP, h:-.04 }, light2: { l:UP, r:UP, h:-.04 },
  strap: { l:STRAP, r:STRAP, h:0 }, strap1: { l:HANG, r:STRAP, h:0 }, carry: { l:LOAD, r:HANG, h:0 }, carryPhone: { l:LOAD, r:PHONE, h:.3 },
  tote: { l:TOTE, r:HANG, h:0 }, toteLight: { l:TOTE, r:UP, h:0 }, totePhone: { l:TOTE, r:PHONE, h:.3 },
  cane: { l:HANG, r:[-.12, .1, -.62, 0], h:.08 }, hug: { l:[-.45, .1, -1.35, .75], r:[-.45, .1, -1.35, .75], h:.1 },
  pull: { l:HANG, r:[.3, .16, -.14, 0], h:0 }, pullTote: { l:TOTE, r:[.3, .16, -.14, 0], h:0 },
  back: { l:[.38, .16, -.5, .5], r:[.38, .16, -.5, .5], h:0 }, fold: { l:[-.42, .12, -1.45, 1.05], r:[-.52, .12, -1.5, 1.05], h:.04 }
};

/* ---------- 髪型。長さは頭の半径を1とした弧の長さ ---------- */
const HAIR = {
  short: { jp:'ショート', front:.92, side:1.62, back:2.15, jag:.16, jn:6, part:.12 },
  crop: { jp:'短髪', front:.72, side:1.45, back:2.0, jag:.08, jn:9, vol:1.065 },
  buzz: { jp:'坊主', front:.66, side:1.4, back:1.95, vol:1.03, strand:.004, fw:.95 },
  spiky: { jp:'ツンツン', front:.86, side:1.55, back:2.1, jag:.3, jn:4, spike:.16, vol:1.1, lift:.1 },
  mash: { jp:'マッシュ', front:1.2, side:1.72, back:2.2, jag:.08, jn:7, vol:1.13, lift:.05 },
  part73: { jp:'七三', front:.7, side:1.5, back:2.05, part:.32, po:.55, vol:1.08 },
  center: { jp:'センターパート', front:.72, side:1.75, back:2.2, part:.3, po:0, vol:1.12, jag:.12, jn:5 },
  slick: { jp:'オールバック', front:.55, side:1.45, back:2.15, vol:1.07, fw:.9, strand:.02 },
  messy: { jp:'ぼさぼさ', front:1.12, side:1.9, back:2.35, jag:.36, jn:3.5, spike:.09, vol:1.13, ahoge:1 },
  maneki: { jp:'後ろ結び', front:.75, side:1.7, back:2.2, part:.2, tail:'low', vol:1.08 },
  bald: { jp:'薄毛', front:.0, side:1.5, back:2.05, s0:1.02, vol:1.05, strand:.012 },
  curly: { jp:'パーマ', front:1.0, side:1.72, back:2.15, curl:.055, vol:1.17 },
  bob: { jp:'ボブ', front:1.12, side:2.45, back:2.5, hug:0, fl:.08, tuck:.18, vol:1.12, jag:.05, jn:8 },
  shortbob: { jp:'ショートボブ', front:1.05, side:2.05, back:2.3, hug:0, fl:.05, tuck:.2, vol:1.13, part:.15, jag:.1, jn:6 },
  long: { jp:'ロング', front:1.05, side:4.2, back:5.0, hug:0, vol:1.1, part:.18, jag:.2, jn:5 },
  wave: { jp:'ウェーブロング', front:.95, side:4.0, back:4.7, hug:0, vol:1.13, part:.22, wave:.09, jag:.22, jn:4 },
  semi: { jp:'セミロング', front:1.08, side:3.2, back:3.5, hug:0, vol:1.11, fl:.04, part:.16, jag:.14, jn:5 },
  hime: { jp:'姫カット', front:1.16, side:2.35, back:5.2, hug:0, vol:1.11 },
  pony: { jp:'ポニーテール', front:1.02, side:1.8, back:2.2, tail:'pony', tl:2.4, jag:.08, vol:1.08 },
  high: { jp:'高めポニーテール', front:1.05, side:2.0, back:2.15, tail:'high', tl:3.2, twave:.12, vol:1.08 },
  twin: { jp:'ツインテール', front:1.1, side:2.0, back:2.2, tail:'twin', tl:3.0, twave:.12, vol:1.08 },
  twinlow: { jp:'おさげ', front:1.08, side:1.8, back:2.2, tail:'twinlow', tl:2.3, vol:1.08 },
  bun: { jp:'まとめ髪', front:.85, side:1.68, back:2.2, tail:'bun', part:.22, vol:1.07 },
  topbun: { jp:'おだんご', front:1.0, side:1.85, back:2.2, tail:'topbun', vol:1.07, jag:.1 },
  odango: { jp:'ツインおだんご', front:1.1, side:2.0, back:2.2, tail:'odango', vol:1.08 },
  half: { jp:'ハーフアップ', front:1.06, side:3.3, back:3.9, hug:0, tail:'half', vol:1.09, wave:.05, jag:.14 },
  perm: { jp:'ふんわりパーマ', front:.92, side:1.78, back:2.1, curl:.075, vol:1.2, lift:.08 }
};

/* ---------- 1人ぶんの形を組み立てる。s=設定 q=細かさ ---------- */
const GAP = { // 前あきの広がり方
  open: (a, b) => t => lerp(a, b, sm(.1, .95, t)),
  suit: vb => t => t < vb ? .02 + .28 * Math.max(0, vb - .1 - t) : .02 + .56 * Math.pow((t - vb) / (1 - vb), .85),
  coat: vb => { const g = GAP.suit(vb); return t => t < vb ? .02 + .3 * Math.max(0, .1 - t) : g(t); },
  street: () => t => .16 + .4 * sm(.1, .95, t), vest: () => t => .03 + .5 * sm(.5, 1, t)
};
function buildGeometry(spec, q) {
  const s = Object.assign({}, spec, { top: spec.top.map(o => Object.assign({}, o, o.gap && { gap: GAP[o.gap[0]](...o.gap.slice(1)) })) });
  const M = new Mesher(q), D = dims(s), { sc, wf, R, leg, tor, hipX, armY, elbY, wrY, kneeY, ankY, headY, dep, shX } = D;
  s.top.forEach((o, i) => { o.tuck = o.len >= 0 && !o.rib && !o.over && (i < s.top.length - 1 || o.len >= .1); });
  const seed = s.n * 1.7, wr = q < .6 ? 0 : 1, f = s.sex === 'f', kid = s.age === 'child', bel = s.belly * sc, sides = [1, -1], ac = s.acc;
  const yT = t => leg + t * tor, tY = y => (y - leg) / tor, X = Object.assign;
  /* 胴の断面 [高さ, 幅, 奥行, 前後位置] */
  const K = [[-.3, D.hip * .98, dep, 0], [-.03, D.hip * .98, dep * 1.02, -.002], [.12, D.hip, dep * 1.08, -.004], [.3, lerp(D.hip, D.waist, .55), dep + bel * .7, bel * .5], [.46, D.waist, dep * .93 + bel, bel * .75], [.7, D.chest, dep * 1.04 + bel * .3, bel * .2], [.84, shX * .93, dep * .98, 0], [.92, shX * .92, dep * .84, -.004], [1.0, shX * .66, dep * .66, -.006], [1.05, .062 * sc + .008, .062 * sc + .006, -.004], [1.2, .05 * sc + .004, .05 * sc + .004, 0]];
  const prof = (t, c) => { if (t <= K[0][0]) return K[0][c]; let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const a = K[Math.max(0, i - 1)], b = K[i], d = K[i + 1], e = K[Math.min(K.length - 1, i + 2)], h = d[0] - b[0], x = clamp((t - b[0]) / h, 0, 1), m0 = (d[c] - a[c]) / (d[0] - a[0]) * h, m1 = (e[c] - b[c]) / (e[0] - b[0]) * h, x2 = x * x, x3 = x2 * x; return b[c] * (2 * x3 - 3 * x2 + 1) + m0 * (x3 - 2 * x2 + x) + d[c] * (3 * x2 - 2 * x3) + m1 * (x3 - x2); };
  /* S(角度,高さ,厚み): 体の表面。角度0が正面、+π/2が本人の左 */
  const S = (a, t, off, fl) => {
    const k = 1 + (fl && t < .12 ? fl * (.12 - t) : 0), sn = Math.sin(a), cs = Math.cos(a), e = lerp(.86, 1, sm(.95, 1.05, t));
    let z = prof(t, 3) + (prof(t, 2) + off) * k * spow(cs, e);
    if (f && !kid && cs > 0) z += s.bust * sc * gs(t - .69, .12) * gs(Math.abs(Math.atan2(sn, cs)) - .5, .5);
    return [(prof(t, 1) + off) * k * spow(sn, e), yT(t), z];
  };
  /* 骨の重み */
  const wTor = (x, y) => { const t = tY(y); if (t < .2) return [0, 1]; if (t < .42) { const k = sm(.2, .42, t); return [0, 1 - k, 1, k]; } if (t < .7) { const k = sm(.42, .7, t); return [1, 1 - k, 2, k]; } if (t < 1.02) return [2, 1]; const k = sm(1.02, 1.12, t); return [2, 1 - k, 3, k]; };
  const wSk = (x, y) => { const d = tY(y); if (d > .1) return wTor(x, y); const k = clamp((.1 - d) / .5, 0, 1) * .78, l = sm(-.07, .07, x); return [0, 1 - k, 11, k * l, 14, k * (1 - l)]; };
  const wArm = L => (x, y) => { const u = L ? 5 : 8; if (y > armY - .02) { const k = sm(armY - .02, armY + .06, y) * .45; return [u, 1 - k, 2, k]; } const k = sm(elbY + .045 * sc, elbY - .045 * sc, y); return [u, 1 - k, u + 1, k]; };
  const wLeg = L => (x, y) => { const u = L ? 11 : 14; if (y > leg - .07) { const k = sm(leg - .07, leg + .05, y) * .7; return [u, 1 - k, 0, k]; } if (y < ankY + .03) { const k = sm(ankY + .03, ankY - .01, y); return [u + 1, 1 - k, u + 2, k]; } const k = sm(kneeY + .06 * sc, kneeY - .06 * sc, y); return [u, 1 - k, u + 1, k]; };
  const crease = (a, t, amt) => wr && amt ? amt * (.0045 * Math.sin(a * 3 + t * 26 + seed) * gs(t - .42, .2) + .003 * Math.sin(a * 7 - t * 17 + seed * 2) * gs(t - .15, .3) + .003 * Math.sin(a * 4 + t * 34) * gs(t - .82, .12) * Math.abs(Math.sin(a))) : 0;
  let outer = .004, surf = S; D.slv = 0;

  /* ================= 頭 ================= */
  const hd = B.head, sk = { c: s.skin, pat: s.skinP || P.skin };
  const hp = (az, po, r) => [Math.sin(po) * Math.sin(az) * r, headY + Math.cos(po) * r, Math.sin(po) * Math.cos(az) * r];
  M.sup(0, headY, 0, R, R, R, 1, 1, X({ w: hd, seg: 2 }, sk)); // ポリゴンカートと同じ、つるんとした球
  M.grid(16, 6, (u, v) => { const a = u * TAU, r = (.05 + .006 * (1 - v)) * sc * (f ? .9 : 1.05) + .002; return [Math.sin(a) * r, lerp(yT(.98), headY - R * .82, v), Math.cos(a) * r - .004]; }, X({ closed: 1, w: (x, y) => { const k = sm(yT(1), headY - R * .8, y); return [2, 1 - k, 4, k]; }, mu: 8 }, sk));
  for (const L of sides) {
    if (HAIR[s.hair.style].hug !== 0) M.sup(L * R * .99, headY - R * .08, -.004, R * .11, R * .2, R * .14, 1, .9, X({ w: hd, d: .3, seg: .7 }, sk));
  }
  features();
  hair(); face(); if (s.hat) hat(s.hat);

  function hair() {
    const h = s.hair, A = HAIR[h.style], c = h.c, cd = shade(c, .72), cap = s.hat && s.hat.k !== 'hachi', chin = headY - R * .95, s0 = A.s0 || 0;
    const lenAt = az => {
      const a = Math.abs(az), fw = A.fw || .75, fr = A.front + (A.part ? A.part * Math.abs(Math.sin((az - (A.po === undefined ? .35 : A.po)) * .9)) : 0);
      let l = lerp(lerp(fr, A.side, sm(fw, fw + (A.side > 2.6 ? .85 : .3), a)), A.back, sm(1.5, 2.3, a)); if (A.jag) l += A.jag * .5 * (Math.sin(az * (A.jn || 5) * 3 + seed) + .6 * Math.sin(az * (A.jn || 5) * 5.3 + seed * 2)) * (l > 3 ? 1.6 : .8); return Math.max(l, s0);
    };
    const w = (x, y) => { const k = sm(chin, chin - .16, y) * .75; return k ? [4, 1 - k, 2, k] : [4, 1]; }, hm = X({ c, c2: cd, pat: P.hair, su: 3, sv: 2, w });
    /* 頭の形に沿った髪の表面。az=向き e=生え際から毛先(0〜1) */
    const HS = (az, e, inn, rim, lift, fix) => {
      const L = fix || lenAt(az), sL = s0 + e * (L - s0); let r = R * ((A.vol || 1.09) + (lift || 0));
      r += R * (A.strand || .016) * (Math.sin(az * 23 + Math.sin(sL * 2 + seed) * 1.4) + .6 * Math.sin(az * 41 + seed)) * sm(.15, .9, sL) * (wr ? 1 : .3);
      if (A.curl) r += R * A.curl * (Math.sin(az * 9 + Math.sin(sL * 5) * .8) * Math.sin(sL * 7.5 + seed) * sm(0, .5, sL) + .4 * Math.sin(az * 17 + sL * 11) * sm(.2, .8, sL));
      if (A.spike) r += R * A.spike * Math.pow(Math.sin(az * 4.5 + sL * 1.6 + seed), 2) * sm(.1, .7, e) * sm(1.05, .7, e);
      if (cap) r = lerp(Math.min(r, R * lerp(1.075, 1.16, sm(1.5, 2.1, sL))), R * 1.03, sm(1.45, 1.1, sL)); if (s.hat && s.hat.k === 'hachi') r = lerp(r, Math.min(r, R * 1.045), gs(sL - 1.13, .24)); if (inn || rim) r = R * .99;
      const top = A.lift && !cap ? A.lift * gs(sL, 1.1) * R : 0, lim = 1.55;
      if (sL <= lim) { const p = hp(az, sL, r); p[1] += top; return p; }
      const x = sL - lim, bk = sm(1.1, 2.2, Math.abs(az));
      if (A.hug !== 0) return hp(az, Math.min(lim + x * .95, 2.6), r);
      const p = hp(az, lim, r), e2 = clamp(x / (L - lim), 0, 1), y = headY - x * R, b2 = sm(0, .35, clamp((chin - y) / (.4 * sc), 0, 1));
      const k = 1 + (A.fl || 0) * Math.sin(e2 * PI) - (A.tuck || 0) * sm(.5, 1, e2) + (A.wave ? A.wave * Math.sin(x * 5 + az * 3 + seed) * sm(0, .8, x) : 0);
      let Xx = p[0] * k * (1 - .22 * b2 * bk), Z = p[2] * k - b2 * .035 * bk; if (bk < .8) { const fr = 1 - bk / .8; Z = lerp(Z, Math.max(Z, dep + .05), b2 * sm(0, .5, fr)); Xx *= 1 - .14 * b2 * fr; }
      return [Xx, y, Z];
    };
    M.grid(64, 30 + (A.back > 3 ? 18 : 0), (u, v) => { const inn = v > .94; return HS(u * TAU - PI, inn ? 1 - (v - .94) * .6 : v / .94, inn, s0 && v < .03); }, X({}, hm, { closed: 1, su: TAU, sv: 4, mu: 18, mv: 9 }));
    /* 毛束。表面に先細りの束を重ねて、つむじから毛先まで流す */
    const rh = rng(s.n * 31 + 7), buzz = h.style === 'buzz';
    const locks = (N, e0, w0, th, out, d) => { for (let i = 0; i < N; i++) {
      const a0 = (i + rh.r(-.4, .4)) / N * TAU - PI, L = lenAt(a0), bangs = Math.abs(a0) < .85; if (L - s0 < .25) continue; let b = Math.max(e0 + rh.r(0, .14), cap ? (1.42 - s0) / (L - s0) : 0); if (b > .8) continue;
      const end = 1 + rh.r(-.06, .05) * (bangs ? .8 : 1), sway = rh.r(-.07, .07) + (A.part ? .1 * Math.sign(a0 - .3) * (bangs ? 1 : .3) : 0), ph = rh() * 9, wid = w0 * rh.r(.75, 1.25), lf = out * rh.r(.6, 1.2);
      const C = v => { const e = lerp(b, end, v); return HS(a0 + sway * v * v + .02 * Math.sin(v * 5 + ph), Math.max(0, e), 0, 0, lf * Math.sin(Math.min(1, v * 1.3 + .1) * PI * .5) - .02 * (1 - v), L); };
      const tone = rh.r(.86, 1.12);
      M.grid(7, L > 2.8 ? 26 : 14, (u, v) => {
        const p = C(v), p0 = C(Math.max(0, v - .03)), p1 = C(Math.min(1, v + .03)); let tx = p1[0] - p0[0], ty = p1[1] - p0[1], tz = p1[2] - p0[2], l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
        const hy = Math.max(p[1], headY - R * .2) - headY; let nx = p[0], ny = hy, nz = p[2]; l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        let bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx; l = Math.hypot(bx, by, bz) || 1; bx /= l; by /= l; bz /= l;
        const tp = Math.pow(Math.sin(Math.min(1, v * 3 + .15) * PI / 2), .7) * Math.pow(Math.max(0, 1 - Math.pow(v, 3.2)), .75), a = u * TAU, W = Math.cos(a) * R * wid * tp, T2 = Math.sin(a) * R * th * tp;
        return [p[0] + bx * W + nx * T2, p[1] + by * W + ny * T2, p[2] + bz * W + nz * T2];
      }, X({}, hm, { closed: 1, c: shade(c, tone), su: .35, sv: 2, mu: 5, mv: 6, d }));
    } };
    if (!buzz) { const dens = A.curl ? .7 : 1; locks(Math.round(54 * dens), .1, .115, .035, .035, 1); locks(Math.round(80 * dens), .3, .06, .028, .055, 2); }
    const rc = s.accent, T = A.tail, wv = A.twave || 0;
    /* 結んだ髪。根元で細く、ふくらんで、毛先でばらける束の集まり */
    const tail = (pts, r) => {
      const env = v => .42 + .72 * Math.sin(Math.min(1, v * 1.15 + .06) * PI * .86), core = v => Math.max(.02, env(v) * (1 - Math.pow(v, 5)));
      M.tube(pts, (v, a) => r * .86 * core(v) * (1 + (wr ? .05 * Math.sin(a * 9 + v * 4) : 0)), X({}, hm, { nu: 18, nv: 22 }));
      const cr = (p, v) => { const n = p.length - 1, q2 = clamp(v, 0, 1) * n, i2 = Math.min(n - 1, Math.floor(q2)), t = q2 - i2, g = k => p[clamp(k, 0, n)], a = g(i2 - 1), b = g(i2), c3 = g(i2 + 1), d = g(i2 + 2); return [0, 1, 2].map(k => .5 * (2 * b[k] + (c3[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c3[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c3[k] + d[k]) * t * t * t)); };
      const N = 26; for (let i = 0; i < N; i++) {
        const a0 = i / N * TAU + rh.r(-.15, .15), tw = rh.r(-.5, .9), end = rh.r(.84, 1.0), rad = rh.r(.7, 1.02), P2 = []; for (let k = 0; k <= 9; k++) { const v = k / 9 * end, p = cr(pts, v), a = a0 + tw * v, e = r * core(v) * rad + r * .1 * v * v; P2.push([p[0] + Math.cos(a) * e, p[1] + Math.sin(a) * e * (v < .25 ? 1 : .25), p[2] + Math.sin(a) * e]); }
        M.tube(P2, v => r * .27 * Math.pow(Math.sin(Math.min(1, v * 2.2 + .25) * PI / 2), .8) * Math.pow(Math.max(.02, 1 - Math.pow(v, 2.6)), .8), X({}, hm, { c: shade(c, rh.r(.86, 1.13)), nu: 8, nv: 26, su: .5, sv: 2, d: 1 }));
      }
    };
    const ball = (x, y, z, r) => { M.sup(x, y, z, r * .93, r * .88, r * .93, 1, 1, X({}, hm, { w: hd })); for (let i = 0; i < 16; i++) { const a = i / 16 * PI, t = rh.r(-.35, .35), P2 = []; for (let k = 0; k <= 12; k++) { const b = k / 12 * TAU, X1 = Math.cos(b), Y1 = Math.sin(b) * .95; P2.push([x + (X1 * Math.cos(a) - Y1 * t * .3) * r * .95, y + (Y1 + X1 * t * .5) * r * .9, z + (X1 * Math.sin(a)) * r * .95]); } M.tube(P2, r * .13, X({}, hm, { c: shade(c, rh.r(.88, 1.12)), w: hd, nu: 7, nv: 26, su: .4, sv: 2, d: 1 })); } };
    const band = (x, y, z) => M.sup(x, y, z, R * .15, R * .1, R * .15, .8, 1, { c: rc, w: hd, seg: .7 });
    if (T === 'pony' || T === 'high') { const g = T === 'high', y = headY + R * (g ? .72 : .3), z = -R * (g ? .85 : 1.02), l = A.tl * R; tail([[0, y, z], [0, y + R * .1, z - R * .35], [wv * R, y - l * .4, z - R * .5], [-wv * R, y - l * .75, z - R * .4], [0, y - l, z - R * .28]], R * .26); band(0, y, z - R * .05); }
    if (T === 'low') { const y = headY - R * .55, z = -R * .95; tail([[0, y, z], [0, y - R * .4, z - R * .22], [0, y - R * 1.1, z - R * .2], [0, y - R * 1.7, z - R * .1]], R * .2); band(0, y, z - .004); }
    if (T === 'twin' || T === 'twinlow') for (const L of sides) { const lo = T === 'twinlow', y = headY + R * (lo ? -.45 : .55), x = L * R * (lo ? .88 : .92), z = -R * (lo ? .45 : .35), l = R * A.tl, fz = lo ? .75 : 0; tail([[x, y, z], [x + L * R * .38, y + R * (lo ? -.15 : .06), z], [x + L * R * (.42 + wv), y - l * .45, z + R * fz * .6], [x + L * R * (.3 - wv), y - l * .75, z + R * fz], [x + L * R * .28, y - l, z + R * (fz + .1)]], R * .23); ribbon(x + L * R * .1, y + R * .05, z, R * .34, rc, L * PI * .38); }
    if (T === 'bun') ball(0, headY - R * .35, -R * 1.12, R * .34);
    if (T === 'topbun') { ball(0, headY + R * 1.18, -R * .15, R * .34); band(0, headY + R * 1.0, -R * .13); }
    if (T === 'odango') for (const L of sides) { ball(L * R * .74, headY + R * .92, -R * .1, R * .34); band(L * R * .62, headY + R * .74, -R * .08); }
    if (T === 'half') { ball(0, headY + R * .5, -R * 1.02, R * .19); ribbon(0, headY + R * .55, -R * 1.2, R * .45, rc, PI); }
    if (s.hairbow && T !== 'twin' && T !== 'half') ribbon(R * .6, headY + R * .98, R * .3, R * .46, rc, .35);
    if (A.ahoge && !cap) M.tube([[0, headY + R * 1.1, 0], [R * .1, headY + R * 1.32, .01], [R * .32, headY + R * 1.34, .03]], v => R * .04 * (1 - v * .8), { c, c2: cd, pat: P.hair, w: hd, nu: 5, d: .8 });
  }
  function ribbon(x, y, z, r, c, ry) {
    const RP = s.accentP || P.nylon, RD = s.accentP ? P.mcD : P.plain;
    for (const e of sides) { const cx = Math.cos(ry) * e, sx = -Math.sin(ry) * e; M.sup(x + cx * r * .55, y + r * .06, z + sx * r * .55, r * .5, r * .34, r * .13, .8, .7, { c, pat: RP, w: hd, rot: [0, ry, 0], seg: .8, warp: (a, b, d) => [a, b * (.45 + .55 * clamp((a * e / (r * .5) + 1) / 2, 0, 1)), d] }); M.tube([[x, y, z], [x + cx * r * .3, y - r * .5, z + sx * r * .3], [x + cx * r * .38, y - r * .95, z + sx * r * .38]], r * .1, { c: shade(c, .92), pat: RP, flat: .3, w: hd, nu: 6, d: .8 }); }
    M.sup(x, y, z, r * .14, r * .17, r * .16, .8, .8, { c: shade(c, .88), pat: RD, w: hd, seg: .6 });
  }
  /* 目・眉・鼻・口。表情は人ごとに違う */
  function features() {
    const F = s.face, ink = 0x2a2128, big = F.eye === 'big' ? 1.28 : 1, az0 = .35, py = 1.66, line = (pts, th, c, o) => M.tube(pts.map(([a, q2]) => hp(a, q2, R * 1.004)), R * th, X({ c, pat: P.eye, w: hd, nu: 5, nv: 8 }, o));
    for (const L of sides) {
      const at = (a, q2, k) => hp(L * a, q2, R * (k || .985)), dot = (a, q2, rx, ry, rz, c, k, o) => { const p = at(a, q2, k); M.sup(p[0], p[1], p[2], R * rx, R * ry, R * rz, 1, 1, X({ c, pat: P.eye, w: hd, seg: .7, rot: [q2 - PI / 2, L * a, 0] }, o)); };
      if (F.eye === 'smile') line([[L * (az0 - .1), py + .04], [L * az0, py - .05], [L * (az0 + .1), py + .04]], .022, ink);
      else if (F.eye === 'sleepy') { dot(az0, py + .02, .078, .062, .04, ink); line([[L * (az0 - .11), py - .03], [L * az0, py - .06], [L * (az0 + .12), py - .01]], .018, ink); }
      else { dot(az0, py, .07 * big, (F.eye === 'tall' ? .125 : .1) * big, .04, ink); const p = hp(L * az0 + .03 * big, py - .045 * big, R * 1.022); M.sup(p[0], p[1], p[2], R * .024 * big, R * .03 * big, R * .012, 1, 1, { c: 0xffffff, pat: P.eye, w: hd, seg: .5, d: .3 }); if (big > 1) { const q3 = hp(L * az0 - .03, py + .05, R * 1.026); M.sup(q3[0], q3[1], q3[2], R * .014, R * .016, R * .01, 1, 1, { c: 0xffffff, pat: P.eye, w: hd, seg: .4, d: .8 }); } }
      if (F.lash) line([[L * (az0 + .05), py - .11 * big], [L * (az0 + .11), py - .07], [L * (az0 + .17), py - .09]], .014, ink, { d: .3 });
      const bt = F.brow; line([[L * (az0 - .12), 1.44 - bt], [L * az0, 1.4], [L * (az0 + .13), 1.43 + bt]], F.browW, shade(s.hair.c, .8), { nu: 5 });
      dot(.62, 1.9, .1, .06, .02, F.blush, .992, { pat: P.skin, d: .3 });
    }
    const n = hp(0, 1.77, R * .995); M.sup(n[0], n[1], n[2], R * .042, R * .036, R * .05, 1, 1, { c: shade(s.skin, .94), pat: P.skin, w: hd, seg: .6, d: .3 });
    const my = s.beard && s.beard !== 'full' ? 2.03 : 1.97, lip = F.lip;
    if (F.mouth === 'open') { M.grid(12, 5, (u, v) => { const a = lerp(-.15, .15, u); return hp(a, my - .03 + v * .15 * Math.sqrt(Math.max(0, 1 - Math.pow(a / .15, 2))), R * (1.006 + .008 * Math.sin(v * PI))); }, { c: 0x8f2f38, pat: P.eye, w: hd, mu: 6, mv: 2 }); }
    else if (F.mouth === 'o') { const p = hp(0, my + .02, R * .99); M.sup(p[0], p[1], p[2], R * .038, R * .045, R * .025, 1, 1, { c: 0x8f3a3f, pat: P.eye, w: hd, seg: .6 }); }
    else if (F.mouth === 'cat') for (const L of sides) line([[0, my - .01], [L * .05, my + .035], [L * .1, my - .015]], .014, lip);
    else { const d = { smile: .05, grin: .075, flat: .0, pout: -.03 }[F.mouth], w = F.mouth === 'grin' ? .19 : .12; line([[-w, my - d * .6], [0, my + d], [w, my - d * .6]], .017, lip); }
  }
  function face() {
    const g = s.glasses, patch = (a1, p0, p1, off, o, shp) => M.grid(12, 8, (u, v) => { let a = lerp(-a1, a1, u), p = lerp(p0, p1, v); if (shp) [a, p] = shp(a, p, u, v); const ed = u < .01 || u > .99 || v < .01 || v > .99; return hp(a, p, R * (1 + (ed ? -.005 : off))); }, X({ w: hd, mu: 6, mv: 4 }, o));
    if (g) {
      const fr = { c: g.c, pat: g.metal ? P.metal : P.leather, w: hd }, rw = R * .25, y = headY - R * .06, z = R, th = R * .03, sq = g.k === 'square';
      for (const L of sides) {
        const yaw = L * .3, P0 = (a, k) => { const x = spow(Math.sin(a), sq ? .45 : 1) * rw * k, Y = spow(Math.cos(a), sq ? .45 : 1) * rw * (sq ? .72 : .92) * k; return [L * R * .33 + x * Math.cos(yaw), y + Y, z - Math.sin(yaw) * x - R * .02]; };
        M.grid(24, 5, (u, v) => { const b = v * TAU, p = P0(u * TAU, 1 + th / rw * Math.cos(b)); p[2] += th * Math.sin(b); return p; }, X({ closed: 1, mu: 10, mv: 3 }, fr));
        if (g.sun) M.grid(16, 1, (u, v) => P0(u * TAU, v), { c: 0x15161c, pat: P.leather, w: hd, mu: 8 });
        M.tube([[L * R * .57, y + .004, z - R * .1], [L * R * .92, y + .006, R * .45], [L * R * 1.05, y, -.004]], th * .9, X({ nu: 5, nv: 6 }, fr));
      }
      M.tube([[-R * .1, y, z], [0, y + R * .06, z + R * .03], [R * .1, y, z]], th * .9, X({ nu: 5, nv: 4 }, fr));
    }
    const bh = { c: s.hair.c, c2: shade(s.hair.c, .75), pat: P.hair, su: 1, sv: 1 };
    if (s.mask) { M.grid(30, 22, (u, v) => { // 鼻筋だけ高く、目の下をよけて頬に沿う。ひだ3本とふちの縫い目つき
        const a0 = lerp(-.86, .86, u), t = Math.abs(a0) / .86, a = a0 * (1 - .3 * v * v), top = 1.885 - .13 * gs(a0, .13) - .03 * t * t, bot = 2.5 - .16 * t * t, p = lerp(top, bot, v), ed = u < .01 || u > .99 || v < .01 || v > .99; return hp(a, p, R * (ed ? 1.018 : 1.05 + .035 * gs(a0, .2) * Math.sin(v * PI) + (wr ? .008 * Math.sin(v * 19) * Math.sin(v * PI) : 0) + (v < .06 || v > .94 ? .006 : 0))); }, { c: s.mask, pat: P.nylon, su: .1, sv: .1, w: hd, mu: 8, mv: 5 }); for (const L of sides) for (const p of [1.9, 2.2]) M.tube([hp(L * .7, p, R * 1.02), hp(L * 1.1, lerp(p, 1.78, .5), R * 1.02), hp(L * 1.45, 1.7, R * 1.05)], R * .014, { c: 0xffffff, w: hd, nu: 4, nv: 5, d: .8 }); }
    else if (s.beard === 'full') patch(1.25, 1.8, 2.75, .035, bh, (a, p, u, v) => [a, p + .28 * gs(a, .32) * (1 - v)]);
    else if (s.beard) { patch(.36, 1.8, 1.93, .04, bh, (a, p) => [a, p + .72 * a * a]); if (s.beard === 'goatee') patch(.2, 2.12, 2.4, .045, bh); }
    if (s.earphone) for (const L of sides) { M.sup(L * R * 1.1, headY - R * .06, .004, R * .05, R * .05, R * .05, 1, 1, { c: 0xffffff, pat: P.leather, w: hd, d: .8, seg: .6 }); M.sup(L * R * 1.11, headY - R * .16, .008, R * .025, R * .09, R * .025, .6, 1, { c: 0xffffff, pat: P.leather, w: hd, d: .8, seg: .5 }); }
    if (s.headphone) { const c = s.headphone, r = R * 1.18; M.tube([-1.5, -1, -.5, 0, .5, 1, 1.5].map(a => [Math.sin(a) * r, headY + Math.cos(a) * r * 1.02, 0]), R * .055, { c, pat: P.leather, w: hd, flat: 1.6, nu: 8, nv: 18 }); for (const L of sides) { M.sup(L * R * 1.14, headY - R * .05, 0, R * .13, R * .28, R * .26, .6, 1, { c, pat: P.leather, w: hd }); M.sup(L * R * 1.24, headY - R * .05, 0, R * .06, R * .18, R * .17, .6, 1, { c: shade(c, 1.4), pat: P.metal, w: hd, d: .8 }); } }
    if (s.earring) for (const L of sides) M.sup(L * R * 1.06, headY - R * .32, 0, R * .035, R * .07, R * .035, 1, 1, { c: 0xe8c565, pat: P.metal, w: hd, d: .8, seg: .5 });
    if (s.headdress) { M.grid(60, 3, (u, v) => { const a = lerp(-1.45, 1.45, u), w = (v - .5) * R * .34 * (1 + .2 * Math.sin(u * 60)), r = R * 1.19 + .004 * Math.sin(u * 90); return [Math.sin(a) * r, headY + Math.cos(a) * r, R * .16 + w]; }, { c: s.headdress, w: hd, pat: P.nylon }); ribbon(R * .78, headY + R * .92, R * .2, R * .34, s.accent, 0); }
    if (s.clip) { const p = hp(.95, .95, R * 1.16); M.sup(p[0], p[1], p[2], R * .15, R * .05, R * .05, .6, .6, { c: s.clip, pat: P.leather, w: hd, d: .8, rot: [0, .9, .5], seg: .6 }); }
  }
  function hat(h) {
    const c = h.c, r = R * 1.16, cl = { c, c2: h.c2, pat: h.pat, w: hd };
    /* 目が隠れないように、つばの前だけを持ち上げる */
    const tilt = { sun: .3, bucket: .25, fedora: .15 }[h.k] || 0, up = p => { const q2 = Math.max(0, p[2]) / R; p[1] += R * tilt * q2 * q2 / (q2 + .4); return p; };
    const dome = (rr, p1, ry, dy, o) => M.grid(36, 14, (u, v) => { const a = u * TAU - PI, in2 = v > .95, po = (in2 ? 1 : v / .95) * p1, k = in2 ? .93 : 1; return up([Math.sin(po) * Math.sin(a) * rr * k, headY + dy + Math.cos(po) * rr * ry, Math.sin(po) * Math.cos(a) * rr * k]); }, X({ closed: 1, su: 1, sv: .3, mu: 12, mv: 5 }, cl, o));
    const brim = (w, dr, dy, wv) => M.grid(40, 5, (u, v) => { const a = u * TAU, r2 = r + w * v; return up([Math.sin(a) * r2, headY + dy - dr * v + (wv || 0) * Math.sin(a * 3 + 1) * v, Math.cos(a) * r2]); }, X({ closed: 1, su: 1.2, sv: w, mu: 14, mv: 2 }, cl));
    const hband = (dy, hh, c2) => M.grid(36, 2, (u, v) => { const a = u * TAU; return up([Math.sin(a) * r * 1.02, headY + dy + v * hh, Math.cos(a) * r * 1.02]); }, { closed: 1, c: c2, w: hd, mu: 12 });
    if (h.k === 'cap') {
      /* 前つばの帽子。頭に沿う深さ、額から自然に反るつば、裏地と縫い目 */
      const cr = R * 1.12, yb = -.02, crown = (a, p) => { const fr = Math.max(0, Math.cos(a)); p *= 1 - .16 * fr; const k = cr * (1 + .035 * fr * Math.sin(p)); return [Math.sin(p) * Math.sin(a) * k, headY + R * (yb + .1) + Math.cos(p) * cr * 1.0 + .012 * fr * Math.sin(p * 2), Math.sin(p) * Math.cos(a) * k]; };
      M.grid(48, 20, (u, v) => { const in2 = v > .95, p = (in2 ? 1 : v / .95) * 1.5, q2 = crown(u * TAU - PI, p); return in2 ? [q2[0] * .93, q2[1], q2[2] * .93] : q2; }, X({ closed: 1, su: 1, sv: .3, mu: 14, mv: 6 }, cl));
      M.grid(40, 3, (u, v) => { const q2 = crown(u * TAU - PI, lerp(1.4, 1.505, v)); return [q2[0] * 1.012, q2[1], q2[2] * 1.012]; }, { closed: 1, c: shade(c, .86), w: hd, mu: 14 });
      const bc = h.c2 || shade(c, .92), BA = .92, peak = (u, v, dy) => { const t = (u - .5) * 2, a = t * BA, q2 = crown(a, 1.5), l = R * .52 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.6)), .6) * v; return [q2[0] * (1 - .1 * v), q2[1] - R * .1 * t * t * (.35 + .65 * v) - R * .08 * v * v + R * .035 * v + dy, q2[2] + l]; };
      M.grid(28, 12, (u, v) => peak(u, v, .0035), { c: bc, pat: h.pat, c2: c, su: .2, sv: .1, w: hd, mu: 8, mv: 3 }); M.grid(28, 12, (u, v) => peak(u, v, -.0025), { c: shade(bc, .75), w: hd, mu: 8, mv: 3 }); M.grid(28, 2, (u, v) => { const q2 = peak(u, 1, .0035 - .006 * v); q2[2] += .0015 * Math.sin(v * PI); return q2; }, { c: bc, w: hd, mu: 8 });
      for (const e of [.35, .55, .75]) M.grid(28, 1, (u, v) => peak(lerp(.08, .92, u), e + v * .012, .0042), { c: shade(bc, .72), w: hd, d: 1 });
      M.sup(0, headY + R * (yb + .1) + cr + .002, 0, .0075, .0045, .0075, 1, 1, { c: shade(c, .8), w: hd, d: .8, seg: .6 });
      for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + .52; M.tube([.05, .4, .8, 1.2, 1.4].map(p => crown(a, p).map((q2, k) => k === 1 ? q2 + .0004 : q2 * 1.003)), .0014, { c: shade(c, .7), w: hd, nu: 5, nv: 14, d: .8 }); const e = crown(a + .52, .72); M.sup(e[0], e[1], e[2], .0045, .003, .0045, .5, 1, { c: shade(c, .6), w: hd, seg: .5, d: 1 }); }
      if (h.logo !== undefined) M.grid(12, 12, (u, v) => { const q2 = crown((u - .5) * .62, lerp(1.27, .74, v)); return [q2[0] * 1.012, q2[1] + .001, q2[2] * 1.014]; }, { c, c2: h.lc || 0xffffff, pat: P.decal, ex: h.logo, w: hd });
    }
    if (h.k === 'beanie') { dome(r * 1.01, 1.32, 1.1, .006, { pat: P.knit }); M.grid(36, 4, (u, v) => { const a = u * TAU, r2 = r * (1.03 + .035 * Math.sin(v * PI)); return [Math.sin(a) * r2, headY + .015 + R * .2 * Math.max(0, Math.cos(a)) + v * R * .34, Math.cos(a) * r2]; }, { closed: 1, c: shade(c, .9), pat: P.knit, su: 1.1, sv: .06, w: hd, mu: 12 }); if (h.pom) M.sup(0, headY + r * 1.22, 0, R * .24, R * .24, R * .24, 1, 1, { c: h.pom, pat: P.wool, w: hd }); }
    if (h.k === 'bucket') { M.grid(36, 10, (u, v) => { const a = u * TAU, k = v < .4 ? Math.sin(v / .4 * PI / 2) : 1, e = v < .4 ? 0 : (v - .4) / .6, r2 = r * (.88 + .14 * e) * k; return up([Math.sin(a) * r2, headY + r * (1.04 - .06 * k * k) - e * r * .72, Math.cos(a) * r2]); }, X({ closed: 1, su: 1, sv: .25, mu: 12, mv: 5 }, cl)); brim(R * .38, R * .2, r * .26); hband(r * .26, .006, shade(c, .8)); }
    if (h.k === 'sun') { cl.pat = P.knit; dome(r, 1.45, .95, .01); brim(R * .72, R * .16, r * .12, .008); hband(r * .13, R * .2, h.c2); }
    if (h.k === 'hunting') { dome(r * 1.02, 1.4, .82, .035); M.sup(0, headY + r * .36, r * .72, R * .72, R * .1, R * .6, .8, .9, X({ rot: [.05, 0, 0] }, cl)); }
    if (h.k === 'fedora') { cl.pat = P.wool; dome(r * .99, 1.42, 1.08, .008); brim(R * .42, -R * .02, r * .14, .006); hband(r * .14, R * .22, h.c2); }
    if (h.k === 'hachi') {
      /* 髪を押さえて巻く。布のしわと、後ろの結び目つき */
      const band = (a, v, e) => hp(a, 1.13 + .06 * Math.cos(a) * -1 + (.5 - v) * .3, R * 1.095 + e), kn = band(PI, .5, .006);
      M.grid(60, 10, (u, v) => { const a = u * TAU - PI, ed = v < .02 || v > .98; return band(a, v, ed ? -R * .03 : .0008 + (wr ? .0011 * Math.sin(v * 13 + Math.sin(a * 3) * 1.2) * (1 - gs(a, .4)) : 0)); }, { closed: 1, c, pat: P.plain, su: .6, sv: .05, w: hd, mu: 14, mv: 3 });
      M.grid(10, 10, (u, v) => band((u - .5) * .34, lerp(-.02, 1.02, v), .0032), { c, c2: h.c2, pat: P.decal, ex: h.logo, w: hd });
      M.sup(kn[0], kn[1], kn[2], R * .1, R * .12, R * .075, .9, .9, { c: shade(c, .93), w: hd, seg: .8 });
      for (const L of sides) { M.sup(kn[0] + L * R * .13, kn[1] + R * .02, kn[2] + .002, R * .12, R * .07, R * .04, .9, .8, { c: shade(c, .97), w: hd, seg: .7, rot: [0, 0, L * .35] }); M.tube([kn, [L * R * .16, kn[1] - R * .35, kn[2] - R * .12], [L * R * .24, kn[1] - R * .75, kn[2] - R * .1], [L * R * .3, kn[1] - R * 1.1, kn[2] - R * .04]], v => R * .1 * (.55 + .45 * Math.min(1, v * 3)), { c, flat: .16, w: hd, nu: 10, nv: 16 }); }
    }
  }

  /* ================= 胴の服 ================= */
  const armR = y => { const k = clamp((armY - y) / (armY - wrY), 0, 1); return (k < .5 ? lerp(.05, .041, k * 2) : lerp(.041, .031, k * 2 - 1)) * sc * lerp(1, wf, .7) * (f ? .88 : 1); };
  function torsoCloth(o) {
    const off = o.off, t0 = o.len, t1 = o.top || 1.045, fl = o.flare || 0, cr = o.crease === undefined ? 1 : o.crease, gap = o.gap, w = t0 < -.12 ? wSk : wTor, hem = gap ? gap(t0) : 0;
    const T = (a, t, e) => { let d = off + (o.loose || 0) * sm(.95, .3, t); if (o.tuck) d = lerp(.003, d, sm(.45, .56, t)); if (o.puff) d *= t > .98 ? .7 : .55 + .45 * Math.pow(Math.abs(Math.sin((t - t0) * PI * o.puff)), .55); d += crease(a, t, o.tuck && t < .54 ? 0 : cr) + (o.fold && t < .3 ? o.fold * Math.sin(a * 9 + seed) * sm(.3, t0, t) : 0); if (!o.tuck && t < .42) d = Math.max(d, .0155 + (o.gap ? .004 : 0) + (s.bottom.k === 'skirt' ? 0 : .014 * sm(.16, -.03, t))); return S(a, t, d + (e || 0), fl); };
    M.grid(44, Math.round((26 + Math.max(0, -t0) * 30) * (o.puff ? 1.7 : 1)), (u, v) => {
      const e = v < .03 ? 0 : (v - .03) / .97, t = lerp(t0, t1, e); let a = u * TAU - PI, inn = v < .03 ? -.010 : 0;
      if (gap) { const g = gap(t); a = g + clamp((u - .025) / .95, 0, 1) * (TAU - 2 * g); if (u < .025 || u > .975) inn = -.011; }
      return T(a, t, inn);
    }, { closed: !gap, c: o.c, c2: o.c2, pat: o.pat, su: TAU * .15 * sc, sv: (t1 - t0) * tor, w, mu: 12, mv: 7 });
    surf = T; outer = Math.max(outer, off + (o.loose || 0) * .6);
    const pw = o.sleeve ? 1.75 : 1.2, pr = (cell, a0, wd, tb, tt, c) => M.grid(14, 14, (u, v) => T(a0 + (u - .5) * wd, lerp(tb, tt, v), .0035), { c: o.c, c2: c, pat: P.decal, ex: cell, w: wTor, mu: 6, mv: 5 });
    if (o.print !== undefined) pr(o.print, 0, pw, o.sleeve ? .46 : .56, .87, o.pc); if (o.logo !== undefined) pr(o.logo, .55, .4, .74, .84, o.pc); if (o.back !== undefined) pr(o.back, PI, 1.9, .36, .87, o.bc || o.pc);
    const ringG = (ta, tb, e, oo) => M.grid(44, 4, (u, v) => { const g = Math.max(hem, gap ? .02 : 0); return T(g + u * (TAU - 2 * g), lerp(ta, tb, v), e(v)); }, X({ closed: !gap, w, mu: 12 }, oo));
    if (o.rib) ringG(t0 - .01, t0 + .09, v => -.004 + .007 * Math.sin(v * PI), { c: o.ribc || shade(o.c, .9), pat: P.knit, su: 1, sv: .05 });
    if (o.hemLine) ringG(t0 + .03, t0 + .045, () => .0022, { c: o.hemLine, d: .8 });
    const pt0 = o.tuck ? Math.max(.5, t0 + .02) : t0 + .02, pt1 = o.vtop || .99;
    if ((o.placket || o.zip) && !gap) M.grid(4, 22, (u, v) => T((u - .5) * .17, lerp(pt0, pt1, v), .0035 * (u > .05 && u < .95 ? 1 : .1)), { c: shade(o.c, o.zip ? .8 : 1.04), c2: o.c2, pat: o.zip ? 0 : o.pat, su: .03, sv: (pt1 - pt0) * tor, w });
    if (o.zip) { M.grid(2, 40, (u, v) => T((u - .5) * .05, lerp(pt0, pt1, v), .006 + .001 * Math.sin(v * 260)), { c: 0xc8ccd2, pat: P.metal, w, d: .8 }); const z = T(0, pt1 - .03, .012); M.sup(z[0], z[1] - .012, z[2], .004, .014, .003, .3, .4, { c: 0xd8dade, pat: P.metal, w: wTor, d: .8, seg: .6 }); }
    const btn = (a, t, r, c, m) => { const p = T(a, t, .007); M.sup(p[0], p[1], p[2], r, r, r * .5, .6, 1, { c, pat: m ? P.metal : P.leather, w, d: .8, seg: .5 }); };
    if (o.placket) for (let i = 0; i < 7; i++) { const t = lerp(pt0 + .05, pt1 - .03, i / 6); btn(gap ? gap(t) + .07 : 0, t, o.goldBtn ? .0085 : .0055, o.btn || 0xf4f0e6, o.goldBtn); }
    if (o.suitBtn) for (const t of [o.vb - .04, o.vb - .2]) btn(.06, t, .0095, shade(o.c, .55));
    if (o.pocket) for (const sd of o.pocket === 2 ? sides : [1]) { M.grid(6, 7, (u, v) => T(sd * .62 + (u - .5) * .55, lerp(.6, .745, v) - .012 * Math.sin(u * PI) * (1 - v), u < .01 || u > .99 || v < .01 ? .0005 : .005), { c: o.c, c2: o.c2, pat: o.pat, su: .08, sv: .08, w: wTor, d: .8 }); if (o.flap) M.grid(6, 3, (u, v) => T(sd * .62 + (u - .5) * .58, lerp(.70, .752, v), v > .9 ? .003 : .008), { c: shade(o.c, .93), pat: o.pat, w: wTor, d: .8 }); }
    if (o.lowPocket) for (const sd of sides) M.grid(7, 5, (u, v) => T(sd * .85 + (u - .5) * .62, lerp(o.lowPocket, o.lowPocket + .05, v), v < .1 || v > .95 || u < .05 || u > .95 ? .001 : .008), { c: shade(o.c, .9), c2: o.c2, pat: o.pat, su: .08, sv: .03, w, d: .8 });
    if (o.kanga) M.grid(16, 8, (u, v) => T((u - .5) * 2 * (.9 - .28 * sm(.35, 1, v)), lerp(.06, .34, v), u < .02 || u > .98 || v > .98 ? .001 : .012), { c: shade(o.c, .95), pat: o.pat, w: wTor, su: .2, sv: .12 });
    if (o.yoke) M.grid(26, 1, (u, v) => T(lerp(PI * .56, PI * 1.44, u), .87 + v * .012, .0025), { c: shade(o.c, .82), w: wTor, d: .8 });
    if (o.eri) for (const L of sides) M.grid(3, 26, (u, v) => { const t = lerp(t0 + .01, 1.0, v); return T(L * (gap(t) - .02 + u * .3), t, u < .02 || u > .98 ? .001 : .007); }, { c: o.eri, w });
    if (o.bib) { M.grid(18, 12, (u, v) => S((u - .5) * lerp(2.3, 1.5, v), lerp(.44, .8, v), off + (u < .02 || u > .98 || v > .97 ? -.006 : .001)), { c: o.c, pat: o.pat, su: .25, sv: .18, w: wTor, mu: 6, mv: 4 }); M.grid(8, 6, (u, v) => S((u - .5) * .9, lerp(.58, .73, v), off + (u < .05 || u > .95 || v < .05 ? .001 : .006)), { c: shade(o.c, 1.1), pat: o.pat, su: .1, sv: .08, w: wTor, d: .3 }); for (const L of sides) { strap(v => v < .45 ? [L * lerp(.62, .7, v / .45), lerp(.74, .94, v / .45)] : [L * lerp(.7, 2.75, sm(.45, .75, v)), v < .75 ? .94 + .06 * Math.sin((v - .45) / .3 * PI) : lerp(.94, .5, (v - .75) / .25)], .036 * sc, .004, { c: o.c, pat: o.pat, off: off - .004 }); const p = S(L * .62, .755, off + .008); M.sup(p[0], p[1], p[2], .012, .014, .004, .4, .6, { c: 0xd9b25a, pat: P.metal, w: wTor, d: .3, seg: .6 }); } }
    if (o.sleeve) for (const L of sides) sleeve(L, o);
  }
  function sleeve(L, o) {
    const y1 = lerp(armY, wrY + .006, o.sleeve), top = armY + (.052 * sc + o.off) * .98, wide = o.wide || 0, off = o.off * .85, lo = (o.loose || 0) * .3, pf = o.puff, dh = .05 * sc + off;
    M.grid(22, Math.round((6 + 24 * o.sleeve) * (pf ? 1.7 : 1)), (u, v) => {
      const a = u * TAU, end = v > .96, e = end ? 1 : v / .96, y = lerp(top, y1, e), dk = clamp((top - y) / dh, 0, 1), dome = Math.sqrt(dk * (2 - dk)), ar = armR(Math.min(y, armY));
      let r = (ar + (off + lo) * (pf ? .45 + .55 * Math.pow(Math.abs(Math.sin(e * PI * pf)), .55) : 1) + wide * e * e) * dome;
      if (o.puffS) r += o.puffS * Math.sin(clamp(e * 1.05, 0, 1) * PI) * dome + (wr ? .003 * Math.sin(a * 9) : 0) * e * (o.cuff ? sm(.98, .7, e) : 1);
      if (wr && o.sleeve > .6) r += .0045 * Math.sin((y - elbY) * 150 + Math.cos(a + 1) * 2.4 + seed) * gs(y - elbY, .07) * (.6 + .4 * Math.cos(a)) + .003 * Math.sin((y - wrY) * 190 + Math.sin(a) * 2) * gs(y - wrY - .04, .04) * (o.cuff ? sm(y1 + .03, y1 + .07, y) : 1); if (o.cuff) r -= .0035 * sm(y1 + .055, y1 + .035, y);
      if (end) r -= .009; return [L * (D.shA - .034 * sc * Math.pow(1 - clamp((top - y) / (dh * 1.7), 0, 1), 1.5)) + Math.sin(a) * r, y, Math.cos(a) * r * .98 - .004];
    }, { closed: 1, c: o.c, c2: o.c2, pat: o.pat, su: TAU * .05, sv: top - y1, w: wArm(L > 0), mu: 8, mv: 5 });
    if (o.cuff) M.grid(22, 3, (u, v) => { const a = u * TAU, y = y1 - .003 + v * .045, r = armR(y) + off + lo + wide + .001 + .004 * Math.sin(v * PI); return [L * D.shA + Math.sin(a) * r, y, Math.cos(a) * r * .98 - .004]; }, { closed: 1, c: o.cuffc || shade(o.c, .9), c2: o.c2, pat: o.cuff === 'rib' ? P.knit : o.pat, su: .3, sv: .045, w: wArm(L > 0), mu: 8, mv: 2 });
    D.slv = Math.max(D.slv, off + lo);
  }
  /* 体の表面に沿わせる帯。path(v)->[角度,高さ] */
  function strap(path, w, th, o) {
    const off = (o.off === undefined ? outer : o.off) + .003;
    M.grid(o.nu || 4, o.nv || 30, (u, v) => {
      const at = x => { x = clamp(x, 0, 1); const [a, t] = path(x); const lf = .004 + (o.lift ? o.lift(x) : 0) + (s.top[s.top.length - 1].tuck ? .016 * sm(.56, .47, t) + (b.k === 'skirt' ? .07 * sm(.45, .1, t) : 0) : 0); return o.off === undefined ? surf(a, t, lf) : S(a, t, off + lf); }, [a, t] = path(v), p = at(v), p0 = at(v - .02), p1 = at(v + .02);
      let tx = p1[0] - p0[0], ty = p1[1] - p0[1], tz = p1[2] - p0[2], nx = Math.sin(a) + 1e-4, ny = .9 * sm(.88, 1, t), nz = Math.cos(a), l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l; l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      let bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx; l = Math.hypot(bx, by, bz) || 1;
      const e = (u - .5) * w * (o.wf ? o.wf(v) : 1) / l, h = th * (u < .01 || u > .99 ? -.6 : 1); return [p[0] + bx * e + nx * h, p[1] + by * e + ny * h, p[2] + bz * e + nz * h];
    }, X({ w: wTor, su: w, sv: 1, mv: 10, mu: 2 }, o));
  }
  const loopPath = (a0, t0, top) => v => { const m = v < .5 ? v * 2 : (1 - v) * 2; return [(v < .5 ? 1 : -1) * lerp(a0, PI, sm(.45, 1, m)), lerp(t0, top, sm(0, .65, m))]; };
  function bow(p, r, c, bp) { for (const L of sides) { M.sup(p[0] + L * r * .55, p[1], p[2] + .002, r * .5, r * .3, r * .14, .8, .7, { c, pat: bp || P.nylon, w: wTor, warp: (a, b, d) => [a, b * (.4 + .6 * clamp((a * L / (r * .5) + 1) / 2, 0, 1)), d] }); M.tube([[p[0], p[1], p[2]], [p[0] + L * r * .3, p[1] - r * .6, p[2] + .004], [p[0] + L * r * .36, p[1] - r * 1.25, p[2] + .004]], r * .11, { c: shade(c, .9), pat: bp || P.nylon, flat: .3, w: wTor, nu: 6, d: .3 }); } M.sup(p[0], p[1], p[2] + .004, r * .13, r * .15, r * .13, .8, .8, { c: shade(c, .85), pat: bp ? P.mcD : 0, w: wTor, seg: .6 }); }
  function collar(o) {
    const k = o.collar || 'crew', off = o.off, c = o.colc || o.c, cp = { c, c2: o.c2, pat: o.colp === undefined ? o.pat : o.colp, w: wTor, su: .4, sv: .05, mu: 12 }, nr = .056 * sc + .010 + off * .45, ny = yT(1.03);
    if (k === 'crew') M.grid(30, 5, (u, v) => { const a = u * TAU, b = v * TAU, r = nr + .008 + .006 * Math.cos(b); return [Math.sin(a) * r * 1.12, ny - .006 - Math.cos(a) * .013 + .008 * Math.sin(b), Math.cos(a) * r * 1.02 - .004]; }, { closed: 1, c: o.neckc || shade(c, .93), pat: P.knit, su: .5, sv: .02, w: wTor, mu: 12, mv: 3 });
    if (k === 'turtle') M.grid(30, 10, (u, v) => { const a = u * TAU, e = v < .6 ? v / .6 : 1 - (v - .6) / .4 * .55, r = nr * .98 + (v < .6 ? 0 : .009); return [Math.sin(a) * r, ny - .012 + e * .055 * sc, Math.cos(a) * r - .004]; }, { closed: 1, c, pat: P.knit, su: .5, sv: .1, w: wTor, mu: 12 });
    if (k === 'stand') M.grid(30, 5, (u, v) => { const a = .12 + u * (TAU - .24), r = nr * 1.02 + .002 + v * .003 + (o.puff ? .012 * Math.sin(v * PI) : 0); return [Math.sin(a) * r * 1.02, ny - .012 + v * (o.puff ? .06 : .042) * sc, Math.cos(a) * r - .004]; }, cp);
    if (k === 'shirt' || k === 'polo' || k === 'open') { const g = k === 'open' ? .5 : .14, ln = k === 'polo' ? .036 : .04; M.grid(34, 7, (u, v) => { const a = g + u * (TAU - 2 * g), fr = gs(Math.min(u, 1 - u), .16), e = v < .35 ? v / .35 : 1, d = v < .35 ? 0 : (v - .35) / .65, r = nr * .98 + (v < .35 ? 0 : .004 + d * (.022 + .012 * fr)), aa = a + (u < .5 ? 1 : -1) * fr * d * (k === 'open' ? .55 : .3); return [Math.sin(aa) * r * 1.03, ny - .008 + e * .034 * sc - d * (ln + .026 * fr) * sc, Math.cos(aa) * r - .004 + d * fr * .008]; }, X({}, cp, { mu: 14, mv: 4 })); }
    if (k === 'lapel' || k === 'wide') {
      const g = o.gap, W2 = k === 'wide' ? .5 : .4, c1 = shade(c, 1.09);
      for (const L of sides) M.grid(8, 28, (u, v) => { const t = lerp(o.vb, .965, v), w = W2 * Math.pow(Math.sin(clamp(v * 1.02 + .03, 0, 1) * PI * .62), .9) * (v > .72 && v < .77 ? .35 : v > .77 ? .9 : 1); return surf(L * (g(t) - .012 + u * w), t, u < .02 ? .001 : u > .98 ? .003 : .006 + .003 * Math.sin(u * PI)); }, X({}, cp, { c: c1, mu: 3, mv: 10 }));
      M.grid(30, 5, (u, v) => { const a0 = g(.965) + .12, a = a0 + u * (TAU - 2 * a0), e = v < .4 ? v / .4 : 1, d = v < .4 ? 0 : (v - .4) / .6, r = nr * 1.03 + .004 + d * .024; return [Math.sin(a) * r * 1.06, ny - .012 + e * .026 - d * .038, Math.cos(a) * r - .006]; }, X({}, cp, { c: c1, mu: 10 }));
    }
    if (k === 'hood') {
      M.grid(34, 12, (u, v) => { const g = .32, a = g + u * (TAU - 2 * g), bk = sm(.9, 2.6, PI - Math.abs(a - PI)), b = v * TAU, r0 = nr + .02 + .02 * bk, rr = (.015 + .022 * bk) * (1 + (wr ? .08 * Math.sin(a * 6 + b) : 0)); return [Math.sin(a) * (r0 + rr * Math.cos(b)) * 1.1, ny - .022 - .008 * bk + rr * 1.35 * Math.sin(b), Math.cos(a) * (r0 + rr * Math.cos(b)) - .006]; }, X({}, cp, { su: .5, sv: .2, mv: 6 }));
      M.sup(0, yT(.9), -dep - off - .03, .115 * sc, .085 * sc, .036, .8, .8, X({}, cp, { mu: 6 }));
      for (const L of sides) M.tube([surf(L * .32, .96, .016), surf(L * .33, .84, .013), surf(L * .34, .72, .010)], .0032, { c: o.cord || 0xf2f0ea, w: wTor, nu: 5, nv: 8, d: .8 });
    }
    if (k === 'sailor') {
      const edge = a => Math.cos(a) < 0 ? .7 : lerp(.7, .5, sm(0, 1, Math.cos(a)));
      M.grid(48, 8, (u, v) => { const a = u * TAU; return surf(a, lerp(1.03, edge(a), v), v > .98 ? .001 : .005); }, { closed: 1, c: o.colc, w: wTor, mu: 14 });
      for (const d of [.035, .06]) M.grid(48, 1, (u, v) => { const a = u * TAU; return surf(a, edge(a) + d + v * .01, .0065); }, { closed: 1, c: 0xf4f4f4, w: wTor, d: .8 }); bow(surf(0, .6, .012), .075 * sc, o.bow);
    }
    if (k === 'frill') { M.grid(90, 5, (u, v) => { const a = u * TAU, r = nr * .98 + .004 + v * .03 + .006 * v * Math.sin(a * 16); return [Math.sin(a) * r * 1.05, ny + .012 - v * .026, Math.cos(a) * r - .004]; }, { closed: 1, c: o.colc, pat: P.nylon, w: wTor, k: .6, mu: 24 }); for (const L of sides) M.grid(3, 40, (u, v) => surf(L * (.16 + u * .14 + .03 * Math.sin(v * 40) * u), lerp(.55, .98, v), .004 + .008 * u), { c: o.colc, pat: P.nylon, w: wTor, d: .8 }); bow(surf(0, .93, .024), .075 * sc, s.accent, s.accentP && P.mcL); }
    if (o.tie) { M.grid(6, 18, (u, v) => { const w = lerp(.030, .052, sm(0, .85, v)) * (v > .9 ? (1 - v) / .1 : 1) * sc, p = S(0, lerp(.985, .3, v), off + .010); return [p[0] + (u - .5) * w, p[1], p[2] - Math.abs(u - .5) * .008]; }, { c: o.tie, c2: o.tie2, pat: o.tiep, su: .05, sv: .4, w: wTor, mu: 2 }); const p = S(0, .985, off + .012); M.sup(p[0], p[1], p[2], .017 * sc, .016 * sc, .010, .7, .7, { c: shade(o.tie, .92), w: wTor, seg: .7 }); }
    if (o.bowtie) bow(S(0, .965, off + .014), .055 * sc, o.bowtie);
  }

  /* ================= 腕・手 ================= */
  const bare = !s.top.some(l => l.sleeve > .8);
  for (const L of sides) {
    const kind0 = q >= .6;
    if (bare) M.grid(16, 18, (u, v) => { const a = u * TAU, y = lerp(armY + .02, wrY - .002, v), k = sm(wrY + .15 * sc, wrY + .004, y), r = lerp(armR(y) * (y > armY - .02 ? .9 : 1), (kind0 && v > .97 ? .0196 : .0209) * sc * (f ? .92 : 1.03), k); return [L * D.shA + Math.sin(a) * r, y, Math.cos(a) * r - .004 * (1 - k)]; }, X({ closed: 1, w: (x, y) => { if (y > wrY + .03 * sc) return wArm(L > 0)(x, y); const k = sm(wrY + .03 * sc, wrY - .008 * sc, y), e = L > 0 ? 6 : 9; return [e, 1 - k, e + 1, k]; }, mu: 7, mv: 6 }, sk)); // 手首へ向けて細くして、手となめらかにつなぐ
    hand(L);
  }
  /* 手。grip=握る  phone=スマホを持つ  rest=自然に下ろす。座標は [手のひら側, 下, 前] */
  function hand(L) {
    const w = L > 0 ? 7 : 10, h = sc * (f ? .92 : 1.03), x0 = L * D.shA, sp = s.pose, kind = L < 0 && ac.phone !== undefined ? 'phone' : ac.sign || (L > 0 ? ac.brief || ac.shopper || ac.light2 || /^strap$/.test(sp) : ac.light || ac.hold || ac.fan !== undefined || ac.cane || ac.trolley || /^strap/.test(sp)) ? 'grip' : L < 0 && s.hand === 'peace' ? 'peace' : L > 0 && s.hand === 'open' ? 'open' : 'rest', turn = kind === 'phone';
    const at = ([m, y, z]) => turn ? [x0 - L * m * h, wrY + y * h, z * h] : [x0 - L * m * h, wrY + y * h, z * h], hk = X({ w }, sk);
    /* 手首から手のひら */
    const wrist = (x, y) => { const k = sm(wrY + .03 * sc, wrY - .008 * sc, y); return [w - 1, 1 - k, w, k]; };
    if (q >= .6) { const g = heldHand(kind, q >= 2.05 ? .0018 : q >= 1.5 ? .0026 : q >= .95 ? .0036 : .005), n0 = M.p.length / 3, c = [s.skin >> 16 & 255, s.skin >> 8 & 255, s.skin & 255];
      for (let i = 0; i < g.pos.length; i += 3) { const X = g.pos[i], Y = g.pos[i + 1], Z = g.pos[i + 2], t = turn ? .5 * sm(.026, .046, X * Math.cos(PH) - (Y + .0993) * Math.sin(PH)) : (kind === 'grip' ? .5 * sm(.03, .046, X) : .5 * (kind === 'open' ? sm(-.078, -.106, Y) : sm(-.1, -.14, Y))); const v = at([X, Y, Z]), b = Math.round(wrist(0, v[1])[3] * 255); M.p.push(...v); M.n.push(-L * g.nor[i] * 127, g.nor[i + 1] * 127, g.nor[i + 2] * 127, 0); M.a.push(c[0], Math.round(c[1] * (1 - .09 * t)), Math.round(c[2] * (1 - .1 * t)), sk.pat || 0); M.b.push(c[0], c[1], c[2], sk.ex || 0); M.t.push(X, Y); M.si.push(w, w - 1, 0, 0); M.sw.push(b, 255 - b, 0, 0); }
      for (let i = 0; i < g.ix.length; i += 3) M.ix.push(n0 + g.ix[i], n0 + g.ix[i + (L > 0 ? 2 : 1)], n0 + g.ix[i + (L > 0 ? 1 : 2)]); }
    else M.grid(18, 14, (u, v) => {
      const a = u * TAU, y = lerp(.016, -.082, v), k = v > .86 ? Math.sqrt(Math.max(0, 1 - Math.pow((v - .86) / .14, 2))) : 1, wd = lerp(.0215, .0345, sm(.1, .62, v)) * (1 - .06 * sm(.8, 1, v)), tk = lerp(.0185, .0145, sm(.1, .9, v)) + .004 * gs(v - .45, .25);
      const c = spow(Math.cos(a), .85) * wd * k, d = spow(Math.sin(a), .85) * tk * k, knu = wr && Math.sin(a) < 0 ? .0022 * gs(v - .86, .07) * Math.max(0, Math.sin((c / .034 + 1) * PI * 2 - PI / 2)) : 0;
      return at([d - knu, y, c]);
    }, X({ closed: 1, mu: 7, mv: 4 }, hk));
    /* 手首から前腕。袖の中で手が途切れて浮いて見えないように、奥までつなぐ */
    M.grid(16, 6, (u, v) => { const a = u * TAU, y = lerp(.1, -.004, v), g = q >= .6 ? lerp(.0205, .0165, v) : lerp(.0215, .0195, v); return at(turn ? [-Math.cos(a) * g * 1.04, y, Math.sin(a) * g * .92] : [Math.sin(a) * g * .92, y, Math.cos(a) * g * 1.04]); }, X({ closed: 1, mu: 7, mv: 3 }, sk, { w: wrist }));
    const nailC = s.nail || [16, 8, 0].reduce((o, b) => o | Math.min(255, Math.round((s.skin >> b & 255) * .86 + 255 * .14 * (b === 16 ? 1 : .72))) << b, 0);
    if (q < .6) { if (kind === 'rest' || kind === 'peace' || kind === 'open') M.sup(...at([.006, -.1, 0]), .013 * h, .034 * h, .031 * h, .7, .7, X({ seg: .5 }, hk)); else if (kind === 'grip') M.sup(...at([.02, -.088, 0]), .022 * h, .022 * h, .033 * h, .8, .7, X({ seg: .5 }, hk)); else M.sup(...at([.012, -.072, -.001]), .033 * h, .05 * h, .0125 * h, .8, .7, X({ seg: .5, rot: [0, 0, .7] }, hk)); }
    if (kind === 'rest') { if (q >= .6) for (let i = 0; i < 4; i++) { const l = [.93, 1.04, 1, .84][i], c = .8 + i * .18, n = at([.0148 * c - .0046, [-.066, -.0695, -.068, -.0625][i] - .0715 * l - .0028, [.0245, .0082, -.0082, -.0237][i]]); M.sup(n[0], n[1], n[2], .0017 * h, .0058 * h, .0042 * h, .7, .8, { c: nailC, pat: P.leather, w, seg: .6, d: 1, rot: [0, 0, -L * (.45 + .1 * i)] }); } }
    else if (kind === 'open') { if (q >= .6) for (const [y, z, r] of [[-.0905, .032, .26], [-.0985, .0111, .08], [-.0935, -.0112, -.1], [-.0795, -.0306, -.32]]) { const n = at([-.0058, y, z]); M.sup(n[0], n[1], n[2], .0016 * h, .0062 * h, .005 * h, .8, .85, { c: nailC, pat: P.leather, w, seg: .6, d: 1, rot: [-r, 0, 0] }); } }
    else if (kind === 'peace') { if (q >= .6) for (const [m, y, z, r] of [[-.0032, -.1425, .0388, .09], [-.0038, -.1525, -.0008, -.05]]) { const n = at([m, y, z]); M.sup(n[0], n[1], n[2], .0016 * h, .0062 * h, .0044 * h, .7, .8, { c: nailC, pat: P.leather, w, seg: .6, d: 1 }); } }
    else if (kind === 'grip') { if (q >= .6) { const n = at([.0588, -.0805, .0215]); M.sup(n[0], n[1], n[2], .002 * h, .0066 * h, .0048 * h, .7, .8, { c: nailC, pat: P.leather, w, seg: .6, d: 1, rot: [0, L * .5, L * .3] }); } }
    else if (q >= .6) for (const [a, b, z, x, y, k] of [[-.0425, .0065, .0306, .0046, .0062, .0014]]) { const n = at([...onPh(a, b), z]); M.sup(n[0], n[1], n[2], x * h, y * h, k * h, .7, .8, { c: nailC, pat: P.leather, w, seg: .6, d: 1, rot: [0, .12, -PH] }); }
  }

  /* ================= 下半身 ================= */
  const b = s.bottom, FIT = { wide:[.09, .092, .102], straight:[.083, .066, .062], jogger:[.084, .069, .05], skin:[.071, .05, .034], slim:[.077, .056, .046] };
  const legR = (y, fit) => { const k = clamp((leg - y) / (leg - ankY), 0, 1), T = FIT[fit]; let r = k < .5 ? lerp(T[0], T[1], sm(0, 1, k * 2)) : lerp(T[1], T[2], sm(0, 1, k * 2 - 1)); if (fit === 'skin' || fit === 'slim') r += .009 * gs(k - .68, .14); return r * sc * lerp(1, wf, .85); };
  const legTube = (L, y0, y1, fit, off, o, ext) => M.grid(24, Math.round(10 + (y0 - y1) * 32), (u, v) => {
    const a = u * TAU, end = v > .97, e = end ? 1 : v / .97, y = lerp(y0, y1, e); let r = legR(y, fit) + off - (end ? .008 : 0) - (o.pat !== P.skin && y0 > leg ? .02 * (1 - sm(0, .11, e)) : 0);
    if (ext) r += ext(a, y, e); else if (wr && fit !== 'skin') r += .0028 * Math.sin((y - kneeY) * 120 + Math.cos(a) * 2 + seed) * gs(y - kneeY, .08) + .003 * Math.sin((y - ankY) * 140 + Math.sin(a) * 2.2 + seed) * gs(y - ankY - .03, .06) + .003 * Math.sin((y - leg) * 90 + a * 2) * gs(y - leg + .07, .06);
    return [L * hipX + Math.sin(a) * r, y, Math.cos(a) * r * 1.02 + (o.crease ? .006 * gs(a > PI ? a - TAU : a, .16) : 0) - .006 - (fit === 'skin' || fit === 'slim' ? .008 * gs((leg - y) / leg - .68, .16) : 0)];
  }, X({ closed: 1, su: TAU * .07, sv: y0 - y1, w: wLeg(L > 0), mu: 9, mv: 7 }, o));
  const pelvis = (o, off) => M.grid(36, 14, (u, v) => { const p = S(u * TAU, Math.max(lerp(.47, -.05, Math.min(1, v / .85)), -.05), off); if (v > .85) { const k = 1 - (v - .85) / .15 * .98; return [p[0] * k, p[1] - (1 - k) * .03, p[2] * k]; } return p; }, X({ closed: 1, su: 1, sv: .27, w: wTor, mu: 12, mv: 6 }, o));
  const base = { c: b.c, c2: b.c2, pat: b.pat };
  if (b.k !== 'skirt') {
    pelvis(base, .008);
    const sh = b.k === 'shorts', y1 = sh ? lerp(leg, kneeY, b.len || .85) : ankY + (b.crop || -.004), fit = sh ? 'straight' : b.fit;
    for (const L of sides) {
      const wl = wLeg(L > 0);
      legTube(L, leg + .055 * sc, y1, fit, .005, X({ crease: b.crease }, base), sh ? (a, y, e) => .018 * e + (wr ? .003 * Math.sin(a * 4 + e * 5) : 0) : null);
      if (!sh && !b.crop && b.fit !== 'jogger') { const y2 = y1, hr = a => legR(y2, fit) + .005 + .0012; for (const dy of [.012, .016]) M.grid(30, 1, (u, v) => { const a = u * TAU, r2 = hr(a); return [L * hipX + Math.sin(a) * r2, y2 + dy + v * .0012, Math.cos(a) * r2 * 1.02 - .006]; }, { closed: 1, c: b.pat === P.denim ? 0xc99a55 : shade(b.c, .8), w: wl, d: 1 }); }
      if (b.roll) legTube(L, y1 + .045, y1 - .003, fit, .012, { c: shade(b.c, 1.35), pat: b.pat });
      if (b.fit === 'jogger') legTube(L, y1 + .04, y1 - .004, 'slim', .002, { c: shade(b.c, .85), pat: P.knit });
      const line = (a0, wd, c) => M.grid(2, 20, (u, v) => { const y = lerp(leg - .02, y1 + .03, v), r = legR(y, fit) + .0085, a = a0 + (u - .5) * wd; return [L * hipX + Math.sin(a) * r, y, Math.cos(a) * r - .006]; }, { c, w: wl, d: .8 });
      if (b.stripe) line(L * PI / 2, .32, b.stripe); if (b.pat === P.denim && !sh) line(L * PI / 2 + .1, .03, 0xc99a55);
      if (b.cargo) M.sup(L * (hipX + legR(kneeY + .13 * sc, fit) + .004), kneeY + .13 * sc, 0, .014, .052 * sc, .046 * sc, .35, .4, { c: shade(b.c, .94), w: wl, d: .3 });
      if (b.pat === P.denim || b.chino) M.grid(6, 6, (u, v) => S(PI - L * .62 + (u - .5) * .62, lerp(.06, .25, v) - .02 * Math.sin(u * PI) * (1 - v), u < .02 || u > .98 || v < .02 ? .009 : .013), { c: shade(b.c, 1.06), pat: b.pat, su: .1, sv: .1, w: wTor, d: .8 });
    }
    if (b.belt && !s.top.some(t => !t.tuck && !t.gap && t.len < .39)) { M.grid(40, 3, (u, v) => S(u * TAU, .4 + v * .07, .013 + .002 * Math.sin(v * PI)), { closed: 1, c: b.belt, pat: P.leather, w: wTor, mu: 12 }); const p = S(0, .435, .02); M.sup(p[0], p[1], p[2], .02, .016, .004, .3, .3, { c: 0xd9c27a, pat: P.metal, w: wTor, d: .8, seg: .6 }); }
  } else {
    pelvis({ c: b.tights || shade(b.c, .6) }, .003);
    const cov = Math.min(...s.top.filter(o => !o.tuck).map(o => o.len), .47), yc = yT(Math.min(.47, cov + .06)), y1 = lerp(leg + .02, ankY, b.len), y0 = yT(.47), wavy = (u, a, e) => b.pleat ? b.pleat * (Math.abs((u * 24) % 1 - .5) * 2 - .5) * sm(.05, .5, e) : (b.wav || .02) * Math.sin(a * 8 + seed) * sm(.2, 1, e);
    const SK = (u, y, off) => { const a = u * TAU - PI, e = clamp((yc - y) / (yc - y1), 0, 1), d = clamp((yc - y) / (.55 * sc), 0, 1.6), p = S(a, Math.max(tY(y), .1), .009 + off), k = 1 + b.flare * d * (.55 + .45 * d) + wavy(u, a, e) + (b.tier ? .05 * ((e * b.tier) % 1) : 0); return [p[0] * k, y, p[2] * k]; };
    M.grid(b.pleat ? 96 : 64, 26, (u, v) => SK(u, lerp(y0, y1, v > .97 ? 1 : v / .97), v > .97 ? -.01 : 0), { closed: 1, c: b.c, c2: b.c2, pat: b.pat, su: 1.116, sv: y0 - y1, w: wSk, mu: 20, mv: 7, k: .6 });
    if (b.hem) M.grid(64, 2, (u, v) => SK(u, y1 + .018 + v * .014, .003), { closed: 1, c: b.hem, pat: b.hemP || 0, w: wSk, k: .6, mu: 20 });
    if (b.over) M.grid(96, 12, (u, v) => { const yb = lerp(y0, y1, .4 + .05 * Math.sin(u * TAU * 12)), p = SK(u, lerp(y0, yb, v > .95 ? 1 : v / .95), v > .95 ? .006 : .017 + .012 * v), k = 1 + .05 * v; return [p[0] * k, p[1], p[2] * k]; }, { closed: 1, c: b.c, pat: b.over, su: 1, sv: .1, w: wSk, k: .6, mu: 24 }), M.grid(120, 3, (u, v) => { const yb = lerp(y0, y1, .4 + .05 * Math.sin(u * TAU * 12)), p = SK(u, yb, .03), k = 1.05 + .035 * v * (1 + .5 * Math.sin(u * TAU * 40)); return [p[0] * k, p[1] + .004 - v * .022 * sc, p[2] * k]; }, { closed: 1, c: b.lace, pat: P.mcL, w: wSk, k: .6, mu: 30 });
    if (b.lace) M.grid(120, 4, (u, v) => { const p = SK(u, y1 + .012, -.004), k = 1 + .02 + .05 * v * Math.sin(u * TAU * 26); return [p[0] * k, p[1] - v * .05 * sc, p[2] * k]; }, { closed: 1, c: b.lace, pat: P.nylon, w: wSk, k: .6, mu: 30 });
    if (!s.top.some(o => o.over)) M.grid(40, 2, (u, v) => S(u * TAU, .44 + v * .06, b.over ? .02 : .013), { closed: 1, c: shade(b.c, .85), pat: b.over ? P.mcD : 0, w: wTor, mu: 12 });
  }
  for (const L of sides) {
    if (b.k !== 'pants' || b.crop) legTube(L, b.k === 'pants' ? kneeY - .1 : leg + .04, ankY - .02, 'skin', 0, b.tights ? { c: b.tights, pat: P.nylon } : sk);
    if (s.sock && (b.k !== 'pants' || b.crop)) { const top = lerp(ankY, kneeY, s.sock.h); legTube(L, top, ankY - .03, 'skin', .0035, { c: s.sock.c, pat: P.knit }); if (s.sock.line) legTube(L, top - .012, top - .03, 'skin', .0055, { c: s.sock.line }); if (s.sock.loose) for (let i = 0; i < 4; i++) legTube(L, ankY + .1 - i * .025, ankY + .07 - i * .025, 'skin', .013 + i * .002, { c: s.sock.c, pat: P.knit }, (a, y, e) => .006 * Math.sin(e * PI)); }
    shoe(L);
  }
  function shoe(L) {
    const o = s.shoe, so = o.sole || .022, w = L > 0 ? 13 : 16, x0 = L * hipX, k = sc * (kid ? 1.08 : 1) * (f ? .92 : 1), z0 = -.075 * k, z1 = .165 * k;
    const out = (a, g) => { const c = Math.cos(a), wd = (.043 + .010 * sm(-.6, .5, c) - (o.point ? .016 * sm(.55, 1, c) : 0)) * k + g; return [x0 + L * .006 * sm(0, 1, c) + wd * spow(Math.sin(a), .85), (z0 + z1) / 2 + ((z1 - z0) / 2 + g) * spow(c, .85)]; };
    const rA = legR(ankY, 'skin') + .013, up = (a, e, g) => { const [x, z] = out(a, g), m = Math.pow(e, 1.9); return [lerp(x, x0 + Math.sin(a) * (rA + g), m), so + (ankY + .012 - so) * Math.sin(e * PI / 2) + Math.min(0, g + .003) * .6, lerp(z, Math.cos(a) * (rA + g) * 1.1 - .008, m)]; };
    const sneak = o.lace && !o.point && !o.boot;
    M.grid(48, 14, (u, v) => { const a = u * TAU; if (v < .15) { const [x, z] = out(a, -.001); return [lerp(x0, x, v / .15), 0, lerp(.04, z, v / .15)]; } const e = (v - .15) / .85, bul = .0035 * Math.sin(Math.min(1, e * 1.05) * PI) - (e > .92 ? .003 * (e - .92) / .08 : 0) - .0016 * gs(e - .42, .05), [x, z] = out(a, .0015 + bul), toe = sm(.35, 1, Math.cos(a)) * .007 * (1 - e); return [x, e * so * (1 + (sneak ? .16 * sm(.2, -1, Math.cos(a)) : 0)) + toe, z]; }, { closed: 1, c: o.sc || 0xf2f0ea, pat: P.leather, w, mu: 12, mv: 4 });
    if (wr) M.grid(120, 2, (u, v) => { const [x, z] = out(u * TAU, .0052 + (Math.floor(u * 60) % 2 ? .0006 : 0)); return [x, .0015 + v * .0055 + sm(.35, 1, Math.cos(u * TAU)) * .0065, z]; }, { closed: 1, c: shade(o.sc || 0xf2f0ea, .78), pat: P.leather, w, d: 1 });
    if (o.line) M.grid(60, 2, (u, v) => { const [x, z] = out(u * TAU, .0062); return [x, so * .62 + v * .0035, z]; }, { closed: 1, c: o.line, w, d: .8 });
    const lipE = a => { const c = Math.cos(a); return o.cut ? c > 0 ? lerp(o.cut - .2, o.cut - .1, sm(.25, 1, c)) : lerp(o.cut - .2, .97, sm(-.05, -.8, c)) : 1; }, upper = (g, vm, oo) => M.grid(48, 24, (u, v) => { const a = u * TAU, p = up(a, v * (vm || lipE(a)), g); if (wr && !o.cut) p[1] -= .0022 * Math.sin(p[2] * 330 / k) * gs(v - .42, .16) * sm(.2, .8, Math.cos(a)); return p; }, X({ closed: 1, su: .5, sv: .1, w, mu: 10, mv: 5 }, oo));
    if (o.cut) upper(-.011, 1, b.tights ? { c: b.tights } : s.sock ? { c: s.sock.c } : sk);
    upper(-.002, 0, { c: o.c, pat: o.pat });
    if (o.boot && b.k === 'skirt') M.grid(22, 14, (u, v) => { const a = u * TAU, y = lerp(ankY - .02, ankY + o.boot * sc, v), r = legR(Math.max(y, ankY), 'skin') + .014 - (v > .97 ? .006 : 0) + (wr ? .002 * Math.sin(y * 170 + Math.sin(a)) : 0); return [x0 + Math.sin(a) * r, y, Math.cos(a) * r * 1.03 - .008]; }, { closed: 1, c: o.c, pat: o.pat, w: wLeg(L > 0), mu: 9 });
    const on = (a, e, dy) => { const p = up(a, e, 0), q2 = up(a, Math.min(1, e + .04), 0), tz = q2[2] - p[2], ty = q2[1] - p[1], l = Math.hypot(tz, ty) || 1; return [p[0] + Math.sin(a) * dy * .5, p[1] + Math.abs(tz) / l * dy + dy * .3, p[2] + Math.cos(a) * ty / l * dy]; };
    const cord = (pts, r, c, d) => M.tube(pts, r, { c, w, nu: 7, nv: 12, d, pat: o.pat });
    /* 足の上に貼る部品。向きaと高さeの範囲で切り出す */
    const plate = (fa, e0, e1, th, c, oo) => M.grid(16, 12, (u, v) => { const ed = u < .01 || u > .99 || v < .01 || v > .99, e = lerp(e0, e1, v); return on(fa(u, v), e, ed ? -.0006 : th); }, X({ c, pat: o.pat || P.leather, w, su: .06, sv: .06, d: .8 }, oo));
    if (o.lace) {
      const dk = shade(o.c, .8); plate((u, v) => (u - .5) * lerp(.74, .5, v), .5, .995, .0018, sneak ? shade(o.c, .92) : dk); // ベロ
      for (const e of sides) { plate((u, v) => e * lerp(.36, .82, u), .5, .97, .0032, sneak ? shade(o.c, .96) : o.c); if (wr) for (let i = 0; i < 5; i++) { const p = on(e * .46, .55 + i * .092, .0036); M.sup(p[0], p[1], p[2], .0026, .0018, .0026, .6, 1, { c: 0xb9bcc4, pat: P.metal, w, seg: .5, d: 1 }); } }
      for (let i = 0; i < 5; i++) { const e = .55 + i * .092, lift = .0062; if (i < 4) for (const m of sides) cord([on(m * .46, e, .0036), on(m * .2, e + .03, lift), on(-m * .2, e + .064, lift), on(-m * .46, e + .092, .0036)], .0022, o.lace, .8); else cord([on(-.46, e, .0036), on(0, e, lift + .001), on(.46, e, .0036)], .0022, o.lace, .8); }
      const kn = on(0, .935, .0085); M.sup(kn[0], kn[1], kn[2], .0042, .0036, .0042, 1, 1, { c: o.lace, w, seg: .6, d: 1 }); for (const m of sides) { cord([kn, [kn[0] + m * .013, kn[1] + .004, kn[2] + .006], [kn[0] + m * .021, kn[1] - .004, kn[2] + .01], [kn[0] + m * .012, kn[1] - .004, kn[2] + .007], kn], .0017, o.lace, 1); cord([kn, [kn[0] + m * .008, kn[1] - .004, kn[2] + .012], [kn[0] + m * .013, kn[1] - .013, kn[2] + .02]], .0016, o.lace, 1); }
    }
    if (sneak) {
      plate((u, v) => (u - .5) * 2.2 * (1 - .25 * v), .03, .3, .0022, shade(o.c, 1.08)); // つま先
      plate((u, v) => PI + (u - .5) * 1.5 * (1 - .3 * v), .05, .72, .0026, o.side || shade(o.c, .85)); plate((u, v) => PI + (u - .5) * .42, .74, .99, .0034, shade(o.c, .8)); // かかと
      if (o.side) for (let i = 0; i < 3; i++) for (const m of sides) plate((u, v) => m * (1.18 + i * .24 + (1 - v) * .2 + (u - .5) * .13), .2, .74, .0024, o.side, { mu: 2, mv: 4 });
      if (wr) for (const m of sides) cord([0, .2, .4, .6, .8, 1].map(t => on(m * lerp(.95, 2.3, t), .36 + .18 * Math.sin(t * PI), .0012)), .0009, shade(o.c, 1.25), 2);
    }
    if (!o.cut && !o.boot) M.grid(28, 8, (u, v) => { const a = u * TAU, b2 = v * TAU, p = up(a, .985, 0); return [p[0] + Math.sin(a) * .0042 * Math.cos(b2), p[1] + .001 + .0052 * Math.sin(b2) - (Math.cos(a) < -.3 ? 0 : 0), p[2] + Math.cos(a) * .0042 * Math.cos(b2)]; }, { closed: 1, c: shade(o.c, .85), pat: sneak ? P.wool : o.pat, w, mu: 9 }); // はき口
    if (o.cut) { const c1 = shade(o.c, .8); M.grid(40, 6, (u, v) => { const a = u * TAU, b2 = v * TAU, p = up(a, lipE(a), -.001); return [p[0] + Math.sin(a) * .0022 * Math.cos(b2), p[1] + .0026 * Math.sin(b2), p[2] + Math.cos(a) * .0022 * Math.cos(b2)]; }, { closed: 1, c: c1, pat: o.pat, w, d: .8 }); if (o.cut > .75 && !o.strapS) { plate((u, v) => (u - .5) * 1.5, .5, .64, .003, c1); plate((u, v) => (u - .5) * .36, .52, .64, .0052, shade(o.c, .55)); } }
    if (o.strapS) { M.tube([-1.25, -.8, -.4, 0, .4, .8, 1.25].map(a => on(a, .74, .003)), .0052, { c: o.c, pat: o.pat, w, nu: 8, nv: 18, flat: 1.4, d: .3 }); const p = on(L * .95, .74, .008); M.sup(p[0], p[1], p[2], .005, .006, .004, .4, .4, { c: 0xd9c27a, pat: P.metal, w, d: .8, seg: .7 }); }
    if (o.point && wr) M.tube([-.75, -.4, 0, .4, .75].map(a => on(a, .34, .0008)), .0012, { c: shade(o.c, .6), w, nu: 5, nv: 14, d: 1 }); // 革靴の切り替え
  }

  /* 上半身の服を内側から順に着せる */
  s.top.forEach(o => { torsoCloth(o); collar(o); });

  /* ================= 持ち物 ================= */
  const hold = L => [L * (D.shA - .02 * sc * (f ? .92 : 1.03)), wrY - .082 * sc * (f ? .92 : 1.03), 0], hB = L => L > 0 ? 7 : 10, metal = 0xd0d0d8;
  const badge = (x, y, z, r, i, w, ry) => { i = Math.abs(Math.round(i)) % 16; const cy = Math.cos(ry), sy = Math.sin(ry); M.sup(x, y, z, r, r, .004, .5, 1, { c: 0xe8e8ee, pat: P.metal, w, rot: [0, ry, 0], seg: .8, d: .8 }); M.grid(16, 3, (u, v) => { const a = u * TAU, A = Math.sin(a) * r * .96 * v, Z = .0055 - v * v * .001; return [x + A * cy + Z * sy, y + Math.cos(a) * r * .96 * v, z - A * sy + Z * cy]; }, { c: BADGEC[i], c2: 0xffffff, pat: P.decal, ex: 24 + i, w, mu: 8, disc: 1 }); };
  const charm = (x, y, z, c, w) => { M.sup(x, y - .022, z, .02, .026, .014, .9, .9, { c, pat: P.wool, w, d: .3, seg: .8 }); M.sup(x, y + .008, z, .017, .016, .014, 1, 1, { c, pat: P.wool, w, d: .3, seg: .8 }); M.tube([[x, y + .02, z], [x, y + .06, z]], .002, { c: metal, pat: P.metal, w, d: .8, nu: 4 }); };
  if (ac.pack) {
    const o = ac.pack, w = (o.w || .15) * sc, h = (o.h || .2) * sc, d = (o.d || .075) * sc, zb = -dep - outer - d - .004, y = yT(.58), pk = { c: o.c, pat: P.nylon, w: B.chest }, zp = pts => M.tube(pts, .003, { c: 0xb8bcc4, pat: P.metal, w: B.chest, nu: 5, d: .8 });
    M.sup(0, y, zb, w, h, d, .38, .42, X({ seg: 1.5 }, pk)); M.sup(0, y - h * .38, zb - d * .86, w * .78, h * .46, d * .4, .35, .4, X({}, pk, { c: shade(o.c, .85) }));
    zp([[-w * .8, y + h * .42, zb - d * .82], [0, y + h * .8, zb - d * .86], [w * .8, y + h * .42, zb - d * .82]]); zp([[-w * .6, y - h * .04, zb - d * 1.25], [0, y - h * .01, zb - d * 1.27], [w * .6, y - h * .04, zb - d * 1.25]]);
    M.tube([[-.022, y + h * .96, zb + d * .4], [0, y + h * 1.18, zb + d * .4], [.022, y + h * .96, zb + d * .4]], .005, X({ nu: 5, nv: 8, d: .3 }, pk));
    for (const L of sides) strap(v => v < .42 ? [L * lerp(2.85, .62, sm(0, .32, v)), lerp(.34, .92, v / .42)] : v < .7 ? [L * lerp(.62, 2.75, sm(.42, .72, v)), .92 + .08 * Math.sin((v - .42) / .28 * PI)] : [L * lerp(2.7, 2.95, (v - .7) / .3), lerp(.92, .74, (v - .7) / .3)], .04 * sc, .006, { c: shade(o.c, .8), pat: P.nylon, nv: 44, lift: v => .009 * Math.sin(PI * Math.min(1, v * 1.4)) });
    if (o.frill) M.grid(80, 3, (u, v) => { const a = u * TAU, k = 1 + .22 * v; return [Math.sin(a) * w * .8 * k, y - h * .36 + Math.cos(a) * h * .48 * k, zb - d * 1.1 + .008 * Math.sin(a * 22) * v]; }, { closed: 1, c: o.frill, pat: P.nylon, w: B.chest, k: .6 });
    for (let i = 0; i < (o.badges || 0); i++) { const lo = i > 2; badge((i % 3 - 1) * w * .5, y + (lo ? -h * .3 : h * .36), zb - d * (lo ? 1.29 : 1.03), .023 * sc, s.n * 3 + i * 5, B.chest, PI); }
    for (let i = 0; i < (o.poster || 0); i++) M.sup((i - (o.poster - 1) / 2) * .06, y + h * .95, zb + d * .1, .019, .24 * sc, .019, .15, 1, { c: [0xffffff, 0xf4e9d0][i], w: B.chest, rot: [.05, 0, (i - .5) * .16] });
    if (o.key) charm(w * .82, y - h * .3, zb - d * 1.05, o.key, B.chest);
  }
  if (ac.tote) { // 肩かけトート。ita があれば窓つきの痛バッグ
    const o = ac.tote, L = 1, w = (o.w || .15) * sc, h = (o.h || .15) * sc, d = .035 * sc, x = D.shA + .035 * sc + D.slv + d * .7, y = yT(.3), z = -.13 * sc, wB = B.spine;
    M.sup(x, y, z, d, h, w, .3, .35, { c: o.c, pat: o.pat, w: wB, seg: 1.4, warp: (a, b2, c) => [a * (1 - .35 * b2 / h), b2, c * (1 + .06 * b2 / h)] });
    for (const e of sides) M.tube([[x + e * d * .4, y + h * .9, z + w * .55], [D.shA * .97, yT(.99) + outer + .01, .0], [D.shA * .94, yT(1) + outer + .012, -.025], [D.shA * .97, yT(.99) + outer + .01, -.05], [x + e * d * .4, y + h * .9, z - w * .55]], .0055, { c: shade(o.c, .8), flat: 1.6, w: (a, Y) => { const k = sm(y + h, yT(.9), Y); return [1, 1 - k, 2, k]; }, nu: 6, nv: 20 });
    if (o.ita) { const px = x + d; M.grid(10, 10, (u, v) => [px + (u < .01 || u > .99 || v < .01 || v > .99 ? -.004 : .003), y + (v - .55) * h * 1.55, z - (u - .5) * w * 1.8], { c: o.ita, w: wB }); for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) badge(px + .006, y + (j - 1.7) * h * .37, z + (i - 2) * w * .345, w * .165, s.n * 7 + ((i * 3 + j * 5) % 4) * 4 + (i + j) % 2, wB, PI / 2); }
    else if (o.print !== undefined) M.grid(6, 6, (u, v) => [x + d * (1.04 - .35 * (v - .5)), y + (v - .5) * h * 1.3, z - (u - .5) * w * 1.3], { c: o.c, c2: o.pc, pat: P.decal, ex: o.print, w: wB });
    if (o.fan !== undefined) { const fy = y + h * 1.0, fz = z - w * .2, rr = .112; for (const e of [.003, -.003]) M.grid(36, 3, (u, v) => { const a = u * TAU; return [x + e, fy + Math.cos(a) * rr * v, fz - Math.sin(a) * rr * 1.1 * v]; }, { c: o.fan, pat: P.leather, su: .05, sv: .05, w: wB, mu: 12, mv: 1 }); M.grid(8, 8, (u, v) => [x + .0052, fy + (v - .5) * .18, fz - (u - .5) * .19], { c: o.fan, c2: 0xffffff, pat: P.decal, ex: o.fanT, w: wB }); }
    if (o.key) charm(x + d * 1.1, y + h * .25, z + w * .85, o.key, wB);
  }
  if (ac.cross) { const o = ac.cross, a1 = 1.15; strap(v => v < .5 ? [lerp(a1, -.62, sm(0, 1, v * 2)), lerp(.22, .99, sm(0, 1, v * 2))] : [lerp(-.62, a1 - TAU, sm(0, 1, v * 2 - 1)), lerp(.99, .22, sm(0, 1, v * 2 - 1))], .02 * sc, .003, { c: o.st || shade(o.c, .75), pat: P.leather, nv: 60 }); const p = S(a1, .12, outer + .03), ry = a1, h = (o.h || .075) * sc, w = (o.w || .095) * sc, bg = { c: o.c, pat: o.pat || P.leather, w: B.hips, rot: [0, ry, 0], seg: 1.2 }; M.sup(p[0], p[1], p[2], w, h, .032 * sc, .35, .4, bg); M.sup(p[0] + Math.sin(ry) * .007, p[1] + h * .4, p[2] + Math.cos(ry) * .007, w * .97, h * .56, .032 * sc, .4, .4, X({}, bg, { c: shade(o.c, .85), d: .3 })); }
  if (ac.brief) { const c = ac.brief.c, p = hold(1), y = p[1] - .155 * sc, lt = { pat: P.leather, w: 7 }; M.sup(p[0], y, 0, .038 * sc, .115 * sc, .165 * sc, .25, .3, X({ c, seg: 1.4 }, lt)); M.sup(p[0] + .004, y - .01, 0, .040 * sc, .075 * sc, .14 * sc, .25, .3, X({ c: shade(c, .85), d: .3 }, lt)); M.tube([[p[0], y + .11 * sc, .05], [p[0], p[1] - .004, .035], [p[0], p[1] - .004, -.035], [p[0], y + .11 * sc, -.05]], .006, X({ c: shade(c, .7), nu: 6, nv: 14 }, lt)); }
  if (ac.shopper) { const o = ac.shopper, p = hold(1), y = p[1] - .165 * sc; M.sup(p[0], y, 0, .042 * sc, .13 * sc, .11 * sc, .14, .18, { c: o.c, w: 7, seg: 1.2 }); M.grid(6, 6, (u, v) => [p[0] + .0435 * sc, y + (v - .5) * .17 * sc, -(u - .5) * .17 * sc], { c: o.c, c2: o.pc, pat: P.decal, ex: o.print, w: 7 }); for (const e of sides) M.tube([[p[0] + e * .018, y + .128 * sc, .04], [p[0] + e * .004, p[1] - .006, .012], [p[0] + e * .004, p[1] - .006, -.012], [p[0] + e * .018, y + .128 * sc, -.04]], .0032, { c: o.pc, w: 7, nu: 5, nv: 12 }); }
  if (ac.phone !== undefined) { // 指が裏と縁に回り、親指が画面にかかる
    const h = sc * (f ? .92 : 1.03), z = .0165 * h, c = ac.phone, w = 10, lt = { pat: P.leather, w, rot: [0, 0, -PH] }, at = (a, b) => { const [m, y] = onPh(a, b + PB); return [-D.shA + m * h, wrY + y * h]; };
    M.sup(...at(0, 0), z, .0375 * h, .077 * h, .0062 * h, .16, .2, X({ c, seg: 2 }, lt)); M.grid(6, 8, (u, v) => [...at(-(u - .5) * .069, (v - .5) * .147), z + .0066 * h], { c: 0xffffff, pat: P.decal, ex: ac.scr || 20, w });
    M.sup(...at(.016, .052), z - .0065 * h, .0135 * h, .0135 * h, .003 * h, .3, .3, X({ c: shade(c, .82), d: 1 }, lt)); for (const [a, b2] of [[.011, .057], [.021, .057], [.011, .047]]) M.sup(...at(a, b2), z - .0092 * h, .0038 * h, .0038 * h, .0014 * h, .5, 1, X({ c: 0x14151a, d: 1, seg: .7 }, lt));
    for (const b2 of [.03, .044]) M.sup(...at(-.0378, b2), z, .001 * h, .007 * h, .0018 * h, .4, .5, X({ c: shade(c, .7), d: 1, seg: .5 }, lt));
  }
  /* 上げた手に持つ物。腕の傾きを打ち消して、顔から離してまっすぐ立てる */
  const up = L => { const p = hold(L), a = .24, ca = Math.cos(a), sa = Math.sin(a); return (x, h, z) => [p[0] + x + L * h * .12, p[1] - h * sa - z * ca, h * ca - z * sa]; };
  const light = (L, c) => { const g = up(L), w = hB(L); M.tube([g(0, -.05, 0), g(0, .085, 0)], .0145, { c: 0xf4f4f6, pat: P.leather, w, nu: 12 }); M.tube([g(0, .075, 0), g(0, .17, 0), g(0, .29, 0)], .0135, { c, pat: P.glow, w, nu: 12, nv: 10 }); };
  if (ac.light) light(-1, ac.light); if (ac.light2) light(1, ac.light2);
  if (ac.fan !== undefined) { const g = up(-1); M.tube([g(0, -.05, 0), g(0, .16, 0)], .0075, { c: 0xf4f4f6, pat: P.leather, w: 10 }); for (const z of [.004, -.004]) M.grid(40, 4, (u, v) => { const a = u * TAU, k = .115 * v; return g(Math.sin(a) * k * 1.12, .24 + Math.cos(a) * k, z); }, { c: ac.fan, pat: P.leather, su: .05, sv: .05, w: 10, mu: 14, mv: 2 }); M.grid(40, 1, (u, v) => { const a = u * TAU; return g(Math.sin(a) * .115 * 1.12, .24 + Math.cos(a) * .115, .004 - .008 * v); }, { c: shade(ac.fan, .85), w: 10, mu: 14 }); M.grid(8, 8, (u, v) => g((u - .5) * .195, .24 + (v - .5) * .185, .0062), { c: ac.fan, c2: 0xffffff, pat: P.decal, ex: ac.fanT, w: 10 }); }
  if (ac.towel) { const o = ac.towel, ed = v => Math.min(v, 1 - v); strap(loopPath(.36, o.t || .52, 1.03), .088 * sc, .007, { c: o.c, c2: o.c2, pat: P.towel, su: .09, nu: 8, nv: 64, mu: 3, lift: v => .016 * sm(.12, .3, ed(v)) + (wr ? .003 * Math.sin(v * 50) : 0), wf: v => lerp(1, .72, sm(.2, .4, ed(v))) }); }
  if (ac.scarf) { const c = X({ pat: P.knit, w: B.chest }, ac.scarf); M.grid(40, 10, (u, v) => { const a = u * TAU, b2 = v * TAU, r0 = .085 * sc + outer * .4, rr = .032 * (1 + (wr ? .12 * Math.sin(a * 5 + b2 * 2) : 0)); return [Math.sin(a) * (r0 + rr * Math.cos(b2)) * 1.08, yT(1.045) + rr * 1.1 * Math.sin(b2) - Math.cos(a) * .012, Math.cos(a) * (r0 + rr * Math.cos(b2)) + .004]; }, X({ closed: 1, su: .62, sv: .186, mu: 14, mv: 5 }, c)); strap(v => [.42, lerp(1, .42, v)], .1 * sc, .012, X({ su: .1, sv: .3 }, c)); }
  if (ac.lanyard) { strap(loopPath(.05, .56, 1.03), .013, .002, { c: ac.lanyard, nu: 2, nv: 50, d: .3 }); const p = surf(0, .5, .012); M.sup(p[0], p[1], p[2], .036, .048, .003, .2, .2, { c: 0xffffff, w: wTor, seg: .8 }); M.grid(3, 3, (u, v) => [p[0] + (u - .5) * .056, p[1] + (v - .5) * .056 - .006, p[2] + .0042], { c: 0xffffff, c2: ac.lanyard, pat: P.decal, ex: 0, w: wTor }); }
  const wring = (L, y, h, c) => { const r = armR(wrY) + (bare ? .0045 : D.slv + .004); M.grid(16, 3, (u, v) => { const a = u * TAU, r2 = r + .002 * Math.sin(v * PI); return [L * D.shA + Math.sin(a) * r2, y + v * h, Math.cos(a) * r2 - .004]; }, { closed: 1, c, pat: P.leather, w: L > 0 ? 6 : 9, d: .3 }); return r; };
  if (ac.watch !== undefined && bare) { const r = wring(1, wrY + .012, .016, ac.watch); M.sup(D.shA + r + .001, wrY + .02, -.004, .005, .014, .014, .5, .9, { c: 0xe6e8ec, pat: P.metal, w: 6, d: .8, seg: .8 }); }
  if (ac.bands && bare) { wring(-1, wrY + .012, .013, ac.bands); wring(-1, wrY + .029, .013, 0xffffff); }
  for (let i = 0; i < (ac.pins || 0); i++) { const a = -.62 + (i % 2) * .34, p = surf(a, .78 - Math.floor(i / 2) * .1, .005); badge(p[0], p[1], p[2], .017 * sc, s.n + i * 3, B.chest, a * .8); }
  if (ac.cane) { const h = D.cane, o = { c: ac.cane, pat: P.leather, w: 0, nu: 8 }; M.tube([[h[0], .01, h[2]], [h[0], h[1] * .5, h[2]], [h[0], h[1] - .02, h[2]]], .0095, o); M.tube([[h[0], h[1] - .03, h[2]], [h[0], h[1], h[2]], [h[0], h[1] + .008, h[2] - .04], [h[0], h[1] - .005, h[2] - .07]], .011, o); M.sup(h[0], .012, h[2], .014, .013, .014, .5, 1, { c: 0x222222, w: 0, seg: .6 }); }
  if (ac.trolley) { // キャリーケース。まとめ買いの目印
    const c = ac.trolley, t1 = .3, t2 = .16, u = armY - elbY, l2 = elbY - wrY + .08 * sc, hx2 = -(D.shA + Math.sin(.16) * .42 * sc), hy = armY - Math.cos(t1) * u - Math.cos(t2) * l2, hz = -Math.sin(t1) * u - Math.sin(t2) * l2, zc = hz - .17, W = .19, H2 = .27, Dp = .115, yc = .05 + H2, o = { w: 0, pat: P.leather };
    M.sup(hx2, yc, zc, W, H2, Dp, .2, .22, X({ c, seg: 2 }, o)); M.sup(hx2, yc, zc, W * 1.012, H2 * 1.004, .006, .2, .22, X({ c: shade(c, .5), seg: 1.6 }, o));
    for (let i = -2; i <= 2; i++) for (const e of sides) M.sup(hx2 + i * W * .34, yc, zc + e * (Dp - .0005), .009, H2 * .82, .0055, .5, .8, X({ c: shade(c, 1.08), d: .8 }, o));
    for (const a of sides) for (const e of sides) { M.sup(hx2 + a * W * .78, .03, zc + e * Dp * .7, .012, .03, .03, .9, .5, { c: 0x22242b, w: 0, seg: .8 }); M.sup(hx2 + a * W * .78, .062, zc + e * Dp * .7, .018, .012, .02, .5, .6, { c: 0x3a3d46, w: 0, d: .8, seg: .7 }); }
    for (const a of sides) M.tube([[hx2 + a * .075, yc + H2 * .9, zc + .06], [hx2 + a * .07, (yc + H2 + hy) / 2, (zc + .06 + hz) / 2 + .01], [hx2 + a * .062, hy + .004, hz]], .0055, { c: 0xc9ccd3, pat: P.metal, w: 0, nu: 8, nv: 8 });
    M.tube([[hx2 - .072, hy, hz], [hx2, hy + .004, hz], [hx2 + .072, hy, hz]], .013, X({ c: 0x2a2c34, nu: 10 }, o)); M.sup(hx2 - W * .4, yc + H2 * .55, zc + Dp + .003, .035, .024, .003, .2, .2, { c: 0xf4f1e8, w: 0, d: .8, rot: [0, 0, .2] }); M.sup(hx2, yc + H2 * 1.02, zc - .02, .05, .012, .014, .4, .6, X({ c: shade(c, .6), d: .8 }, o));
  }
  if (ac.plush) { const y = yT(.55), z = dep + outer + .075, c = ac.plush, w = B.chest, bl = (x, dy, dz, a, b2, c2, g) => M.sup(x, y + dy, z + dz, a, b2, c2, 1, 1, { c, pat: P.wool, w, seg: g || 1 }); bl(0, 0, 0, .05, .055, .045); bl(0, .085, .005, .054, .048, .048); for (const L of sides) { bl(L * .038, .128, 0, .018, .02, .012, .6); bl(L * .055, .01, .012, .017, .034, .017, .6); bl(L * .028, -.05, .03, .02, .02, .035, .6); M.sup(L * .02, y + .09, z + .052, .005, .006, .004, 1, 1, { c: 0x222222, w, seg: .5, d: .3 }); } }
  return M;
}
/* 頂点データにまとめる */
function pack(s, q) {
  if (q > 1000) { const n = buildGeometry(s, 2).ix.length / 3; q = clamp(2 * Math.pow(q / n, 1 / 1.5), 1.6, 5); } // qに1000より大きい数を渡すと、そのポリゴン数に合わせる
  const M = buildGeometry(s, q), n = M.p.length / 3; return { position: new Float32Array(M.p), normal: new Int8Array(M.n), aA: new Uint8Array(M.a), aB: new Uint8Array(M.b), aT: new Float32Array(M.t), skinIndex: new Uint8Array(M.si), skinWeight: new Uint8Array(M.sw), index: n > 65535 ? new Uint32Array(M.ix) : new Uint16Array(M.ix) }; }
return { TAU, PI, clamp, lerp, sm, rng, hx, jn, OSHI, SKIN, HAIRC, jitter, shade, P, CELL, TEE, BADGEC, drawAtlas, HAIR, dims, POSE, PARENT, caneWrist, PH, pack, heldHand };
}
const { TAU, PI, clamp, lerp, rng, hx, jn, OSHI, SKIN, HAIRC, jitter, shade, P, CELL, TEE, drawAtlas, HAIR, dims, POSE, PARENT, caneWrist, PH, pack, heldHand } = CORE();
/* ---------- 服のタイプ。ここに足せば種類が増える ----------
   g=グループ w=出やすさ sex=女性の割合 age=年代 main=メインの色 make=着せ方 */
const H_M = ['short','crop','spiky','mash','part73','center','messy','curly'], H_F = ['bob','shortbob','long','wave','semi','pony','high','twinlow','bun','topbun','half','hime'], M_ONLY = ['short','messy','part73','crop','spiky','buzz','bald','slick','maneki','center','mash'];
const pick2 = (r, a, x) => { let v; do v = r.p(a); while (v === x); return v; };
const LIGHTC = ['white','ivory','yellow','mint','sky','sax','pale','pink','lav','beige','lgray','mustard'];
const denim = (r, n, fit) => ({ k:'pants', c:jitter(hx(n || r.p(['denim','indigo','wash','blackd'])), r, 8), pat:P.denim, fit:fit || r.p(['slim','straight']), roll:r.is(.25), belt:r.is(.4) && 0x3b2a1f });
const chino = (r, n, fit) => ({ k:'pants', c:jitter(hx(n || r.p(['beige','khaki','navy','charcoal','olive','brown'])), r, 8), fit:fit || r.p(['slim','straight']), chino:1, belt:0x4a3324 });
const wide = (r, n) => ({ k:'pants', c:jitter(hx(n || r.p(['black','beige','charcoal','olive','ivory'])), r, 8), fit:'wide' });
const snk = (r, c) => { const n = c || r.p(['white','black','navy','gray','red','blue','green','yellow','pink']); return { c:jitter(hx(n), r, 6), sole:.026, sc:r.is(.75) ? 0xf4f2ec : 0x2a2a30, lace:n === 'white' ? 0xdedede : 0xf6f6f6, side:hx(pick2(r, ['white','black','red','navy','orange','sky'], n)), line:r.is(.4) && hx(r.p(['red','navy','black'])) }; };
const lea = (r, c) => ({ c:c || r.p([0x1d1b1e, 0x3a251a, 0x5b3622]), pat:P.leather, sole:.02, sc:0x1a1718, lace:0x15131a, point:1 });
const pump = (r, c) => ({ c:c || r.p([0x1d1b1e, 0xc9a98a, 0x26335a, 0x8a3a44]), pat:P.leather, sole:.028, sc:0x2a2022, cut:.62, point:1 });
const loaf = c => ({ c:c || 0x3a241a, pat:P.leather, sole:.022, sc:0x1d1614, cut:.8 });
const plat = (r, c) => ({ c, pat:P.leather, sole:.055, sc:r.is(.5) ? c : 0x1f1d22, strapS:1, cut:.74 });
const boot = (c, h) => ({ c, pat:P.leather, sole:.03, sc:0x1b191b, boot:h || .16 });
const gl = (r, p) => r.is(p) ? { k:r.p(['round','square']), c:r.p([0x1c1c22, 0x5a3a24, 0xb9bcc4, 0x7a2f3a, 0x2f3f66]), metal:r.is(.3) } : null;
const openGap = (a, b) => ['open', a, b], suitGap = vb => ['suit', vb];
const L0 = o => Object.assign({ off:.011, len:-.02, pat:0 }, o);
const tee = (r, n, o) => { const c = jitter(hx(n), r, 8); return L0(Object.assign({ c, sleeve:.42, loose:.012, crease:1.2, hemLine:shade(c, .85), print:CELL[r.p(TEE)], pc:LIGHTC.includes(n) ? r.p([0x23232b, 0xd3303c, 0x2f66c8, 0xea4c91, 0x2f9a55]) : r.p([0xffffff, 0xffe27a, 0xffb3cf, 0x9fe3ff]) }, o)); };
const phone = (r, s, c, scr) => { if (/hone/.test(s.pose)) { s.acc.phone = c || r.p([0x24242c, 0xf2f2f4, 0xf39ac0, 0x8fb8df, 0xbda9e2]); s.acc.scr = scr; } };

const T = {
  /* 色は people.tint(p) で後から決める。mc=メンカラ mcD=濃いめ mcL=うすめ */
  idol: { jp:'アイドル', g:'idol', w:0, sex:1, age:['young'], main:['white'], make(r, s) {
    const W = 0xffffff; s.H = r.r(1.55, 1.63); s.accent = W; s.accentP = P.mc; s.skin = 0xffd6b6; s.skinP = P.skinL;
    s.top = [L0({ c:W, pat:P.mc, len:.3, off:.012, sleeve:.2, puffS:.042, crease:.5, collar:'frill', colc:W, colp:P.nylon })];
    s.bottom = { k:'skirt', len:.25, flare:1.6, c:W, pat:P.mc, wav:.05, lace:W, hem:W, hemP:P.mcD, over:P.mc };
    s.sock = null; s.shoe = { c:W, pat:P.mcL, sole:.045, sc:0xf4f2ec, boot:.2 }; s.hairs = ['long','twin','bob','high','half']; s.hc = ['black','dark','brown','chest']; s.hairbow = 1; s.acc.hold = 1; s.nail = 0xffb3cf; s.mask = null; } },
  check: { jp:'チェックシャツのオタク', g:'otaku', w:7, sex:.12, age:['young','young','mid','teen'], main:['red','blue','green','orange','purple','yellow','navy','wine','teal','brown'], make(r, s, m) {
    s.top = [tee(r, pick2(r, ['white','black','gray','navy','yellow'], m), { len:.02, sleeve:0, loose:.004 }), L0({ c:jitter(hx(m), r), c2:hx(pick2(r, ['black','navy','white','ivory','charcoal'], m)), pat:P.check, off:.024, loose:.014, len:-.1, sleeve:r.is(.5) ? 1 : .5, gap:openGap(.38, .3), collar:'open', pocket:2, placket:1, cuff:1, yoke:1 })];
    s.bottom = r.is(.7) ? denim(r) : chino(r); s.shoe = snk(r); s.glasses = gl(r, .8); s.belly = r.r(0, .05); s.hairs = ['messy','short','part73','mash','crop','maneki'];
    s.acc.pack = { c:jitter(hx(r.p(['black','navy','charcoal','olive'])), r), poster:r.is(.65) ? r.p([1, 2]) : 0, badges:r.is(.5) ? r.p([3, 6]) : 0, key:r.is(.6) && hx(s.oshi) }; s.pose = r.p(['strap','phone','strap1','hang']); phone(r, s); if (r.is(.35)) s.hat = { k:'hachi', c:0xf6f5f1, c2:s.oshi === 'white' ? 0xd3303c : hx(s.oshi), logo:CELL.heart }; } },
  happi: { jp:'推し色の法被', g:'otaku', w:5, sex:.3, age:['young','mid','teen'], main:OSHI, make(r, s, m) {
    s.oshi = m; const c = jitter(hx(m), r, 6), c2 = ['white','yellow','mint'].includes(m) ? 0xe23b6d : 0xffffff;
    s.top = [tee(r, r.p(['black','white']), { len:0, sleeve:.45, loose:.006 }), L0({ c, off:.027, loose:.02, len:-.3, sleeve:.62, wide:.035, gap:openGap(.34, .3), back:r.p([1, 0, 2, 7]), pc:c2, hemLine:c2, eri:c2, collar:'none' })];
    s.bottom = r.is(.6) ? denim(r) : wide(r, 'black'); s.shoe = snk(r); s.hat = r.is(.5) ? { k:'hachi', c:0xf6f5f1, c2:m === 'white' ? c2 : c, logo:r.p([0, 1]) } : { k:'hachi', c, c2, logo:r.p([0, 1]) }; s.acc.light = hx(m); if (r.is(.55)) { s.acc.light2 = hx(m); s.pose = 'light2'; } else s.pose = 'light'; s.acc.bands = hx(m); s.glasses = gl(r, .4); } },
  liveT: { jp:'ライブTシャツとタオル', g:'otaku', w:8, sex:.5, age:['teen','young','young','mid'], main:['white','black','red','pink','yellow','sky','purple','green','orange','navy'], make(r, s, m) {
    s.top = [tee(r, m, { print:r.p([2, 0, 8, 7, 41]), back:2, len:-.08, loose:.02 })]; s.bottom = r.is(.5) ? denim(r) : s.sex === 'f' && r.is(.6) ? { k:'shorts', len:.5, c:hx(r.p(['denim','blackd','wash'])), pat:P.denim } : { k:'shorts', len:.95, c:hx(r.p(['black','khaki','navy','beige'])) };
    s.shoe = snk(r); s.sock = { c:0xf4f4f4, h:.16 }; s.acc.towel = { c:hx(s.oshi), c2:['white','yellow','mint'].includes(s.oshi) ? 0x2b2d3a : 0xffffff }; s.acc.bands = hx(s.oshi); if (r.is(.6)) { s.acc.light = hx(s.oshi); s.pose = 'light'; } else { s.pose = r.p(['hang','phone']); phone(r, s); }
    if (r.is(.5)) s.acc.cross = { c:hx(r.p(['black','khaki','navy'])), pat:P.nylon }; if (r.is(.3)) s.hat = { k:'cap', c:hx(r.p(['black','white','navy'])), logo:0, lc:hx(s.oshi) }; s.glasses = gl(r, .25); } },
  ita: { jp:'痛バッグの人', g:'otaku', w:6, sex:.88, age:['teen','young','young','mid'], main:['pink','lav','sky','ivory','mint','black','gray','yellow','navy','pale'], make(r, s, m) {
    s.top = [L0({ c:0xf8f6f2, len:0, sleeve:0, collar:'shirt', placket:1, btn:0xe6e2d8 }), L0({ c:jitter(hx(m), r), pat:P.knit, off:.022, loose:.016, len:-.12, sleeve:1, gap:openGap(.3, .34), rib:1, cuff:'rib', placket:1, btn:0xf2ead8, collar:'none' })];
    s.bottom = s.sex === 'f' ? { k:'skirt', len:r.r(.42, .8), flare:.32, c:jitter(hx(pick2(r, ['black','charcoal','beige','ivory','navy','gray'], m)), r), pat:r.p([0, P.check, P.gingham]), c2:0xd8d4cc } : wide(r); s.sock = { c:r.p([0xffffff, 0x25252c]), h:.35 }; s.shoe = r.is(.5) ? snk(r, 'white') : loaf();
    s.acc.tote = { c:hx(r.p(['black','white','pink','lav','navy'])), ita:0xffffff, w:.17, h:.16, key:hx(s.oshi) }; s.pose = r.p(['tote','totePhone','toteLight']); phone(r, s); if (s.pose === 'toteLight') s.acc.light = hx(s.oshi); s.glasses = gl(r, .4); s.hairs = s.sex === 'f' ? ['bob','twinlow','semi','long','half','shortbob'] : ['mash','short','center','messy']; if (r.is(.3)) s.mask = 0xffffff; } },
  ryosan: { jp:'量産型コーデ', g:'otaku', w:5, sex:1, age:['teen','young'], main:['pink','pale','lav','ivory','sky','hot'], make(r, s, m) {
    const c = jitter(hx(m), r, 8); s.accent = r.is(.5) ? 0x26222b : hx(pick2(r, ['pink','hot','red','lav'], m)); s.top = [L0({ c, len:.1, sleeve:.98, puffS:.018, off:.012, collar:'frill', colc:0xffffff, placket:1, cuff:1, cuffc:0xffffff })];
    s.bottom = { k:'skirt', len:.38, flare:.5, c:r.is(.5) ? 0x2a2630 : shade(c, .92), wav:.04, lace:0xffffff }; s.sock = { c:r.is(.6) ? 0xffffff : 0x25222a, h:.8 }; s.shoe = plat(r, r.is(.6) ? 0x222026 : c); s.hairs = ['twin','half','hime','wave','odango']; s.hc = ['brown','beige','chest','pinkH','black']; s.acc.pack = { c:r.is(.5) ? 0x2a2630 : c, w:.11, h:.13, d:.05, frill:0xffffff, key:hx(s.oshi) }; s.pose = r.p(['strap','phone','hug','light']); phone(r, s, hx('pink')); if (s.pose === 'hug') s.acc.plush = r.p([0xf6e7d2, 0xf7bcd2, 0xffffff, 0xd9b48a]); if (s.pose === 'light') s.acc.light = hx(s.oshi); s.nail = 0xf08ab0; if (r.is(.35)) s.mask = 0xf8d9e2; } },
  jirai: { jp:'地雷系コーデ', g:'otaku', w:4, sex:1, age:['teen','young'], main:['black','wine','purple','charcoal','pink'], make(r, s, m) {
    s.accent = r.p([0x1f1c23, 0xd3303c, 0xf39ac0]); s.top = [L0({ c:jitter(hx(m), r, 6), len:.1, sleeve:.98, puffS:.02, off:.013, collar:'frill', colc:r.is(.5) ? 0xffffff : 0x2a262e, placket:1, btn:0xe6c76a, cuff:1 })]; s.bottom = { k:'skirt', len:.34, flare:.42, c:0x24212a, c2:hx(r.p(['pink','red','lav'])), pat:r.p([0, P.check]), pleat:.1 }; s.sock = { c:0x201e25, h:.9 }; s.shoe = plat(r, 0x1f1d23); s.hairs = ['twin','hime','long','half']; s.hc = ['black','ash','pinkH','lavH','beige']; s.mask = r.is(.55) ? r.p([0x24222a, 0xffffff]) : null; s.acc.cross = { c:0x25222a, st:0xe0c060, w:.08 }; s.pose = r.p(['phone','fold','hang']); phone(r, s); s.nail = 0x9a2036; } },
  lolita: { jp:'ロリータ系', g:'otaku', w:2, sex:1, age:['teen','young','mid'], main:['sky','pink','black','lav','wine','mint'], make(r, s, m) {
    const c = jitter(hx(m), r, 6); s.accent = shade(c, .9); s.top = [L0({ c:0xfaf8f4, len:.3, sleeve:.5, puffS:.035, collar:'none' }), L0({ c, len:.35, sleeve:0, off:.02, top:.8, collar:'none', over:1 })]; s.top[0].collar = 'frill'; s.top[0].colc = 0xffffff; s.bottom = { k:'skirt', len:.48, flare:.85, c, c2:0xffffff, pat:r.p([P.dots, P.flower, 0]), wav:.05, lace:0xffffff, hem:0xffffff }; s.sock = { c:0xffffff, h:.85 }; s.shoe = plat(r, 0x2a2228); s.hairs = ['wave','twin','half','long']; s.hc = ['blond','brown','beige','black','pinkH']; s.headdress = 0xffffff; s.pose = r.p(['hang','hug','carry']); if (s.pose === 'hug') s.acc.plush = r.p([0xf6e7d2, 0xffffff, 0xd9b48a]); if (s.pose === 'carry') s.acc.shopper = { c:0xffffff, pc:c, print:7 }; } },
  jersey: { jp:'応援ユニフォーム', g:'otaku', w:4, sex:.4, age:['teen','young','mid','child'], main:['white','red','navy','sky','yellow','green','black','purple'], make(r, s, m) {
    const c = jitter(hx(m), r, 5), c2 = ['white','yellow','sky'].includes(m) ? hx(r.p(['red','navy','purple'])) : 0xffffff; s.top = [L0({ c, c2, pat:r.is(.4) ? P.pin : 0, len:-.16, loose:.024, sleeve:.5, wide:.012, placket:1, vtop:.95, back:r.p([12, 13, 14, 15]), pc:c2, logo:0, hemLine:c2, neckc:c2, cuff:1, cuffc:c2 })]; s.bottom = r.is(.6) ? denim(r) : { k:'shorts', len:.95, c:hx(r.p(['black','navy','beige'])) }; s.sock = { c:0xffffff, h:.2 }; s.shoe = snk(r); if (r.is(.65)) s.hat = { k:'cap', c:r.is(.5) && m !== 'white' ? c : 0x23242c, logo:r.p([0, 7, 41]), lc:0xffffff }; if (r.is(.5)) { s.acc.fan = hx(s.oshi); s.acc.fanT = 16 + Math.floor(r() * 4); s.pose = 'light'; } else s.pose = r.p(['hang','fold','back']); if (r.is(.4)) s.acc.towel = { c:c2, c2:c }; } },
  uchiwa: { jp:'手作りうちわの人', g:'otaku', w:4, sex:.85, age:['teen','young','mid','mid','senior'], main:['ivory','pink','sky','lav','mint','yellow','black','red'], make(r, s, m) {
    s.top = [L0({ c:jitter(hx(m), r), c2:m === 'black' ? 0xf4f2ea : shade(hx(m), .7), pat:r.p([0, P.border, P.knit, P.dots]), len:0, sleeve:r.p([.5, 1]), loose:.014 })]; s.bottom = s.sex === 'f' && r.is(.6) ? { k:'skirt', len:r.r(.5, .85), flare:.3, c:jitter(hx(pick2(r, ['beige','black','wash','ivory','olive'], m)), r) } : denim(r); s.shoe = snk(r); s.sock = { c:0xffffff, h:.15 }; s.acc.fan = r.is(.5) ? 0x26242c : hx(s.oshi); s.acc.fanT = 16 + Math.floor(r() * 4); s.pose = 'light'; if (r.is(.6)) { s.acc.tote = { c:hx(r.p(['ivory','black','navy'])), print:r.p([0, 1, 4]), pc:hx(s.oshi) }; s.pose = 'toteLight'; } s.acc.pins = r.is(.5) ? 2 : 0; } },
  suit: { jp:'仕事帰りのスーツ', g:'work', w:9, sex:0, age:['young','mid','mid','senior'], main:['navy','charcoal','black','gray','brown','blue'], make(r, s, m) {
    const c = jitter(m === 'blue' ? 0x2b4a86 : hx(m), r, 7), pat = r.is(.3) ? P.pin : 0, c2 = shade(c, 1.7), tc = hx(r.p(['red','wine','navy','blue','green','purple','mustard','teal','gray','orange'])), vb = .45;
    s.top = [L0({ c:r.p([0xf8f7f3, 0xf8f7f3, 0xd5e3f3, 0xf3dfe4]), c2:0x9db4d0, pat:r.is(.2) ? P.pin : 0, len:.1, sleeve:0, collar:'shirt', placket:1, tie:r.is(.82) && tc, tie2:shade(tc, 1.6), tiep:r.p([0, P.border, P.dots]) }), L0({ c, c2, pat, off:.024, loose:.008, len:-.12, sleeve:1, gap:suitGap(vb), vb, collar:'lapel', lowPocket:.1, crease:.8, suitBtn:1 })];
    s.bottom = { k:'pants', c, c2, pat, fit:'straight', crease:1, belt:0x1d1a1c }; s.shoe = lea(r); s.hairs = s.age === 'young' ? ['part73','short','center','crop','mash'] : ['part73','slick','crop','bald','short']; s.glasses = gl(r, .5); s.belly = s.age === 'young' ? r.r(0, .015) : r.r(.01, .06); if (r.is(.62)) { s.acc.brief = { c:r.p([0x1f1d20, 0x4a2f20, 0x26304a]) }; s.pose = r.is(.5) ? 'carryPhone' : 'carry'; } else { s.acc.pack = { c:r.p([0x222329, 0x30364a, 0x4a4d55]), w:.14, h:.19, d:.05 }; s.pose = r.p(['phone','strap1','hang']); } phone(r, s, 0x1c1c22, 21); if (r.is(.3)) s.acc.lanyard = hx(r.p(['blue','red','green'])); } },
  suitF: { jp:'仕事帰りのスーツ（女性）', g:'work', w:6, sex:1, age:['young','young','mid','mid'], main:['navy','charcoal','black','beige','gray','wine'], make(r, s, m) {
    const c = jitter(hx(m), r, 7), vb = .5; s.top = [L0({ c:r.p([0xfaf8f4, 0xf4dfe4, 0xdfe9f4, 0xf2ead8]), len:.1, sleeve:0, collar:r.is(.5) ? 'shirt' : 'crew', placket:1 }), L0({ c, off:.021, len:-.06, sleeve:1, gap:suitGap(vb), vb, collar:'lapel', lowPocket:.12, crease:.7, suitBtn:1 })]; s.bottom = r.is(.55) ? { k:'pants', c, fit:'slim', crease:1 } : { k:'skirt', len:.46, flare:.03, wav:.002, c, tights:r.is(.5) ? 0x3a3034 : undefined }; s.shoe = pump(r); s.hairs = ['bun','bob','pony','semi','shortbob','long']; s.hc = ['black','dark','brown']; s.glasses = gl(r, .25); s.acc.tote = { c:r.p([0x23212a, 0x7a5236, 0xd8c4a4, 0x34405e]), pat:P.leather, h:.13 }; s.pose = r.p(['tote','totePhone']); phone(r, s, 0, 21); s.earring = r.is(.5); if (r.is(.3)) s.acc.lanyard = hx('blue'); } },
  shirtman: { jp:'上着を脱いだ会社員', g:'work', w:4, sex:.2, age:['young','mid','mid'], main:['white','sax','pale','lgray','sky'], make(r, s, m) {
    const c = jitter(hx(m), r, 5); s.top = [L0({ c, c2:shade(c, .75), pat:r.p([0, P.pin, P.gingham]), len:.38, sleeve:r.is(.5) ? 1 : .5, loose:.014, collar:'shirt', placket:1, pocket:1, cuff:1, tie:r.is(.5) && hx(r.p(['navy','wine','green','mustard'])), tiep:P.border, tie2:0xe8e0cc })]; s.bottom = { k:'pants', c:jitter(hx(r.p(['charcoal','navy','black','beige'])), r), fit:'straight', crease:1, belt:0x2a2020 }; s.shoe = lea(r); s.belly = r.r(0, .06); s.glasses = gl(r, .5); s.acc.lanyard = hx(r.p(['blue','green','orange'])); s.acc.watch = 0x222222; if (r.is(.4)) { s.acc.brief = { c:0x2a2422 }; s.pose = 'carry'; } else s.pose = r.p(['phone','fold','back']); phone(r, s, 0x222228, 21); s.hairs = s.sex === 'm' ? ['part73','crop','short','slick'] : ['bun','bob','pony']; } },
  worker: { jp:'作業着の人', g:'work', w:3, sex:.12, age:['young','mid','mid','senior'], main:['sax','khaki','gray','navy','olive','beige'], make(r, s, m) {
    const c = jitter(m === 'sax' ? 0x7296b8 : hx(m), r); s.top = [L0({ c, off:.018, loose:.016, len:-.06, sleeve:1, collar:'shirt', zip:1, pocket:2, flap:1, rib:1, cuff:1, yoke:1, crease:1.4 })]; s.bottom = { k:'pants', c:shade(c, .92), fit:'straight', cargo:1 }; s.shoe = boot(r.p([0x2a2422, 0x8a5a30]), .06); s.shoe.lace = 0xd8c8a0; s.acc.towel = { c:0xf4f4f2, c2:0x7ab0e0, t:.66 }; if (r.is(.5)) s.hat = { k:'cap', c:shade(c, .9), logo:41, lc:0xffe27a }; s.hairs = s.sex === 'm' ? ['crop','buzz','short','spiky'] : ['pony','bun','shortbob']; s.beard = s.sex === 'm' && r.is(.35) ? r.p(['stache','goatee']) : null; s.pose = r.p(['fold','hang','back']); } },
  blazer: { jp:'ブレザーの学生', g:'school', w:4, sex:.55, age:['teen'], main:['navy','charcoal','beige','wine','gray'], make(r, s, m) {
    const k = hx(r.p(['red','green','blue','wine','gray'])), vb = .5, f = s.sex === 'f'; s.top = [L0({ c:0xfaf9f5, len:.1, sleeve:0, collar:'shirt', placket:1, tie:!f && k, tiep:P.border, tie2:0xf0e2b8, bowtie:f && k }), L0({ c:jitter(hx(m), r, 6), off:.024, loose:.004, len:-.1, sleeve:1, gap:suitGap(vb), vb, collar:'lapel', lowPocket:.08, suitBtn:1 })]; if (r.is(.6)) s.top.splice(1, 0, L0({ c:hx(pick2(r, ['ivory','gray','navy'], m)), pat:P.knit, off:.015, len:.05, sleeve:0, top:.84, collar:'none' })); s.bottom = f ? { k:'skirt', len:.4, flare:.32, pleat:.12, c:shade(k, .55), c2:0xd8d2c0, pat:P.check } : { k:'pants', c:hx(r.p(['charcoal','gray','navy'])), pat:r.is(.4) ? P.check : 0, c2:0xa8adb6, fit:'straight', crease:1 }; s.sock = { c:r.p([0xffffff, 0x25283a]), h:.72 }; s.shoe = loaf(r.p([0x3a241a, 0x1f1b1d])); if (r.is(.5)) { s.acc.pack = { c:hx(r.p(['black','navy','khaki'])), key:hx(s.oshi) }; s.pose = r.p(['strap','phone','hang']); } else { s.acc.tote = { c:0x25304c, pat:P.nylon, key:hx(s.oshi) }; s.pose = r.p(['tote','totePhone']); } phone(r, s); s.hc = ['black','dark','brown']; } },
  sailor: { jp:'セーラー服の学生', g:'school', w:3, sex:1, age:['teen'], main:['white','navy','black','sax'], make(r, s, m) {
    const c = jitter(m === 'sax' ? 0xcfe0f0 : hx(m), r, 4), nv = m === 'navy' || m === 'black' ? shade(c, .8) : 0x26335a; s.top = [L0({ c, len:.05, sleeve:r.is(.5) ? 1 : .45, loose:.012, collar:'sailor', colc:nv, bow:hx(r.p(['red','navy','wine','sky'])), cuff:1, cuffc:nv })]; s.bottom = { k:'skirt', len:.5, flare:.32, pleat:.13, c:nv }; s.sock = { c:r.p([0xffffff, 0x23263a]), h:.7, loose:r.is(.25) }; s.shoe = loaf(); if (r.is(.5)) { s.acc.brief = { c:0x2b2422 }; s.pose = 'carry'; } else { s.acc.pack = { c:0x26335a, key:hx(s.oshi) }; s.pose = r.p(['strap','phone']); } phone(r, s); s.hairs = ['twinlow','bob','pony','long','shortbob','hime']; s.hc = ['black','dark']; } },
  gakuran: { jp:'学ランの学生', g:'school', w:2, sex:0, age:['teen'], main:['black','navy'], make(r, s, m) {
    const c = jitter(m === 'black' ? 0x26272f : 0x24305a, r, 4); s.top = [L0({ c, off:.018, loose:.008, len:-.14, sleeve:1, collar:'stand', placket:1, btn:0xe5c15a, goldBtn:1, pocket:1 })]; s.bottom = { k:'pants', c, fit:'straight', crease:1 }; s.shoe = r.is(.5) ? loaf(0x1f1b1d) : snk(r, 'white'); s.acc.cross = { c:hx(r.p(['white','navy','red','khaki'])), pat:P.nylon, w:.13, h:.1 }; s.pose = r.p(['hang','phone','back']); phone(r, s); s.hairs = ['short','crop','spiky','buzz','mash']; s.hc = ['black','dark']; } },
  hoodie: { jp:'パーカーの若者', g:'casual', w:7, sex:.4, age:['teen','young','young'], main:['gray','black','navy','mustard','green','lav','red','ivory','sky','orange','pink'], make(r, s, m) {
    const z = r.is(.35); s.top = [L0({ c:jitter(hx(m), r), off:.024, loose:.026, len:-.06, sleeve:1, collar:'hood', kanga:1, rib:1, cuff:'rib', zip:z, print:z || r.is(.35) ? undefined : CELL[r.p(TEE)], pc:LIGHTC.includes(m) || m === 'gray' ? 0x26262e : 0xffffff, crease:1.4 })]; s.bottom = r.p([denim(r), wide(r), { k:'pants', fit:'jogger', c:hx(r.p(['black','gray','navy'])), stripe:r.is(.4) && 0xffffff }]); s.shoe = snk(r); if (r.is(.35)) s.headphone = hx(r.p(['black','white','red','sky'])); else { s.earphone = r.is(.4); if (r.is(.35)) s.hat = r.is(.5) ? { k:'cap', c:hx(r.p(['black','navy','green','red'])), logo:r.p([41, 0, 5]) } : { k:'beanie', c:hx(r.p(['black','mustard','wine','gray'])) }; } s.pose = r.p(['phone','hang','back','fold']); phone(r, s); if (r.is(.4)) s.acc.cross = { c:hx(r.p(['black','olive','gray'])), pat:P.nylon }; } },
  down: { jp:'ダウンジャケット', g:'casual', w:4, sex:.45, age:['teen','young','mid','senior'], main:['black','red','navy','mustard','olive','blue','white','orange','wine','teal'], make(r, s, m) {
    s.top = [L0({ c:jitter(hx(m), r), pat:P.nylon, off:.05, len:-.1, sleeve:1, puff:6, collar:'stand', zip:1, crease:0, top:1.02 })]; s.bottom = r.is(.6) ? denim(r) : chino(r); s.shoe = r.is(.5) ? snk(r) : boot(r.p([0x2a2422, 0x8a5a30]), .12); if (r.is(.5)) s.hat = { k:'beanie', c:hx(pick2(r, ['gray','black','red','mustard','ivory'], m)), pom:r.is(.5) && 0xffffff }; if (r.is(.4)) s.acc.pack = { c:hx(pick2(r, ['black','khaki','navy'], m)) }; s.pose = r.p(['hang','phone']); phone(r, s); } },
  coat: { jp:'ロングコート', g:'casual', w:5, sex:.55, age:['young','young','mid','mid','senior'], main:['camel','black','gray','navy','beige','wine','olive','ivory'], make(r, s, m) {
    const vb = .5, f = s.sex === 'f'; s.top = [L0({ c:jitter(hx(pick2(r, ['white','black','gray','ivory','wine'], m)), r), pat:P.knit, len:.05, sleeve:0, collar:r.is(.5) ? 'turtle' : 'crew' }), L0({ c:jitter(hx(m), r), pat:P.wool, off:.03, loose:.014, len:-.72, flare:.32, sleeve:1, gap:['coat', vb], vb, collar:'wide', lowPocket:-.05, fold:.01, suitBtn:1 })]; s.bottom = r.is(.7) || !f ? { k:'pants', c:jitter(hx(r.p(['black','charcoal','navy','indigo'])), r), fit:'slim' } : { k:'skirt', len:.8, flare:.12, wav:.01, c:hx('black') }; s.shoe = f ? boot(r.p([0x2a2422, 0x6b4530]), .2) : lea(r); if (r.is(.65)) s.acc.scarf = { c:jitter(hx(pick2(r, ['red','gray','mustard','navy','ivory','green'], m)), r), c2:0x2a2a33, pat:r.is(.4) ? P.check : P.knit }; if (f) { s.acc.tote = { c:r.p([0x5a3a28, 0x23212a, 0xb08a60]), pat:P.leather }; s.pose = r.p(['tote','totePhone']); } else s.pose = r.p(['hang','phone','back']); phone(r, s); s.glasses = gl(r, .3); } },
  knit: { jp:'ニットとロングスカート', g:'casual', w:5, sex:1, age:['young','young','mid','senior'], main:['ivory','mustard','wine','gray','sax','green','pale','brown','lav','teal'], make(r, s, m) {
    s.top = [L0({ c:jitter(hx(m), r), c2:shade(hx(m), .7), pat:r.is(.25) ? P.border : P.knit, off:.02, loose:.02, len:.14, sleeve:1, wide:.008, collar:r.is(.4) ? 'turtle' : 'crew', rib:1, cuff:'rib' })]; s.bottom = { k:'skirt', len:r.r(.72, .9), flare:r.r(.14, .3), c:jitter(hx(pick2(r, ['beige','brown','black','olive','gray','navy','ivory'], m)), r), c2:0xe4dac6, pat:r.p([0, 0, P.check, P.flower]), pleat:r.is(.3) ? .06 : 0 }; s.shoe = r.is(.5) ? boot(0x3a2a24, .1) : snk(r, 'white'); s.sock = { c:0x4a4048, h:.3 }; if (r.is(.5)) { s.acc.cross = { c:r.p([0x6b4530, 0x23212a, 0xb08a60]) }; s.pose = r.p(['hang','phone']); } else { s.acc.tote = { c:hx('ivory'), print:r.p([3, 42, 1]), pc:0x6a5058 }; s.pose = r.p(['tote','totePhone']); } phone(r, s); s.earring = r.is(.5); } },
  onepiece: { jp:'ワンピース', g:'casual', w:4, sex:1, age:['child','teen','young','mid'], main:['sky','yellow','red','navy','mint','pink','ivory','green','lav'], make(r, s, m) {
    const c = jitter(hx(m), r), pat = r.p([0, P.flower, P.dots, P.gingham, P.flower]), c2 = m === 'ivory' ? 0x4a78b0 : 0xffffff; s.top = [L0({ c, c2, pat, len:.38, sleeve:r.p([.35, .5, 1]), puffS:r.is(.4) ? .016 : 0, collar:r.is(.4) ? 'shirt' : 'crew', colc:r.is(.5) ? 0xffffff : c, colp:0, over:1 })]; s.bottom = { k:'skirt', len:r.r(.5, .82), flare:.34, c, c2, pat, wav:.035, tier:r.is(.3) ? 3 : 0 }; s.shoe = r.is(.5) ? snk(r, 'white') : pump(r); s.sock = { c:0xffffff, h:.15 }; if (r.is(.4)) s.hat = { k:'sun', c:0xe2c68c, c2:hx(pick2(r, ['navy','red','black','brown'], m)) }; s.acc.cross = { c:r.p([0x8a5a3a, 0xf0e4d0, 0x23212a]) }; s.pose = r.p(['hang','phone','carry']); phone(r, s); if (s.pose === 'carry') s.acc.shopper = { c:0xffffff, pc:shade(c, .7), print:0 }; } },
  street: { jp:'革ジャン・バンド系', g:'casual', w:3, sex:.35, age:['young','young','mid'], main:['black','brown','wine'], make(r, s, m) {
    s.top = [tee(r, pick2(r, ['white','black','gray','red'], m), { sleeve:0, len:0, print:r.p([6, 41, 5, 8]) }), L0({ c:jitter(m === 'black' ? 0x23222a : hx(m), r, 5), pat:P.leather, off:.026, loose:.008, len:.06, sleeve:1, gap:['street'], vb:.14, collar:'wide', rib:1, ribc:0x1f1e24, crease:1.6 })]; s.bottom = { k:'pants', c:jitter(hx('blackd'), r, 5), pat:P.denim, fit:'slim', belt:0x222222 }; s.shoe = boot(0x232024, .16); s.shoe.lace = 0x55555c; s.hc = ['black','blond','redH','silver','blueH','ash']; s.hairs = s.sex === 'm' ? ['spiky','center','messy','maneki','mash'] : ['shortbob','long','wave','high']; s.earring = 1; if (r.is(.35)) s.glasses = { k:'square', c:0x15151a, sun:1 }; s.pose = r.p(['fold','phone','hang']); phone(r, s); s.nail = 0x222228; } },
  overall: { jp:'オーバーオール', g:'casual', w:3, sex:.6, age:['child','teen','young'], main:['yellow','red','white','green','orange','sky','black'], make(r, s, m) {
    const d = jitter(hx(r.p(['denim','wash','indigo','blackd'])), r, 7); s.top = [L0({ c:jitter(hx(m), r), c2:m === 'white' ? 0x26335a : 0xffffff, pat:r.is(.6) ? P.border : 0, len:.1, sleeve:r.is(.5) ? 1 : .45, loose:.01 }), L0({ c:d, pat:P.denim, off:.021, len:.3, top:.52, sleeve:0, collar:'none', bib:1, over:1 })]; s.bottom = { k:'pants', c:d, pat:P.denim, fit:'straight', roll:1 }; s.shoe = snk(r); if (r.is(.4)) s.hat = { k:'bucket', c:hx(pick2(r, ['ivory','black','green','red'], m)) }; s.pose = r.p(['hang','phone']); if (s.age === 'child') s.pose = 'hang'; phone(r, s); if (r.is(.4)) s.acc.cross = { c:hx('brown') }; } },
  polo: { jp:'ポロシャツのおじさん', g:'casual', w:4, sex:0, age:['mid','mid','senior'], main:['navy','white','green','wine','sax','mustard','gray','pink'], make(r, s, m) {
    s.top = [L0({ c:jitter(hx(m), r), c2:LIGHTC.includes(m) ? 0x26335a : 0xf4f2ea, pat:r.is(.35) ? P.border : 0, len:r.is(.5) ? .36 : -.02, sleeve:.46, loose:.014, collar:'polo', placket:1, pocket:r.is(.5) ? 1 : 0, cuff:1 })]; s.bottom = chino(r, null, 'straight'); s.shoe = r.is(.5) ? snk(r) : loaf(); s.belly = r.r(.02, .09); s.build = r.r(1, 1.2); s.hairs = ['part73','crop','bald','short','slick']; s.glasses = gl(r, .5); s.acc.watch = 0x222222; if (r.is(.5)) s.acc.cross = { c:hx(r.p(['black','brown','khaki'])) }; s.pose = r.p(['back','fold','hang','phone']); phone(r, s); s.beard = r.is(.2) ? 'stache' : null; } },
  mama: { jp:'お出かけ中のお母さん', g:'casual', w:3, sex:1, age:['young','mid'], main:['white','navy','sax','khaki','red','gray'], make(r, s, m) {
    s.top = [L0({ c:jitter(hx(m), r), c2:LIGHTC.includes(m) ? 0x26335a : 0xf4f2ea, pat:P.border, len:.05, sleeve:.75, loose:.012 })]; s.bottom = denim(r, null, 'straight'); s.bottom.roll = 0; s.bottom.crop = .06; s.shoe = snk(r, 'white'); s.sock = { c:0xffffff, h:.1 }; s.hairs = ['bun','pony','bob','topbun','shortbob']; s.acc.pack = { c:hx(pick2(r, ['khaki','gray','navy','beige'], m)), key:0xffd23f }; s.acc.shopper = { c:0xf6f2e6, pc:hx(s.oshi), print:4 }; s.pose = 'carry'; } },
  kidB: { jp:'わんぱくな子', g:'kid', w:3, sex:.3, age:['child'], main:['red','blue','yellow','green','orange','sky','navy'], make(r, s, m) {
    s.top = [tee(r, m, { print:r.p([4, 3, 6, 41, 0, 13]) })]; s.bottom = { k:'shorts', len:.95, c:jitter(hx(pick2(r, ['navy','khaki','denim','black','beige'], m)), r) }; s.sock = { c:0xffffff, h:.35, line:hx(m) }; s.shoe = snk(r); if (r.is(.6)) s.hat = { k:'cap', c:hx(pick2(r, ['red','blue','yellow','green','navy'], m)), logo:0 }; if (r.is(.6)) { s.acc.pack = { c:hx(pick2(r, ['red','blue','green','yellow'], m)), w:.12, h:.14, d:.06, key:0xffd23f }; s.pose = 'strap'; } if (r.is(.4)) { s.pose = 'light'; s.acc.light = hx(s.oshi); } } },
  kidG: { jp:'おめかしした子', g:'kid', w:3, sex:.8, age:['child'], main:['pink','lav','sky','red','yellow','mint'], make(r, s, m) {
    const c = jitter(hx(m), r), f = s.sex === 'f', pat = f ? r.p([0, P.dots, P.gingham]) : P.knit; s.accent = hx(pick2(r, ['red','hot','purple','blue'], m)); s.top = [L0({ c:0xfbf9f4, len:.3, sleeve:.45, puffS:f ? .02 : 0, collar:'shirt', bowtie:!f && 0x26335a }), L0({ c, c2:0xffffff, pat, off:.017, len:f ? .36 : .0, sleeve:0, top:.82, over:f, collar:'none' })]; s.bottom = f ? { k:'skirt', len:.5, flare:.55, c, c2:0xffffff, pat, wav:.05, hem:0xffffff } : { k:'shorts', len:.9, c:0x34405e }; s.sock = { c:0xffffff, h:.4 }; s.shoe = { c:r.p([0x222026, 0xc83a48, 0xf4f0ea]), pat:P.leather, sole:.02, sc:0x222222, cut:.7, strapS:1 }; s.hairs = f ? ['twin','odango','twinlow','bob','high'] : ['mash','short']; s.pose = r.p(['hug','light','hang']); if (s.pose === 'hug') s.acc.plush = r.p([0xf6e7d2, 0xf7bcd2, 0xd9b48a, 0xbfe0f5]); if (s.pose === 'light') s.acc.light = hx(s.oshi); } },
  grandpa: { jp:'おじいさん', g:'senior', w:3, sex:0, age:['senior'], main:['beige','olive','navy','brown','gray','wine'], make(r, s, m) {
    s.top = [L0({ c:r.p([0xf4f2ea, 0xd5e3f3, 0xe8dcc0]), c2:0x8aa0b8, pat:r.p([0, P.gingham, P.check]), len:.2, sleeve:1, loose:.014, collar:'shirt', placket:1, cuff:1 }), L0({ c:jitter(hx(m), r), pat:r.is(.5) ? P.knit : 0, off:.026, loose:.01, len:0, sleeve:0, top:1.0, gap:['vest'], placket:1, vtop:.6, pocket:r.is(.6) ? 2 : 0, flap:1, collar:'none' })]; s.bottom = chino(r, null, 'straight'); s.shoe = r.is(.5) ? snk(r, 'gray') : loaf(); s.hairs = ['bald','crop','slick','part73']; s.hc = ['gray','silver']; s.beard = r.is(.45) ? r.p(['stache','full','goatee']) : null; s.glasses = gl(r, .55); if (r.is(.55)) s.hat = r.is(.5) ? { k:'hunting', c:jitter(hx('brown'), r), c2:0xc8b48c, pat:P.check } : { k:'fedora', c:hx(r.p(['charcoal','brown','beige'])), c2:0x2a2422 }; if (r.is(.6)) { s.acc.cane = 0x6b4326; s.pose = 'cane'; } else s.pose = 'back'; } },
  grandma: { jp:'おばあさん', g:'senior', w:3, sex:1, age:['senior'], main:['lav','wine','teal','pink','green','mustard','purple'], make(r, s, m) {
    const c = jitter(hx(m), r); s.top = [L0({ c:0xf4efe6, c2:c, pat:P.flower, len:.05, sleeve:0 }), L0({ c, pat:P.knit, off:.024, loose:.02, len:-.12, sleeve:1, gap:openGap(.16, .3), rib:1, cuff:'rib', placket:1, btn:0xf2ead8, collar:'none' })]; s.bottom = r.is(.5) ? { k:'skirt', len:.8, flare:.14, c:jitter(hx(r.p(['charcoal','brown','navy','gray'])), r), wav:.012 } : chino(r, null, 'straight'); s.sock = { c:0xc8b098, h:.4 }; s.shoe = loaf(0x4a3430); s.hairs = ['perm','bun','shortbob','perm']; s.hc = ['gray','silver','lavH','ash']; s.glasses = gl(r, .5); if (r.is(.3)) s.hat = { k:'bucket', c:hx(r.p(['beige','lav','ivory'])) }; if (r.is(.45)) { s.acc.cane = 0x8a5a36; s.pose = 'cane'; } else { s.acc.shopper = { c:hx('ivory'), pc:c, print:42 }; s.pose = 'carry'; } } }
};
const TYPES = Object.keys(T);
const GROUPS = { idol:'アイドル', otaku:'オタクっぽい', work:'仕事帰り', school:'学生', casual:'ふだん着', kid:'子ども', senior:'シニア' };
const AGEJ = { child:'子ども', teen:'10代', young:'20〜30代', mid:'40〜50代', senior:'60代以上' };
const HEIGHT = { child:[1.08, 1.36, 1.08, 1.36], teen:[1.48, 1.63, 1.58, 1.76], young:[1.5, 1.7, 1.62, 1.84], mid:[1.48, 1.66, 1.6, 1.8], senior:[1.42, 1.56, 1.54, 1.7] };

/* ---------- 1人ぶんの設定を決める ---------- */
function makeSpec(r, type, n, bag, want, stow) {
  const t = T[type], s = { n, type, group:t.g, acc:{}, pose:'hang', belly:0 };
  s.sex = want.sex && t.sex > 0 && t.sex < 1 ? want.sex : r() < t.sex ? 'f' : 'm'; s.age = want.age && t.age.includes(want.age) ? want.age : r.p(t.age); s.oshi = r.p(OSHI); s.accent = hx(s.oshi);
  const h = HEIGHT[s.age], i = s.sex === 'f' ? 0 : 2; s.H = r.r(h[i], h[i + 1]);
  s.build = r.r(.86, .96); s.bust = s.age === 'teen' ? r.r(.006, .012) : r.r(.01, .022);
  s.skin = jitter(SKIN[r.p([0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 5, 6, 7])], r, 5);
  s.main = bag(type, t.main); t.make(r, s, s.main);
  if (stow && (s.acc.light || s.acc.fan !== undefined)) { if (s.acc.fan !== undefined && s.acc.tote && r.is(.5)) { s.acc.tote.fan = s.acc.fan; s.acc.tote.fanT = s.acc.fanT; } delete s.acc.light; delete s.acc.light2; delete s.acc.fan; s.pose = s.acc.tote ? r.p(['tote','totePhone']) : s.age === 'child' ? r.p(['hang', s.acc.pack ? 'strap' : 'hang']) : s.type === 'happi' ? r.p(['hang','fold','phone']) : r.p(['hang','phone','phone','fold','back']); phone(r, s); }
  s.belly = 0; s.build = Math.min(s.build, .96); // みんなやせ型
  if (want.trolley) { s.acc.trolley = jitter(r.p([0xd3303c, 0x26335a, 0xc9ccd2, 0xf39ac0, 0x2f9a55, 0xf4c92e, 0x33363f, 0x6cc3ee]), r, 6); for (const k of ['phone','cane','light','light2','fan','plush']) delete s.acc[k]; s.pose = s.acc.tote ? 'pullTote' : s.acc.brief || s.acc.shopper ? 'pull' : 'pull'; }
  const f = s.sex === 'f'; let st = s.hairs || (s.age === 'senior' ? f ? ['perm','bun','shortbob','bob'] : ['bald','crop','slick','part73'] : f ? H_F : H_M);
  if (f) st = st.filter(x => !M_ONLY.includes(x)); if (s.hat && s.hat.k !== 'hachi') st = st.filter(x => !['topbun','odango','high','twin','half','pony'].includes(x)); if (!st.length) st = f ? ['bob','long','semi','twinlow'] : ['short','crop'];
  const style = bag(type + s.sex + (s.hat ? 1 : 0), st);
  const hc = r.p(s.hc || (s.age === 'senior' ? ['gray','silver','gray','ash'] : s.age === 'child' ? ['black','dark','brown'] : s.age === 'mid' ? ['black','dark','brown','black','chest'] : ['black','black','dark','dark','brown','brown','chest','beige','ash','blond']));
  s.hair = { style, name:hc, c:jitter(HAIRC[hc], r, 6) }; delete s.hairs; delete s.hc;
  if (s.mask === undefined && !s.beard && r.is(.12)) s.mask = r.p([0xffffff, 0xffffff, 0x2a2a30, 0xf0dfe0]); if (f && r.is(.15) && !s.hat) s.clip = hx(s.oshi);
  if (s.age === 'child') { s.build = .97; s.earring = s.nail = 0; } if (s.age === 'senior') s.stoop = r.r(.05, .17);
  s.label = t.jp; s.colorName = jn(s.main); s.hairName = HAIR[style].jp; s.ageName = AGEJ[s.age]; s.groupName = GROUPS[t.g];
  /* 見た目の合い言葉。key=服のタイプ×色×髪型、full=持ち物や小物まで全部 */
  s.key = [type, s.main, style, s.sex].join('/'); s.full = [s.key, hc, s.age, s.pose, s.bottom.k, s.bottom.c, s.shoe.c, !!s.glasses, !!s.hat, s.top.map(o => o.c + ':' + o.pat).join('_')].join('/');
  const old = s.age === 'senior', young = s.age === 'child' || (f && (s.age === 'teen' || s.age === 'young')), mix = (a, b, k) => [16, 8, 0].reduce((o, i) => o | Math.round(lerp(a >> i & 255, b >> i & 255, k)) << i, 0);
  s.face = { eye: r.p(old ? ['smile','smile','dot','sleepy'] : young ? ['big','big','dot','tall','smile'] : ['dot','dot','tall','sleepy','smile']), lash: f && !old && r.is(.7), brow: r.r(-.005, .07), browW: f ? r.r(.012, .018) : r.r(.02, .034), mouth: r.p(['smile','smile','smile','grin','open','cat','flat','o']), lip: f && !old && s.age !== 'child' ? mix(s.skin, 0xc03a4a, .75) : mix(s.skin, 0x5a2a24, .75), blush: mix(s.skin, 0xff7f86, young ? .5 : .28) };
  s.tempo = r.r(.88, 1.12); s.phase = r() * 9; return s;
}
/* ---------- 質感と模様（1枚のマテリアルを全員で共有） ---------- */
function makeMaterial(THREE, opt) {
  const tex = new THREE.CanvasTexture(drawAtlas()); tex.anisotropy = 8; tex.flipY = false;
  const m = new THREE.MeshStandardMaterial({ side:THREE.DoubleSide, roughness:.8, metalness:0 }); if (+THREE.REVISION < 129) m.skinning = true;
  const U = m.userData.u = { uAtlas:{ value:tex }, uEyes:{ value:opt.eyes ? 1 : 0 }, uMc:{ value:new THREE.Color(1, 1, 1) }, uLook:{ value:0 } }; // uLook=0:メンカラの衣装 1:メンカラを使わない黒と金の衣装
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'attribute vec4 aA;attribute vec4 aB;attribute vec2 aT;varying vec4 vA;varying vec4 vB;varying vec2 vT;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvA=aA;vB=aB;vT=aT;');
    sh.fragmentShader = `varying vec4 vA;varying vec4 vB;varying vec2 vT;uniform sampler2D uAtlas;uniform float uEyes;uniform vec3 uMc;uniform float uLook;float gH=0.;float gR=.85;float gM=0.;float gE=0.;float gK=0.;float gS=0.;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float bd(float x,float w,float a){x=abs(fract(x)-.5);return 1.-smoothstep(w-a,w+a,x);}
/* 黒地に金の線のアーガイル柄。k=0:生地 1:さし色 2:フリルとブーツ */
vec3 wear(float k,vec2 t,float fw){vec3 gold=vec3(.86,.69,.36),ivory=vec3(.95,.92,.86);vec2 q=t/vec2(.062,.085);float w=.012+fw*12.,d=abs(fract(q.x)-.5)+abs(fract(q.y)-.5);
vec3 c=mix(vec3(.085,.08,.11),vec3(.23,.215,.27),smoothstep(.5-w,.5+w,d));c=mix(c,gold,max(bd(q.x+q.y+.5,.022,w),bd(q.x-q.y+.5,.022,w)));return k>1.5?ivory:k>.5?gold:c;}
vec3 ppl(){float id=floor(vA.a*255.+.5);vec3 a=vA.rgb,b=vB.rgb,c=a;vec2 t=vT;float fw=max(length(fwidth(t)),1e-5),near=clamp(1.-fw/.0016,0.,1.);
if(id<.5){gH=near*.00025*ns(t*900.);c*=.97+.06*ns(t*60.);}
else if(id<1.5){vec2 q=t/.059;float w=.01+fw*9.,x1=bd(q.x,.24,w),y1=bd(q.y,.24,w),x2=bd(q.x+.5,.03,w),y2=bd(q.y+.5,.03,w);c=mix(a,b,(x1+y1)*.46);c=mix(c,a*1.35+.12,max(x2,y2)*.6);c*=1.-near*.08*step(.5,fract((t.x+t.y)*420.));}
else if(id<2.5)c=mix(a,b,bd(t.y/.042,.2,.01+fw*14.));
else if(id<3.5)c=mix(a,b,bd(t.x/.02,.05,.02+fw*28.)*.55);
else if(id<4.5){float tw=sin((t.x+t.y*.8)*2600.);gH=near*.00018*tw;c=a*(.88+.24*ns(t*vec2(38.,14.))+near*.09*tw);gR=.92;}
else if(id<5.5){float k=abs(fract(t.x*115.)-.5)*2.,v=abs(fract(t.y*150.+k*.5)-.5)*2.;gH=near*.0013*(k*.7+v*.5);c=a*(1.-near*(.22*(1.-k)+.12*(1.-v)));gR=1.;}
else if(id<6.5){vec2 q=t/.034;q.x+=.5*mod(floor(q.y),2.);float d=length(fract(q)-.5);c=mix(a,b,1.-smoothstep(.17-fw*14.,.2+fw*14.,d));}
else if(id<7.5){vec2 q=t/.05,i=floor(q),f=fract(q)-.5-(vec2(h21(i),h21(i+7.))-.5)*.35;float r=length(f)/(.2+.08*h21(i+9.)),pe=.75+.25*cos((atan(f.y,f.x+1e-5)+h21(i+3.)*6.)*5.);vec3 fc=mix(b,vec3(.95,.45,.55),step(.55,h21(i+5.))*.7);c=mix(a,fc,1.-smoothstep(pe-.06-fw*20.,pe+.06+fw*20.,r));c=mix(c,vec3(.98,.82,.3),1.-smoothstep(.25,.32+fw*20.,r));}
else if(id<8.5){float s=ns(vec2(t.x*26.,t.y*.9))*.6+ns(vec2(t.x*70.,t.y*1.6))*.4;c=mix(b,a*1.16,smoothstep(.2,.8,s));gH=near*.0012*s;gR=.52;}
else if(id<9.5)gR=.62;
else if(id<10.5){float ce=floor(vB.a*255.+.5);vec2 u=clamp(vec2(t.x,1.-t.y),.015,.985);vec4 x=texture2D(uAtlas,(vec2(mod(ce,8.),floor(ce/8.))+u)/8.);if(x.a<.4)discard;c=x.rgb/max(x.a,.01)*b;gR=.6;}
else if(id<11.5){gR=.3;gM=.7;}
else if(id<12.5){gE=1.;gR=.4;}
else if(id<13.5){gR=.36;c*=.95+.1*ns(t*160.);}
else if(id<14.5){gR=.5;c*=.96+.08*ns(t*40.);}
else if(id<15.5){vec2 q=t/.026;float w=.01+fw*20.;c=mix(b,a,.5*(bd(q.x,.25,w)+bd(q.y,.25,w)));}
else if(id<16.5){if(uEyes<.5)discard;gR=.3;}
else if(id<17.5){float n=ns(t*420.)*.6+ns(t*900.)*.4;gH=near*.0016*n;c*=.86+.26*n;gR=1.;}
else if(id>22.5){gE=.2;gR=.75;gK=1.;gS=1.;}
else if(id>19.5){c=uLook>.5?wear(id-20.,t,fw):id<20.5?uMc:id<21.5?uMc*.66:mix(uMc,vec3(1.),.62);gE=.5;gR=1.;gK=1.;}
else{float e=min(t.y,1.-t.y);c=mix(a,b,step(.035,e)*step(e,.05)+step(.06,e)*step(e,.066)+step(.012,e)*step(e,.018));gH=near*.0009*ns(vec2(t.x*1200.,t.y*1500.));gR=1.;}
return pow(clamp(c,0.,1.),vec3(2.2));}
` + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb=ppl();')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gM;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{vec3 qx=dFdx(-vViewPosition),qy=dFdy(-vViewPosition),r1=cross(qy,normal),r2=cross(normal,qx);float dt=dot(qx,r1);if(abs(dt)>1e-14)normal=normalize(abs(dt)*normal-sign(dt)*(dFdx(gH)*r1+dFdy(gH)*r2));}`)
      .replace('#include <lights_fragment_begin>', 'bool rsU=receiveShadow;bool receiveShadow=rsU&&gS<.5;\n#include <lights_fragment_begin>') // アイドルの肌は自分の影で暗くしない(顔・腕・脚の色をそろえる)
      .replace('#include <opaque_fragment>', 'if(gK>.5)outgoingLight=min(totalDiffuse+totalEmissiveRadiance,diffuseColor.rgb);\n#include <opaque_fragment>') // メンカラの布は、照明で元の色より明るくならない
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*gE*.75;');
  };
  return m;
}

/* ---------- 本体 ---------- */
function PolyPeople(THREE, opt) {
  /* stow=trueでうちわ・ペンライトをしまう  dist=[m]より近いと細かい形に切替  detail=細かさ4段階(遠→近)  budget=1フレームに形作りへ使う時間(ms) */
  opt = Object.assign({ seed:1, eyes:true, shadow:true, detail:[.5, .7, 1.6, 300000], dist:[5, 11, 24], budget:7, worker:true, stow:false }, opt || {});
  const material = makeMaterial(THREE, opt), LV = opt.detail, live = [], top = LV.length - 1, ghost = new THREE.MeshBasicMaterial({ colorWrite:false, depthWrite:false }); if (+THREE.REVISION < 129) ghost.skinning = true; let R0, used, usedFull, bags, count = 0;
  function reset(seed) { live.slice().forEach(remove); if (seed !== undefined) opt.seed = seed; R0 = rng(opt.seed * 7919 + 13); used = new Set(); usedFull = new Set(); bags = {}; count = 0; }
  /* 色や髪型はトランプのように配る。ひと回りするまで同じ札は出ない */
  function bag(name, arr) { const deal = () => arr.map(v => [R0(), v]).sort((x, y) => x[0] - y[0]).map(x => x[1]); let b = bags[name]; if (!b || !b.length) b = bags[name] = deal(); let i = b.findIndex(v => arr.includes(v)); if (i < 0) { b = bags[name] = deal(); i = 0; } return b.splice(i, 1)[0]; }
  function next(f) {
    f = f || {}; let pool = f.type ? [].concat(f.type) : f.group ? TYPES.filter(t => [].concat(f.group).includes(T[t].g)) : TYPES;
    pool = pool.filter(t => T[t] && !(f.sex === 'f' && T[t].sex === 0) && !(f.sex === 'm' && T[t].sex === 1) && (!f.age || T[t].age.includes(f.age)) && !(f.trolley && /^(kid|grand|lolita)/.test(t))); if (!pool.length) throw new Error('PolyPeople: 条件に合うタイプがありません');
    const W = pool.reduce((a, t) => a + T[t].w, 0); let s;
    for (let k = 0; k < 400; k++) { let x = R0() * W, ty = pool[0]; for (const t of pool) { x -= T[t].w; if (x <= 0) { ty = t; break; } } s = makeSpec(R0, ty, count + 1, bag, f, opt.stow); if (f.trolley && s.age === 'child') continue; if (f.want && k < 390 && !f.want(s)) continue; if (usedFull.has(s.full) || (k < 60 && used.has(s.key))) continue; break; }
    count++; used.add(s.key); usedFull.add(s.full); if (f.tweak) f.tweak(s); return s;
  }
  function geometry(s, d) {
    const g = new THREE.BufferGeometry(), size = { position:3, normal:4, aA:4, aB:4, aT:2, skinIndex:4, skinWeight:4 }; for (const k in size) g.setAttribute(k, new THREE.BufferAttribute(d[k], size[k], !/position|aT|skinIndex/.test(k)));
    g.setIndex(new THREE.BufferAttribute(d.index, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, s.H * .55, 0), s.H * .8); g.boundingBox = new THREE.Box3(new THREE.Vector3(-.6, 0, -.6), new THREE.Vector3(.6, s.H + .4, .8)); return g;
  }
  /* 細かい形は裏側のスレッドで作り、できたら差し替える。使えない環境ではその場で作る */
  let crew = null, jobId = 0; const jobs = new Map();
  function hire() {
    if (crew) return crew; crew = []; if (!opt.worker || typeof Worker === 'undefined') return crew;
    try { const url = URL.createObjectURL(new Blob(['const K=(' + CORE.toString() + ')();onmessage=e=>{const d=K.pack(e.data.s,e.data.q);postMessage({id:e.data.id,d},Object.keys(d).map(k=>d[k].buffer))}'], { type:'text/javascript' })); for (let i = 0; i < clamp((navigator.hardwareConcurrency || 4) - 1, 1, 3); i++) { const w = new Worker(url); w.load = 0; w.onmessage = e => { w.load--; const j = jobs.get(e.data.id); jobs.delete(e.data.id); if (j) { j.p.wait = -1; if (!j.p.dead && j.ver === j.p.ver) j.p.attach(j.l, e.data.d); } }; w.onerror = e => { e.preventDefault(); crew.length = 0; jobs.forEach(j => j.p.wait = -1); jobs.clear(); }; crew.push(w); } } catch (e) { crew = []; }
    return crew;
  }
  /* 手のひらの真ん中を grip に合わせる腕の曲げ方を逆算する。f=指の付け根の向き up=人差し指側 bend=ひじの向き。[骨, 回転] を返す */
  function reach(p, L, grip, f, up, bend) {
    const D = p.D, h = D.sc * (p.spec.sex === 'f' ? .92 : 1.03), vec = (...a) => new THREE.Vector3(...a), down = vec(0, -1, 0), i = L > 0 ? 5 : 8, y0 = f.clone().negate(), x0 = vec().crossVectors(y0, up).normalize(), hand = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x0, y0, vec().crossVectors(x0, y0)));
    const a = D.armY - D.elbY, b = D.elbY - D.wrY, d = grip.clone().sub(vec(-L * .021 * h, -.083 * h, 0).applyQuaternion(hand)).sub(vec(L * D.shA, D.armY, 0)), n = Math.min(d.length(), (a + b) * .998); d.normalize(); const t = (a * a - b * b + n * n) / (2 * n); bend = bend.clone(); bend.addScaledVector(d, -bend.dot(d)).normalize();
    const e = d.clone().multiplyScalar(t).addScaledVector(bend, Math.sqrt(Math.max(0, a * a - t * t))), w = d.clone().multiplyScalar(n).sub(e).normalize(), q1 = new THREE.Quaternion().setFromUnitVectors(down, e.normalize()), q2 = new THREE.Quaternion().setFromUnitVectors(down, w.applyQuaternion(q1.clone().invert()));
    return [[i, q1], [i + 1, q2], [i + 2, q1.clone().multiply(q2).invert().multiply(hand)]];
  }
  class Person {
    constructor(spec) {
      this.spec = spec; this.id = spec.n; this.speed = 0; this.cheer = 0; this.look = 0; this.t = this.walkT = spec.phase; this.w = 0; this.mesh = []; this.lv = this.wait = -1;
      const D = this.D = dims(spec), o = this.object = new THREE.Group(), y = t => D.leg + t * D.tor; o.userData.person = this;
      const pos = [[0, D.leg, 0], [0, y(.3), 0], [0, y(.56), 0], [0, y(1), 0], [0, D.headY - D.R * .75, 0]]; for (const L of [1, -1]) pos.push([L * D.shA, D.armY, 0], [L * D.shA, D.elbY, 0], [L * D.shA, D.wrY, 0]); for (const L of [1, -1]) pos.push([L * D.hipX, D.leg, 0], [L * D.hipX, D.kneeY, 0], [L * D.hipX, D.ankY, 0]);
      const inv = []; this.bones = pos.map((p, i) => { const b = new THREE.Bone(), q = PARENT[i] < 0 ? [0, 0, 0] : pos[PARENT[i]]; b.position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]); inv.push(new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2])); return b; });
      PARENT.forEach((p, i) => { if (p >= 0) this.bones[p].add(this.bones[i]); }); o.add(this.bones[0]); this.skel = new THREE.Skeleton(this.bones, inv);
      /* 動いた時だけ計算する。大人数でも軽くするための工夫 */
      o.matrixAutoUpdate = false; this.bones.forEach(b => b.matrixAutoUpdate = false); this.dirty = this.moved = true;
      /* 動いていない間は、骨の計算と描く物さがしを丸ごと飛ばす。手に物を持たせた人だけ骨の中も見る */
      const go = o.updateMatrixWorld; o.updateMatrixWorld = f => { if (this.moved || f) { this.moved = false; go.call(o, f); } }; o.addEventListener('childadded', () => { this.moved = true; }); this.bones[0].visible = false; this.bones.forEach(b => b.addEventListener('childadded', () => { this.bones[0].visible = this.moved = true; })); const up = this.skel.update; this.skel.update = () => { if (this.dirty || !this.skel.boneTexture) { this.dirty = false; up.call(this.skel); } };
    }
    build(l) { if (!this.mesh[l] && !this.dead) this.attach(l, pack(this.spec, LV[l])); }
    attach(l, d) { if (this.mesh[l]) return; const m0 = this.mesh.some(Boolean); const g = geometry(this.spec, d), m = new THREE.SkinnedMesh(g, this.mat || material); m.bind(this.skel, new THREE.Matrix4()); m.boundingSphere = g.boundingSphere; m.boundingBox = g.boundingBox; m.castShadow = opt.shadow && l === 0; m.receiveShadow = opt.shadow; m.visible = false; m.matrixAutoUpdate = false; m.matrixWorldNeedsUpdate = true; this.dirty = true; this.mesh[l] = m; this.object.add(m); if (this.lv >= 0 || !m0) { const w = this.lv; this.lv = -1; this.show(Math.max(w, l)); } }
    /* 持ち物や構えを変えて作り直す。細かい形はこのあと順に作られる */
    restyle(f) { f(this.spec); this.ver = (this.ver || 0) + 1; this.mesh.forEach((m, l) => { if (m) this.drop(l); }); this.lv = -1; this.D = dims(this.spec); this.build(0); this.build(1); this.show(top); }
    drop(l) { const m = this.mesh[l]; if (!m) return; this.object.remove(m); m.geometry.dispose(); this.mesh[l] = undefined; }
    /* 影はいつも一番軽い形が落とす。細かい形を出している間、軽い形は影だけの役になる */
    show(l) { while (l > 0 && !this.mesh[l]) l--; if (!this.mesh[l]) l = this.mesh.findIndex(Boolean); if (l < 0) return; if (l === this.lv && this.mesh[l].visible) return; this.lv = l; this.mesh.forEach((m, i) => { if (!m) return; m.visible = i === l || (i === 0 && opt.shadow); m.material = i === l ? this.mat || material : ghost; m.layers.set(i === l ? 0 : 1); }); /* 層1=影だけに使う形 */ }
    get triangles() { const m = this.mesh[this.lv]; return m ? m.geometry.index.count / 3 : 0; }
    /* 置き場所が変わっていたら反映する */
    sync() { const o = this.object, k = this.at || (this.at = []), p = o.position, q = o.rotation, c = o.scale.x; if (k[0] !== p.x || k[1] !== p.y || k[2] !== p.z || k[3] !== q.y || k[4] !== c || k[5] !== o.parent) { k[0] = p.x; k[1] = p.y; k[2] = p.z; k[3] = q.y; k[4] = c; k[5] = o.parent; o.updateMatrix(); this.dirty = this.moved = true; } }
    animate(dt) { this.pose(dt); for (const b of this.bones) b.updateMatrix(); this.dirty = this.moved = true; }
    /* スマホは縦にまっすぐ立てて顔の下に構え、手と腕だけを斜め下から入れる */
    phoneArm(x = -.07, y = -.02, z = .25, lean = .3) { const D = this.D, c = D.sc, V = (x, y, z) => new THREE.Vector3(x, y, z), a = lean - 1.6 * (this.spec.stoop || 0), U = V(0, Math.cos(a), Math.sin(a)); return reach(this, -1, V(x * c, D.armY + y * c, z * c), U.clone().multiplyScalar(Math.cos(PH)).add(V(Math.sin(PH), 0, 0)), V(0, Math.sin(a), -Math.cos(a)), V(-.45, -1, -.1)); }
    /* リュックの肩ひもを、手の甲を前に向けて握る */
    strapArm(L) { const D = this.D, s = this.spec, o = Math.max(0, ...s.top.map(t => t.off || 0)) + .012, V = (x, y, z) => new THREE.Vector3(x, y, z); return reach(this, L, V(L * .6 * (D.chest + o), D.leg + D.tor * .74, .84 * (D.dep + o) + .012), V(-L, .22, .12).normalize(), V(L * .2, 1, 0), V(L * .5, -1, -.35)); }
    pose(dt) {
      const s = this.spec, b = this.bones, D = this.D, P0 = POSE[s.pose], nod = P0.h * (s.hat && s.hat.k !== 'hachi' ? .25 : .5); this.t += dt * s.tempo; const t = this.t; this.w += ((this.speed > .03 ? 1 : 0) - this.w) * Math.min(1, dt * 7);
      const w = this.w, i = 1 - w; this.walkT += dt * Math.max(this.speed, .25 * w) / (.62 * D.sc) * 2.5; const p = this.walkT, br = Math.sin(t * 1.7), sh = i * .5 * Math.tanh(Math.sin(t * .55) * 3), sn = Math.sin(p), amp = w * clamp(.2 + this.speed * .15, 0, .5), sp = s.stoop || 0;
      b[0].position.set(sh * .022, D.leg - w * .012 + w * .014 * Math.cos(p * 2) - Math.abs(sh) * .003, 0); b[0].rotation.set(0, w * .07 * sn, sh * .035);
      const legs = (k, ph, side) => { const a = Math.sin(p + ph), kn = Math.max(0, Math.cos(p + ph)), rl = i * Math.max(0, side * sh); b[k].rotation.set(-a * amp - rl * .09, 0, -sh * .055 + side * .02); b[k + 1].rotation.x = w * (.08 + kn * .75 * (amp + .15)) + rl * .16; b[k + 2].rotation.x = w * (a * .18 - kn * .1) - rl * .07; };
      legs(11, 0, 1); legs(14, PI, -1);
      b[1].rotation.set(sp + .004 * br, -w * .05 * sn, -sh * .03); b[2].rotation.set(sp * .6 + .012 * br, -w * .06 * sn, -sh * .02);
      const lk = this.look + i * (P0.h > .2 ? .06 : .5) * clamp(Math.sin(t * .31 + s.phase) * 3 - 1, 0, 1) * Math.sin(t * .17 + s.phase * 3); b[3].rotation.set(-sp * .8 + nod, lk * .4, 0); b[4].rotation.set(-sp * .7 + nod + .015 * Math.sin(t * .9), lk * .6, sh * .03);
      const arm = (a, k, side, item) => { const free = a[2] > -.6 && !s.acc.cane && !(side < 0 && s.acc.trolley) ? 1 : side < 0 && s.acc.trolley ? 0 : .12, ch = item ? this.cheer : 0; b[k].rotation.set(a[0] + side * amp * .85 * free * sn + .015 * br - ch, 0, side * (a[1] + (D.wf - 1) * .35 + s.belly * .9 + .012 * br + ch * (.1 + .16 * Math.sin(t * 6.5)))); b[k + 1].rotation.set(a[2] - w * free * (.15 + .15 * side * sn) + (free < 1 ? .03 * Math.sin(t * 1.3 + side) : 0) + ch * .8, 0, -side * a[3]); };
      arm(P0.l, 5, 1, s.acc.light2); arm(P0.r, 8, -1, s.acc.light || s.acc.fan !== undefined); b[10].rotation.x = s.acc.light || s.acc.fan !== undefined ? .44 : s.acc.phone !== undefined ? -.22 : s.acc.cane ? caneWrist(s) : 0; b[7].rotation.x = s.acc.light2 ? .44 : 0;
      b[9].rotation.y = b[10].rotation.y = 0; b[7].rotation.z = b[10].rotation.z = b[7].rotation.y = b[6].rotation.y = 0;
      if (s.acc.phone !== undefined && P0.r === POSE.phone.r) for (const [n, q] of this.ph || (this.ph = this.phoneArm())) b[n].quaternion.copy(q);
      if (s.acc.pack) for (const [P1, L] of [[P0.l, 1], [P0.r, -1]]) if (P1 === POSE.strap.l) { const k = L > 0 ? 'sl' : 'sr'; for (const [n, q] of this[k] || (this[k] = this.strapArm(L))) b[n].quaternion.copy(q); }
      if (this.act) this.act(b, t, this);
    }
  }
  function spawn(f) { const p = new Person(next(f)); if (!(f && f.lazy)) p.build(0); if (f && f.quality) p.build(Math.min(top, f.quality)); p.show(top); p.animate(0); live.push(p); return p; }
  function remove(p) { const i = live.indexOf(p); if (i >= 0) live.splice(i, 1); p.dead = true; if (p.object.parent) p.object.parent.remove(p.object); p.mesh.forEach(m => m && m.geometry.dispose()); if (p.skel.dispose) p.skel.dispose(); }
  const v = new THREE.Vector3(), cp = new THREE.Vector3(), fw = new THREE.Vector3();
  function update(dt, camera) {
    const t0 = performance.now(), want = []; if (camera) camera.getWorldPosition(cp);
    if (camera) camera.getWorldDirection(fw);
    for (const p of live) {
      if (!camera) { p.animate(dt); p.sync(); continue; }
      p.sync(); if (p.object.parent && p.object.parent.parent) { v.copy(p.object.position); if (p.object.parent.matrixWorld) v.applyMatrix4(p.object.parent.matrixWorld); } else p.object.getWorldPosition(v); v.y += p.spec.H * .6; const d = p.dist = v.distanceTo(cp), D = opt.dist; let l = 0; while (l < top && d < D[top - 1 - l]) l++; const none = !p.mesh[0]; if (none) l = 0; if (!p.mesh[l] && p.wait < 0) want.push([none ? d - 1000 : d, p, l]); p.show(l);
      for (let k = 2; k <= top; k++) if (p.mesh[k] && k !== l && d > D[top - k] * 1.7) p.drop(k);
      p.late = (p.late || 0) + dt; p.tick = (p.tick === undefined ? p.id : p.tick) + 1; const back = (v.x - cp.x) * fw.x + (v.y - cp.y) * fw.y + (v.z - cp.z) * fw.z < -1.5, ev = back ? 8 : d < 7 ? 1 : d < 14 ? 2 : d < 26 ? 3 : 4; if (p.tick % ev === 0) { p.animate(p.late); p.late = 0; }
    }
    want.sort((a, b) => a[0] - b[0]); const C2 = want.length ? hire() : [];
    for (const [, p, l] of want) {
      if (C2.length) { const w = C2.reduce((a, b) => a.load <= b.load ? a : b); if (w.load > (l ? 1 : 5)) break; w.load++; p.wait = l; jobs.set(++jobId, { p, l, ver:p.ver }); w.postMessage({ id:jobId, s:p.spec, q:LV[l] }); }
      else { if (performance.now() - t0 > opt.budget * (l ? 1 : 4)) break; if (l > 1 && !p.mesh[1]) p.build(1); else p.build(l); p.show(l); }
    }
    return want.length + jobs.size;
  }
  reset();
  return { hand:heldHand, fresh:() => makeMaterial(THREE, opt), tint(p) { p.mat = makeMaterial(THREE, opt); p.mesh.forEach(m => { if (m && m.material !== ghost) m.material = p.mat; }); return p.mat.userData.u.uMc.value; }, reach, spawn, remove, update, reset, next, material, opt, get list() { return live; }, shape:pack, get count() { return count; }, get eyes() { return material.userData.u.uEyes.value > .5; }, set eyes(b) { material.userData.u.uEyes.value = b ? 1 : 0; }, set shadow(b) { opt.shadow = b; live.forEach(p => { p.mesh.forEach((m, i) => { if (m) { m.castShadow = b && !i; m.receiveShadow = b; } }); p.lv = -1; p.show(top); }); } };
}
PolyPeople.types = TYPES.map(k => ({ id:k, name:T[k].jp, group:T[k].g })); PolyPeople.groups = GROUPS; PolyPeople.drawAtlas = drawAtlas; PolyPeople.cells = CELL;
root.PolyPeople = PolyPeople;
if (typeof module !== 'undefined' && module.exports) module.exports = PolyPeople;
})(typeof globalThis !== 'undefined' ? globalThis : this);
