/* =====================================================================
   Live ― 3Dのライブ会場（素材ファイル不要）
   ゲームの進行は index.html 側が持ち、ここは見た目だけを受け持つ。
   const L = Live(THREE, { RoomEnvironment });
   L.prepare(members, hard)  次の公演のメンバーを用意する。hard=衣装も客席もメンカラにしない(画面では「ふつう」)
   L.enter(i, hex)     i番目のメンバーが、hexの衣装でステージに飛び出す
   L.clear() / L.exit()  色が合って喜ぶ / ステージの下へ戻る
   L.finale()          全員がステージに並ぶ
   L.title()           3Dに切り替わる最初の1回だけ呼ぶ。出しておいた絵と同じ客席から始める
   L.home(members, soft) ホーム。何秒かごとに次のメンバーへかわる。soft=客席の色を、いまの色からだんだん変える
   ===================================================================== */
window.Live = function (THREE, lib) {
'use strict';
const { RoomEnvironment } = lib;
const WHITE = '#ffffff', PI = Math.PI, TAU = PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
/* 最初のタイトル画面だけは、いつも同じ客席にする。3Dができるまで出しておく絵(images/venue-*.jpg)と、ぴったり重なるように */
let dice = 7; const sameDice = () => (dice = dice * 16807 % 2147483647) / 2147483647; let random = sameDice;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + random() * (b - a), damp = (dt, k) => 1 - Math.exp(-dt * k);
const FONT = '"M PLUS Rounded 1c","Hiragino Maru Gothic ProN","Yu Gothic UI",sans-serif', BEAT = 2.1;
const coarse = matchMedia('(pointer:coarse)').matches;

const renderer = new THREE.WebGLRenderer({ antialias:true, powerPreference:'high-performance' });
renderer.domElement.id = 'view3d'; renderer.autoClear = false; renderer.toneMapping = THREE.NoToneMapping; // 色当てのゲームなので、色が変わる処理はしない
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
{ const s = renderer.shadowMap, draw = s.render; s.render = (l, a, c) => { c.layers.enable(1); draw.call(s, l, a, c); c.layers.disable(1); }; } // 影だけに使う形(層1)は、影を描く時だけ見せる
const tex = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); f(x, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.redraw = g => { x.clearRect(0, 0, w, h); g(x, w, h); t.needsUpdate = true; }; return t; };
const pm = new THREE.PMREMGenerator(renderer), ENV = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose();
const std = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color:c, roughness:.7 }, o)), flat = (c, o) => new THREE.MeshBasicMaterial(Object.assign({ color:c }, o));

const people = PolyPeople(THREE, { seed:Math.floor(rnd(1, 99999)), detail:[.5, .75, coarse ? 1.3 : 1.8], dist:[8.5, 15], stow:true });
/* ================= 会場 ================= */
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(29, 1, .1, 120), CZ = -5.6, TOP = 1.1, SX = 3.1, SZ = 2.6, HOLE = .62; // ステージは四角(幅の半分SX、奥行きの半分SZ)
scene.background = new THREE.Color(0x05040b); scene.fog = new THREE.Fog(0x07060f, 14, 52); scene.environment = ENV; scene.environmentIntensity = .1;
scene.add(camera, new THREE.HemisphereLight(0x8d86c8, 0x1a1428, .42));
const back = new THREE.DirectionalLight(0xa9b4ff, 1.1); back.position.set(2, 9, -22); back.target.position.set(0, 1, 0); scene.add(back, back.target);
/* スポットライト。衣装の色が正しく見えるように真っ白 */
const spot = new THREE.SpotLight(0xffffff, 0, 0, .3, .55, 0); spot.position.set(-1.2, 7.6, 2.2); spot.target.position.set(0, TOP + .8, CZ); spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.camera.near = 4; spot.shadow.camera.far = 16; spot.shadow.bias = -.0006; spot.shadow.normalBias = .02; scene.add(spot, spot.target);
const fill = new THREE.SpotLight(0xffffff, 0, 0, .3, .7, 0); fill.position.set(2.6, 2.6, 1.5); fill.target = spot.target; scene.add(fill);
const mood = new THREE.Color(0x3a2a6a), moodTo = new THREE.Color(0x3a2a6a), tint = []; // 今のメンカラにそまる照明
const arena = new THREE.Group(); scene.add(arena);

const ledTex = tex(2048, 128, () => {}); ledTex.wrapS = THREE.RepeatWrapping; const leds = [];
function ledText(name) { ledTex.redraw((x, w, h) => { x.font = `800 74px ${FONT}`; x.textBaseline = 'middle'; x.fillStyle = '#fff'; const t = name + '　★　LIVE　★　'; let q = 0; const l = x.measureText(t).width, n = Math.max(1, Math.round(w / l)); for (let i = 0; i < n; i++) { x.save(); x.translate(i * w / n, h / 2); x.scale(w / n / l, 1); x.fillText(t, 0, 4); x.restore(); q++; } }); leds.forEach(t => { t.needsUpdate = true; }); }
let pit, lift;
{ // センターステージ(四角)
  const g = new THREE.Group(); g.position.set(0, 0, CZ); arena.add(g);
  const rect = (T, x, z) => new T([[-x, -z], [x, -z], [x, z], [-x, z]].map(q => new THREE.Vector2(...q))), frame = (x, z, ix, iz) => { const a = rect(THREE.Shape, x, z); a.holes.push(rect(THREE.Path, ix, iz)); return new THREE.ShapeGeometry(a); };
  const wall = (x, y, z) => { const b = new THREE.BoxGeometry(x, y, z); b.setIndex([...b.index.array].filter((_, i) => i < 12 || i > 23)); b.clearGroups(); return b; }; // ふたと底のない箱
  const floorT = tex(1024, 1024, (x, w) => { const c = w / 2; const q = x.createRadialGradient(c, c, 0, c, c, c); q.addColorStop(0, '#4b4860'); q.addColorStop(.6, '#353248'); q.addColorStop(1, '#262335'); x.fillStyle = q; x.fillRect(0, 0, w, w); x.strokeStyle = 'rgba(255,255,255,.09)'; x.lineWidth = 2; for (let i = 1; i < 8; i++) { const v = i / 8 * w; x.beginPath(); x.moveTo(v, 0); x.lineTo(v, w); x.moveTo(0, v); x.lineTo(w, v); x.stroke(); } });
  const tg = frame(SX, SZ, HOLE, HOLE), uv = tg.attributes.uv, ps = tg.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) / SX / 2 + .5, ps.getY(i) / SZ / 2 + .5);
  const top = new THREE.Mesh(tg.rotateX(-PI / 2), std(0xffffff, { map:floorT, roughness:.62 })); top.position.y = TOP; top.receiveShadow = true; g.add(top);
  for (const [x, z, w] of [[HOLE + .035, HOLE + .035, .018], [1.9, 1.55, .012], [SX - .07, SZ - .07, .03]]) { const m = flat(0xffffff, { toneMapped:false }); tint.push([m, .8]); const o = new THREE.Mesh(frame(x + w, z + w, x - w, z - w).rotateX(-PI / 2), m); o.position.y = TOP + .004; g.add(o); }
  const side = new THREE.Mesh(wall(SX * 2, TOP, SZ * 2), std(0x17151f, { roughness:.5 })); side.position.y = TOP / 2; g.add(side);
  const dots = tex(1024, 64, (x, w, h) => { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); for (let i = 0; i < 64; i++) for (let j = 0; j < 4; j++) { x.fillStyle = `rgba(255,255,255,${.35 + .65 * Math.abs(Math.sin(i * .39 + j * .8))})`; x.beginPath(); x.arc(i * 16 + 8, j * 16 + 8, 5, 0, TAU); x.fill(); } }); dots.wrapS = THREE.RepeatWrapping; dots.repeat.set(2, 1);
  const dm = flat(0xffffff, { map:dots }); tint.push([dm, .9]); const band = new THREE.Mesh(wall(SX * 2 + .05, .22, SZ * 2 + .05), dm); band.position.y = TOP - .2; g.add(band); g.userData.dots = dots; pit = g;
  g.add(new THREE.Mesh(wall(HOLE * 2, 2.4, HOLE * 2).translate(0, TOP - 1.2, 0), std(0x0c0b12, { side:THREE.BackSide })));
  lift = new THREE.Mesh(new THREE.BoxGeometry(HOLE * 2 - .024, .06, HOLE * 2 - .024), std(0x46435a, { roughness:.65 })); lift.position.y = TOP - .03; lift.receiveShadow = true; g.add(lift);
}
/* 客席のすり鉢。段ごとに人とペンライトを並べる */
const seats = [], near = []; /* near=自分のまわり。引きの画面でだけ見せる */ const inView = a => Math.abs(a) < 1.2; // 正面(-Z)からの角度
{
  const AISLE = .3, aisle = [], prof = [], tier = (r0, y0, n, dr, dy) => { for (let i = 0; i < n; i++) { prof.push([r0 + i * dr, y0 + i * dy], [r0 + (i + 1) * dr, y0 + i * dy]); const r = r0 + (i + .5) * dr, k = Math.floor(r * TAU / .62); for (let j = 0; j < k; j++) { const a = (j + (i % 2) * .5) / k * TAU - PI; if (!inView(a)) continue; const f = a / AISLE, off = Math.abs(f - Math.round(f - .5) - .5) * AISLE * r; if (off < .62) continue; seats.push([Math.sin(a) * r, y0 + i * dy, CZ - Math.cos(a) * r, .55, r0 > 20 ? i + 8 : i]); } /* 通路の階段とあかり */ for (let q = -8; q < 8; q++) { const a = (q + .5) * AISLE; if (inView(a)) aisle.push([a, r0 + i * dr, y0 + i * dy, dr, dy]); } } };
  prof.push([14.5, 0], [14.5, 1.9]); tier(14.5, 1.9, 8, .95, .5); prof.push([22.1, 8.9]); tier(22.1, 8.9, 8, .9, .62); prof.push([29.3, 18]);
  const bg0 = new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(...p)), 96).toNonIndexed(); bg0.computeVertexNormals(); const bowl = new THREE.Mesh(bg0, std(0x2b283a, { side:THREE.DoubleSide, roughness:.95 })); bowl.position.z = CZ; arena.add(bowl);
  for (const [r, y, h, sp] of [[14.42, 1.35, .62, 1], [22.02, 8.15, 1, -1]]) { const t = ledTex.clone(); leds.push(t); t.repeat.set(r > 20 ? -7 : -9, 1); const m = flat(0xffffff, { map:t, transparent:true, side:THREE.BackSide, fog:false }); tint.push([m, 1]); const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 128, 1, true), m); o.position.set(0, y, CZ); o.userData.led = [t, sp]; arena.add(o); const bg = new THREE.Mesh(new THREE.CylinderGeometry(r + .04, r + .04, h + .1, 128, 1, true), flat(0x08070e, { side:THREE.BackSide })); bg.position.copy(o.position); arena.add(bg); }
  { const ob = new THREE.Object3D(), inst = (g, m, l, f) => { const q = new THREE.InstancedMesh(g, m, l.length); l.forEach((e, i) => { f(ob, e); ob.updateMatrix(); q.setMatrixAt(i, ob.matrix); }); arena.add(q); }, pol = (a, R, y) => ob.position.set(Math.sin(a) * R, y, CZ - Math.cos(a) * R), box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const half = aisle.flatMap(e => [[...e, 0], [...e, 1]]); inst(box(1, 1, 1), std(0x4b465e, { roughness:.9 }), half, (o, [a, R, y, dr, dy, k]) => { pol(a, R + dr * (k ? .25 : -.25), y + dy * (k ? .25 : -.25) + .02); o.rotation.set(0, -a, 0); o.scale.set(1.0, dy * .5, dr * .5); });
    const lamp = flat(0xffffff); tint.push([lamp, .8]); inst(box(1.0, .025, .03), lamp, aisle, (o, [a, R, y]) => { pol(a, R - .03, y + .02); o.rotation.set(0, -a, 0); o.scale.setScalar(1); });
    const chair = []; seats.forEach(e => { if (e[3] < 1) chair.push(e); }); const cm = std(0x3a3560, { roughness:.75 }), yaw = (o, x, z) => { o.rotation.set(0, Math.atan2(-x, CZ - z), 0); o.scale.setScalar(1); }; inst(box(.46, .46, .06).translate(0, .66, -.3), cm, chair, (o, [x, y, z]) => { o.position.set(x, y, z); yaw(o, x, z); }); inst(box(.44, .07, .1).translate(0, .46, -.25), cm, chair, (o, [x, y, z]) => { o.position.set(x, y, z); yaw(o, x, z); });
    const rail = std(0x9a97ad, { roughness:.35, metalness:.6 }); for (const [R, y] of [[14.55, 1.9], [22.15, 8.9]]) { for (const h of [.5, .92]) { const t = new THREE.Mesh(new THREE.TorusGeometry(R, h > .8 ? .028 : .016, 8, 160, 2.6).rotateZ(PI / 2 - 1.3).rotateX(-PI / 2), rail); t.position.set(0, y + h, CZ); arena.add(t); } inst(new THREE.CylinderGeometry(.018, .018, .92, 6).translate(0, .46, 0), rail, Array.from({ length:44 }, (_, i) => -1.29 + i * .06), (o, a) => { pol(a, R, y); o.rotation.set(0, 0, 0); o.scale.setScalar(1); }); } }
  const fl = new THREE.Mesh(new THREE.CircleGeometry(15, 64).rotateX(-PI / 2), std(0x100e17, { roughness:.9 })); fl.position.z = CZ; arena.add(fl);
  /* アリーナ席は四角いステージを囲んで、辺にそって並ぶ */
  const put = (x, z) => { x += rnd(-.08, .08); z += rnd(-.08, .08); if (z > 3.4 || Math.abs(x) > 13 || Math.hypot(x, z - CZ) > 13.9) return; (z > -2.9 && Math.abs(x) < 1.5 + Math.max(0, z + 2.9) * .5 ? near : seats).push([x, 0, z, 1]); };
  for (let o = 1.3, i = 0; o < 12; o += .92, i++) { const X = SX + o, Z = SZ + o, n = Math.round(2 * X / .68), m = Math.round(2 * Z / .68); for (let j = 0; j <= n; j++) { const x = -X + (j + (i % 2) * .5) / n * 2 * X; if (x > X) continue; put(x, CZ - Z); put(x, CZ + Z); } for (let j = 1; j < m; j++) { const z = CZ - Z + (j + (i % 2) * .5) / m * 2 * Z; if (z > CZ + Z - .4) continue; put(-X, z); put(X, z); } }
}
const nearG = new THREE.Group(); arena.add(nearG);
/* ペンライトの海。1本=1枚の板で、いつもカメラを向く。色は1人ずつ少し遅れて変わる */
const PAL = COLORS.map(c => new THREE.Color().setStyle(c.h, THREE.LinearSRGBColorSpace)); // シェーダーの中ではsRGBの値のまま扱う
const uSea = { uT:{ value:0 }, uHype:{ value:0 } };
/* 腕を振る角度。人の形とペンライトの両方で同じ式を使い、肩から先がひとかたまりで揺れるようにする */
/* 振りは2拍で1回の「うー、おい!」。実際のライブの動画から、手の高さとペンライトの倒れを1コマずつ測って平均し、なめらかな曲線にしたもの。
   y は拍の位置で、2.0(=0)が「おい!」(曲の2拍目・4拍目)。止まる所はなく、下から上へ、上から下へ流れ続ける
   うー =手は胸の前。ペンライトは前へ倒れている。上がりながら手を体へ引きよせ、ペンライトを手前へ起こしてためる
   おい!=手は口の高さ。引きよせた所から前へ返す。着いた時にはもう前へ倒れている。下りる時も一度手前へ起きる。体は上下しない
   人ごとに大きさ(e)と間(p)がちがい、ゆっくり揺らぐ。JSとシェーダーで同じ数字を使う。並びは 平均, cos1, sin1, cos2, sin2, cos3, sin3 */
const LIFT = [0.4823, 0.4632, 0.0055, 0.0030, -0.0111, 0.0221, 0.0248], TILT = [-0.0244, -0.0726, 0.0479, 0.4544, 0.2297, -0.0341, -0.0417];
const wave = (k, y) => { let v = k[0]; for (let n = 1; n < 4; n++) v += k[n * 2 - 1] * Math.cos(PI * n * y) + k[n * 2] * Math.sin(PI * n * y); return v; };
const call = (T0, p) => { const t = T0 * BEAT + 1 + p * .12; return t + .04 * Math.sin(t * .37 + p * 40); }, liftAt = y => wave(LIFT, y), tiltAt = y => Math.tan(wave(TILT, y));
const waveG = k => k.map((v, i) => i ? `${v.toFixed(4)}*${i % 2 ? 'cos' : 'sin'}(${(Math.ceil(i / 2) * PI).toFixed(5)}*y)` : v.toFixed(4)).join('+').replace(/\+-/g, '-');
const SWING = `float call(float p){float t=uT*${BEAT.toFixed(3)}+1.+p*.12;t+=.04*sin(t*.37+p*40.);return mod(t,2.);}
float liftAt(float y,float e){return .5+(${waveG(LIFT)}-.5)*mix(.72,1.04,e);}
float tiltAt(float y){return ${waveG(TILT)};}\n`;
/* 手の位置。l=高さ。まん中で体へ引きよせる */
const reachTo = (p, l, dy, tilt) => { const c = p.D.sc; return people.reach(p, -1, V3(lerp(-.19, -.16, l) * c, p.D.armY + (lerp(-.13, .16, l) + dy) * c, (lerp(.33, .35, l) - .08 * Math.sin(clamp(l, 0, 1) * PI)) * c), V3(.35, .2, 1).normalize(), V3(0, 1, tilt).normalize(), V3(-.6, -1, .1)); };
/* 客席のペンライト。手元のものと同じ操作でしか色が変わらない(B=1つ次へ、C=1つ前へ、A=覚えた色へ)。
   だから途中の色は必ず順番に通る。気づく早さと押す早さは1人ずつちがい、押しすぎて戻る人や、遠回りする人もいる */
const fans = [], fanC = [];
const addFan = set => { const N = PAL.length, f = { i:Math.floor(random() * N), to:0, dir:1, over:0, mem:Math.floor(random() * N), sp:rnd(.11, .2), t:Infinity, set }; fans.push(f); set(PAL[f.i]); return f; };
const fanTo = (f, i, now) => {
  f.to = i; f.t = Infinity; f.over = 0; if (now) { f.i = i; f.set(PAL[i]); return; } if (f.i === i) return;
  const N = PAL.length, d = (i - f.i + N) % N; f.dir = d <= N / 2 ? 1 : -1; if (Math.abs(d - N / 2) < N / 6 && random() < .25) f.dir *= -1; f.over = random() < .1 ? 1 : 0; f.t = T + .2 + Math.min(1.5, -Math.log(1 - random()) * .4);
};
const stepFans = () => {
  const N = PAL.length;
  for (const f of fans) while (T >= f.t) {
    if (f.mem === f.to && f.i !== f.to) { f.i = f.mem; f.over = 0; f.t = Infinity; } // A:覚えていた色
    else { const at = f.i === f.to; f.i = (f.i + f.dir + N) % N; if (at) { f.over = 0; f.dir *= -1; f.t += rnd(.25, .4); } else if (f.i !== f.to) f.t += f.sp * rnd(.8, 1.25); else if (f.over) f.t += f.sp; else f.t = Infinity; } // B・C:となりの色
    f.set(PAL[f.i]);
  }
  fanC.forEach(a => { if (a.dirty) { a.needsUpdate = true; a.dirty = false; } });
};
function sea(list) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = list.length;
  const A = { aPiv:[], aOff:[], aO1:[], aO2:[], aFwd:[], aCol:[], aPh:[] }; list.forEach(s => { A.aPiv.push(...s.piv); A.aOff.push(...s.off); A.aO1.push(...s.o1); A.aO2.push(...s.o2); A.aFwd.push(...s.fwd); A.aCol.push(1, 1, 1); A.aPh.push(s.ph, s.e, 0); });
  for (const k in A) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(A[k]), 3)); { const a = g.attributes.aCol; a.setUsage(THREE.DynamicDrawUsage); fanC.push(a); list.forEach((_, i) => addFan(c => { a.setXYZ(i, c.r, c.g, c.b); a.dirty = true; })); }
  /* 1本は 持ち手(光らない)0〜.13m、光る部分 .13〜.34m。握りこぶしは持ち手の真ん中 */
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms:uSea, transparent:true, depthWrite:false, blending:THREE.CustomBlending, blendSrc:THREE.OneFactor, blendDst:THREE.OneMinusSrcAlphaFactor,
    vertexShader:`attribute vec3 aPiv,aOff,aO1,aO2,aFwd,aCol,aPh;uniform float uT,uHype;varying vec2 vP;varying vec3 vC;varying float vF;
${SWING}void main(){float y=call(aPh.x),b=liftAt(y,aPh.y);vec3 h=aPiv+aOff+aO1*b+aO2*b*b,w=vec3(tiltAt(y),0.,0.),u=normalize(vec3(0.,1.,0.)*cos(w.x)+aFwd*sin(w.x)+cross(aFwd,vec3(0.,1.,0.))*aPh.x*.14);
vec4 p=viewMatrix*vec4(h-u*.065,1.),q=viewMatrix*vec4(h+u*.275,1.);vec2 d=normalize(q.xy-p.xy+1e-5);float l=length(q.xy-p.xy),W=.17;
vP=vec2(position.x*W,mix(-.03,l+W,position.y));p=mix(p,q,clamp(vP.y/max(l,.001),0.,1.));p.xy+=d*(vP.y-clamp(vP.y,0.,l))+vec2(d.y,-d.x)*vP.x;vF=l;
vC=aCol;gl_Position=projectionMatrix*p;}`,
    fragmentShader:`varying vec2 vP;varying vec3 vC;varying float vF;void main(){float j=vF*.382,r=.0165,d=length(vec2(vP.x,vP.y-clamp(vP.y,j+r,vF-r))),w=max(fwidth(vP.x),.002);
float co=1.-smoothstep(r,r+w,d),h=exp(-d*30.)*.5*(1.-smoothstep(.1,.165,d))*smoothstep(j-.1,j+.03,vP.y);vec3 c=mix(vC,vec3(1.),.3*(1.-smoothstep(0.,.013,d)));
float gy=step(0.,vP.y)*step(vP.y,j+.004),gr=(1.-smoothstep(.0175,.0175+w,abs(vP.x)))*gy;vec3 gc=vec3(.1,.098,.125)*(1.4-abs(vP.x)*45.)+vC*.16*smoothstep(j-.03,j,vP.y);
vec3 o=c*co+vC*h*(1.-co);float al=co;o=mix(o,gc,gr);al=mix(al,1.,gr);gl_FragColor=vec4(o,al);}` })); m.frustumCulled = false; m.renderOrder = 3; return m;
}
/* お客さん。ステージの近くは people.js の人を腕を上げた形で固めて使い、遠くのスタンドは軽い専用の形にする。
   向き(区画)ごとに分けて、画面に映らない区画は描かない */
const dup = { n:0 }, uAmb = { value:new THREE.Color() };
const lit = (m, dim) => { const f = m.onBeforeCompile; m.onBeforeCompile = (sh, g) => { f.call(m, sh, g); Object.assign(sh.uniforms, { uAmb, uDim:{ value:dim }, uT:uSea.uT, uHype:uSea.uHype }); // 客席のうす明かりと、曲に合わせた上下
  sh.vertexShader = 'varying float vHt;attribute vec3 aSk,aHr;attribute float aHue;attribute vec2 aB1;attribute vec3 aM1,aM2;uniform float uT,uHype;\n' + SWING + sh.vertexShader.replace('vA=aA;vB=aB;', `vA=aA;vB=aB;{float id=floor(aA.a*255.+.5);if(id==9.)vA.rgb=min(aA.rgb*aSk,1.);else if(id==8.){vA.rgb=min(aA.rgb*aHr,1.);vB.rgb=min(aB.rgb*aHr,1.);}else if(id!=4.&&id!=16.&&id!=11.){float c=cos(aHue),n=sin(aHue);vec3 k=vec3(.57735);vA.rgb=clamp(vA.rgb*c+cross(k,vA.rgb)*n+k*dot(k,vA.rgb)*(1.-c),0.,1.);vB.rgb=clamp(vB.rgb*c+cross(k,vB.rgb)*n+k*dot(k,vB.rgb)*(1.-c),0.,1.);}}`).replace('#include <project_vertex>', `vHt=position.y;{float b=liftAt(call(aB1.x),aB1.y);transformed+=aM1*b+aM2*b*b;}\n#include <project_vertex>`);
  sh.fragmentShader = 'varying float vHt;uniform vec3 uAmb;uniform float uDim;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight*=uDim;\n#include <opaque_fragment>').replace('#include <lights_fragment_begin>', '{float k=max(0.,dot(normal,normalize(vec3(-.5,.62,.6))));totalEmissiveRadiance+=diffuseColor.rgb*uAmb*(.22+2.1*k*k)*mix(.3,1.,smoothstep(.25,1.15,vHt));}\n#include <lights_fragment_begin>'); }; m.customProgramCacheKey = () => 'crowd' + m.type; return m; };
{
  const bakeMat = lit(people.fresh(), .4), geoOf = (o, ix) => { const g = new THREE.BufferGeometry(); for (const k in o) g.setAttribute(k, o[k]); if (ix) g.setIndex(ix); return g; };
  /* 1人を、腕を上げた形のまま固めて、頭と体に分ける。別の人の頭と体を組み合わせ、色も変えるので、同じ人は並ばない */
  const bake = (i, qs) => {
    const p = people.spawn({ group:['otaku', 'casual', 'work', 'casual'], age:i % 4 ? 'young' : 'mid', lazy:true, tweak:s => { s.acc = { hold:1 }; s.pose = 'hang'; s.face.mouth = ['open', 'smile', 'grin', 'open'][i % 4]; if (i % 5) s.mask = null; } }), D = p.D, c = D.sc, up = rnd(-.04, .04); let ex = 0; /* 振りの途中の高さ(0〜1) */
    p.act = b => { b[4].rotation.set(-.1, 0, 0); b[0].position.x = 0; for (const [n, q] of reachTo(p, ex, up, [.6, -.4, .35][ex * 2])) b[n].quaternion.copy(q); if (i % 3 === 0) for (const [n, q] of people.reach(p, 1, V3(.17 * c, D.armY - .12 * c, .26 * c), V3(-.3, .9, .3).normalize(), V3(0, .2, 1), V3(.6, -1, 0))) b[n].quaternion.copy(q); };
    p.animate(0); p.object.updateMatrixWorld(true); const pose = () => p.bones.map((b, k) => b.matrixWorld.clone().multiply(p.skel.boneInverses[k])), M = pose(), hand = V3(.021 * c, -.083 * c, 0).applyMatrix4(p.bones[10].matrixWorld), piv = V3().setFromMatrixPosition(p.bones[8].matrixWorld), v = V3(), w = V3(), t = V3(), neck = V3().setFromMatrixPosition(p.bones[3].matrixWorld), yN = D.leg + D.tor * .95; const later = l => { ex = l; p.animate(0); p.object.updateMatrixWorld(true); return [pose(), V3(.021 * c, -.083 * c, 0).applyMatrix4(p.bones[10].matrixWorld)]; }, [Mm, hm] = later(.5), [Mt, ht] = later(1);
    /* 下・途中・上の3つの形を通る曲線にする。位置 = 下 + q1*l + q2*l*l */
    const bend = (a, m, b) => { const q2 = a.clone().add(b).addScaledVector(m, -2).multiplyScalar(2); return [b.clone().sub(a).sub(q2), q2]; }, [h1, h2] = bend(hand, hm, ht), vm = V3(), vt = V3();
    const geos = qs.map(q => { const d = people.shape(p.spec, q), n = d.position.length / 3, P = new Float32Array(n * 3), N = new Float32Array(n * 3), R1 = new Float32Array(n * 3), R2 = new Float32Array(n * 3); for (let k = 0; k < n; k++) { let arm = 0; vm.set(0, 0, 0); vt.set(0, 0, 0); v.set(0, 0, 0); w.set(0, 0, 0); for (let e = 0; e < 4; e++) { const W = d.skinWeight[k * 4 + e] / 255; if (!W) continue; if (d.skinIndex[k * 4 + e] >= 8 && d.skinIndex[k * 4 + e] <= 10) arm += W; vm.addScaledVector(t.fromArray(d.position, k * 3).applyMatrix4(Mm[d.skinIndex[k * 4 + e]]), W); vt.addScaledVector(t.fromArray(d.position, k * 3).applyMatrix4(Mt[d.skinIndex[k * 4 + e]]), W); const m = M[d.skinIndex[k * 4 + e]]; v.addScaledVector(t.fromArray(d.position, k * 3).applyMatrix4(m), W); w.addScaledVector(t.set(d.normal[k * 4], d.normal[k * 4 + 1], d.normal[k * 4 + 2]).transformDirection(m), W); } v.toArray(P, k * 3); if (arm) { const [a, b] = bend(v, vm, vt); a.toArray(R1, k * 3); b.toArray(R2, k * 3); } w.normalize().toArray(N, k * 3); }
      const isHead = k => { let q2 = 0; for (let e = 0; e < 4; e++) if (d.skinIndex[k * 4 + e] === 3 || d.skinIndex[k * 4 + e] === 4) q2 += d.skinWeight[k * 4 + e]; const pat = d.aA[k * 4 + 3]; return q2 > 127 || pat === 8 || (pat === 9 && d.position[k * 3 + 1] > yN && Math.abs(d.position[k * 3]) < .08 * c); };
      const part = want => { const map = new Int32Array(n).fill(-1), ks = [], ix = []; for (let e = 0; e < d.index.length; e += 3) { if (isHead(d.index[e]) !== want) continue; for (let j = 0; j < 3; j++) { const k = d.index[e + j]; if (map[k] < 0) { map[k] = ks.length; ks.push(k); } ix.push(map[k]); } }
        const get = (a, z, T, nn) => { const o = new T(ks.length * z); ks.forEach((k, j) => { for (let m = 0; m < z; m++) o[j * z + m] = a[k * z + m]; }); return new THREE.BufferAttribute(o, z, nn); }, g = geoOf({ position:get(P, 3, Float32Array), normal:get(N, 3, Float32Array), aA:get(d.aA, 4, Uint8Array, true), aB:get(d.aB, 4, Uint8Array, true), aT:get(d.aT, 2, Float32Array), aM1:get(R1, 3, Float32Array), aM2:get(R2, 3, Float32Array) }, new THREE.BufferAttribute(new Uint16Array(ix), 1)); if (want) g.translate(-neck.x, -neck.y, -neck.z); return g; };
      return { head:part(true), body:part(false) }; });
    const rgb = v2 => [v2 >> 16 & 255, v2 >> 8 & 255, v2 & 255]; people.remove(p); return { geos, hand, h1, h2, piv, neck, skin:rgb(p.spec.skin), hair:rgb(p.spec.hair.c) };
  };
  const NV = 48, kinds = Array.from({ length:NV }, (_, i) => bake(i, coarse ? [.3, .1] : [.5, .2, .1])), o = new THREE.Object3D(), SEC = 20, SKINS = [[255, 217, 176], [255, 217, 176], [251, 208, 166], [251, 208, 166], [244, 195, 151], [244, 195, 151], [255, 223, 192], [255, 223, 192], [233, 180, 136], [215, 159, 114], [160, 110, 75]], HAIRS2 = [[35, 32, 42], [35, 32, 42], [58, 42, 38], [58, 42, 38], [93, 61, 44], [93, 61, 44], [124, 77, 48], [180, 140, 96], [226, 192, 114], [133, 127, 128], [231, 154, 184], [106, 140, 201], [155, 58, 52], [166, 148, 203]];
  for (const [list, to] of [[seats, arena], [near, nearG]]) {
    const sets = new Map(), put = [], used = new Set(), add = (key, g, piv, e) => { if (!sets.has(key)) sets.set(key, { g, piv, l:[] }); sets.get(key).l.push(e); };
    list.forEach(s => { const [x, y, z, k] = s, sec = Math.floor((Math.atan2(x, CZ - z) + PI) / TAU * SEC), rr = Math.hypot(x, z - CZ), lod = k < 1 || rr > 8.2 ? 2 : rr > 5.5 ? 1 : 0;
      /* 区画ごとに使う頭と体を16種類ずつ選び(16×16=256通り)、同じ組み合わせは二度と使わない。近くでは頭だけ・体だけの重なりも避ける */
      const by = put.filter(e => Math.abs(e.x - x) < 2 && Math.hypot(e.x - x, e.y - y, e.z - z) < 2); let h, b, t = 0; do { const w = t < 120 ? 16 : NV; h = (sec * 7 + Math.floor(random() * w)) % NV; b = (sec * 11 + Math.floor(random() * w)) % NV; t++; } while (t < 600 && (used.has(h * 99 + b) || (t < 60 && by.some(e => e.h === h || e.b === b)))); if (used.has(h * 99 + b)) dup.n++; used.add(h * 99 + b); put.push({ x, y, z, h, b }); if (put.length > 320) put.shift();
      const H = kinds[h], K = kinds[b], pick = a => a[Math.floor(random() * a.length)], sk = pick(SKINS), hr = pick(HAIRS2), hue = rnd(-PI, PI); s.ph = random() < .12 ? rnd(.8, 1.5) : rnd(-.45, .45); s.e = .35 + .75 * Math.pow(random(), .8); o.position.set(x, y - (k < 1 ? .02 : 0), z); o.rotation.y = Math.atan2(-x, CZ - z) + rnd(-.12, .12); o.scale.setScalar(rnd(.94, 1.05)); o.updateMatrix(); const m0 = o.matrix.clone(), m1 = m0.clone().multiply(new THREE.Matrix4().makeTranslation(K.neck.x, K.neck.y, K.neck.z));
      { const q = K.hand.clone().applyMatrix4(m0), v = K.piv.clone().applyMatrix4(m0); s.piv = v.toArray(); s.off = q.sub(v).toArray(); for (const [n, h] of [['o1', K.h1], ['o2', K.h2]]) s[n] = h.clone().transformDirection(m0).multiplyScalar(h.length() * o.scale.x).toArray(); s.fwd = V3(0, 0, 1).applyQuaternion(o.quaternion).toArray(); }
      const e = (m, S) => ({ m, ph:s.ph, e:s.e, sk:sk.map((c, i) => c / S.skin[i]), hr:hr.map((c, i) => c / S.hair[i]), hue }); add(sec + 'h' + h + '/' + lod, H.geos[Math.min(lod, H.geos.length - 1)].head, V3(), e(m1, H)); add(sec + 'b' + b + '/' + lod, K.geos[Math.min(lod, K.geos.length - 1)].body, K.piv, e(m0, K)); });
    sets.forEach(({ g, piv, l }) => { const q = geoOf(g.attributes, g.index), A = (n, z, f) => q.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(l.flatMap(f)), z)); A('aB1', 2, e => [e.ph, e.e]); A('aSk', 3, e => e.sk); A('aHr', 3, e => e.hr); A('aHue', 1, e => [e.hue]); const m = new THREE.InstancedMesh(q, bakeMat, l.length); l.forEach((e, i) => m.setMatrixAt(i, e.m)); m.computeBoundingSphere(); m.boundingSphere.radius += .3; to.add(m); });
  }
}
arena.add(sea(seats)); nearG.add(sea(near));
/* 天井のトラスと、動く照明 */
const beams = [];
{
  const tr = new THREE.Group(); tr.position.set(0, 6.3, CZ); arena.add(tr); const mt = std(0x2b2937, { roughness:.4, metalness:.6 }), R = 10, arc = (r, y) => new THREE.Mesh(new THREE.TorusGeometry(r, .035, 6, 90, 2.6).rotateZ(PI / 2 - 1.3).rotateX(-PI / 2).translate(0, y, 0), mt);
  tr.add(arc(R, 0), arc(R + .4, 0), arc(R + .2, .36)); const rod = new THREE.InstancedMesh(new THREE.CylinderGeometry(.016, .016, 1, 5), mt, 160), o = new THREE.Object3D(), pt = (r, y, a) => V3(Math.sin(a) * r, y, -Math.cos(a) * r); let n = 0;
  for (let i = 0; i < 53; i++) { const a = -1.3 + i * .05, ps = [pt(R, 0, a), pt(R + .4, 0, a), pt(R + .2, .36, a + .025)]; for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) { const d = ps[q].clone().sub(ps[p]), l = d.length(); o.position.copy(ps[p]).addScaledVector(d, .5); o.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize()); o.scale.set(1, l, 1); o.updateMatrix(); rod.setMatrixAt(n++, o.matrix); } } rod.count = n; tr.add(rod);
  const bg = new THREE.ConeGeometry(1, 1, 40, 1, true).translate(0, -.5, 0);
  for (let i = 0; i < 9; i++) {
    const a = -1.12 + i * .28, p = pt(R, -.22, a), h = new THREE.Group(); h.position.copy(p); tr.add(h);
    h.add(new THREE.Mesh(new THREE.CylinderGeometry(.13, .1, .3, 16).translate(0, .06, 0), mt)); const lens = flat(0xffffff); const e = new THREE.Mesh(new THREE.CircleGeometry(.1, 20).rotateX(PI / 2).translate(0, -.1, 0), lens); h.add(e); tint.push([lens, 1]);
    const u = { uC:{ value:new THREE.Color() }, uA:{ value:.3 } }, b = new THREE.Mesh(bg, new THREE.ShaderMaterial({ uniforms:u, transparent:true, depthWrite:false, side:THREE.DoubleSide, blending:THREE.AdditiveBlending, vertexShader:'varying float vY;varying vec3 vN,vV;void main(){vY=-position.y;vec4 p=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-p.xyz);gl_Position=projectionMatrix*p;}', fragmentShader:'varying float vY;varying vec3 vN,vV;uniform vec3 uC;uniform float uA;void main(){float f=abs(dot(normalize(vN),normalize(vV)));gl_FragColor=vec4(uC*uA*pow(f,1.6)*pow(1.-vY,1.7),1.);}' }));
    b.scale.set(.75, 11, .75); b.position.y = -.1; h.add(b); beams.push({ h, u, i });
  }
}
/* アイドルを照らす光の筒と、床のあかり */
const cone = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 48, 1, true).translate(0, -.5, 0), new THREE.ShaderMaterial({ uniforms:{ uA:{ value:0 } }, transparent:true, depthWrite:false, side:THREE.BackSide, blending:THREE.AdditiveBlending, vertexShader:'varying float vY;varying vec3 vN,vV;void main(){vY=-position.y;vec4 p=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-p.xyz);gl_Position=projectionMatrix*p;}', fragmentShader:'varying float vY;varying vec3 vN,vV;uniform float uA;void main(){float f=abs(dot(normalize(vN),normalize(vV)));gl_FragColor=vec4(vec3(1.,.98,.94)*uA*pow(f,2.)*smoothstep(1.,.35,vY),1.);}' }));
cone.position.set(-1.6, 9, CZ - 2.4); { const d = V3(0, TOP - .2, CZ).sub(cone.position), l = d.length(); cone.quaternion.setFromUnitVectors(V3(0, -1, 0), d.normalize()); cone.scale.set(1.15, l, 1.15); } arena.add(cone);
/* 紙ふぶき */
const CONF = 420, conf = new THREE.InstancedMesh(new THREE.PlaneGeometry(.035, .055), new THREE.MeshBasicMaterial({ side:THREE.DoubleSide }), CONF), bits = Array.from({ length:CONF }, () => ({ t:9 })); conf.frustumCulled = false; conf.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(conf); let confN = 0;
{ const c = new THREE.Color(1, 1, 1), z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < CONF; i++) { conf.setColorAt(i, c); conf.setMatrixAt(i, z); } }
function burst(n, cols, big) { const c = new THREE.Color(); for (let i = 0; i < n; i++) { const k = confN++ % CONF, b = bits[k], a = rnd(0, TAU), r = big ? rnd(0, 3.4) : rnd(.7, 1.1); Object.assign(b, { t:0, life:rnd(1.6, 2.6) * (big ? 1.6 : 1), x:Math.sin(a) * r, y:big ? rnd(TOP + 1, TOP + 3.6) : TOP + .05, z:CZ + Math.cos(a) * r, vx:Math.sin(a) * rnd(.2, .9), vz:Math.cos(a) * rnd(.2, .9), vy:big ? rnd(0, 1.5) : rnd(2.6, 5), r:rnd(0, 9), w:rnd(3, 9) }); conf.setColorAt(k, c.set(cols[i % cols.length])); } conf.instanceColor.needsUpdate = true; }
const o3 = new THREE.Object3D(); function stepConf(dt) { let on = 0; bits.forEach((b, i) => { if (b.t > 8) return; b.t += dt; if (b.t > b.life) { b.t = 9; o3.scale.setScalar(0); } else { on = 1; b.vy = lerp(b.vy, -.9, damp(dt, 2.6)); b.vx *= 1 - dt; b.vz *= 1 - dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; o3.scale.setScalar(sm(b.life, b.life - .4, b.t)); } o3.position.set(b.x + Math.sin(b.t * 3 + b.r) * .05, b.y, b.z); o3.rotation.set(b.r + b.t * b.w, b.r * 2 + b.t * b.w * .6, b.t * 2); o3.updateMatrix(); conf.setMatrixAt(i, o3.matrix); on = 1; }); if (on) conf.instanceMatrix.needsUpdate = true; }

/* ================= 人 ================= */
let T = 0; // 音楽の時計(秒)。一時停止で止まる
const micG = new THREE.Group(); { const m = new THREE.Mesh(new THREE.CylinderGeometry(.0125, .0095, .15, 20).rotateX(PI / 2), std(0x23222b, { roughness:.35 })), h = new THREE.Mesh(new THREE.SphereGeometry(.024, 20, 14).translate(0, 0, .092), std(0x8d8c98, { roughness:.45, metalness:.7 })), r = new THREE.Mesh(new THREE.CylinderGeometry(.0165, .0165, .012, 20).rotateX(PI / 2).translate(0, 0, .07), std(0xd8d8e0, { roughness:.3, metalness:.6 })); m.position.z = .01; micG.add(m, h, r); }
const DOWN = V3(0, -1, 0), tv0 = V3(), tv1 = V3(), tv2 = V3(), tv3 = V3(), tv4 = V3(), tq0 = new THREE.Quaternion(), tq1 = new THREE.Quaternion(), tq2 = new THREE.Quaternion(), te = new THREE.Euler();
/* 曲に合わせた動き。k=振り付けの種類 */
function dance(b, t, p) {
  const D = p.D, c = D.sc, s = p.st, k = p.k, ph = T * BEAT * PI, up = Math.abs(Math.sin(ph)), sw = Math.sin(ph), slow = Math.sin(ph / 2), hap = p.hap || 0, fly = p.fly || 0, wave = p.wave || 0, sq = (p.sq || 0) * c;
  const lift = (1 - hap) * (1 - fly), stepK = wave ? .8 : [1, .6, .85, .45][k];
  b[0].position.set(.045 * slow * lift, D.leg - (.022 + .035 * (1 - up) * (1 - hap)) * c - sq, -sq * .25); b[0].rotation.set(.02, .12 * slow, .05 * slow * lift);
  /* 足の裏は床の決まった場所に置いたまま、腰だけを動かす。踏みかえる時だけ足を持ち上げる */
  for (const [i, S, q] of [[11, 1, Math.max(0, -slow)], [14, -1, Math.max(0, slow)]]) {
    const h = q * q * .13 * lift * stepK, a = D.leg - D.kneeY, l = D.kneeY - D.ankY, q0 = tq0.setFromEuler(b[0].rotation), inv = tq1.copy(q0).invert();
    const A = tv0.set(S * (D.hipX + .012), D.ankY + h + fly * (S > 0 ? .2 : .09), .004 + h * .35 - fly * (S > 0 ? .2 : .05)).sub(b[0].position).applyQuaternion(inv).sub(tv1.set(S * D.hipX, 0, 0)), n = Math.min(A.length(), (a + l) * .9995), d = A.normalize(), t = (a * a - l * l + n * n) / (2 * n), k0 = tv2.set(S * .12, 0, 1); k0.addScaledVector(d, -k0.dot(d)).normalize();
    const e = tv3.copy(d).multiplyScalar(t).addScaledVector(k0, Math.sqrt(Math.max(0, a * a - t * t))), w = tv4.copy(d).multiplyScalar(n).sub(e).normalize(); b[i].quaternion.setFromUnitVectors(DOWN, e.normalize()); b[i + 1].quaternion.setFromUnitVectors(DOWN, w.applyQuaternion(tq2.copy(b[i].quaternion).invert()));
    b[i + 2].quaternion.copy(q0).multiply(b[i].quaternion).multiply(b[i + 1].quaternion).invert().multiply(tq2.setFromEuler(te.set(h * 2.2 + fly * .75, S * .16, 0))); }
  b[1].rotation.set(.05 - .04 * up + sq * 2.6, -.06 * slow, -.05 * slow * lift); b[2].rotation.set(-.02, -.06 * slow, -.03 * slow);
  b[3].rotation.set(-.02, .06 * slow, .03 * slow); b[4].rotation.set(-.05 + .05 * up - hap * .06, .1 * Math.sin(ph / 4) * (1 - hap), .07 * slow);
  const V = (x, y, z) => V3(x * c, D.armY + y * c, z * c), my = (D.headY - D.R * .5 - D.armY) / c, set = (L, g, f, u, bd) => { for (const [n, q] of people.reach(p, L, g, f.normalize(), u.normalize(), bd)) b[n].quaternion.copy(q); };
  /* 右手はマイクを口元へ */
  set(-1, V(-.075, my - .115, (D.R + .055) / c), V3(.72, .12, .55), V3(.28, .82, -.42), V3(-.8, -1, -.1));
  /* 左手は振り付け */
  /* [手の位置, 指の向き, 親指の向き]。手のひらをお客さんに向ける */
  const A = [ [V(.37 + .06 * sw, .38, .12), V3(.3 * sw + .1, 1, .05), V3(-1, 0, 0)], [V(lerp(.27, .4, up), lerp(.04, .24, up), lerp(.24, .3, up)), V3(.25, 1, .1), V3(-1, .2, 0)], [V(.42, .06 + .16 * up, .14), V3(.6, .9, .1), V3(-.9, .6, 0)], [V(.24 + .12 * up, .06 + .1 * up, .28), V3(-.15 + .4 * up, 1, .1), V3(-1, 0, 0)] ][k];
  const hw = lerp(Math.sin(ph * 2), 1.25 * sw, wave), H = [V(.35 + .06 * hw, .44, .1), V3(.3 * hw + .08, 1, .05), V3(-1, 0, 0)]; const m = i => A[i].clone().lerp(H[i], sm(0, 1, Math.max(hap, fly, wave)));
  set(1, m(0), m(1), m(2), V3(1, -.7, -.2));
}
/* hard(画面では「ふつう」)では、衣装は全員おそろい(people.js の wear) */
const GOLD = '#e2c070'; let hard = false;
const FACE = { eye:'big', lash:true, brow:.03 };
function makeIdol(m, i) {
  const p = people.spawn({ type:'idol', lazy:true, tweak:s => { s.hair.style = m.style; s.hair.c = parseInt(m.hair.slice(1), 16); s.face = Object.assign(s.face, FACE, { eye:m.eye || 'big', mouth:m.mouth || 'open' }); s.mask = null; s.glasses = null; delete s.clip; s.acc = { hold:1 }; s.pose = 'hang'; s.hand = 'open'; } });
  p.mc = people.tint(p); p.k = i % 4; p.act = dance; p.look = 0; const mic = p.mic = micG.clone(); mic.position.set(.021 * p.D.sc * .92, -.083 * p.D.sc * .92, 0); p.bones[10].add(mic); p.name = m.name; hide(p, i); arena.add(p.object); return p;
}
/* 出番が来るまで、ステージの下で待つ */
function hide(p, i = 0) { p.st = 'wait'; p.s = p.hap = p.fly = p.wave = p.sq = 0; p.object.position.set(0, -3 - i * .4, CZ); p.object.rotation.y = 0; }
let cast = [], now = null, guest = null;
/* メンバーの人形。必要になった時に作り、しばらく出番のない人形は片づける(22人ぶん持つと重いため) */
const troupe = new Map();
function gather(members) {
  const ids = new Set(members.map(m => m.id)); troupe.forEach((p, id) => { if (!ids.has(id) && p !== guest) { people.remove(p); troupe.delete(id); } });
  members.forEach((m, i) => { if (!troupe.has(m.id)) troupe.set(m.id, makeIdol(m, i)); });
}
const dress = (p, on) => { p.mat.userData.u.uLook.value = on ? 1 : 0; };
const paint = (p, hex) => p.mc.setStyle(hex, THREE.LinearSRGBColorSpace);

/* 目の前のお客さん */
const front = [];
const stickMat = new THREE.MeshBasicMaterial({ color:0xffffff });
[[-1.5, -2.35], [-.92, -2.2], [.86, -2.28], [1.42, -2.2], [2.05, -2.35], [2.7, -2.2], [-2.1, -2.25]].forEach(([x, z], i) => {
  const p = people.spawn({ group:['otaku', 'casual'], age:'young', lazy:true, want:s => !s.hat && s.type !== 'lolita', tweak:s => { s.H = Math.min(s.H, rnd(1.52, 1.62)); s.acc = { hold:1 }; s.pose = 'hang'; } }); p.object.position.set(x, 0, z); p.object.rotation.y = Math.atan2(-x, CZ - z); arena.add(p.object); front.push(p);
  const g = new THREE.Group(), h = p.D.sc, m = stickMat.clone(); g.add(new THREE.Mesh(new THREE.CylinderGeometry(.0135, .0125, .13, 16).rotateX(PI / 2), std(0x1d1c24, { roughness:.4 })), new THREE.Mesh(new THREE.CapsuleGeometry(.0125, .17, 6, 18).rotateX(PI / 2).translate(0, 0, .16), m));
  const u = { uC:{ value:V3(1, 1, 1) } }, gl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms:u, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, vertexShader:'varying vec2 v;void main(){vec4 a=modelViewMatrix*vec4(0.,0.,.075,1.),b=modelViewMatrix*vec4(0.,0.,.245,1.);vec2 d=normalize(b.xy-a.xy+1e-5);float l=length(b.xy-a.xy);v=vec2(position.x*.34,mix(-.17,l+.17,position.y+.5));vec4 p=a;p.xy+=d*v.y+vec2(d.y,-d.x)*v.x;v.y-=clamp(v.y,0.,l);gl_Position=projectionMatrix*p;}', fragmentShader:'varying vec2 v;uniform vec3 uC;void main(){float d=length(v);gl_FragColor=vec4(uC*exp(-d*24.)*.6*(1.-smoothstep(.1,.17,d)),1.);}' })); gl.frustumCulled = false; gl.renderOrder = 4; g.add(gl);
  g.position.set(.021 * h, -.083 * h, 0); g.rotation.y = 0; p.bones[10].add(g); addFan(c => { u.uC.value.set(c.r, c.g, c.b); m.color.setRGB(c.r, c.g, c.b, THREE.SRGBColorSpace); }); p.j = rnd(-.45, .6);
  p.act = (b, t, q) => { const D = q.D, c = D.sc, y = call(T, q.j), l = liftAt(y); b[0].position.y = D.leg - .012; b[4].rotation.x = -.12; for (const [n, r] of reachTo(q, l, 0, tiltAt(y))) b[n].quaternion.copy(r); };
});

/* ================= 手元のペンライト =================
   画面のボタン(HTML)とぴったり重なるように、1単位=1pxの別の場面に描く */
const hs = new THREE.Scene(), hc = new THREE.PerspectiveCamera(20, 1, 100, 6000), HD = 2200, MM = 2571; hs.environment = ENV; hs.environmentIntensity = .35;
hs.add(new THREE.HemisphereLight(0xb9b4e6, 0x2a2030, .5)); const key = new THREE.DirectionalLight(0xffffff, 1.15); key.position.set(-.5, .7, 1); hs.add(key); const glowL = new THREE.PointLight(0xffffff, 1.6, 0, 0); hs.add(glowL);
class Pen {
  constructor(root, hand) {
    this.root = root; const g = this.g = new THREE.Group(); hs.add(g); this.body = new THREE.Group(); g.add(this.body); this.press = { A:0, B:0, C:0 }; this.sw = 0; this.col = new THREE.Color();
    this.u = { uC:{ value:V3(1, 0, 0) }, uOn:{ value:1 }, uB:{ value:1 } };
    this.tubeM = new THREE.ShaderMaterial({ uniforms:this.u, vertexShader:'varying vec3 vN,vV;varying float vY;void main(){vec4 p=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-p.xyz);vY=position.y;gl_Position=projectionMatrix*p;}', fragmentShader:'varying vec3 vN,vV;varying float vY;uniform vec3 uC;uniform float uOn,uB;void main(){vec3 n=normalize(vN);float f=max(dot(n,normalize(vV)),0.);vec3 c=mix(uC*.86,uC,smoothstep(.1,.55,f));c=mix(c,vec3(1.),.3*smoothstep(.93,1.,f)*(1.-smoothstep(.0,.35,abs(n.x))));c=mix(vec3(.16,.155,.2)*(.5+.8*f),c,uOn)*uB;float s=smoothstep(.05,.0,abs(n.x+.52))*step(.2,f);c+=vec3(1.)*s*mix(.12,.3,uOn);gl_FragColor=vec4(c,1.);}' });
    this.haloM = new THREE.ShaderMaterial({ uniforms:{ uC:this.u.uC, uOn:this.u.uOn, uB:this.u.uB, uH:{ value:300 } }, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, vertexShader:'varying vec2 v;uniform float uH;void main(){v=vec2(position.x*560.,mix(-280.,uH+280.,position.y+.5));gl_Position=projectionMatrix*modelViewMatrix*vec4(v.x,v.y,-40.,1.);}', fragmentShader:'varying vec2 v;uniform vec3 uC;uniform float uH,uOn,uB;void main(){float d=max(0.,length(vec2(v.x,v.y-clamp(v.y,36.,uH-36.)))-36.);float a=exp(-d/16.)*.5+exp(-d/62.)*.3;gl_FragColor=vec4(uC*a*uOn*uB*(1.-smoothstep(170.,244.,d)),1.);}' });
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.haloM); halo.frustumCulled = false; halo.renderOrder = -1; this.halo = halo; this.tube = new THREE.Mesh(new THREE.BufferGeometry(), this.tubeM); this.body.add(halo, this.tube);
    this.dark = std(0x2c2a35, { roughness:.42 }); this.shell = new THREE.Mesh(new THREE.BufferGeometry(), this.dark); this.collar = new THREE.Mesh(new THREE.LatheGeometry([[36, 0], [46, 0], [47.5, 2], [47.5, 18], [45, 23], [37, 24]].map(p => new THREE.Vector2(...p)), 64), std(0x4a4856, { roughness:.25, metalness:.75 })); this.collar.scale.z = .8; this.body.add(this.shell, this.collar);
    { /* 持ち手の底。上へ突き出した時に見える */ const P = [], I = [], U = 72, prof = [[1, 1], [1, -20], [.985, -26], [.93, -30], [.8, -32], [0, -32]]; prof.forEach(([k, y]) => { for (let i = 0; i <= U; i++) { const a = i / U * TAU, c = Math.cos(a), q = Math.sin(a); P.push(Math.sign(c) * Math.abs(c) ** .72 * 45 * k, y, Math.sign(q) * Math.abs(q) ** .72 * 36 * k); } }); for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i, b = a + 1, c = a + U + 1; I.push(a, b, c, b, c + 1, c); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); this.butt = new THREE.Mesh(g, this.dark); this.body.add(this.butt); }
    const pn = this.panel = new THREE.Group(), out = new THREE.Shape(), w = 39, h = 122; out.moveTo(-w, 12); out.lineTo(-w, 82); out.bezierCurveTo(-w, 106, -22, h, 0, h); out.bezierCurveTo(22, h, w, 106, w, 82); out.lineTo(w, 12); out.quadraticCurveTo(w, 0, w - 12, 0); out.lineTo(-w + 12, 0); out.quadraticCurveTo(-w, 0, -w, 12); // 左下が原点、上が+Y
    const plate = new THREE.Mesh(new THREE.ExtrudeGeometry(out, { depth:1.5, bevelEnabled:true, bevelSize:1.2, bevelThickness:1.2, bevelSegments:3, curveSegments:24 }), std(0x3b3947, { roughness:.55 })); plate.position.z = -1; pn.add(plate); this.body.add(pn);
    this.btn = {}; for (const [k, x, y, r] of [['A', 0, 26.5, 15], ['C', -18.5, 59.5, 13], ['B', 18.5, 59.5, 13]]) {
      const b = new THREE.Group(); b.position.set(x, h - y, 2); const ring = new THREE.Mesh(new THREE.TorusGeometry(r + 1.6, 1.3, 10, 48), std(0x8d8b99, { roughness:.3, metalness:.8 })); const cap = new THREE.Group(), face = tex(128, 128, (c, s) => { c.fillStyle = '#5a5766'; c.fillRect(0, 0, s, s); c.fillStyle = '#fff'; c.font = `800 74px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(k, 64, 69); });
      cap.add(new THREE.Mesh(new THREE.LatheGeometry([[r, -4], [r, 4], [r - .8, 5.8], [r - 2.4, 6.6]].map(p => new THREE.Vector2(...p)), 48).rotateX(PI / 2), std(0x5a5766)), new THREE.Mesh(new THREE.CircleGeometry(r - 2.4, 40).translate(0, 0, 6.6), std(0xffffff, { map:face }))); b.add(ring, cap); pn.add(b); this.btn[k] = cap; }
    const hint = tex(312, 72, (c, W, H) => { c.fillStyle = 'rgba(255,255,255,.72)'; c.font = `800 34px ${FONT}`; c.textBaseline = 'middle'; c.fillText('◀戻る', 6, H / 2); c.textAlign = 'right'; c.fillText('進む▶', W - 6, H / 2); }); const hm = new THREE.Mesh(new THREE.PlaneGeometry(82, 18.9), flat(0xffffff, { map:hint, transparent:true })); hm.position.set(0, 124, 1.6); pn.add(hm);
    /* 色名が出る小さな画面 */
    
    if (hand) this.addHand();
  }
  addHand() {
    const h = people.hand('stick', coarse ? .0019 : .0014), g = new THREE.BufferGeometry(), n = h.pos.length / 3, col = new Float32Array(n * 3), c = new THREE.Color();
    for (let i = 0; i < n; i++) { const [x, y, z] = h.pos.slice(i * 3, i * 3 + 3), tip = Math.max(sm(.055, .072, z) * sm(.03, .04, x), sm(.043, .056, x) * sm(.05, .03, z)); c.setRGB(.955, .765 - .045 * tip, .625 - .055 * tip, THREE.SRGBColorSpace); col.set([c.r, c.g, c.b], i * 3); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(h.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(h.nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(h.ix);
    const o = this.hand = new THREE.Group(), q = new THREE.Group(); q.scale.setScalar(MM); const mt = std(0xffffff, { vertexColors:true, roughness:.62, side:THREE.DoubleSide }); 
    /* 親指だけ動かせるように、付け根と第2関節に骨を入れる */
    const TJ = h.J.map(q => V3(...q)), TR = [.0158, .0129, .0111, .0088], si = new Uint8Array(n * 4), sw = new Float32Array(n * 4), pv = V3(), ab = V3(), ap = V3(), Ls = [0, 1, 2].map(i => TJ[i].distanceTo(TJ[i + 1]));
    for (let i = 0; i < n; i++) { pv.fromArray(h.pos, i * 3); let bd = 9, along = 0, acc = 0; for (let j = 0; j < 3; j++) { ab.subVectors(TJ[j + 1], TJ[j]); ap.subVectors(pv, TJ[j]); const t = clamp(ap.dot(ab) / ab.lengthSq(), 0, 1), d = ap.addScaledVector(ab, -t).length() / lerp(TR[j], TR[j + 1], t); if (d < bd) { bd = d; along = acc + t * Ls[j]; } acc += Ls[j]; }
      const own = Math.max(sm(1.75, 1.2, bd), sm(.0345, .039, pv.z) * sm(3.6, 3, bd)) * sm(0, .022, along), c3 = sm(-.01, .01, along - Ls[0] - Ls[1]), c2 = sm(-.014, .014, along - Ls[0]); const w3 = own * c3, w2 = own * c2 * (1 - c3), w1 = own * (1 - c2) * (1 - c3); si.set([0, 1, 2, 3], i * 4); sw.set([1 - w1 - w2 - w3, w1, w2, w3], i * 4); }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); const b0 = new THREE.Bone(), bs = [0, 1, 2].map(i => { const b = new THREE.Bone(); b.position.copy(TJ[i]); if (i) b.position.sub(TJ[i - 1]); return b; }); b0.add(bs[0]); bs[0].add(bs[1]); bs[1].add(bs[2]); const b2 = bs[2];
    const sm3 = new THREE.SkinnedMesh(g, mt), iv = p => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z); sm3.frustumCulled = false; sm3.bind(new THREE.Skeleton([b0, ...bs], [new THREE.Matrix4(), iv(TJ[0]), iv(TJ[1]), iv(TJ[2])]), new THREE.Matrix4()); q.add(sm3, b0);
    this.thumb = { q, bs, J:TJ, L:Ls, tip:TJ[3].clone(), goal:V3(), t:0, key:null }; this.thumb.rest = this.solveThumb(TJ[3]).q.map(e => e.clone().invert());
    /* 爪。指の甲へ外側から当てて形を写し取り、少しだけ浮かせて付け根と両わきを指になじませる */
    { const skinM = q.children[0]; skinM.material.side = THREE.DoubleSide; const ray = new THREE.Raycaster(), nm = std(0xffffff, { vertexColors:true, roughness:.34 }), cx = .0275, cy = -.078, u3 = V3(), v3 = V3();
      const nail = (p0, p1, len, wid, tip, dorsal) => { const ax = p1.clone().sub(p0).normalize(), out = dorsal || V3((p0.x + p1.x) / 2 - cx, (p0.y + p1.y) / 2 - cy, 0); if (!len) return; out.addScaledVector(ax, -out.dot(ax)).normalize(); const pix = []; for (let i = 0; i < h.ix.length; i += 3) { const a = h.ix[i] * 3; if (Math.hypot(h.pos[a] - p1.x, h.pos[a + 1] - p1.y, h.pos[a + 2] - p1.z) < .02) pix.push(h.ix[i], h.ix[i + 1], h.ix[i + 2]); } const pg = new THREE.BufferGeometry(); pg.setAttribute('position', g.attributes.position); pg.setIndex(pix); pg.boundingSphere = new THREE.Sphere(p1.clone(), .03); const part = new THREE.Mesh(pg, skinM.material); const sd = V3().crossVectors(ax, out).normalize(), U = 18, V = 20, P = [], K = [], I = []; let n = 0;
        for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) { const t = j / V, e = (i / U - .5) * 2, base = Math.sqrt(1 - Math.pow(1 - Math.min(1, t / .42), 2) * .8), end = Math.sqrt(1 - Math.pow(Math.max(0, (t - .74) / .26), 2) * .72), ww = wid * base * end, s0 = (t - 1) * len + tip; u3.copy(p1).addScaledVector(ax, s0).addScaledVector(sd, e * ww).addScaledVector(out, .03); ray.set(u3, v3.copy(out).negate()); ray.near = 0; ray.far = .06; const h = ray.intersectObject(part)[0], ed = Math.max(Math.pow(Math.abs(e), 6), Math.pow(1 - t, 10), Math.pow(t, 14)), q3 = h ? h.point.clone() : u3.addScaledVector(out, -.03); q3.addScaledVector(out, lerp(.00062, -.00025, ed)); P.push(...q3.toArray()); const f = sm(.86, .93, t), m = sm(.2, .12, t) * (1 - e * e) * .35; c.setRGB(lerp(.965, .985, Math.max(f, m)), lerp(.745, .9, Math.max(f, m)), lerp(.67, .85, Math.max(f, m)), THREE.SRGBColorSpace); K.push(c.r, c.g, c.b); }
        for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i, b = a + 1, d = a + U + 1; I.push(a, b, d, b, d + 1, d); } const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g2.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g2.setIndex(I); g2.computeVertexNormals(); const m2 = new THREE.Mesh(g2, nm); nm.side = THREE.DoubleSide; return m2; };
      const sc = q.scale.x; q.scale.setScalar(1); q.updateMatrixWorld(true); const tn = nail(TJ[2], TJ[3], .0138, .0071, .0068, V3(.75, .6, .28)); tn.geometry.translate(-TJ[2].x, -TJ[2].y, -TJ[2].z); b2.add(tn); const add = []; const R = (a, r) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
      [[.02401, 1, 30], [.008, 1.03, 34], [-.008, 1, 28]].forEach(([z, s1, d]) => { const [x0, y0] = R(-8 * PI / 180, .0258 * s1), [x1, y1] = R(d * PI / 180, .0246 * s1); add.push(nail(V3(x0, y0, z), V3(x1, y1, z), .0098, .005, .0052)); }); q.scale.setScalar(sc); q.add(...add); }
    /* 手首から先の腕と、ラバーバンドと、そで */
    const a = V3(-.028, .062, -.058), d = a.clone().sub(V3(0, -.004, 0)).normalize(), ro = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d), arm = new THREE.Group(); arm.quaternion.copy(ro); arm.position.copy(V3(0, -.004, 0)); const L = a.distanceTo(V3(0, -.004, 0)), cyl = (r0, r1, y0, y1, m) => arm.add(new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, y1 - y0, 40, 1, true).translate(0, (y0 + y1) / 2, 0), m));
    const sk = std(new THREE.Color().setRGB(.955, .765, .625, THREE.SRGBColorSpace), { roughness:.62 }); cyl(.0222, .032, L - .004, L + .3, sk);
    for (const [y, c2] of [[L - .012, 0xff4fa3], [L + .006, 0xf4f4f8]]) arm.add(new THREE.Mesh(new THREE.LatheGeometry([[.0232, 0], [.0252, .0008], [.0254, .006], [.0252, .0112], [.0232, .012]].map(p => new THREE.Vector2(...p)), 48).translate(0, y, 0), std(c2, { roughness:.5 })));
    q.add(arm); q.position.set(-.0275 * MM, .078 * MM, 0); // 棒の中心を原点に
    const turn = new THREE.Group(); turn.rotation.x = PI / 2; turn.add(q); /* 親指側を上、手首を手前へ */ const M = new THREE.Matrix4().makeBasis(V3(-1, 0, 0), V3(0, 0, 1), V3(0, 1, 0)); turn.rotation.setFromRotationMatrix(M); o.add(turn); o.rotation.y = .62; this.body.add(o);
  }
  /* HTML側の大きさに合わせて形を作り直す */
  fit() {
    const r = this.root.getBoundingClientRect(); this.show = r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0; this.g.visible = this.show; if (!this.show) return;
    const k = r.width / 118, th = this.root.children[0].offsetHeight, hh = this.root.children[2].offsetHeight, key2 = th + '/' + hh; this.k = k;
    if (this.key !== key2) { this.key = key2; const geo = (m, f) => { m.geometry.dispose(); m.geometry = f; }, se = (rx, rz, e, h, rr) => { const pt = (u, v) => { const a = u * TAU, c = (q, p) => Math.sign(q) * Math.pow(Math.abs(q), p), b = v < .5 ? v * 2 : 2 - v * 2, inn = b < .25 ? 1 - Math.sqrt(1 - Math.pow(1 - b * 4, 2)) : 0, y = v < .5 ? (b < .25 ? b * 4 * rr : rr + (b - .25) / .75 * (h / 2 - rr)) : h - (b < .25 ? b * 4 * rr : rr + (b - .25) / .75 * (h / 2 - rr)); return [c(Math.sin(a), e) * (rx - inn * rr), -y, c(Math.cos(a), e) * (rz - inn * rr)]; }, p = [], ix = [], U = 72, V = 28; for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) p.push(...pt(i / U, j / V)); for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i; ix.push(a, a + U + 1, a + 1, a + 1, a + U + 1, a + U + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; };
      geo(this.shell, se(45, 36, .72, hh, 10)); const R = 36, pts = [new THREE.Vector2(R - 1, -4), new THREE.Vector2(R, 0)]; for (let i = 0; i <= 14; i++) { const a = i / 14 * PI / 2; pts.push(new THREE.Vector2(R - 16 + 16 * Math.cos(a), th - 16 + 16 * Math.sin(a))); } pts.push(new THREE.Vector2(0, th)); geo(this.tube, new THREE.LatheGeometry(pts, 72)); this.haloM.uniforms.uH.value = th;
      const base = hh - 0; this.tube.position.set(0, base + 24, 0); this.halo.position.copy(this.tube.position); this.collar.position.y = base; this.shell.position.y = base; const pt = this.root.querySelector('.pl-panel').offsetTop; this.panel.position.set(0, base - pt - 122, 36.5); if (this.hand) { this.handY = base - pt - 122 - 113; this.hand.position.set(0, this.handY, 0); } this.y0 = base + 24; }
    this.g.scale.setScalar(k); this.g.position.set(r.left + r.width / 2 - innerWidth / 2, innerHeight / 2 - r.bottom, -36 * k);
  }
  /* 指先を p へ運ぶ、3つの節の向き。根元はほとんど曲げず、先の関節だけを軽く曲げる。足りない分は s 倍に伸び縮みさせる */
  solveThumb(p) {
    const { J, L } = this.thumb, d = V3().subVectors(p, J[0]), n = d.length(), C = [0, .5, 1.6]; d.normalize(); const k = V3(.75, .6, .28); k.addScaledVector(d, -k.dot(d)).normalize(); const nn = V3().crossVectors(d, k);
    let lo = .12, hi = .5, x = 0, y = 0; for (let i = 0; i < 18; i++) { const t = (lo + hi) / 2; x = y = 0; L.forEach((l, j) => { x += l * Math.cos(C[j] * t); y -= l * Math.sin(C[j] * t); }); if (Math.hypot(x, y) > n) lo = t; else hi = t; }
    const al = Math.atan2(-y, x); return { s:clamp(n / Math.hypot(x, y), .86, 1.16), q:C.map(c => { const a = al - c * lo, u = d.clone().multiplyScalar(Math.cos(a)).addScaledVector(k, Math.sin(a)); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, V3().crossVectors(nn, u), nn)); }) };
  }
  /* 握る手は動かさず、親指の曲げ伸ばしだけでボタンを押す。待っている間はボタンの下で浮かせておく */
  moveThumb(p, dt) {
    const t = this.thumb, l = p.last, now = performance.now(); let on = false; if (l && l !== t.seen) { t.seen = l; t.key = l.k; t.t = .35; } if (l && (p.held[l.k] || now - l.t < 90)) { on = true; t.t = .35; } else t.t -= dt; if (t.t <= 0) t.key = null;
    const v = tv0, pz = this.panel.position.z, py = this.panel.position.y; if (t.key) { const b = this.btn[t.key].parent.position; v.set(b.x + 3, py + b.y - (t.key === 'A' ? 8 : 4), pz + (on ? 27 : 37)); } else v.set(14, py + 32, pz + 36 + 1.5 * Math.sin(T * 2));
    this.g.updateMatrixWorld(true); this.body.localToWorld(v); t.q.worldToLocal(v); t.goal.copy(v); t.tip.lerp(t.goal, damp(dt, on ? 42 : 14));
    const so = this.solveThumb(t.tip), w = so.q.map((e, i) => e.multiply(t.rest[i])); t.bs[0].scale.setScalar(so.s); t.bs[0].quaternion.copy(w[0]); t.bs[1].quaternion.copy(w[0]).invert().multiply(w[1]); t.bs[2].quaternion.copy(w[1]).invert().multiply(w[2]);
  }
  step(p, dt, live) {
    this.fit(); if (!this.show) return; const u = this.u, c = PAL[p.idx]; u.uC.value.set(c.r, c.g, c.b); u.uOn.value = p.on ? 1 : 0; const bl = p.root.classList.contains('blink') ? (this.bl = (this.bl || 0) + dt) : (this.bl = 0); u.uB.value = bl > 0 && bl < .13 ? .15 : 1; if (bl > .4) p.root.classList.remove('blink'); // メモリーした時の合図
    for (const k of ['A', 'B', 'C']) { this.press[k] = lerp(this.press[k], p.held[k] || (p.last && p.last.k === k && performance.now() - p.last.t < 90) ? 1 : 0, damp(dt, 45)); this.btn[k].position.z = -4 * this.press[k]; }
    const q = this.press.A + this.press.B + this.press.C; this.out = mode3 === 'finale' ? lerp(this.out || 0, 1, damp(dt, 5)) : 0; /* 正解したら、客席と同じ曲線で腕ごと振る。急に飛ばないように、ふだんの構えから少しずつ移る */
    this.sw = clamp(this.sw + dt / (live ? .2 : -.4), 0, 1);
    const y = call(T, 0), k = sm(0, 1, this.sw), l = liftAt(y), sa = -.75 * wave(TILT, y) * k, hy = this.handY || 0;
    this.body.rotation.x = -.012 * q + sa; this.body.position.set(0, hy - hy * Math.cos(sa) + lerp(-105, 50, l) * k - this.out * innerHeight * 1.1 / this.k /* フィナーレは全員が見えるように下げる */, -hy * Math.sin(sa) - (lerp(70, 110, l) - 110 * Math.sin(clamp(l, 0, 1) * PI)) * k); if (this.hand && this.hand.visible) this.moveThumb(p, dt);
    if (p.on) this.col.setRGB(c.r, c.g, c.b, THREE.SRGBColorSpace); else this.col.setRGB(0, 0, 0); glowL.color.copy(this.col); glowL.position.set(this.g.position.x - 30 * this.k, this.g.position.y + (this.y0 + 60) * this.k, 160 * this.k);
  }
}
const penG = new Pen(document.getElementById('plGame'), true), penH = new Pen(document.getElementById('plHome'), false);
const veil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms:{ uA:{ value:.5 } }, transparent:true, depthTest:false, depthWrite:false, vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader:'uniform float uA;void main(){gl_FragColor=vec4(.02,.015,.045,uA);}' })); veil.frustumCulled = false; const vs = new THREE.Scene(); vs.add(veil);

/* ================= カメラ ================= */
let W = 0, H = 0, view = null, mode3 = 'home';
function size() { W = innerWidth; H = innerHeight; renderer.setSize(W, H); hc.aspect = W / H; hc.fov = 2 * Math.atan(H / 2 / HD) * 180 / PI; hc.position.z = HD; hc.near = HD - 900; hc.far = HD + 900; hc.updateProjectionMatrix(); view = null; }
/* 見え方の設定。[カメラの高さ, 前後, 縦の画角, 横ずれpx, 縦ずれpx, 見おろす角度] */
let shot = null; // 絵を撮る時だけ使う、カメラの決め打ち(tools/make-icons.mjs)
function goal() {
  if (shot) return shot;
  const ui = +getComputedStyle(document.documentElement).getPropertyValue('--ui') || 1;
  if (mode3 === 'game') { // 前の画面でアイドルがいた場所と大きさに合わせる。頭の上の文字の位置もこれでそろう
    const mh = Math.min(.6 * H, 540 * ui), fw = Math.min(W, 860 * ui), x = (W - fw) / 2 + fw * .06 + mh / 4, ppm = .87 * mh / 1.66, foot = H * .89 - mh * .06, hor = foot - (1.95 - TOP) * ppm; return [1.95, 0, 2 * Math.atan(H / 2 / ppm / -CZ) * 180 / PI, W / 2 - x, H / 2 - hor, 0]; }
  if (mode3 === 'finale') { const wide = 5.6, vh = Math.max(4.6, wide * H / W); return [3.5, 4.6, 2 * Math.atan(vh / 2 / 10.4) * 180 / PI, 0, H * .06, -.14]; }
  const side = W > 1000 * ui; return [2.6, 1.2, side ? 34 : 46, side ? W * .5 - Math.max(150 * ui, (W / 2 - 240 * ui - 95 * ui) / 2) : 0, side ? -H * .12 : H * .1, 0];
}
function aim(dt) { const g = goal(); if (!view || dt < 0) view = g; else { const k = damp(dt, mode3 === 'finale' ? 2.6 : 6); view = view.map((v, i) => lerp(v, g[i], k)); } const [y, z, f, dx, dy, rx] = view; camera.position.set(0, y + .01 * Math.sin(T * 1.3), z); camera.rotation.set(rx, 0, 0); camera.fov = f; camera.aspect = W / H; camera.setViewOffset(W, H, dx, dy, W, H); }

/* ================= 進行 ================= */
let homeM = []; // homeM=ホームのアイドルになるメンバー
let homeI = 0, homeT = 0; const HOME_SEC = 4.5; // ホームは何秒かごとに次のメンバーへかわり、客席もその子の色になる。手元のペンライトとは関係しない
function homeMember(now) { const m = homeM[homeI]; if (!m) return; gather([m, homeM[(homeI + 1) % homeM.length]]); /* 次の人も先に作っておく */ hide(guest); guest = troupe.get(m.id); guest.st = 'dance'; guest.object.position.y = TOP; guest.object.visible = innerWidth > 1000; dress(guest, false); paint(guest, m.code); crowd(m.code, now); ledText(m.name); }
/* くるっと1回転して、後ろを向いた時に入れかわる */
function stepHome(d) {
  if (mode3 !== 'home' || !homeM.length) return; const a = homeT; homeT += d; const t0 = HOME_SEC - .35, t = clamp((homeT - t0) / .7, 0, 1);
  if (a < HOME_SEC && homeT >= HOME_SEC) { homeI = (homeI + 1) % homeM.length; homeMember(false); }
  guest.object.rotation.y = TAU * sm(0, 1, t); if (t >= 1) { homeT = .35; guest.object.rotation.y = 0; }
}
const ixOf = hex => Math.max(0, COLORS.findIndex(c => c.h === hex));
function crowd(hex, now) { const i = ixOf(hex); fans.forEach(f => fanTo(f, i, now)); moodTo.set(hex); } // 客席みんなをその子の色へ
/* hard:客席はどの色も同じ人数になるように、ばらばらに配る。照明はいつも同じ色 */
function scatter(now) { const l = fans.map((_, i) => i % PAL.length); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } fans.forEach((f, i) => fanTo(f, l[i], now)); moodTo.set(0xa58a5c); }
function mix(cols) { const l = cols ? cols.map(ixOf) : PAL.map((_, i) => i); fans.forEach(f => fanTo(f, l[Math.floor(random() * l.length)], !cols)); moodTo.set(0x6a4ad0); } // 開演前はばらばら、フィナーレは10人の色
let lightOn = 0, lightTo = 0;
const api = {
  prepare(members, isHard) { hard = !!isHard; now = null; hide(guest); gather(members); cast = members.map(m => troupe.get(m.id)); cast.forEach((p, i) => { hide(p, i); p.object.visible = true; p.k = i % 4; dress(p, hard); }); mode3 = 'game'; view = null; hard ? scatter(true) : mix(); lightTo = 0; ledText('まもなく開演'); lift.position.y = TOP - 2.2; penG.lk = null; },
  enter(i, hex) { if (now) { now.st = 'wait'; now.object.position.y = -3; } const p = now = cast[i]; if (!p) return; paint(p, hex); p.st = 'up'; p.s = 0; p.hap = p.fly = 0; p.object.visible = true; p.object.rotation.y = 0; p.object.scale.setScalar(1); hard ? scatter() : crowd(hex); lightTo = 1; ledText(p.name || ''); },
  names(l) { l.forEach((n, i) => { if (cast[i]) cast[i].name = n; }); },
  clear(hex) { if (!now) return; now.st = 'happy'; now.s = 0; uSea.uHype.to = 1; burst(46, hard ? [GOLD, WHITE, GOLD] : [hex, WHITE, hex], false); },
  exit() { if (!now) return; now.st = 'down'; now.s = 0; lightTo = .12; uSea.uHype.to = 0; },
  finale(cols) { now = null; mode3 = 'finale'; mix(cols); lightTo = 1; uSea.uHype.to = 1; ledText('ありがとう！'); lift.position.y = TOP - .03; cast.forEach((p, i) => { if (cols[i]) paint(p, cols[i]); const nf = Math.floor(cast.length / 2), bk = i >= nf, cnt = bk ? cast.length - nf : nf, gap = Math.min(.92, 5 / Math.max(1, cnt - (cast.length % 2 ? 1 : .5))), q = (bk ? i - nf : i) - (cnt - 1) / 2; p.object.position.set((q + (cast.length % 2 ? 0 : bk ? .25 : -.25)) * gap * (bk ? 1.22 : 1) /* 後ろの列は遠いぶん広げ、前の人の間から顔が見えるようにする */, TOP, CZ + (bk ? -1.35 : .75) - Math.abs(q) * .12 * (bk ? 0 : 1)); p.object.rotation.y = 0; p.object.visible = true; p.st = 'line'; p.s = -i * .05; p.fly = 0; }); burst(CONF, cols.concat(WHITE), true); },
  /* first=絵から3Dへ入れかわる最初の1回。絵を撮った時と同じ瞬間・同じ明るさ・同じ客席から動き出す */
  title() { dice = 7; random = sameDice; homeM = []; api.home(); guest.object.visible = false; mix(); lightTo = .3; T = 10; lightOn = lightTo; mood.copy(moodTo); random = Math.random; },
  set shot(v) { shot = v; view = null; },
  home(members, soft) { cast.forEach(p => hide(p)); cast = []; now = null; if (members) homeM = members; mode3 = 'home'; view = null; homeT = 0; uSea.uHype.to = 0; lightTo = 1; ledText('メンカラチェンジ！'); lift.position.y = TOP - .03; homeMember(!soft); },
  /* 公演で初めて映る物も、読み込み中に一度描いておく。STARTの直後に止まらないように */
  warm() {
    const seen = [], all = s => s.traverse(o => { seen.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; }); all(scene); all(hs); mode3 = 'game'; view = null; size(); aim(0);
    renderer.clear(); renderer.render(scene, camera); renderer.clearDepth(); renderer.render(hs, hc); renderer.render(vs, camera); seen.forEach(([o, v, f]) => { o.visible = v; o.frustumCulled = f; }); mode3 = 'home'; view = null;
  },
  get ready() { return !!(guest && guest.mesh.some(Boolean)); }, people, seats, fans, dup, renderer, scene, camera, pens:[penG, penH], get cast() { return cast; }, get T() { return T; }, get beat() { return (T * BEAT) % 4; }, set beat(b) { T += (((b - T * BEAT) % 4 + 4) % 4) / BEAT; }, // 今が何拍目か。書きこむと、その拍へ飛ぶ(画面の切り替わりでだけ使う)
  frame, view:() => mode3
};
/* 跳ぶ前と着地のひざの曲げ。a秒から長さlの間に、深さdまで沈んで戻る */
const dip = (s, a, l, d) => s > a && s < a + l ? d * Math.sin((s - a) / l * PI) : 0;
function stepIdol(p, dt) {
  p.s += dt; const o = p.object, s = p.s; let y = TOP;
  if (p.st === 'wait') return; if (p.st === 'up') { const e = clamp(s / .26, 0, 1), k = 1 - Math.pow(1 - e, 2.4), hu = clamp((s - .2) / .36, 0, 1), hop = .64 * hu * (1 - hu); y = TOP - 2 * (1 - k) + hop; p.fly = sm(.0, .18, s) * sm(.55, .4, s); p.sq = 0; if (s > .56) { p.st = 'dance'; p.fly = 0; } lift.position.y = Math.min(TOP - .03, TOP - .03 - 2 * (1 - k)); }
  else if (p.st === 'dance') p.sq = dip(s, .55, .24, .055); // 飛び出したあとの着地
  else if (p.st === 'happy') { const u = clamp((s - .12) / .4, 0, 1); p.hap = sm(0, .1, s); y = TOP + .8 * u * (1 - u); p.fly = .5 * Math.sin(u * PI); p.sq = dip(s, 0, .13, .06) + dip(s, .51, .24, .055); o.rotation.y = 0; } // しゃがむ→跳ぶ→ひざで受ける
  else if (p.st === 'down') { const e = clamp(s / .36, 0, 1); y = TOP - 2.05 * e * e; p.fly = p.sq = 0; lift.position.y = y - .03; if (e >= 1) { p.st = 'wait'; y = -3; } }
  else if (p.st === 'line') { p.hap = p.fly = p.sq = 0; p.wave = 1; } // 足は床につけたまま、そろって手を振る
  o.position.y = y;
}
const WC = new THREE.Color(1, 1, 1);
function step(dt, paused, st) {
  const d = paused ? 0 : dt;
  /* 音楽の時計。曲が鳴っている間は曲の拍(4拍ひとまわり)に合わせる。曲は動きに合う所から鳴り始めるので、残る小さなずれだけを、気づかない速さ(12%まで)で詰める */
  { const r = st.bpm / 60 / BEAT, b = st.beat; let e = 0; if (b !== null) { e = ((b - (T + d * r) * BEAT) % 4 + 6) % 4 - 2; e = e < -1.6 ? e + 4 : e; } T += d * r + clamp(e / BEAT * damp(d, 5), -.12 * d * r, .12 * d * r); } uSea.uT.value = T; stepFans(); uSea.uHype.value = lerp(uSea.uHype.value, uSea.uHype.to || 0, damp(d, 6));
  cast.forEach(p => stepIdol(p, d)); stepHome(d);
  mood.lerp(moodTo, damp(d, 7)); for (const [m, k] of tint) m.color.copy(mood).multiplyScalar(k).lerp(new THREE.Color(1, 1, 1), .06); lightOn = lerp(lightOn, lightTo, damp(d, lightTo > lightOn ? 26 : 9));
  spot.intensity = PI * .74 * lightOn; fill.intensity = PI * .3 * lightOn; cone.material.uniforms.uA.value = .1 * lightOn; if (mode3 === 'finale') { spot.angle = lerp(spot.angle, .42, damp(d, 5)); fill.angle = .42; } else { spot.angle = .2; fill.angle = .24; }
  beams.forEach(({ h, u, i }) => { const a = T * BEAT * PI / 4; h.rotation.set(-.35 + .4 * Math.sin(a + i * .7) + (mode3 === 'finale' ? .2 : 0), 0, .55 * Math.sin(a * .8 + i * 1.3)); u.uC.value.copy(mood).lerp(new THREE.Color(1, 1, 1), .12); u.uA.value = .2 + .12 * Math.pow(Math.abs(Math.cos(T * BEAT * PI / 2 + i)), 6) + .15 * uSea.uHype.value; });
  arena.children.forEach(o => { const l = o.userData.led; if (l) l[0].offset.x = T * .018 * l[1]; }); pit.userData.dots.offset.x = T * .08; front.forEach(p => { p.object.visible = mode3 === 'game'; });
  uAmb.value.copy(mood).lerp(WC, .55).multiplyScalar(.2); nearG.visible = mode3 !== 'game'; stepConf(d);
}
let queue = 0;
function frame(dt, st) { // st = { paused, screen, pl, easy, live, name, no }
  if (W !== innerWidth || H !== innerHeight) size();
  step(dt, st.paused, st); aim(st.paused ? 0 : dt); queue = people.update(st.paused ? 0 : dt, camera);
  penG.g.visible = penH.g.visible = false; const pen = st.screen === 'game' ? penG : st.screen === 'home' ? penH : null; if (pen) { const p = st.pl; pen.step(p, dt, st.live); }
  veil.material.uniforms.uA.value = st.screen === 'game' ? 0 : st.screen === 'home' ? .42 : st.screen === 'title' ? .42 : .62;
  renderer.clear(); renderer.render(scene, camera); if (st.screen !== 'game') renderer.render(vs, camera); if (pen && pen.show) { renderer.clearDepth(); renderer.render(hs, hc); } return queue;
}
/* ホームで踊っている1人 */
guest = makeIdol({ style:'twin', hair:'#3b2619' }, 0); guest.object.position.y = TOP; guest.st = 'dance'; paint(guest, COLORS[Math.floor(random() * COLORS.length)].h); guest.s = 0;
size(); api.title(); return api;
};
