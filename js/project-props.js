// Custom worlds for the Projects page that aren't plain planets or loaded models (js/projects.js uses them):
//   buildTablet()     Styli: a tablet made of honey, with a bone stylus writing on it by itself
//   buildAsciiHand()  handoff: a hand drawn in ASCII characters, passing a task out and catching the result
//   buildGodHand()    the big bang's giant hand, which sets a world (willbot's head) down in its orbit
// Each is a handful of draw calls at most (Firefox pays a lot per draw call): the tablet is 5, the ASCII hand is 2
// (one THREE.Points for every character, plus the glowing task), and the god hand only exists during the intro.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeIO = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

function glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(.25, 'rgba(255,255,255,.5)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
const glow = (color, size) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  s.scale.setScalar(size); return s;
};
const along = (geo, from, to) => {   // turn a geometry built along +Y (centred) into one running from `from` to `to`
  const d = to.clone().sub(from), m = new THREE.Matrix4().compose(from.clone().add(to).multiplyScalar(.5),
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), new THREE.Vector3(1, 1, 1));
  return geo.applyMatrix4(m);
};

// ======================================================================================================
// Styli: a honey tablet and a bone stylus
// ======================================================================================================
const TAB = { w: 1.5, h: 2, r: .17, d: .07, bevel: .025 };
const FRONT = TAB.d / 2 + TAB.bevel;            // z of the tablet's face
const SCREEN = { w: 1.28, h: 1.7 };

function honeycombTex() {   // one tile of comb: light wax walls round cells of darker honey. Tiles both ways.
  const W = 256, H = 148, s = W / 3, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  g.fillStyle = '#f2c66a'; g.fillRect(0, 0, W, H);
  const hex = (x, y, r) => { g.beginPath(); for (let k = 0; k < 6; k++) g.lineTo(x + r * Math.cos(k * Math.PI / 3), y + r * Math.sin(k * Math.PI / 3)); g.closePath(); };
  for (const [cx, cy] of [[0, 0], [W, 0], [0, H], [W, H], [W / 2, H / 2]]) for (const ox of [-W, 0, W]) for (const oy of [-H, 0, H]) {
    const x = cx + ox, y = cy + oy; if (x < -s || x > W + s || y < -s || y > H + s) continue;
    const grd = g.createRadialGradient(x - s * .2, y - s * .25, 2, x, y, s * .9);
    grd.addColorStop(0, '#f7b53a'); grd.addColorStop(.6, '#d9860f'); grd.addColorStop(1, '#a95a06');
    hex(x, y, s * .9); g.fillStyle = grd; g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// The handwriting on the screen. Each line is drawn once into a texture whose red channel says *when* each bit of ink
// appears (0 = first, 1 = last, left to right along each line). The screen's shader shows the ink up to a moving
// "now", so the writing animates without redrawing or re-uploading anything.
const LINES = ['Styli', 'handwriting first', 'local AI reads ink', 'into plain Markdown'];
function inkTex() {
  const W = 512, H = 680, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true });
  const out = g.createImageData(W, H), lines = [];
  const top = 96, step = 118;
  LINES.forEach((text, k) => {
    g.clearRect(0, 0, W, H);
    const big = k === 0;
    g.font = `italic ${big ? 600 : 400} ${big ? 86 : 50}px "Segoe Script", "Bradley Hand", "Snell Roundhand", "Comic Sans MS", cursive`;
    g.textBaseline = 'alphabetic'; g.fillStyle = '#fff';
    const x0 = 40, y = top + k * step + (big ? 10 : 0), w = Math.min(W - 70, g.measureText(text).width);
    g.fillText(text, x0, y, W - 70);
    const px = g.getImageData(0, 0, W, H).data;
    for (let i = 3; i < px.length; i += 4) {
      if (!px[i]) continue;
      const x = (i >> 2) % W, when = (k + clamp((x - x0) / w)) / LINES.length;
      out.data[i - 3] = Math.round(when * 255); out.data[i] = Math.max(out.data[i], px[i]);
    }
    lines.push({ x0: x0 / W, x1: (x0 + w) / W, y: 1 - (y - (big ? 26 : 15)) / H, wig: (big ? 24 : 13) / H });   // where the pen runs, in UV
  });
  g.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  return { tex: t, lines };
}

function screenMaterial(ink) {
  return new THREE.ShaderMaterial({
    uniforms: { uInk: { value: ink }, uNow: { value: 0 }, uWipe: { value: 1 }, uFade: { value: 1 }, uHover: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: `uniform sampler2D uInk; uniform float uNow, uWipe, uFade, uHover; varying vec2 vUv;
      void main(){
        vec3 page = vec3(.93,.80,.55) * (.62 + .06*uHover);              // a warm page, lit from behind
        float rows = fract(vUv.y * 15. + .2);
        page = mix(page, vec3(.80,.55,.24) * .62, (1. - smoothstep(0., .06, rows)) * .55);   // ruled lines, honey coloured
        page *= .86 + .14 * smoothstep(.75, .25, length(vUv - .5));      // a little darker toward the corners
        vec4 ink = texture2D(uInk, vUv);
        float shown = ink.a * (1. - smoothstep(uNow - .004, uNow + .002, ink.r)) * uWipe;
        vec3 col = mix(page, vec3(.20,.10,.03), shown);
        gl_FragColor = vec4(col * uFade, 1.);
      }`,
  });
}

function boneStylus() {   // a stylus carved from bone: a fine nib, a shaft that thins at the middle, and a knuckled end. Built along +Y from the tip.
  const prof = [[0, 0], [.006, .008], [.022, .07], [.036, .15], [.04, .2], [.044, .32], [.038, .6], [.042, .86], [.05, .98], [.064, 1.04], [.05, 1.1], [0, 1.11]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const parts = [new THREE.LatheGeometry(prof, 20)];
  for (const s of [-1, 1]) parts.push(new THREE.SphereGeometry(.058, 16, 12).translate(s * .045, 1.11, 0));   // the two knobs of a bone's end
  const geo = mergeGeometries(parts.map(g => g.toNonIndexed()));
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xeee2c6, roughness: .55, metalness: 0, emissive: 0x2a2216 }));
}

function honeyDrips(mat) {   // honey gathered along the top edge and running down the bezel, half sunk into the face
  const parts = [], top = TAB.h / 2 - .01;
  parts.push(along(new THREE.CapsuleGeometry(.032, TAB.w - TAB.r * 2, 4, 10), new THREE.Vector3(-TAB.w / 2 + TAB.r, top, FRONT - .012), new THREE.Vector3(TAB.w / 2 - TAB.r, top, FRONT - .012)));
  for (const [x, len, r] of [[-.42, .09, .03], [-.12, .2, .028], [.3, .13, .032], [.55, .06, .026]]) {
    parts.push(along(new THREE.CapsuleGeometry(r * .7, len, 4, 10), new THREE.Vector3(x, top, FRONT - .006), new THREE.Vector3(x, top - len, FRONT - .006)));
    parts.push(new THREE.SphereGeometry(r, 12, 10).translate(x, top - len - r * .2, FRONT - .006));   // the bead at the bottom of each drip
  }
  return new THREE.Mesh(mergeGeometries(parts.map(g => g.toNonIndexed())), mat);
}

export function buildTablet({ low = false } = {}) {
  const s = new THREE.Shape(), { w, h, r } = TAB, x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  const geo = new THREE.ExtrudeGeometry(s, { depth: TAB.d, bevelEnabled: true, bevelThickness: TAB.bevel, bevelSize: TAB.bevel, bevelSegments: 3, curveSegments: 10 });
  geo.translate(0, 0, -TAB.d / 2);
  const comb = honeycombTex(); comb.repeat.set(3.2, 5.5);   // the caps' UVs are the shape's own coordinates
  // low: plain standard materials, without the clearcoat's second layer of shine (a phone works it out for every pixel)
  const Honey = low ? THREE.MeshStandardMaterial : THREE.MeshPhysicalMaterial;
  const honey = low ? { roughness: .2, metalness: 0 } : { roughness: .26, metalness: 0, clearcoat: 1, clearcoatRoughness: .12 };
  const capMat = new Honey({ ...honey, map: comb, emissiveMap: comb, emissive: 0xffffff, emissiveIntensity: .22 });
  const sideMat = new Honey({ ...honey, color: 0xe39a2c, emissive: 0x6a3300, emissiveIntensity: .5 });
  const body = new THREE.Mesh(geo, [capMat, sideMat]);   // group 0 is the two faces, group 1 the edges

  const { tex, lines } = inkTex();
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), screenMaterial(tex));
  screen.position.set(0, -.03, FRONT + .002);

  const pen = boneStylus();
  const tablet = new THREE.Group(); tablet.add(body, screen, honeyDrips(sideMat), pen);
  tablet.rotation.set(-.2, 0, .06);   // leaning back a little, like it's propped on a desk
  const group = new THREE.Group(); group.add(tablet);

  // The pen's path: each line is written left to right, then the pen lifts and goes back for the next one.
  const n = lines.length, WRITE = .82, CYCLE = 15, HOLD = 2.4, WIPE = .9;
  const dir = new THREE.Vector3(.36, -.46, .81).normalize(), up = new THREE.Vector3(0, 1, 0);
  const tip = new THREE.Vector3(), q = new THREE.Quaternion(), wob = new THREE.Quaternion(), ax = new THREE.Vector3(1, 0, 0);
  const uvTo = (u, v, out, lift) => out.set((u - .5) * SCREEN.w + screen.position.x, (v - .5) * SCREEN.h + screen.position.y, FRONT + .004 + lift);

  function tick(now) {
    const t = now % CYCLE, writeT = CYCLE - HOLD - WIPE - .4, u = t / writeT;
    const m = screen.material.uniforms;
    m.uWipe.value = 1 - smooth(writeT + HOLD, writeT + HOLD + WIPE, t);
    let k, f, lift;
    if (u < 1) {
      k = Math.min(n - 1, Math.floor(u * n)); const local = u * n - k;
      if (local < WRITE) { f = local / WRITE; lift = 0; m.uNow.value = (k + f) / n; }
      else {   // going back to the start of the next line, pen up
        const back = (local - WRITE) / (1 - WRITE); m.uNow.value = (k + 1) / n;
        const L = lines[k], N = lines[Math.min(n - 1, k + 1)], e = easeIO(back);
        uvTo(L.x1 + (N.x0 - L.x1) * e, L.y + (N.y - L.y) * e, tip, .07 * Math.sin(back * Math.PI) + .015);
        k = -1;
      }
    } else {   // finished: the pen lifts off and rests while the page is read, then wiped
      m.uNow.value = 1; const L = lines[n - 1], e = smooth(0, 1.2, t - writeT);
      uvTo(L.x1 + .04 * e, L.y + .1 * e, tip, .02 + .22 * e); k = -1;
    }
    if (k >= 0) {
      const L = lines[k], x = L.x0 + (L.x1 - L.x0) * f;
      uvTo(x, L.y + L.wig * Math.sin(f * 90 + k) * Math.sin(f * 37), tip, 0);   // the tip loops up and down as it writes
    }
    pen.position.copy(tip);
    wob.setFromAxisAngle(ax, Math.sin(now * 7) * .03);
    pen.quaternion.setFromUnitVectors(up, dir).multiply(wob);
  }
  tick(0);
  return { group, tick, fadeMats: [screen.material], screenMat: screen.material };
}

// ======================================================================================================
// Hands. One description of a right hand (palm toward +Z, fingers toward +Y, palm about 1 wide) feeds both the
// ASCII hand and the god hand. Each finger has two bones: it bends at the knuckle and again at the middle joint,
// both about the same axis.
// ======================================================================================================
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const PALM = { half: V(.5, .56, .16), r: .14 };
function handSkeleton() {
  const fingers = [
    { k: V(-.34, .5, .02), tilt: .1, len: [.5, .44], r: .105 },     // index
    { k: V(-.11, .52, .02), tilt: .02, len: [.55, .48], r: .11 },   // middle
    { k: V(.12, .5, .02), tilt: -.06, len: [.5, .43], r: .104 },    // ring
    { k: V(.33, .44, .02), tilt: -.16, len: [.39, .34], r: .092 },  // little
  ].map(f => ({ ...f, d: V(-Math.sin(f.tilt), Math.cos(f.tilt), 0), ax: V(1, 0, 0) }));
  const td = V(-.62, .62, .48).normalize();   // the thumb points out to the side and a little forward, and bends in across the palm
  fingers.push({ k: V(-.42, -.2, .07), d: td, ax: td.clone().cross(V(.75, .1, .65)).normalize(), len: [.36, .33], r: .125 });
  for (const f of fingers) { f.m = f.k.clone().addScaledVector(f.d, f.len[0]); f.e = f.m.clone().addScaledVector(f.d, f.len[1]); }
  return fingers;
}
function roundedBox(half, r, seg = 6) {   // a box with every edge rounded to radius r
  const g = new THREE.BoxGeometry(half.x * 2, half.y * 2, half.z * 2, seg, seg, seg), p = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
  const inner = half.clone().subScalar(r);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); c.copy(v).clamp(inner.clone().negate(), inner);
    v.sub(c).setLength(r).add(c); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return g;
}
// signed distances, for throwing away sample points that land inside another part of the hand
function sdBox(p, half, r) {
  const q = V(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)).sub(half).addScalar(r);
  return V(Math.max(q.x, 0), Math.max(q.y, 0), Math.max(q.z, 0)).length() + Math.min(Math.max(q.x, q.y, q.z), 0) - r;
}
function sdSeg(p, a, b, r) {
  const ab = b.clone().sub(a), t = clamp(p.clone().sub(a).dot(ab) / ab.lengthSq());
  return p.distanceTo(a.clone().addScaledVector(ab, t)) - r;
}
function handParts(fingers) {   // every part: its mesh geometry (in hand space), its distance function, and which finger bone it is
  const parts = [{ geo: roundedBox(PALM.half, PALM.r), sd: p => sdBox(p, PALM.half, PALM.r), f: -1, seg: 0 }];
  fingers.forEach((f, i) => {
    const r1 = f.r, r2 = f.r * .9;
    parts.push({ geo: along(new THREE.CapsuleGeometry(r1, f.len[0], 6, 14), f.k, f.m), sd: p => sdSeg(p, f.k, f.m, r1), f: i, seg: 0, a: f.k, b: f.m, r: r1 });
    parts.push({ geo: along(new THREE.CapsuleGeometry(r2, f.len[1] - r2 * .6, 6, 14), f.m, f.e.clone().addScaledVector(f.d, -r2 * .6)), sd: p => sdSeg(p, f.m, f.e, r2), f: i, seg: 1, a: f.m, b: f.e, r: r2 });
  });
  return parts;
}

// --- handoff: the ASCII hand ---------------------------------------------------------------------------
const GLYPHS = ' .:-=+*#%@';   // sparsest to densest; how brightly each spot is lit picks one
function glyphAtlas() {
  const C = 64, c = document.createElement('canvas'); c.width = C * GLYPHS.length; c.height = C; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.font = `bold ${C * .9}px ui-monospace, "DejaVu Sans Mono", Menlo, Consolas, monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
  [...GLYPHS].forEach((ch, i) => g.fillText(ch, i * C + C / 2, C * .54));
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace;
  return t;
}

// Points spread evenly over the hand's skin: many random candidates (more on bigger parts), keeping one only if it's
// outside every other part and not too close to one already kept.
function skinPoints(parts, spacing) {
  const cand = [], tri = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)];
  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo, p = g.attributes.position, areas = [];
    let tot = 0;
    for (let i = 0; i < p.count; i += 3) {
      tri.forEach((v, k) => v.fromBufferAttribute(p, i + k));
      tot += tri[1].clone().sub(tri[0]).cross(tri[2].clone().sub(tri[0])).length() / 2; areas.push(tot);
    }
    const want = Math.ceil(tot / (spacing * spacing) * 6);
    for (let n = 0; n < want; n++) {
      const x = Math.random() * tot; let lo = 0, hi = areas.length - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (areas[mid] < x) lo = mid + 1; else hi = mid; }
      tri.forEach((v, k) => v.fromBufferAttribute(p, lo * 3 + k));
      let a = Math.random(), b = Math.random(); if (a + b > 1) { a = 1 - a; b = 1 - b; }
      const pt = tri[0].clone().addScaledVector(tri[1].clone().sub(tri[0]), a).addScaledVector(tri[2].clone().sub(tri[0]), b);
      if (parts.some(o => o !== part && o.sd(pt) < -.004)) continue;
      cand.push([pt, part]);
    }
  }
  for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cand[i], cand[j]] = [cand[j], cand[i]]; }
  const grid = new Map(), key = (x, y, z) => `${x},${y},${z}`, kept = [];
  for (const [pt, part] of cand) {
    const gx = Math.floor(pt.x / spacing), gy = Math.floor(pt.y / spacing), gz = Math.floor(pt.z / spacing);
    let near = false;
    for (let dx = -1; dx <= 1 && !near; dx++) for (let dy = -1; dy <= 1 && !near; dy++) for (let dz = -1; dz <= 1 && !near; dz++)
      for (const q of grid.get(key(gx + dx, gy + dy, gz + dz)) || []) if (q.distanceToSquared(pt) < spacing * spacing) { near = true; break; }
    if (near) continue;
    const k = key(gx, gy, gz); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(pt);
    // the skin's outward direction there, from the part's own distance function
    const e = .002, n = V(part.sd(V(pt.x + e, pt.y, pt.z)) - part.sd(V(pt.x - e, pt.y, pt.z)), part.sd(V(pt.x, pt.y + e, pt.z)) - part.sd(V(pt.x, pt.y - e, pt.z)),
      part.sd(V(pt.x, pt.y, pt.z + e)) - part.sd(V(pt.x, pt.y, pt.z - e))).normalize();
    kept.push({ pt, n, f: part.f, seg: part.seg });
  }
  return kept;
}

export function buildAsciiHand(viewH, { low = false } = {}) {
  // low: about two thirds as many characters, each a little bigger, so the hand reads the same
  const spacing = low ? .058 : .046, fingers = handSkeleton(), parts = handParts(fingers), pts = skinPoints(parts, spacing);
  const N = pts.length, pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), fi = new Float32Array(N), seg = new Float32Array(N), rnd = new Float32Array(N);
  pts.forEach((p, i) => { pos.set([p.pt.x, p.pt.y, p.pt.z], i * 3); nor.set([p.n.x, p.n.y, p.n.z], i * 3); fi[i] = p.f; seg[i] = p.seg; rnd[i] = Math.random(); });
  parts.forEach(p => p.geo.dispose());
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('aF', new THREE.BufferAttribute(fi, 1)); geo.setAttribute('aSeg', new THREE.BufferAttribute(seg, 1)); geo.setAttribute('aR', new THREE.BufferAttribute(rnd, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uAtlas: { value: glyphAtlas() }, uK: { value: fingers.map(f => f.k) }, uM: { value: fingers.map(f => f.m) }, uAx: { value: fingers.map(f => f.ax) },
      uC: { value: fingers.map(() => 0) }, uSun: { value: new THREE.Vector3() }, uSize: { value: spacing * 1.7 }, uViewH: viewH,
      uFade: { value: 1 }, uHover: { value: 0 }, uTime: { value: 0 },
    },
    vertexShader: `attribute float aF, aSeg, aR;
      uniform vec3 uK[5], uM[5], uAx[5], uSun; uniform float uC[5], uSize, uViewH, uFade, uHover;
      varying float vG; varying vec3 vCol;
      vec3 rot(vec3 v, vec3 a, float t){ return v*cos(t) + cross(a,v)*sin(t) + a*dot(a,v)*(1.-cos(t)); }
      void main(){
        vec3 p = position, n = normal;
        if (aF > -.5) {   // bend the finger: the far bone at the middle joint, then the whole finger at the knuckle
          int f = int(aF + .5); float c = uC[f]; vec3 ax = uAx[f];
          if (aSeg > .5) { float c2 = c * 1.2; p = uM[f] + rot(p - uM[f], ax, c2); n = rot(n, ax, c2); }
          p = uK[f] + rot(p - uK[f], ax, c); n = rot(n, ax, c);
        }
        vec4 w = modelMatrix * vec4(p, 1.); vec3 wn = normalize(mat3(modelMatrix) * n);
        float facing = dot(wn, normalize(cameraPosition - w.xyz));
        if (facing < -.02) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; return; }   // the far side of the hand: not drawn, so it reads as solid
        float lit = max(dot(wn, normalize(uSun - w.xyz)), 0.), rim = pow(1. - clamp(facing, 0., 1.), 2.);
        float b = clamp(.14 + .8*lit + .32*rim + .25*uHover + (aR - .5)*.1, 0., 1.);
        vG = min(floor(b * 9.), 8.) + 1.;   // never the space
        vCol = mix(vec3(.42,.25,.12), vec3(1.25,.86,.5), b) * uFade;   // dim characters dull brown, bright ones warm amber (the brightest just bloom)
        vec4 mv = viewMatrix * w;
        gl_PointSize = clamp(uSize * length(modelMatrix[0].xyz) * projectionMatrix[1][1] * .5 * uViewH / -mv.z, 1.5, 90.);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D uAtlas; varying float vG; varying vec3 vCol;
      void main(){
        vec2 pc = gl_PointCoord; float a = texture2D(uAtlas, vec2((vG + pc.x) / 10., 1. - pc.y)).a;
        if (a < .45) discard;
        gl_FragColor = vec4(vCol, 1.);
      }`,
  });
  const points = new THREE.Points(geo, mat); points.frustumCulled = false;
  const hand = new THREE.Group(); hand.add(points);
  hand.rotation.set(-.16, 0, .14);   // tipped back a little, palm out
  const task = glow(new THREE.Color(3, 2.4, 1.6), .32); hand.add(task);
  const group = new THREE.Group(); group.add(hand);

  // The hand sends a task out from its palm (warm) and catches the result coming back (cool), closing a little as it lands.
  const palm = V(-.05, .05, .32), far = V(1.3, 1.25, 1.1);
  function tick(now) {
    const k = (now * .3) % 1, outward = k < .5, u = easeIO((k % .5) * 2);
    task.position.lerpVectors(outward ? palm : far, outward ? far : palm, u); task.position.z += Math.sin(u * Math.PI) * .45;
    task.material.color.setRGB(...(outward ? [3, 2.4, 1.6] : [1.6, 2.4, 3.2]));
    task.scale.setScalar(.32 * (.75 + .25 * Math.sin(u * Math.PI)));
    const d = Math.min(k, 1 - k), grip = Math.exp(-d * d / .005);   // near the moment it's caught (or let go)
    const c = mat.uniforms.uC.value;
    for (let i = 0; i < 4; i++) c[i] = .22 + .55 * grip + .05 * Math.sin(now * 1.6 - i * .7);
    c[4] = .12 + .38 * grip;
  }
  tick(0);
  return { group, tick, mat };
}

// --- the big bang's hand of god -------------------------------------------------------------------------
// A huge pale hand that comes down out of the dark with a world (willbot's head) cupped under its palm, sets it down
// in its orbit, lets go and goes back up. The fingers are jointed groups so they can open; it's removed after the intro.
export function buildGodHand() {
  const fingers = handSkeleton(), parts = handParts(fingers);
  const mat = new THREE.MeshStandardMaterial({ color: 0xf6ead4, roughness: .45, metalness: 0, emissive: 0xffd7a0, emissiveIntensity: .3 });
  const hand = new THREE.Group();
  hand.add(new THREE.Mesh(parts[0].geo, mat));
  const joints = fingers.map((f, i) => {
    const knuckle = new THREE.Group(), middle = new THREE.Group();
    knuckle.position.copy(f.k); middle.position.copy(f.m).sub(f.k);
    const prox = new THREE.Mesh(parts[1 + i * 2].geo, mat), dist = new THREE.Mesh(parts[2 + i * 2].geo, mat);
    prox.position.copy(f.k).negate(); dist.position.copy(f.m).negate();
    middle.add(dist); knuckle.add(prox, middle); hand.add(knuckle);
    return { knuckle, middle, ax: f.ax };
  });
  const halo = glow(new THREE.Color(1.1, .85, .55), 2.6); halo.position.z = -.5; hand.add(halo);
  // a soft shaft of light from above, which the hand comes down through
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.6, 60, 32, 1, true).translate(0, 30, 0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uA: { value: 0 } },
    vertexShader: `varying float vY; varying vec3 vN, vV; void main(){ vY = position.y / 60.; vec4 w = modelMatrix * vec4(position,1.);
      vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uA; varying float vY; varying vec3 vN, vV;
      void main(){ float edge = pow(abs(dot(vN, vV)), 1.5); float a = uA * edge * (1. - smoothstep(.1, 1., vY)) * smoothstep(0., .08, vY);
        gl_FragColor = vec4(vec3(1., .86, .62) * a * .45, 1.); }`,
  }));
  beam.frustumCulled = false;
  const curl = c => joints.forEach(({ knuckle, middle, ax }, i) => {
    const cc = i === 4 ? c * .7 : c;
    knuckle.quaternion.setFromAxisAngle(ax, cc); middle.quaternion.setFromAxisAngle(ax, cc * 1.2);
  });
  return { hand, beam, halo, curl, mat, dispose() {
    parts.forEach(p => p.geo.dispose()); mat.dispose(); halo.material.map.dispose(); halo.material.dispose(); beam.geometry.dispose(); beam.material.dispose();
  } };
}
