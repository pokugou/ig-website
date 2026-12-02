import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// Units: cm. Rod lies along +X, butt at x=0, tip at x=ROD_LEN.
const ROD_LEN = 190;
const GRIP_FRONT_END = 41;   // blank leaves the carbon front grip here
const TIP_START = 150;       // tip color from here to the tip
const BLANK_R0 = 0.55, BLANK_R1 = 0.1;
const GUIDES = [58, 77, 94, 109, 123, 136, 148, 159, 169, 178, 185];
const GUIDE_SIZES = [16, 12, 10, 8, 7, 6, 5.5, 5.5, 5.5, 5.5, 5.5];
// Fuji KWSG: size -> [H, L1, L2, L] in mm (official table)
const KWSG = {
  5.5: [7.6, 5.1, 4.7, 17.7], 6: [8.7, 5.3, 4.8, 20.0], 7: [10.3, 5.6, 5.0, 20.9], 8: [12.3, 6.0, 5.9, 25.2],
  10: [14.6, 7.0, 6.8, 29.2], 12: [17.4, 8.0, 8.0, 33.4], 16: [21.2, 9.5, 9.5, 41.3], 20: [28.6, 11.0, 11.3, 50.2],
  25: [41.2, 14.0, 14.3, 61.9],
};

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

function carbonTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const along = (x + y) % 2 === 0;
    const grd = along ? g.createLinearGradient(x * 8, 0, x * 8 + 8, 0) : g.createLinearGradient(0, y * 8, 0, y * 8 + 8);
    grd.addColorStop(0, '#151515'); grd.addColorStop(0.5, '#4a4a4a'); grd.addColorStop(1, '#151515');
    g.fillStyle = grd; g.fillRect(x * 8, y * 8, 8, 8);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 4);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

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
  const metal = new THREE.MeshPhysicalMaterial({ color: 0xc9ccd1, metalness: 1, roughness: 0.22 });
  const ringInsert = new THREE.MeshPhysicalMaterial({ color: 0x1c1d20, metalness: 0.3, roughness: 0.12, clearcoat: 1 });
  const rubber = new THREE.MeshPhysicalMaterial({ color: 0x1a1a1a, roughness: 0.7 });

  const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); rod.add(m); return m; };

  const chrome = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: 0.06 });
  const carbon = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: carbonTexture(), roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1 });

  // Butt cap: black rubber, flared toward the end
  add(lathe([[-5.6, 0], [-5.6, 1.25], [-5.3, 1.42], [-4.6, 1.42], [-3.2, 1.2], [-0.6, 0.92], [0, 0.85], [0, 0]], 64), rubber);
  for (let i = 0; i < 3; i++) add(tube(-5.0 + i * 0.35, -4.85 + i * 0.35, 1.44, 1.44, 64), rubber);
  // Exposed butt blank between cap and rear grip, with winding checks
  add(tube(0, 15, 0.56, 0.56), mats.blank);
  // Rear grip: short EVA, bulged
  add(lathe([[15, 0.6], [15.3, 0.92], [16.4, 1.12], [17.6, 1.14], [19.4, 0.98], [21.2, 0.98], [22.2, 1.06], [22.4, 0.9]], 64), mats.grip);
  // Reel seat body (trigger type)
  add(lathe([[22.4, 0.95], [22.8, 1.08], [25, 1.14], [27.5, 1.22], [30, 1.16], [32, 1.12], [32.9, 1.2], [33.1, 1.0]], 64), mats.reelseat);
  // Reel foot platform on top
  const plat = new THREE.BoxGeometry(5.2, 0.35, 1.25); plat.translate(28.2, 1.15, 0);
  add(plat, mats.reelseat);
  // Trigger: curves toward the tip
  const trig = new THREE.Shape();
  trig.moveTo(-1.4, 0); trig.bezierCurveTo(-1.2, -1.2, -0.4, -2.3, 1.6, -3.1);
  trig.bezierCurveTo(1.0, -2.2, 0.9, -1.0, 1.3, 0); trig.lineTo(-1.4, 0);
  const tg = new THREE.ExtrudeGeometry(trig, { depth: 0.7, bevelEnabled: true, bevelSize: 0.18, bevelThickness: 0.18, bevelSegments: 4 });
  tg.translate(0, -0.85, -0.35);
  add(tg, mats.reelseat).position.set(26.2, 0, 0);
  // Chrome hood ring
  add(lathe([[33.1, 1.2], [33.2, 1.55], [35.1, 1.55], [35.2, 1.2]], 64), chrome);
  // Carbon front grip
  add(lathe([[35.2, 1.35], [35.4, 1.42], [40.6, 1.42], [41, 1.3], [41, 0.5]], 64), carbon);

  // Blank + tip
  add(tube(GRIP_FRONT_END, TIP_START, blankR(GRIP_FRONT_END), blankR(TIP_START), 48), mats.blank);
  add(tube(TIP_START, ROD_LEN, blankR(TIP_START), blankR(ROD_LEN), 32), mats.tip);
  // Winding checks / wraps near grips
  const wrap = (x, w, matName) => {
    const r = blankR(Math.max(x, GRIP_FRONT_END)) + 0.035;
    const rr = x < GRIP_FRONT_END ? 0.6 : r;
    add(tube(x - w / 2, x + w / 2, rr, rr, 48), mats[matName]);
    for (const e of [x - w / 2 + 0.12, x + w / 2 - 0.12]) {
      const p = add(tube(e - 0.06, e + 0.06, rr + 0.006, rr + 0.006, 48), mats.pinline);
      pinMeshes.push(p);
    }
  };
  wrap(0.6, 1.0, 'thread'); wrap(14.4, 1.0, 'thread'); wrap(41.6, 1.1, 'thread');

  // Guides: Fuji KWSG (double-foot K frame, SiC ring). Tip side is +X.
  const strut = (a, b, rad) => {
    const d = new THREE.Vector3().subVectors(b, a), len = d.length();
    const m = add(new THREE.CylinderGeometry(rad, rad, len, 10), metal);
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    return m;
  };
  GUIDES.forEach((gx, i) => {
    const size = GUIDE_SIZES[i] || 5.5;
    const [H, L1, L2, L] = KWSG[size].map(v => v / 10);   // mm -> cm
    const r = blankR(gx);
    const D = size / 10, ringR = D / 2;
    const xRear = gx - L / 2, xFront = gx + L / 2;
    const matName = gx >= TIP_START ? 'tipthread' : 'thread';
    wrap(xRear + L1 / 2, L1 + 0.25, matName);
    wrap(xFront - L2 / 2, L2 + 0.25, matName);
    const wire = 0.03 + D * 0.025;
    // feet
    for (const [a, b] of [[xRear, xRear + L1], [xFront - L2, xFront]]) {
      const ft = add(new THREE.BoxGeometry(b - a, 0.04, wire * 3), metal);
      ft.position.set((a + b) / 2, r + 0.02, 0);
    }
    // ring sits over the tip-side foot, leaning toward the tip
    const tilt = -0.28;
    const hc = r + H - ringR * Math.cos(tilt);
    const cx = xFront - L2 - ringR * 0.25;
    const ringGrp = new THREE.Group(); ringGrp.position.set(cx, hc, 0); ringGrp.rotation.z = tilt; rod.add(ringGrp);
    const holder = new THREE.Mesh(new THREE.TorusGeometry(ringR, wire * 1.4, 12, 48), metal);
    holder.rotation.y = Math.PI / 2; ringGrp.add(holder);
    const sic = new THREE.Mesh(new THREE.TorusGeometry(ringR - wire * 1.6, wire * 1.5, 12, 48), ringInsert);
    sic.rotation.y = Math.PI / 2; ringGrp.add(sic);
    // frame: points on the ring's sides/bottom in world space
    const onRing = (ang) => new THREE.Vector3(0, -Math.cos(ang) * ringR, Math.sin(ang) * ringR).applyEuler(ringGrp.rotation).add(ringGrp.position);
    const strutFoot = new THREE.Vector3(xRear + L1, r + 0.03, 0);
    const braceFoot = new THREE.Vector3(xFront - L2, r + 0.03, 0);
    for (const sgn of [-1, 1]) {
      const side = onRing(sgn * 1.25), low = onRing(sgn * 0.55);
      strut(strutFoot, side, wire);           // long sloped K strut from the butt-side foot
      strut(braceFoot, low, wire * 0.9);      // short brace from the tip-side foot
    }
  });
  // Tip top
  const tt = add(new THREE.TorusGeometry(0.28, 0.07, 10, 32), metal);
  tt.position.set(ROD_LEN + 0.3, 0.32, 0); tt.rotation.y = Math.PI / 2;
  add(tube(ROD_LEN - 0.6, ROD_LEN + 0.05, 0.14, 0.14, 16), metal);

  return rod;
}

const VIEWS3D = {
  all:    { target: [92, 0, 0], dist: 170, az: -0.12, el: 0.25 },
  tip:    { target: [172, 0.6, 0], dist: 36, az: -0.35, el: 0.3 },
  blank:  { target: [110, 0.6, 0], dist: 75, az: -0.25, el: 0.28 },
  handle: { target: [18, -0.4, 0], dist: 40, az: -0.45, el: 0.28 },
  guide:  { target: [58, 1.4, 0], dist: 9, az: -0.6, el: 0.2 },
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
