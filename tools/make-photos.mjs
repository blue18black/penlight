// メンバーの写真(data/photos.js)と、3Dの会場ができるまで出しておく背景(images/venue-*.jpg)を、ゲームの3Dから作る。
// data/members.js の見た目を変えた時や、会場・ホームのカメラを変えた時に作り直す。
// 使い方: npm i --no-save puppeteer-core のあと、 node tools/make-photos.mjs [--photos] [Chromeの場所]
//   --photos を付けると、背景は作り直さず、メンバーの写真だけを作る
//   写真を変えたら、data/members.js の photoVersion を1つ増やす(前の写真が端末に残っていても、新しい方が出る)
import { writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const puppeteer = (await import(pathToFileURL(createRequire(join(process.cwd(), "x.js")).resolve("puppeteer-core")).href)).default;
const browser = await puppeteer.launch({ executablePath: process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: "new", args: ["--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio"] });
const open = async (view) => { const p = await browser.newPage(); p.on("pageerror", (e) => console.error(e.message)); await p.setViewport(view); await p.goto(pathToFileURL(join(root, "index.html")).href); await p.waitForFunction("live3d", { timeout: 60000 }); return p; };

/* 背景。[名前, 幅, 高さ, カメラの正面の位置, 画角, 上下のずらし] は、index.html の placeVenue と live.js の goal に合わせる */
if (!process.argv.includes("--photos")) for (const [name, width, height, x, fov, dy, touch] of [["wide", 2236, 860, 516, 34, -.12, false], ["mid", 1920, 800, 960, 46, .1, true], ["tall", 960, 1200, 480, 46, .1, true]]) {
  const p = await open({ width, height, isMobile: touch, hasTouch: touch });
  const data = await p.evaluate(async (w, h, x, fov, dy) => {
    const L = LIVE, el = L.renderer.domElement; L.renderer.setAnimationLoop(null); L.renderer.setPixelRatio(1); L.shot = [2.6, 1.2, fov, w / 2 - x, dy * h, 0]; L.title(); const st = { paused: false, screen: "title", pl: plHome, beat: null, bpm: LIVEST.bpm }; // screen を title にすると、手元のペンライトを描かない
    for (let i = 0; i < 600 && L.frame(0, st); i++) await new Promise((r) => setTimeout(r)); // 人の形がそろうまで
    L.frame(0, st); return el.toDataURL("image/jpeg", .74).split(",")[1];
  }, width, height, x, fov, dy);
  await writeFile(join(root, `images/venue-${name}.jpg`), Buffer.from(data, "base64")); await p.close();
}

const page = await open({ width: 960, height: 960 });
const faces = await page.evaluate(async () => {
  const T = await import("three"), { RoomEnvironment } = await import("three/addons/environments/RoomEnvironment.js"), L = LIVE, r = L.renderer, faces = {}; r.setAnimationLoop(null); r.setPixelRatio(1); r.setSize(960, 960, false);
  const shrink = (n, q) => { const c = document.createElement("canvas"); c.width = c.height = n; const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(r.domElement, 0, 0, n, n); return c.toDataURL("image/webp", q); };
  L.prepare(MEMBERS, false);
  /* うすいメンカラの背景の前で、胸から上を写す */
  const s = new T.Scene(), pm = new T.PMREMGenerator(r); s.environment = pm.fromScene(new RoomEnvironment(), .04).texture; s.environmentIntensity = .35;
  s.add(new T.HemisphereLight(0xffffff, 0xd8c8d8, 1.5)); const key = new T.DirectionalLight(0xffffff, 1.7); key.position.set(-1.2, 2.2, 3); s.add(key);
  const cam = new T.PerspectiveCamera(16, 1, .1, 50), best = L.people.opt.detail.length - 1;
  for (const [i, m] of MEMBERS.entries()) {
    const p = L.cast[i], b = document.createElement("canvas"); b.width = b.height = 256; const x = b.getContext("2d"), gr = x.createLinearGradient(0, 0, 0, 256), c = new T.Color(m.code);
    if (m.code === "#ffffff") { gr.addColorStop(0, "#e9ecf5"); gr.addColorStop(1, "#c3cade"); } else for (const [k, w] of [[0, .82], [1, .5]]) gr.addColorStop(k, "#" + c.clone().lerp(new T.Color(1, 1, 1), w).getHexString());
    x.fillStyle = gr; x.fillRect(0, 0, 256, 256); s.background = new T.CanvasTexture(b); s.background.colorSpace = T.SRGBColorSpace;
    p.mc.setStyle(m.code, T.LinearSRGBColorSpace); p.act = (bn) => { bn[3].rotation.set(0, 0, 0); bn[4].rotation.set(.02, [.16, -.16, .08, -.1][i % 4], [.05, -.05, -.07, .07][i % 4]); }; p.mic.visible = false; p.look = 0;
    p.object.position.set(0, 0, 0); p.object.rotation.y = 0; s.add(p.object); p.build(best); p.show(best); p.animate(0); p.sync();
    const y = p.D.headY - p.D.R * .28; cam.position.set(0, y + .06, 2.05 * p.D.R / .13); cam.lookAt(0, y, 0); r.clear(); r.render(s, cam); faces[m.id] = shrink(320, .86); s.remove(p.object);
  }
  return faces;
});
await writeFile(join(root, "data/photos.js"), `window.IDOL_PHOTOS = ${JSON.stringify(faces, null, 1)};\n`);
await browser.close();
