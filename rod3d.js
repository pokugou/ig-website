import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// Units: cm. Rod lies along +X, butt at x=0, tip at x=ROD_LEN.
const ROD_LEN = 200;
const GRIP_FRONT_END = 84;   // blank leaves the front grip here
const TIP_START = 160;       // tip color from here to the tip
const BLANK_R0 = 0.62, BLANK_R1 = 0.11;
const GUIDES = [96, 113, 129, 143, 156, 167, 177, 186, 193];

const blankR = x => BLANK_R0 + (BLANK_R1 - BLANK_R0) * Math.max(0, x - GRIP_FRONT_END) / (ROD_LEN - GRIP_FRONT_END);

let renderer, scene, camera, controls, host, raf = 0, animFrom = null;
const mats = {};
const pinMeshes = [];

function lathe(profile, segs = 64) {
  // profile: [[x, r], ...] along rod axis -> lathe around Y, then rotate so Y becomes X
  const pts = profile.map(([x, r]) => new THREE.Vector2(r, x));
  const g = new THREE.LatheGeometry(pts, segs);
  g.rotateZ(-Math.PI / 2);
  return g;
}

function tube(x0, x1, r0, r1, segs = 48) {
  return lathe([[x0, 0], [x0, r0], [x1, r1], [x1, 0]], segs);
}

function corkTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const v = 150 + Math.random() * 105;
    g.fillStyle = `rgb(${v},${v},${v})`;
    const r = Math.random() * 2.2 + 0.4;
    g.beginPath(); g.ellipse(Math.random() * 256, Math.random() * 256, r * 1.6, r, 0, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const CORK = corkTexture();

function makeMat(name, opts) {
  mats[name] = new THREE.MeshPhysicalMaterial(Object.assign({ color: 0xffffff }, opts));
  return mats[name];
}

function build() {
  const rod = new THREE.Group();

  makeMat('blank', { roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 });
  makeMat('tip', { roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 });
  makeMat('thread', { roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.15 });
  makeMat('tipthread', { roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.15 });
  makeMat('pinline', { roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.15 });
  makeMat('reelseat', { roughness: 0.3, clearcoat: 0.6 });
  makeMat('grip', { roughness: 0.85 });
  const metal = new THREE.MeshPhysicalMaterial({ color: 0xd8dade, metalness: 1, roughness: 0.18 });
  const ringInsert = new THREE.MeshPhysicalMaterial({ color: 0x2a2d33, metalness: 0.6, roughness: 0.15 });
  const rubber = new THREE.MeshPhysicalMaterial({ color: 0x1a1a1a, roughness: 0.7 });

  const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); rod.add(m); return m; };

  // Butt cap + rear grip (flared fighting butt)
  add(lathe([[-1.2, 0], [-1.2, 1.45], [0, 1.75]], 64), rubber);
  add(lathe([[0, 1.75], [2, 1.78], [6, 1.62], [9, 1.5], [9.3, 1.62], [10, 1.62], [10.3, 1.5],
              [14, 1.32], [19, 1.24], [24, 1.32], [27, 1.38], [28.5, 1.2], [29, 0.75]], 72), mats.grip);
  // Blank between rear grip and fore grip
  add(tube(29, 46, 0.66, 0.65), mats.blank);
  // Fore grip behind the reel seat
  add(lathe([[46, 0.72], [46.6, 1.22], [52, 1.3], [57, 1.24], [58.4, 1.12], [58.6, 0.9]], 64), mats.grip);
  // Reel seat body
  add(lathe([[58.6, 0.95], [59, 1.12], [61, 1.05], [64, 0.98], [68, 1.0], [71, 1.06], [71.4, 0.95]], 64), mats.reelseat);
  // Trigger
  const trig = new THREE.Shape();
  trig.moveTo(0, 0); trig.bezierCurveTo(-0.4, -1.4, -0.9, -2.6, -2.2, -3.6);
  trig.bezierCurveTo(-1.3, -3.0, 0.2, -1.8, 1.6, 0); trig.lineTo(0, 0);
  const tg = new THREE.ExtrudeGeometry(trig, { depth: 0.55, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 3 });
  tg.translate(0, -0.7, -0.275);
  add(tg, mats.reelseat).position.set(62.2, 0, 0);
  // Reel foot hood + threaded nut
  add(lathe([[71.4, 0.98], [71.6, 1.18], [74.6, 1.18], [74.8, 0.98]], 48), mats.reelseat);
  for (let i = 0; i < 10; i++) add(tube(71.8 + i * 0.28, 71.95 + i * 0.28, 1.21, 1.21, 48), mats.reelseat);
  // Front grip (incl. band up to the nut)
  add(lathe([[74.8, 0.95], [75.1, 1.12], [79, 1.1], [83.4, 0.98], [84, 0.7]], 64), mats.grip);

  // Blank + tip
  add(tube(GRIP_FRONT_END, TIP_START, blankR(GRIP_FRONT_END), blankR(TIP_START), 48), mats.blank);
  add(tube(TIP_START, ROD_LEN, blankR(TIP_START), blankR(ROD_LEN), 32), mats.tip);
  // Winding checks / wraps near grips
  const wrap = (x, w, matName) => {
    const r = blankR(Math.max(x, GRIP_FRONT_END)) + 0.035;
    const rr = x < GRIP_FRONT_END ? 0.69 : r;
    add(tube(x - w / 2, x + w / 2, rr, rr, 48), mats[matName]);
    for (const e of [x - w / 2 + 0.12, x + w / 2 - 0.12]) {
      const p = add(tube(e - 0.06, e + 0.06, rr + 0.006, rr + 0.006, 48), mats.pinline);
      pinMeshes.push(p);
    }
  };
  wrap(30, 1.4, 'thread'); wrap(45.2, 1.4, 'thread'); wrap(85.2, 1.6, 'thread');

  // Guides: two foot wraps each + frame + ring
  GUIDES.forEach((gx, i) => {
    const scale = 1 - i / (GUIDES.length + 2);
    const ringR = 0.35 + 1.05 * scale, h = 0.9 + 2.6 * scale;
    const footLen = 0.6 + 1.6 * scale;
    const matName = gx >= TIP_START ? 'tipthread' : 'thread';
    wrap(gx - footLen * 0.55, 0.7 + 0.9 * scale, matName);
    wrap(gx + footLen * 0.55, 0.7 + 0.9 * scale, matName);
    const r = blankR(gx);
    // frame legs
    const legGeo = new THREE.CylinderGeometry(0.07, 0.07, h, 8);
    for (const s of [-1, 1]) {
      const leg = add(legGeo, metal);
      leg.position.set(gx + s * footLen * 0.3, r + h / 2, 0);
      leg.rotation.z = s * 0.35;
    }
    const ring = add(new THREE.TorusGeometry(ringR, 0.09 + 0.08 * scale, 12, 48), metal);
    ring.position.set(gx, r + h + ringR * 0.9, 0); ring.rotation.y = Math.PI / 2;
    const ins = add(new THREE.TorusGeometry(ringR - 0.05, 0.05 + 0.04 * scale, 10, 48), ringInsert);
    ins.position.copy(ring.position); ins.rotation.y = Math.PI / 2;
  });
  // Tip top
  const tt = add(new THREE.TorusGeometry(0.28, 0.07, 10, 32), metal);
  tt.position.set(ROD_LEN + 0.3, 0.32, 0); tt.rotation.y = Math.PI / 2;
  add(tube(ROD_LEN - 0.6, ROD_LEN + 0.05, 0.14, 0.14, 16), metal);

  return rod;
}

const VIEWS3D = {
  all:    { target: [100, 0, 0], dist: 175, az: -0.12, el: 0.25 },
  tip:    { target: [180, 0.6, 0], dist: 38, az: -0.35, el: 0.3 },
  blank:  { target: [125, 0.6, 0], dist: 70, az: -0.25, el: 0.28 },
  handle: { target: [55, 0, 0], dist: 48, az: -0.4, el: 0.3 },
};

function camPos(v) {
  const t = new THREE.Vector3(...v.target);
  return t.clone().add(new THREE.Vector3(Math.sin(v.az) * Math.cos(v.el), Math.sin(v.el), Math.cos(v.az) * Math.cos(v.el)).multiplyScalar(v.dist));
}

function loop(now) {
  raf = requestAnimationFrame(loop);
  if (animFrom) {
    const k = Math.min(1, (now - animFrom.t0) / 600), e = 1 - Math.pow(1 - k, 3);
    camera.position.lerpVectors(animFrom.p0, animFrom.p1, e);
    controls.target.lerpVectors(animFrom.q0, animFrom.q1, e);
    if (k >= 1) animFrom = null;
  }
  controls.update();
  renderer.render(scene, camera);
}

function resize() {
  const w = host.clientWidth, h = host.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}

function isMetallic(c) { return /メタリック|マジョーラ/.test(c.cat || ''); }

window.rod3d = {
  ready: false,
  init(el) {
    host = el;
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);
    scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    const key = new THREE.DirectionalLight(0xffffff, 1.2); key.position.set(40, 120, 80); scene.add(key);
    scene.add(build());
    camera = new THREE.PerspectiveCamera(30, 3, 0.5, 2000);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.minDistance = 8; controls.maxDistance = 320;
    const v = VIEWS3D.all; camera.position.copy(camPos(v)); controls.target.set(...v.target);
    new ResizeObserver(resize).observe(host); resize();
    this.ready = true;
  },
  start() { if (!raf) raf = requestAnimationFrame(loop); resize(); },
  stop() { cancelAnimationFrame(raf); raf = 0; },
  update(state) {
    if (!this.ready) return;
    for (const p of ['blank', 'tip', 'thread', 'tipthread', 'reelseat', 'pinline']) {
      const c = state[p]; if (!c) continue;
      const m = mats[p];
      if (c.id !== 'none') m.color.set(c.hex);
      const met = isMetallic(c);
      m.metalness = met ? 0.75 : 0; m.roughness = met ? 0.28 : (p.includes('thread') || p === 'pinline' ? 0.45 : 0.25);
    }
    pinMeshes.forEach(m => { m.visible = state.pinline && state.pinline.id !== 'none'; });
    const g = state.grip;
    if (g) {
      const cork = /コルク/.test(g.name);
      mats.grip.color.set(g.hex); mats.grip.map = cork ? CORK : null;
      mats.grip.roughness = cork ? 0.95 : 0.8; mats.grip.needsUpdate = true;
    }
  },
  focus(name) {
    if (!this.ready || !VIEWS3D[name]) return;
    const v = VIEWS3D[name];
    animFrom = { t0: performance.now(), p0: camera.position.clone(), p1: camPos(v),
                 q0: controls.target.clone(), q1: new THREE.Vector3(...v.target) };
  },
};
window.dispatchEvent(new Event('rod3d-ready'));
