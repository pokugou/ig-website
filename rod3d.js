import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// Units: cm. Rod lies along +X, butt at x=0, tip at x=ROD_LEN.
const ROD_LEN = 190;
const GRIP_FRONT_END = 38.4; // blank leaves the carbon front grip here (grip ≈4.6cm)
const TIP_START = 150;       // tip color from here to the tip
const BLANK_R0 = 0.55, BLANK_R1 = 0.1;
const GUIDE_SETS = {
  bait: { pos: [58, 77, 94, 109, 123, 136, 148, 159, 169, 178, 185], size: [16, 12, 10, 8, 7, 6, 5.5, 5.5, 5.5, 5.5, 5.5] },
  spin: { pos: [70, 96, 116, 132, 146, 158, 168, 177, 185], size: [25, 16, 12, 10, 8, 7, 6, 5.5, 5.5] },
};
// joint position along the rod (cm) per joint style
const JOINT_X = { one: [], center: [96], butt: [GRIP_FRONT_END + 2.2], four: [76, 114, 152] };
let SHAPE = { type: 'bait', joint: 'center' };
// Fuji KWSG: size -> [H, L1, L2, L] in mm (official table)
const KWSG = {
  5.5: [7.6, 5.1, 4.7, 17.7], 6: [8.7, 5.3, 4.8, 20.0], 7: [10.3, 5.6, 5.0, 20.9], 8: [12.3, 6.0, 5.9, 25.2],
  10: [14.6, 7.0, 6.8, 29.2], 12: [17.4, 8.0, 8.0, 33.4], 16: [21.2, 9.5, 9.5, 41.3], 20: [28.6, 11.0, 11.3, 50.2],
  25: [41.2, 14.0, 14.3, 61.9],
};

const blankR = x => BLANK_R0 + (BLANK_R1 - BLANK_R0) * Math.max(0, x - GRIP_FRONT_END) / (ROD_LEN - GRIP_FRONT_END);

let renderer, scene, camera, controls, host, raf = 0, animFrom = null, rodGroup = null, lastState = null;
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
  // tiny bevels keep the smooth-normal blending to a hairline, so edges don't render as dark rims
  const e = Math.min(0.004, Math.abs(x1 - x0) / 4);
  return lathe([[x0, 0], [x0, r0 - e], [x0 + e, r0], [x1 - e, r1], [x1, r1 - e], [x1, 0]], segs);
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
let gripDark = null;
const PATTERN_TILE = 14;   // cm of blank covered by one pattern tile (texture is 4:1, ≈ circumference tall)
const patternTex = {};
function getPattern(url) {
  if (!patternTex[url]) {
    const t = new THREE.TextureLoader().load(url, () => { if (window.rod3d && window.rod3d.ready) window.rod3d._kick && window.rod3d._kick(); });
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    patternTex[url] = t;
  }
  return patternTex[url];
}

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
  if (mats[name]) return mats[name];
  mats[name] = new THREE.MeshPhysicalMaterial(Object.assign({ color: 0xffffff }, opts));
  return mats[name];
}

function build() {
  const rod = new THREE.Group();
  pinMeshes.length = 0;
  const spin = SHAPE.type === 'spin';
  const GUIDES = GUIDE_SETS[SHAPE.type].pos, GUIDE_SIZES = GUIDE_SETS[SHAPE.type].size;
  // everything that faces the reel/guides side goes in 'up': flipped under the rod for spinning
  const up = new THREE.Group(); if (spin) up.rotation.x = Math.PI; rod.add(up);
  const addUp = (geo, mat) => { const m = new THREE.Mesh(geo, mat); up.add(m); return m; };

  makeMat('blank', { roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 });
  makeMat('tip', { roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 });
  makeMat('thread', { roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.35 });
  makeMat('tipthread', { roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.35 });
  makeMat('pinline', { roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.35 });
  makeMat('reelseat', { roughness: 0.3, clearcoat: 0.6 });
  makeMat('grip', { roughness: 0.85 });
  const metal = new THREE.MeshPhysicalMaterial({ color: 0xc9ccd1, metalness: 1, roughness: 0.22 });
  const ringInsert = new THREE.MeshPhysicalMaterial({ color: 0x1c1d20, metalness: 0.3, roughness: 0.12, clearcoat: 1 });
  const rubber = new THREE.MeshPhysicalMaterial({ color: 0x1a1a1a, roughness: 0.7 });

  const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); rod.add(m); return m; };

  const chrome = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: 0.06 });
  const carbon = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: carbonTexture(), roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1 });

  // Butt cap: black rubber, flared toward the end
  // Butt end: darker cork end piece, one dividing line, then the main butt grip
  gripDark = new THREE.MeshPhysicalMaterial({ color: 0x1a1a1a, roughness: 0.8 });
  add(lathe([[-5.25, 0], [-5.25, 0.98], [-5.15, 1.11], [-4.98, 1.17], [-4.7, 1.17], [-4.7, 0]], 64), gripDark);
  add(tube(-4.7, -4.6, 1.175, 1.17, 64), rubber);
  add(lathe([[-4.6, 0], [-4.6, 1.16], [-2.4, 0.97], [-0.5, 0.8], [-0.15, 0.74], [0, 0.6], [0, 0]], 64), mats.grip);
  // Exposed butt blank between cap and rear grip, with winding checks
  add(tube(0, 17.9, 0.56, 0.56), mats.blank);
  // Rear grip: short EVA, bulged
  // IKA-RF-EVA (47mm): φ19 chamfered butt end → φ28, then a 2mm φ21.7 spigot into the seat mouth
  { const x0 = 22.4 - 4.5;
    add(lathe([[x0, 0.56], [x0, 0.85], [x0 + 0.12, 0.95], [x0 + 4.5, 1.4], [x0 + 4.5, 1.085], [x0 + 4.7, 1.085], [x0 + 4.7, 0.56]], 64), mats.grip); }
  // Fuji ACS reel seat (113mm). Flared mouth at the butt end, threads + nut toward the tip.
  const S0 = 22.4, SL = 11.3;
  add(lathe([[S0, 1.06], [S0, 1.4], [S0 + 0.4, 1.4], [S0 + 0.55, 1.2], [S0 + 1.6, 1.12], [S0 + 3.4, 1.02],
             [S0 + 5.5, 0.98], [S0 + 8.3, 0.95], [S0 + 8.55, 0.915], [S0 + SL, 0.915], [S0 + SL, 0.6]], 72), mats.reelseat);
  // thread grooves
  for (let k = 0; k < 9; k++) add(tube(S0 + 8.7 + k * 0.3, S0 + 8.82 + k * 0.3, 0.93, 0.93, 48), mats.reelseat);
  // reel foot channel on top
  const chan = new THREE.Shape();
  chan.moveTo(S0 + 0.6, 0); chan.lineTo(S0 + 0.9, 0.38); chan.lineTo(S0 + 7.6, 0.3); chan.lineTo(S0 + 8.3, 0); chan.lineTo(S0 + 0.6, 0);
  const cg = new THREE.ExtrudeGeometry(chan, { depth: 1.3, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 });
  cg.translate(0, 0.86, -0.65);
  addUp(cg, mats.reelseat);
  // Trigger: 16.8mm below the body, finger hole, leaning toward the tip
  const tr = new THREE.Shape();
  tr.moveTo(S0 + 0.45, 0); tr.lineTo(S0 + 2.9, 0);
  tr.bezierCurveTo(S0 + 2.6, -0.6, S0 + 2.5, -1.6, S0 + 2.85, -2.85);
  tr.bezierCurveTo(S0 + 2.55, -2.95, S0 + 2.3, -2.7, S0 + 2.0, -2.2);
  tr.bezierCurveTo(S0 + 1.5, -1.3, S0 + 0.9, -0.9, S0 + 0.45, 0);
  const hole = new THREE.Path();
  hole.moveTo(S0 + 2.0, -0.9); hole.bezierCurveTo(S0 + 2.25, -1.3, S0 + 2.3, -1.8, S0 + 2.35, -2.15);
  hole.bezierCurveTo(S0 + 2.1, -1.8, S0 + 1.8, -1.35, S0 + 2.0, -0.9);
  tr.holes.push(hole);
  const tg = new THREE.ExtrudeGeometry(tr, { depth: 0.6, bevelEnabled: true, bevelSize: 0.16, bevelThickness: 0.16, bevelSegments: 4 });
  tg.translate(0, -0.95, -0.3);
  if (!spin) add(tg, mats.reelseat);
  // Chrome ring + knurled nut over the threads
  const NUT0 = S0 + 8.5;
  add(lathe([[NUT0, 0.92], [NUT0, 1.22], [NUT0 + 1.4, 1.24], [NUT0 + 1.4, 1.1]], 64), chrome);
  const nutMat = new THREE.MeshPhysicalMaterial({ color: 0x1b1b1b, roughness: 0.5, clearcoat: 0.4 });
  add(lathe([[NUT0 + 1.4, 1.1], [NUT0 + 1.5, 1.14], [NUT0 + 2.7, 1.12], [NUT0 + 2.9, 0.98]], 64), nutMat);
  for (let k = 0; k < 24; k++) {
    const rib = add(new THREE.BoxGeometry(1.1, 0.06, 0.08), nutMat);
    const a = k / 24 * Math.PI * 2;
    rib.position.set(NUT0 + 2.1, Math.cos(a) * 1.15, Math.sin(a) * 1.15); rib.rotation.x = a;
  }
  // Carbon front grip
  add(lathe([[NUT0 + 2.9, 1.3], [NUT0 + 3.1, 1.42], [GRIP_FRONT_END - 0.4, 1.42], [GRIP_FRONT_END, 1.3], [GRIP_FRONT_END, 0.5]], 64), carbon);

  // Blank + tip
  add(tube(GRIP_FRONT_END, TIP_START, blankR(GRIP_FRONT_END), blankR(TIP_START), 48), mats.blank);
  add(tube(TIP_START, ROD_LEN, blankR(TIP_START), blankR(ROD_LEN), 32), mats.tip);
  // Winding checks / wraps near grips
  // side: -1 = pin line at the butt-side end, +1 = tip-side end, 0 = none
  const wrap = (x, w, matName, side = 0, extra = 0) => {
    const r = blankR(Math.max(x, GRIP_FRONT_END)) + 0.035 + extra;
    const rr = x < GRIP_FRONT_END ? 0.6 : r;
    add(tube(x - w / 2, x + w / 2, rr, rr, 48), mats[matName]);
    if (side && matName !== 'tipthread') {
      const e = x + side * (w / 2 - 0.1);
      // open-ended cylinder: flat normals, so no dark rim at the edges
      const pg = new THREE.CylinderGeometry(rr + 0.004, rr + 0.004, 0.12, 48, 1, true).rotateZ(-Math.PI / 2).translate(e, 0, 0);
      pinMeshes.push(add(pg, mats.pinline));
    }
  };
  wrap(0.6, 1.0, 'thread', 1); wrap(17.2, 1.0, 'thread', -1); wrap(GRIP_FRONT_END + 0.6, 1.1, 'thread', 1);

  // Guides: Fuji KWSG (double-foot K frame, SiC ring). Tip side is +X.
  const strut = (a, b, rad) => {
    const d = new THREE.Vector3().subVectors(b, a), len = d.length();
    const m = addUp(new THREE.CylinderGeometry(rad, rad, len, 10), metal);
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
    if (SHAPE.foot === 'single' || (!SHAPE.foot && spin)) {
      // single-foot frame: one foot wrapped toward the butt, two legs rising forward to the ring
      const wire = 0.03 + D * 0.025, fL = L1 * 1.1;
      wrap(xRear + fL / 2, fL + 0.25, matName, -1, 0.06);
      const ft = addUp(new THREE.BoxGeometry(fL, 0.035, Math.min(wire * 3, r * 0.6)), metal);
      ft.position.set(xRear + fL / 2, r + 0.015, 0);
      const tilt = -0.2, hc = r + H - ringR * Math.cos(tilt), cx = xRear + fL + ringR * 0.35;
      const ringGrp = new THREE.Group(); ringGrp.position.set(cx, hc, 0); ringGrp.rotation.z = tilt; up.add(ringGrp);
      const holder = new THREE.Mesh(new THREE.TorusGeometry(ringR, wire * 1.4, 12, 48), metal);
      holder.rotation.y = Math.PI / 2; ringGrp.add(holder);
      const sic = new THREE.Mesh(new THREE.TorusGeometry(ringR - wire * 1.6, wire * 1.5, 12, 48), ringInsert);
      sic.rotation.y = Math.PI / 2; ringGrp.add(sic);
      const onRing = (ang) => new THREE.Vector3(0, -Math.cos(ang) * ringR, Math.sin(ang) * ringR).applyEuler(ringGrp.rotation).add(ringGrp.position);
      const foot = new THREE.Vector3(xRear + fL, r + 0.03, 0);
      for (const sgn of [-1, 1]) strut(foot, onRing(sgn * 0.9), wire);
      return;
    }
    // guide wraps sit a little proud so they fully cover the frame feet
    wrap(xRear + L1 / 2, L1 + 0.25, matName, -1, 0.06);
    wrap(xFront - L2 / 2, L2 + 0.25, matName, 1, 0.06);
    const wire = 0.03 + D * 0.025;
    // feet
    for (const [a, b] of [[xRear, xRear + L1], [xFront - L2, xFront]]) {
      const ft = addUp(new THREE.BoxGeometry(b - a, 0.035, Math.min(wire * 3, r * 0.6)), metal);
      ft.position.set((a + b) / 2, r + 0.015, 0);
    }
    // ring sits over the tip-side foot, leaning toward the tip
    const tilt = -0.28;
    const hc = r + H - ringR * Math.cos(tilt);
    const cx = xFront - L2 - ringR * 0.25;
    const ringGrp = new THREE.Group(); ringGrp.position.set(cx, hc, 0); ringGrp.rotation.z = tilt; up.add(ringGrp);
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
  // Joint: slightly thicker female end with a thread wrap, so the joint reads at a glance
  (JOINT_X[SHAPE.joint] || []).forEach((jx) => {
    const jr = blankR(jx);
    add(tube(jx - 3.2, jx, jr + 0.05, jr + 0.045, 48), mats.blank);
    wrap(jx - 0.5, 0.9, 'thread', 1);
    add(tube(jx, jx + 0.06, jr + 0.012, jr + 0.012, 48), new THREE.MeshPhysicalMaterial({ color: 0x111111, roughness: 0.6 }));
  });
  // Tip top
  const tt = add(new THREE.TorusGeometry(0.28, 0.07, 10, 32), metal);
  tt.position.set(ROD_LEN + 0.3, spin ? -0.32 : 0.32, 0); tt.rotation.y = Math.PI / 2;
  add(tube(ROD_LEN - 0.6, ROD_LEN + 0.05, 0.14, 0.14, 16), metal);

  // Blank meshes get UVs from position: u along the rod (one tile = PATTERN_TILE cm), v around it,
  // so a pattern texture wraps the blank evenly whatever the mesh's point spacing
  rod.traverse((mesh) => {
    if (!mesh.isMesh || mesh.material !== mats.blank) return;
    const pos = mesh.geometry.attributes.position, uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = pos.getX(i) / PATTERN_TILE;
      uv[i * 2 + 1] = Math.atan2(pos.getZ(i), pos.getY(i)) / (Math.PI * 2) + 0.5;
    }
    mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  });
  return rod;
}

const VIEWS3D = {
  all:    { target: [92, 0, 0], dist: 170, az: -0.12, el: 0.25 },
  tip:    { target: [172, 0.6, 0], dist: 36, az: -0.35, el: 0.3 },
  blank:  { target: [110, 0.6, 0], dist: 75, az: -0.25, el: 0.28 },
  handle: { target: [18, -0.4, 0], dist: 40, az: -0.45, el: 0.28 },
  guide:  { target: [58, 1.4, 0], dist: 9, az: -0.6, el: 0.2 },
  butt: { target:[-2,0,0], dist:12, az:-0.7, el:0.15 },
  seat: { target: [28.5, -0.6, 0], dist: 20, az: -0.75, el: 0.05 },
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

// Thread colours for 3D, calibrated so the rendered wrap matches the swatch photo (2D uses the swatch tone directly)
const THREAD_3D = {"t101": "#fcfdfd", "t102": "#0c1c36", "t112": "#7c7e82", "t118lg": "#d7dbde", "t172": "#51ad5e", "t202g": "#2d673a", "t103": "#c62e1f", "t104": "#e0682f", "t166": "#843686", "t109": "#6abfd1", "t145": "#92c3e5", "t118b": "#2765b0", "t105": "#f2ee68", "t106": "#0c1f39", "t107": "#deacc6", "t201": "#777773", "t202go": "#746641", "t237": "#775a66", "t203": "#781f17", "t206": "#680c2b", "t207": "#330a39", "t208": "#0a2c5a", "t209": "#2e6176", "t210": "#194227", "t211": "#713b1e", "t212": "#2b1511", "t213": "#241c19", "t301": "#f2ee68", "t302": "#e57e2d", "t303": "#8dc68d", "t304": "#d43b24", "t305": "#dc5273"};

function isMetallic(c) { return /メタリック|マジョーラ|柄/.test(c.cat || ''); }

window.rod3d = {
  ready: false,
  init(el) {
    host = el;
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    // no filmic curve: keeps chosen colours as saturated as the swatch photos
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);
    scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    const key = new THREE.DirectionalLight(0xffffff, 1.2); key.position.set(40, 120, 80); scene.add(key);
    rodGroup = build(); scene.add(rodGroup);
    camera = new THREE.PerspectiveCamera(30, 3, 0.01, 2000);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.minDistance = 0.12; controls.zoomSpeed = 1.4; controls.maxDistance = 320;
    const v = VIEWS3D.all; camera.position.copy(camPos(v)); controls.target.set(...v.target);
    // Own zoom handling: proportional to the gesture, toward the rod under the cursor/fingers
    controls.enableZoom = false;
    // 1-finger / left drag = move around, right drag / 2-finger twist = rotate
    controls.screenSpacePanning = true; controls.panSpeed = 1.2;
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    const pick = (cx, cy) => {
      const b = renderer.domElement.getBoundingClientRect();
      ndc.set(((cx - b.left) / b.width) * 2 - 1, -((cy - b.top) / b.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const h = ray.intersectObject(rodGroup, true)[0]; return h ? h.point : null;
    };
    const zoomNow = (k, p) => {
      animFrom = null;
      const off = camera.position.clone().sub(controls.target);
      const len = off.length(), nl = Math.max(controls.minDistance, Math.min(controls.maxDistance, len / k));
      if (p && nl < len) controls.target.lerp(p, 1 - nl / len);
      camera.position.copy(controls.target).add(off.setLength(nl));
    };
    renderer.domElement.addEventListener('wheel', (e) => {
      e.preventDefault();
      // Trackpad two-finger scroll (not pinch) = move; pinch (ctrlKey) or mouse wheel = zoom
      const mouseWheel = e.deltaMode === 1 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY));
      if (!e.ctrlKey && !mouseWheel) {
        animFrom = null;
        const b = renderer.domElement.getBoundingClientRect();
        const dist = camera.position.distanceTo(controls.target);
        const per = 2 * dist * Math.tan(camera.fov * Math.PI / 360) / b.height;
        const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
        const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
        const mv = right.multiplyScalar(e.deltaX * per).add(up.multiplyScalar(-e.deltaY * per));
        camera.position.add(mv); controls.target.add(mv);
        return;
      }
      const dy = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
      const k = Math.exp(-dy * (e.ctrlKey ? 0.012 : 0.003));
      zoomNow(k, k > 1 ? pick(e.clientX, e.clientY) : null);
    }, { passive: false });
    let pinch = null;
    const tdist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    renderer.domElement.addEventListener('touchstart', (e) => { if (e.touches.length === 2) pinch = tdist(e.touches); }, { passive: true });
    renderer.domElement.addEventListener('touchmove', (e) => {
      if (e.touches.length !== 2 || !pinch) return;
      const d = tdist(e.touches), k = d / pinch; pinch = d;
      zoomNow(k, k > 1 ? pick((e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2) : null);
    }, { passive: true });
    renderer.domElement.addEventListener('touchend', () => { pinch = null; }, { passive: true });
    // Double-click / double-tap on the rod: fly in to that spot
    renderer.domElement.addEventListener('dblclick', (e) => {
      window.rod3d.zoom(2.5, pick(e.clientX, e.clientY));
    });
    new ResizeObserver(resize).observe(host); resize();
    this.ready = true;
    this._t = { renderer, camera, controls, scene };   // used by the promo-video capture page
  },
  start() { if (!raf) raf = requestAnimationFrame(loop); resize(); },
  stop() { cancelAnimationFrame(raf); raf = 0; },
  setShape(type, joint, foot) {
    SHAPE = { type, joint, foot };
    if (!scene || !rodGroup) return;
    scene.remove(rodGroup);
    rodGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    rodGroup = build(); scene.add(rodGroup);
    if (lastState) this.update(lastState);
  },
  update(state) {
    lastState = state;
    if (!this.ready) return;
    for (const p of ['blank', 'tip', 'thread', 'tipthread', 'reelseat', 'pinline']) {
      const c = state[p]; if (!c) continue;
      const hex3d = (p.includes('thread') || p === 'pinline') && THREAD_3D[c.id];
      const m = mats[p];
      if (c.id !== 'none') m.color.set(hex3d || c.hex);
      if (p === 'blank') {
        const tex = c.tex ? getPattern(c.tex) : null;
        if (m.map !== tex) { m.map = tex; m.needsUpdate = true; }
        if (tex) m.color.set(0xffffff);
      }
      const met = isMetallic(c);
      const thr = p.includes('thread') || p === 'pinline';
      if (thr) {
        // dull thread = matte (almost no white sheen); metallic thread = reflections tinted by its own colour
        m.metalness = met ? 1 : 0; m.specularIntensity = met ? 1 : 0.15; m.envMapIntensity = met ? 1.1 : 0.5;
        m.roughness = met ? 0.38 : 0.7; m.clearcoat = 0;
      } else {
        m.metalness = met ? 0.6 : 0; m.envMapIntensity = met ? 1.3 : 0.55; m.roughness = met ? 0.28 : 0.25;
      }
      if (p === 'reelseat') {
        // pearl: white body with a gold sheen that shows on the highlights
        m.sheen = c.pearl ? 1 : 0; if (c.pearl) m.sheenColor.set(c.pearl); m.sheenRoughness = 0.35;
        m.iridescence = c.pearl ? 0.35 : 0; m.iridescenceIOR = 1.6;
        m.clearcoat = c.pearl ? 1 : 0.6; m.clearcoatRoughness = c.pearl ? 0.06 : 0;
        if (c.pearl) { m.metalness = 0.15; m.roughness = 0.3; m.envMapIntensity = 0.9; }
        m.needsUpdate = true;
      }
    }
    pinMeshes.forEach(m => { m.visible = state.pinline && state.pinline.id !== 'none'; });
    const g = state.grip;
    if (g) {
      const cork = /コルク/.test(g.name);
      mats.grip.color.set(g.hex); mats.grip.map = cork ? CORK : null;
      mats.grip.roughness = cork ? 0.95 : 0.8; mats.grip.needsUpdate = true;
      if (gripDark) { gripDark.color.set(cork ? 0x9a6c42 : g.hex); gripDark.envMapIntensity = cork ? 0.6 : 1; gripDark.map = cork ? CORK : null; gripDark.roughness = mats.grip.roughness; gripDark.needsUpdate = true; }
    }
  },
  focus(name) {
    if (!this.ready || !VIEWS3D[name]) return;
    const v = VIEWS3D[name];
    animFrom = { t0: performance.now(), p0: camera.position.clone(), p1: camPos(v),
                 q0: controls.target.clone(), q1: new THREE.Vector3(...v.target) };
  },
  // Move the view by a fraction of the screen (fx right, fy up)
  pan(fx, fy) {
    if (!this.ready) return;
    const dist = camera.position.distanceTo(controls.target);
    const h = 2 * dist * Math.tan(camera.fov * Math.PI / 360), w = h * camera.aspect;
    const mv = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0).multiplyScalar(fx * w)
      .add(new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1).multiplyScalar(fy * h));
    animFrom = { t0: performance.now(), p0: camera.position.clone(), p1: camera.position.clone().add(mv),
                 q0: controls.target.clone(), q1: controls.target.clone().add(mv) };
  },
  // Smoothly move toward (k>1) or away from (k<1) the current target, optionally re-centring on a point
  zoom(k, point) {
    if (!this.ready) return;
    const q1 = point ? point.clone() : controls.target.clone();
    const off = camera.position.clone().sub(controls.target);
    const dist = Math.max(controls.minDistance, Math.min(controls.maxDistance, off.length() / k));
    animFrom = { t0: performance.now(), p0: camera.position.clone(), p1: q1.clone().add(off.setLength(dist)),
                 q0: controls.target.clone(), q1 };
  },
};
window.dispatchEvent(new Event('rod3d-ready'));
