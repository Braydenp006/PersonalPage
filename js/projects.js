// Projects page: a small solar system, one world per project, born from a big bang the first time you visit.
// The <ol id="list"> in projects.html is the data: one <li> per project (see the comment there). Without JS or WebGL
// that list is shown as a plain page instead.
//
// The big bang plays once: after that, coming back to the page opens straight onto the system. ?intro in the address,
// or the Replay intro button, plays it again. GitHub numbers come from data/github-stats.json (tools/github-stats.sh).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildZ420 } from './z420.js';
import { buildMyPc } from './my-pc.js?v=32';
import { buildCabinet } from './arcade-cabinet.js?v=2';
import * as S from './space-shaders.js?v=4';
import { buildTablet, buildAsciiHand, buildGodHand } from './project-props.js?v=2';

const $ = s => document.querySelector(s);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const span = (t, a, b) => clamp((t - a) / (b - a));
const easeIO = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const easeOut = x => 1 - Math.pow(1 - x, 3);
const lerp = (a, b, t) => a + (b - a) * t;
const turn = (from, to) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));   // `to`, unwrapped to the nearest turn from `from`
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Firefox redraws a blurred-glass panel (backdrop-filter) over a moving canvas very slowly, so css/projects.css gives it plain dark panels.
if (/\bFirefox\//.test(navigator.userAgent)) document.documentElement.classList.add('ff');
// Phones and tablets (a touch screen and no mouse), or ?lite in the address to try it on a computer: a lighter version of
// the scene from the first frame. Fewer pixels, no bloom pass, less noise per pixel in the worlds and the sun, plain panels
// instead of blurred glass, fewer stars. Computers keep the full look and only step down if their frames come slowly.
const LOW = /[?&]lite\b/.test(location.search) || (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches);
if (LOW) { document.documentElement.classList.add('lite'); S.quality.lite = true; }

// ---------- renderer ----------
const canvas = $('#sky');
let renderer;
try {
  // antialias off: the scene is drawn into the bloom pass's own buffers, so the canvas's own antialiasing only costs time and memory.
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) {
  document.documentElement.classList.remove('js');   // no WebGL: show the plain list
  throw e;
}
const MAX_PR = Math.min(devicePixelRatio, LOW ? 1.25 : 1.75);
const VIEW_H = { value: 1 };   // the drawing buffer's height in pixels, for things drawn as points (the ASCII hand)
renderer.setPixelRatio(MAX_PR);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, .05, 3000);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .6, .55, .82);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// The sky is drawn once into a cube map, so its noise isn't worked out again for every pixel of every frame.
{
  const skyScene = new THREE.Scene(), sky = new THREE.Mesh(new THREE.SphereGeometry(10, 64, 32), S.skyMaterial());
  sky.material.uniforms.uReveal.value = 1; skyScene.add(sky);
  const rt = new THREE.WebGLCubeRenderTarget(LOW ? 512 : 1024, { type: THREE.HalfFloatType });
  new THREE.CubeCamera(.1, 100, rt).update(renderer, skyScene);
  sky.geometry.dispose(); sky.material.dispose();
  scene.background = rt.texture; scene.backgroundIntensity = 0;
}
const starfield = S.stars(LOW ? 2600 : 5200, 700, 1400); scene.add(starfield);
const starU = starfield.material.uniforms;
starU.uPx.value = renderer.getPixelRatio();

// ---------- the sun ----------
const SUN_R = 2.1;
const sun = new THREE.Mesh(new THREE.SphereGeometry(SUN_R, LOW ? 48 : 96, LOW ? 32 : 64), S.sunMaterial());
const corona = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), S.coronaMaterial());
corona.scale.setScalar(SUN_R * 9); corona.renderOrder = -1;
const sunGroup = new THREE.Group(); sunGroup.add(corona, sun); scene.add(sunGroup);
scene.add(new THREE.PointLight(0xfff1e0, 3.6, 0, 0));   // lights the models (head, Z420, PC, cabinet); the worlds light themselves
scene.add(new THREE.AmbientLight(0x9aa2c0, .55));

// ---------- the worlds, one per <li> ----------
const items = [...document.querySelectorAll('#list > li')];
const labels = $('#labels'), index = $('#index');
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
const SUNPOS = new THREE.Vector3();
const shaded = [];   // every material with a uSun / uTime uniform

const sphere = (size, mat, seg = LOW ? 40 : 64) => new THREE.Mesh(new THREE.SphereGeometry(size, seg, seg / 2), mat);
function fit(obj, size) {   // centre a model and scale it to fit a ball of radius `size`
  const sp = new THREE.Box3().setFromObject(obj).getBoundingSphere(new THREE.Sphere()), g = new THREE.Group();
  obj.position.sub(sp.center); g.add(obj); g.scale.setScalar(size / sp.radius); return g;
}
function world(kind, color, size, seed) {
  const mat = S.planetMaterial({ color, kind: S.KIND[kind], seed }); shaded.push(mat);
  const m = sphere(size, mat);
  const air = { rock: .55, gas: .9, ice: .8, ocean: 1.3, terminal: .7, paper: .6 }[kind];
  const atm = sphere(size * 1.07, S.atmosphereMaterial(kind === 'ocean' ? '#7fb6ff' : color, air)); shaded.push(atm.material);
  m.add(atm); return m;
}
// The Z420 and my PC are each a few hundred small parts. They never come apart on this page, so join the parts that look
// the same into one mesh: far fewer draw calls, which Firefox pays much more for than Chrome does. How they look doesn't change.
const sameLook = m => [m.type, m.color?.getHex(), m.emissive?.getHex(), m.emissiveIntensity, m.roughness, m.metalness, m.side, m.opacity,
  m.transparent, m.alphaTest, m.flatShading, m.vertexColors, m.envMapIntensity, m.depthWrite, m.depthTest, m.toneMapped, m.wireframe,
  m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits, m.clearcoat, m.transmission, m.sheen, m.ior, m.blending, m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile && m.uuid,
  ...['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'alphaMap', 'aoMap', 'envMap'].map(k => m[k]?.uuid)].join('|');
function flatten(root) {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert(), groups = new Map(), mx = new THREE.Matrix4();
  root.traverseVisible(o => {
    const line = o.isLineSegments, mat = o.material;
    if (!(o.isMesh || line) || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(mat) || o.renderOrder || (mat.transparent && !line)) return;
    mx.multiplyMatrices(toRoot, o.matrixWorld);
    if (!line && mx.determinant() < 0) return;   // a mirrored part would turn inside out
    const g = o.geometry, key = `${line}|${!!g.index}|${Object.keys(g.attributes).sort()}|${Object.keys(g.morphAttributes).length}|${sameLook(mat)}`;
    if (!groups.has(key)) groups.set(key, { mat, line, parts: [] });
    groups.get(key).parts.push([o, mx.clone()]);
  });
  for (const { mat, line, parts } of groups.values()) {
    if (parts.length < 2) continue;
    const geo = mergeGeometries(parts.map(([o, m]) => o.geometry.clone().applyMatrix4(m)));
    if (!geo) continue;
    for (const [o] of parts) o.removeFromParent();
    root.add(line ? new THREE.LineSegments(geo, mat) : new THREE.Mesh(geo, mat));
  }
  return root;
}

function dotTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(.25, 'rgba(255,255,255,.5)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}

const planets = items.map((li, i) => {
  const d = li.dataset, color = d.c, size = +d.s, kind = d.k;
  const R = 6 + i * 2.45, pivot = new THREE.Group();
  pivot.rotation.x = Math.sin(i * 7.3) * .035; pivot.rotation.z = Math.cos(i * 3.1) * .03;   // a slightly uneven plane, so it reads as 3D
  const body = new THREE.Group(); pivot.add(body);
  const hit = sphere(size * 1.25, new THREE.MeshBasicMaterial({ visible: false }), 16); body.add(hit);   // the click target
  const p = { li, i, kind, size, R, pivot, body, hit, a: i * 2.39996 + .4, w: .95 * Math.pow(R, -1.5), spin: .08 + (i % 3) * .03,
    face: null, faceOff: 0, mats: [], hover: 0, pos: new THREE.Vector3(), name: li.querySelector('h2').textContent.trim() };
  const add = m => { body.add(m); m.traverse(o => o.material?.uniforms?.uFade && p.mats.push(o.material)); return m; };

  if (S.KIND[kind] !== undefined) p.globe = add(world(kind, color, size, i * 3.7));
  if (kind === 'paper') {   // Styli: a page of a planet, with a ring of ruled lines
    const ring = new THREE.Mesh(new THREE.RingGeometry(size * 1.45, size * 2.35, 160, 1), S.ringMaterial('#e8dcc4', size * 1.45, size * 2.35));
    ring.rotation.x = -Math.PI / 2 + .42; ring.rotation.y = .18; body.add(ring);
    ring.material.uniforms.uR.value = size; p.ring = ring; p.mats.push(ring.material); shaded.push(ring.material);
  }
  if (kind === 'binary') {   // handoff: two worlds passing work back and forth. The warm one writes the brief, the cool one does the work.
    const pair = new THREE.Group(); body.add(pair); p.pair = pair;
    const a = world('rock', '#d9a46c', size * .5, 11), b = world('ice', '#8fb0d6', size * .38, 23);
    a.position.x = -size * .62; b.position.x = size * .78; pair.add(a, b);
    p.mats.push(a.material, a.children[0].material, b.material, b.children[0].material);
    const packet = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex(), color: new THREE.Color(3, 2.6, 2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    packet.scale.setScalar(size * .28); pair.add(packet); p.packet = packet; p.ends = [a, b];
  }
  if (kind === 'tablet') {   // Styli: a honey tablet, a bone stylus writing on it (js/project-props.js)
    const t = buildTablet({ low: LOW }); p.face = add(fit(t.group, size * 1.15)); p.tablet = t;
  }
  if (kind === 'hand') {   // handoff: a hand made of ASCII characters, sending a task out and catching the result
    const h = buildAsciiHand(VIEW_H, { low: LOW }); p.face = add(fit(h.group, size * 1.1)); p.ascii = h; shaded.push(h.mat);
  }
  if (d.voice) { p.voice = new Audio(d.voice); p.voice.preload = 'auto'; }
  if (kind === 'model') new GLTFLoader().load(d.model, ({ scene: m }) => {
    p.face = add(fit(m, size)); p.full = true;
  }, undefined, () => { p.globe = add(world('rock', color, size, i)); });   // the model didn't load: a plain world instead
  if (kind === 'server') {   // my Z420 (js/z420.js) with its side panel off, open side to the camera
    const z = new THREE.Group(), { hinge } = buildZ420(z); hinge.parent && hinge.parent.remove(hinge);
    p.face = add(fit(flatten(z), size * 1.15)); p.faceOff = Math.PI / 2;
  }
  if (kind === 'pc') {   // my own PC (js/my-pc.js), glass side to the camera
    // Its inner lights suit the Other work page's scale, so take them out. (Turned down to 0 they still cost: every lit
    // material in the scene works out every light in the scene for every pixel, whatever its strength.)
    const pc = buildMyPc(renderer), inner = []; pc.traverse(o => o.isLight && inner.push(o)); inner.forEach(l => l.removeFromParent());
    p.face = add(fit(flatten(pc), size * 1.15)); p.faceOff = Math.PI / 2;
  }
  if (kind === 'arcade') {   // the cabinet, playing Meteor Shower to itself
    const cab = buildCabinet(size * 2.1); cab.position.y = -size * 1.05;
    if (LOW) { const l = []; cab.traverse(o => o.isLight && l.push(o)); l.forEach(o => o.removeFromParent()); }   // its screen's glow light: a second light every lit pixel would work out
    const g = new THREE.Group(); g.add(cab); p.face = add(g); p.cab = cab; p.screen = cab.userData.screen;
  }

  p.orbit = S.orbitLine(R, color); pivot.add(p.orbit);
  scene.add(pivot);

  const hov = el => { el.addEventListener('click', () => { focus(i); speak(i); }); el.addEventListener('pointerenter', () => hoverTo(i)); el.addEventListener('pointerleave', () => hoverTo(-1)); return el; };
  const lbl = document.createElement('button'); lbl.type = 'button'; lbl.className = 'lbl'; lbl.tabIndex = -1; lbl.setAttribute('aria-hidden', 'true');
  lbl.textContent = p.name; labels.append(hov(lbl)); p.lbl = lbl;
  const btn = document.createElement('button'); btn.type = 'button'; btn.innerHTML = `<b>${String(i + 1).padStart(2, '0')}</b> `; btn.append(p.name);
  index.append(hov(btn)); p.btn = btn;
  return p;
});
for (const m of shaded) if (m.uniforms.uSun) m.uniforms.uSun.value = SUNPOS;

// ---------- the big bang's pieces (removed once it's over) ----------
const seed = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex(), color: new THREE.Color(5, 4.4, 6), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
seed.scale.setScalar(.9); scene.add(seed);
const shock = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), S.shockMaterial()); shock.scale.setScalar(70); shock.visible = false; scene.add(shock);
const debris = (() => {   // matter flung out, most of it into the plane where the worlds will form
  const n = LOW ? 1600 : 3200, dir = new Float32Array(n * 3), sp = new Float32Array(n), col = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) {
    const v = new THREE.Vector3().randomDirection(); if (Math.random() < .75) v.y *= .08; v.normalize();
    dir.set([v.x, v.y, v.z], k * 3); sp[k] = .25 + Math.pow(Math.random(), .6) * .9;
    const c = new THREE.Color().setHSL(lerp(.07, .78, Math.random() ** 1.5), .7, .7); col.set([c.r, c.g, c.b], k * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('dir', new THREE.BufferAttribute(dir, 3));
  g.setAttribute('sp', new THREE.BufferAttribute(sp, 1)); g.setAttribute('col', new THREE.BufferAttribute(col, 3));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uPx: { value: renderer.getPixelRatio() } },
    vertexShader: `attribute vec3 dir; attribute float sp; attribute vec3 col; uniform float uT, uPx; varying vec3 vC; varying float vA;
      void main(){ float r = 46. * sp * (1. - exp(-uT*1.7)); vec3 p = dir * r;
        float a = atan(p.z, p.x) + uT * .5 / (1. + r*.08); float rr = length(p.xz); p.xz = vec2(cos(a), sin(a)) * rr;   // a slow swirl
        vC = mix(vec3(2.4,2.,1.7), col, smoothstep(0.,1.2,uT)); vA = smoothstep(0.,.04,uT) * exp(-uT*.55);
        vec4 mv = modelViewMatrix * vec4(p,1.); gl_PointSize = uPx * (1.4 + 3.*exp(-uT*2.)) * clamp(30./-mv.z, .6, 3.); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){ float r = length(gl_PointCoord-.5); gl_FragColor = vec4(vC * exp(-r*r*18.) * vA, 1.); }`,
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.visible = false; scene.add(pts); return pts;
})();

// The world marked data-intro="hand" (willbot's head) isn't born in place: a giant hand brings it down out of the dark,
// sets it in its orbit, lets go and goes back up. Times are seconds into the bang.
const placed = planets.find(p => p.li.dataset.intro === 'hand');
const GOD = { t0: 2.3, down: 5.1, open: 5.7, gone: 7.2, high: 34 };
let god = null;
const UP = new THREE.Vector3(0, 1, 0), gF = new THREE.Vector3(), gX = new THREE.Vector3(), gZ = new THREE.Vector3(0, -1, 0), gM = new THREE.Matrix4();
function godFrame() {
  const p = placed, lift = GOD.high * (1 - easeOut(span(T, GOD.t0, GOD.down))), rise = GOD.high * Math.pow(span(T, GOD.open, GOD.gone), 2.2);
  p.body.position.y += lift; p.body.getWorldPosition(p.pos);
  // palm down over the head, fingers reaching away from the camera and curled down round the back of it
  gF.subVectors(p.pos, camera.position).setY(0).normalize(); gX.crossVectors(gF, gZ);
  gM.makeBasis(gX, gF, gZ); god.hand.quaternion.setFromRotationMatrix(gM);
  const S = 3.1 * p.size / 1.4;
  god.hand.scale.setScalar(S);
  god.hand.position.copy(p.pos).addScaledVector(UP, p.size * .8 + .2 * S + rise).addScaledVector(gF, -.12 * S);
  god.curl(.95 - .75 * easeOut(span(T, GOD.down, GOD.open)));   // holding, then opening to let go
  god.hand.visible = god.beam.visible = T > GOD.t0 && T < GOD.gone;
  god.beam.position.copy(god.hand.position);
  god.beam.material.uniforms.uA.value = span(T, GOD.t0, GOD.t0 + .8) * (1 - span(T, GOD.open, GOD.gone));
  god.halo.material.opacity = 1 - span(T, GOD.open + .3, GOD.gone);
}

// ---------- GitHub numbers ----------
let stats = null;
const MONTH = d => new Date(d).toLocaleDateString('en-CA', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const DAY = d => new Date(d).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const LANG = { Python: '#8fb0d6', Go: '#7fc3c0', Kotlin: '#b49ad6', JavaScript: '#e2c27a', Shell: '#9fbf8f', HTML: '#d69a86', CSS: '#8a8fd0', Java: '#c9a27a', 'C++': '#c48aa8', Dockerfile: '#6f8fae', Makefile: '#9a9a8a' };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const repoStats = id => stats?.repos?.[id];
function langBar(langs) {
  const tot = Object.values(langs).reduce((a, b) => a + b, 0); if (!tot) return '';
  const main = Object.entries(langs).sort((a, b) => b[1] - a[1]).filter(([, v]) => v / tot >= .02).slice(0, 4);
  const other = tot - main.reduce((a, [, v]) => a + v, 0);
  const seg = [...main.map(([k, v]) => [k, v, LANG[k] || '#8a8798']), ...(other > 0 ? [['Other', other, '#4a4a55']] : [])];
  return `<div class="langs"><div class="bar">${seg.map(([k, v, c]) => `<i style="flex:${v};background:${c}"></i>`).join('')}</div>
    <p>${seg.map(([k, v, c]) => `<span><i style="background:${c}"></i>${esc(k)} ${Math.max(1, Math.round(v / tot * 100))}%</span>`).join('')}</p></div>`;
}
function statBlock(id, link) {
  const s = repoStats(id); if (!s) return '';
  const cells = [['Commits', s.commits], ['Started', MONTH(s.created)], ['Last push', DAY(s.pushed)]];
  if (s.stars > 0) cells.push(['Stars', s.stars]);
  const repo = s.private ? '<p class="repo">Private repo</p>'
    : link ? `<p class="repo"><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(id.split('/')[1])} on GitHub ↗</a></p>` : '';
  return `<dl class="stats">${cells.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>${langBar(s.languages || {})}${repo}`;
}

// ---------- the panel ----------
const panel = $('#panel'), body = $('#panel-body');
function fillPanel(i) {
  const li = items[i], d = li.dataset;
  const parts = [`<p class="eyebrow">${String(i + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}${d.tag ? ' · ' + esc(d.tag) : ''}</p>`,
    `<h2>${esc(planets[i].name)}${d.status ? ` <span class="pill">${esc(d.status)}</span>` : ''}</h2>`];
  for (const el of li.children) {
    if (el.tagName === 'P') parts.push(`<p>${el.innerHTML}</p>`);
    if (el.tagName === 'UL') {   // the Arcade's games, each with a Play button
      parts.push('<ul class="games">' + [...el.children].map(g => {
        const play = g.querySelector('[data-play]'), src = g.querySelector('a:not([data-play])'), s = repoStats(g.dataset.repo);
        const meta = s ? [Object.entries(s.languages || {}).sort((a, b) => b[1] - a[1])[0]?.[0], `${s.commits} commit${s.commits === 1 ? '' : 's'}`, MONTH(s.created)].filter(Boolean).join(' · ') : '';
        return `<li><button type="button" class="play" data-href="${esc(play.getAttribute('href'))}" data-title="${esc(play.textContent)}" aria-label="Play ${esc(play.textContent)}">Play</button>
          <div><b>${esc(play.textContent)}</b> <span>${esc(g.dataset.about || '')}</span>
          <small>${esc(meta)}${src ? `${meta ? ' · ' : ''}<a href="${esc(src.href)}" target="_blank" rel="noopener">Source ↗</a>` : ''}</small></div></li>`;
      }).join('') + '</ul>');
    }
  }
  const links = [...li.querySelectorAll(':scope > a')];
  const gh = links.some(a => a.hostname === 'github.com');
  if (d.repo) parts.push(statBlock(d.repo, gh));
  const rest = links.filter(a => a.hostname !== 'github.com');
  if (rest.length) parts.push(`<p class="links">${rest.map(a => `<a href="${esc(a.getAttribute('href'))}">${esc(a.textContent)} →</a>`).join('')}</p>`);
  if ((d.repo || li.querySelector('[data-repo]')) && stats?.generated) parts.push(`<p class="asof">GitHub numbers as of ${DAY(stats.generated)}</p>`);
  body.innerHTML = parts.join('');
  body.querySelectorAll('.play').forEach(b => b.addEventListener('click', () => play(b.dataset.href, b.dataset.title)));
}

// ---------- state ----------
let phase = 'gate', T = 0, sel = -1, hover = -1, view = 'overview', timeScale = 1, sysTime = 0;
const cam = { tgt: new THREE.Vector3(), yaw: -.9, pitch: .12, dist: 9, off: 0, offY: 0 };
const want = { tgt: new THREE.Vector3(), yaw: .35, pitch: .42, dist: 60, off: 0, offY: 0 };
let userYaw = .35, userPitch = .42, zoom = 1;
const mouse = new THREE.Vector2(9, 9);

fetch('data/github-stats.json').then(r => r.ok ? r.json() : null).then(j => { stats = j; if (sel >= 0) fillPanel(sel); }).catch(() => {});

function overviewDist() {
  const a = innerWidth / innerHeight, half = Math.tan(THREE.MathUtils.degToRad(20));
  return a >= 1 ? 39 / (half * Math.min(a, 1.9)) : 26 / (half * Math.max(a, .5));   // tall screens: the outer worlds may run off the sides
}
function seen() { try { return localStorage.getItem('bp-projects-bang') === '1' && !new URLSearchParams(location.search).has('intro'); } catch { return false; } }
function remember() { try { localStorage.setItem('bp-projects-bang', '1'); } catch {} }

function hoverTo(i) {
  hover = i; canvas.style.cursor = i >= 0 ? 'pointer' : '';
  planets.forEach((p, k) => { p.lbl.classList.toggle('hot', k === i); p.btn.classList.toggle('hot', k === i); });
}
function focus(i) {
  if (phase !== 'live') return;
  if (view === 'arcade') leaveArcade(true);
  i = (i + planets.length) % planets.length;
  sel = i; view = 'focus'; fillPanel(i); panel.hidden = false; panel.scrollTop = 0;
  document.body.classList.add('focused');
  planets.forEach((p, k) => { p.lbl.classList.toggle('sel', k === i); p.btn.classList.toggle('sel', k === i); p.btn.setAttribute('aria-current', k === i ? 'true' : 'false'); });
  // look at it from its sunny side, a little way round from the line to the sun
  const pos = planets[i].pos;
  userYaw = turn(cam.yaw, Math.atan2(-pos.x, -pos.z) + .55); userPitch = .22; zoom = 1;
  planets[i].btn.scrollIntoView({ block: 'nearest', inline: 'center', behavior: calm ? 'auto' : 'smooth' });
}
function speak(i) {   // a world with a data-voice says its line when you click it (willbot)
  const a = planets[i]?.voice; if (!a || phase !== 'live') return;
  a.currentTime = 0; a.play().catch(() => {});
}
function overview() {
  if (view === 'arcade') leaveArcade(true);
  sel = -1; view = 'overview'; panel.hidden = true; document.body.classList.remove('focused'); userPitch = .42; zoom = 1;
  planets.forEach(p => { p.lbl.classList.remove('sel'); p.btn.classList.remove('sel'); p.btn.setAttribute('aria-current', 'false'); });
}
$('#back').addEventListener('click', overview);
$('#prev').addEventListener('click', () => focus(sel - 1));
$('#next').addEventListener('click', () => focus(sel + 1));

// ---------- the arcade: fly into the cabinet's screen and play the real game there ----------
const cab = $('#cab'), frame = $('#cab-frame'), cabTitle = $('#cab-title');
const arcadeWorld = planets.find(q => q.screen);
let arcadeAt = 0, arcadeHref = '';
function play(href, title) {
  if (!arcadeWorld) { location.href = href; return; }
  if (sel !== arcadeWorld.i) focus(arcadeWorld.i);
  view = 'arcade'; arcadeAt = performance.now(); arcadeHref = href; cabTitle.textContent = title;
  panel.hidden = true; document.body.classList.add('playing');
}
function leaveArcade(quiet) {
  cab.hidden = true; cab.classList.remove('on'); frame.src = 'about:blank';
  document.body.classList.remove('playing');
  if (!quiet) { view = 'focus'; panel.hidden = false; $('#back').focus(); }
}
$('#cab-x').addEventListener('click', () => leaveArcade());
frame.addEventListener('load', () => {   // the games are on this site, so Esc inside one can still leave the machine
  try { frame.contentWindow.addEventListener('keydown', e => { if (e.key === 'Escape' && view === 'arcade') leaveArcade(); }); } catch {}
});
const corners = [[-.28, -.28], [.28, -.28], [.28, .28], [-.28, .28]].map(() => new THREE.Vector3());
function pinScreen() {   // put the game's frame exactly over the cabinet's screen
  const s = arcadeWorld.screen; s.updateWorldMatrix(true, false);
  [[-.28, -.28], [.28, -.28], [.28, .28], [-.28, .28]].forEach(([x, y], k) => corners[k].set(x, y, 0).applyMatrix4(s.matrixWorld).project(camera));
  const xs = corners.map(v => (v.x * .5 + .5) * innerWidth), ys = corners.map(v => (-v.y * .5 + .5) * innerHeight);
  const l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys);
  cab.style.cssText = `left:${l}px;top:${t}px;width:${r - l}px;height:${b - t}px`;
}

// ---------- input ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(x, y) {
  ndc.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(planets.map(p => p.hit), false)[0];
  return hit ? planets.findIndex(p => p.hit === hit.object) : -1;
}
let drag = null;
canvas.addEventListener('pointerdown', e => { if (phase !== 'live' || view === 'arcade') return; drag = { x: e.clientX, y: e.clientY, yaw: userYaw, pitch: userPitch, moved: 0 }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => {
  mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    userYaw = drag.yaw - dx * .005; userPitch = clamp(drag.pitch + dy * .004, -.15, 1.25);
  } else if (phase === 'live' && view !== 'arcade' && e.pointerType === 'mouse') hoverTo(pick(e.clientX, e.clientY));
});
canvas.addEventListener('pointerup', e => {
  if (!drag) return; const moved = drag.moved; drag = null;
  if (moved < 6) { const i = pick(e.clientX, e.clientY); if (i >= 0) { focus(i); speak(i); } else if (view === 'focus') overview(); }
});
canvas.addEventListener('pointercancel', () => { drag = null; });
canvas.addEventListener('wheel', e => { if (phase === 'live' && view !== 'arcade') { e.preventDefault(); zoom = clamp(zoom * Math.exp(e.deltaY * .001), .45, 1.6); } }, { passive: false });
addEventListener('keydown', e => {
  if (phase === 'gate' && (e.key === 'Enter' || e.key === ' ') && document.activeElement === document.body) { e.preventDefault(); bang(); return; }
  if (phase !== 'live') return;
  if (e.key === 'Escape') { if (view === 'arcade') leaveArcade(); else if (view === 'focus') overview(); }
  if (view === 'focus' && e.key === 'ArrowRight' && !e.target.closest?.('input,textarea')) focus(sel + 1);
  if (view === 'focus' && e.key === 'ArrowLeft' && !e.target.closest?.('input,textarea')) focus(sel - 1);
});

// ---------- the gate, the bang, and the way back in ----------
const gate = $('#gate'), flash = $('#flash');
$('#bang').addEventListener('click', () => bang());
$('#skip').addEventListener('click', () => { remember(); enterLive(true); });
$('#replay').addEventListener('click', () => { try { localStorage.removeItem('bp-projects-bang'); } catch {} location.search = '?intro'; });

function bang() {
  if (phase !== 'gate') return;
  phase = 'bang'; T = 0; remember(); gate.classList.add('gone');
}
function enterLive(fromSkip) {
  phase = 'live'; gate.classList.add('gone'); document.body.classList.add('live');
  for (const o of [seed, shock, debris]) { scene.remove(o); o.material.dispose(); if (!o.isSprite) o.geometry.dispose(); }   // sprites share one geometry: leave it
  if (god) { scene.remove(god.hand, god.beam); god.dispose(); god = null; }
  scene.backgroundIntensity = 1; starU.uReveal.value = 1.5;
  sun.material.uniforms.uHeat.value = corona.material.uniforms.uHeat.value = 1; sunGroup.scale.setScalar(1);
  for (const p of planets) { p.body.scale.setScalar(1); p.orbit.material.uniforms.uDraw.value = 1; p.mats.forEach(m => m.uniforms.uFade.value = 1); p.pivot.visible = true; }
  userYaw = .35; userPitch = .42;
  if (fromSkip) { Object.assign(cam, { yaw: .2, pitch: .5, dist: overviewDist() * 1.25 }); document.body.classList.add('fade-in'); }
}

// first paint: the gate (a point of light), or straight into the system
if (seen() || calm) {
  remember();
  Object.assign(cam, { yaw: .15, pitch: .52, dist: overviewDist() * 1.3 });
  enterLive(false); document.body.classList.add('fade-in');
} else {
  for (const p of planets) { p.body.scale.setScalar(.001); p.orbit.material.uniforms.uDraw.value = 0; p.pivot.visible = false; }
  sun.material.uniforms.uHeat.value = corona.material.uniforms.uHeat.value = 0; sunGroup.scale.setScalar(.05);
  if (placed) {   // the hand of god, built now and compiled up front so it doesn't stall the bang when it first appears
    god = buildGodHand(); scene.add(god.hand, god.beam); god.hand.position.y = god.beam.position.y = 900;
    renderer.compile(scene, camera); god.hand.visible = god.beam.visible = false;
  }
  gate.hidden = false;
}

function bangFrame(dt) {
  T += dt;
  const boom = .55;
  // the point gathers itself, then goes
  seed.visible = T < boom;
  seed.scale.setScalar(.9 * (1 - .75 * Math.pow(span(T, 0, boom), 3)));
  seed.material.color.setRGB(5, 4.4, 6).multiplyScalar(1 + 3 * span(T, 0, boom));
  if (T >= boom && !flash.classList.contains('go')) { flash.classList.add('go'); debris.visible = true; }
  const tb = Math.max(0, T - boom);
  shock.material.uniforms.uT.value = clamp(tb / 2.6); shock.quaternion.copy(camera.quaternion); shock.visible = T >= boom && tb < 2.6;
  debris.material.uniforms.uT.value = tb;
  scene.backgroundIntensity = easeIO(span(T, .8, 3.6));
  starU.uReveal.value = 1.5 * span(T, .7, 3.8);
  const heat = easeOut(span(T, 1, 2.8));
  sun.material.uniforms.uHeat.value = corona.material.uniforms.uHeat.value = heat * (1 + 1.6 * Math.exp(-span(T, 1, 4) * 4));   // flares as it lights, then settles
  sunGroup.scale.setScalar(.05 + .95 * easeOut(span(T, 1, 2.6)));
  for (const p of planets) {
    const s = 2.1 + p.i * .17;
    p.pivot.visible = T > s;
    p.orbit.material.uniforms.uDraw.value = easeIO(span(T, s, s + 1.4));
    p.body.scale.setScalar(Math.max(.001, easeOut(span(T, s + .2, s + 1.2))));
    p.mats.forEach(m => m.uniforms.uFade.value = span(T, s + .1, s + 1.1));
    if (p === placed && god) { p.pivot.visible = T > GOD.t0; p.body.scale.setScalar(1); p.mats.forEach(m => m.uniforms.uFade.value = 1); }   // it arrives whole, in the hand
  }
  // one continuous camera move: from right up against the point, out to the whole system
  const u = easeIO(span(T, .35, 7.2));
  Object.assign(cam, { yaw: lerp(-.9, .35, u), pitch: lerp(.12, .42, u), dist: lerp(9, overviewDist(), u) * (1 - .06 * Math.sin(span(T, 0, boom) * Math.PI)) });
  cam.tgt.set(0, 0, 0);
  if (T > 7.4) enterLive(false);
}

// ---------- every frame ----------
// Time comes from the frame's own timestamp, not from reading the clock inside the frame: Firefox runs this callback at a
// less even point in each frame (and rounds its clock more), and that unevenness can show up as judder in everything that moves.
let lastT = 0, now = 0;
// Quality steps, best first: [pixel ratio, bloom]. If frames keep coming slowly, step down one, quickly (about half a
// second of frames), in the intro too. It never steps back up, so it can't flip back and forth.
const STEPS = (LOW ? [[MAX_PR, 0], [1, 0], [.85, 0], [.7, 0]] : [[MAX_PR, 1], [1.5, 1], [1.25, 1], [1, 1], [1, 0], [.85, 0]])
  .filter(([r], i, all) => r <= MAX_PR && (i === 0 || r !== all[i - 1][0] || all[i][1] !== all[i - 1][1]));
let level = 0, pr = STEPS[0][0], bloomOn = !!STEPS[0][1], win = [], settle = 30;
function adapt(raw) {
  if (!raw || raw > .25 || level === STEPS.length - 1) return;   // a big gap is the tab coming back, not a slow frame
  if (settle > 0) { settle--; return; }                            // frames right after a change (or the first ones) say little
  win.push(raw); if (win.length < 30) return;
  const avg = win.reduce((a, b) => a + b) / win.length, spread = Math.max(...win) - Math.min(...win);
  // A steady 30 frames a second is the browser holding it there (a phone in low-power mode): fewer pixels wouldn't help.
  const held30 = avg > .029 && avg < .037 && spread < .008;
  win.length = 0;
  if (avg > 1 / 45 && !held30) {
    level++; [pr] = STEPS[level]; bloomOn = !!STEPS[level][1];
    renderer.setPixelRatio(pr); starU.uPx.value = debris.material.uniforms.uPx.value = pr; resize(); settle = 20;
  }
}
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); VIEW_H.value = h * renderer.getPixelRatio();
  if (bloomOn) { composer.setPixelRatio(pr); composer.setSize(w, h); }   // without bloom its buffers aren't used: leave them small
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

const camDir = new THREE.Vector3(), qWas = new THREE.Quaternion(), qGoal = new THREE.Quaternion();
function tick(t) {
  const raw = lastT ? (t - lastT) / 1000 : 0; lastT = t; now = t / 1000;
  const dt = Math.min(raw, .05);
  adapt(raw);
  if (phase === 'bang') bangFrame(dt);
  if (phase === 'gate') {   // the point breathes, and leans toward the pointer
    const near = Math.exp(-mouse.length() * 3);
    seed.scale.setScalar(.9 * (1 + .06 * Math.sin(now * 2) + .35 * near)); cam.yaw = -.9 + clamp(mouse.x, -1, 1) * .04; cam.pitch = .12 + clamp(mouse.y, -1, 1) * .03;
  }

  // time in the system: slows when you look at one world, stops while you play
  const goal = view === 'overview' ? 1 : view === 'focus' ? .22 : 0;
  timeScale = lerp(timeScale, goal * (calm ? .35 : 1), 1 - Math.exp(-dt * 2));
  sysTime += dt * timeScale;

  for (const p of planets) {
    const a = p.a + sysTime * p.w;
    p.body.position.set(Math.cos(a) * p.R, 0, Math.sin(a) * p.R);
    const ou = p.orbit.material.uniforms;
    ou.uHead.value = ((a / (Math.PI * 2)) % 1 + 1) % 1;
    ou.uHi.value = lerp(ou.uHi.value, hover === p.i || sel === p.i ? 1 : 0, 1 - Math.exp(-dt * 6));
    p.body.getWorldPosition(p.pos);
    if (p.globe) p.globe.rotation.y += dt * p.spin * Math.max(timeScale, .3);
    if (p.pair) {
      p.pair.rotation.y += dt * .5 * Math.max(timeScale, .3);
      const k = (now * .35) % 1, out = k < .5, u = easeIO((k % .5) * 2);
      p.packet.position.lerpVectors(p.ends[out ? 0 : 1].position, p.ends[out ? 1 : 0].position, u); p.packet.position.y = Math.sin(u * Math.PI) * p.size * .35;
      if (out) p.packet.material.color.setRGB(3, 2.4, 1.6); else p.packet.material.color.setRGB(1.6, 2.4, 3.2);   // the brief goes out warm, the diff comes back cool
    }
    if (p.tablet) p.tablet.tick(now);
    if (p.ascii) p.ascii.tick(now);
    if (p.ring) p.ring.material.uniforms.uCenter.value.copy(p.pos);
    if (p.face && !(p.cab && view === 'arcade')) {   // models turn to face you (the head fully, the machines about their upright)
      if (p.full) {
        qWas.copy(p.face.quaternion); p.face.lookAt(camera.position); qGoal.copy(p.face.quaternion);
        p.face.quaternion.copy(qWas).slerp(qGoal, 1 - Math.exp(-dt * 2.5));
      } else {
        const r = p.face.rotation.y;
        p.face.rotation.y = lerp(r, turn(r, Math.atan2(camera.position.x - p.pos.x, camera.position.z - p.pos.z) + p.faceOff), 1 - Math.exp(-dt * 2.2));
      }
    }
    if (p.cab && p.pivot.visible) p.cab.userData.tick(dt);
    p.hover = lerp(p.hover, hover === p.i ? 1 : 0, 1 - Math.exp(-dt * 8));
    for (const m of p.mats) if (m.uniforms.uHover) m.uniforms.uHover.value = p.hover;
  }
  if (god && phase === 'bang') godFrame();
  for (const m of shaded) if (m.uniforms.uTime) m.uniforms.uTime.value = now;
  sun.material.uniforms.uTime.value = corona.material.uniforms.uTime.value = now;
  starU.uTime.value = now;

  // the camera: target, angles and distance all follow their goals at one rate, so it moves along one smooth path
  if (phase === 'live') {
    const narrow = innerWidth < 760;
    if (view === 'overview') {
      want.tgt.set(0, 0, 0); want.dist = overviewDist() * zoom; want.off = 0; want.offY = 0;
      if (!drag && !calm) userYaw += dt * .012;
    } else if (view === 'focus') {
      const p = planets[sel]; want.tgt.copy(p.pos);
      want.dist = Math.max(p.size * 5.2, 4.2) * zoom * (narrow ? 1.25 : 1); want.off = narrow ? 0 : .17; want.offY = narrow ? .2 : 0;
    } else {   // arcade: square on to the screen, close enough that it fills most of the window
      const s = arcadeWorld.screen; s.updateWorldMatrix(true, false);
      s.getWorldPosition(want.tgt); camDir.set(0, 0, 1).transformDirection(s.matrixWorld);
      const side = .56 * s.matrixWorld.getMaxScaleOnAxis(), fill = narrow ? .9 : .76, half = Math.tan(THREE.MathUtils.degToRad(20));
      want.dist = side / 2 / (half * Math.min(1, camera.aspect)) / fill;
      userYaw = turn(cam.yaw, Math.atan2(camDir.x, camDir.z)); userPitch = Math.asin(clamp(camDir.y, -1, 1)); want.off = 0; want.offY = narrow ? .05 : .04;
    }
    want.yaw = userYaw; want.pitch = userPitch;
    const k = 1 - Math.exp(-dt * (view === 'arcade' ? 2.4 : 2.1) * (calm ? 3 : 1));
    cam.tgt.lerp(want.tgt, k); cam.yaw = lerp(cam.yaw, want.yaw, k); cam.pitch = lerp(cam.pitch, want.pitch, k);
    cam.dist = lerp(cam.dist, want.dist, k); cam.off = lerp(cam.off, want.off, k); cam.offY = lerp(cam.offY, want.offY, k);
  }
  camera.position.set(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch)).multiplyScalar(cam.dist).add(cam.tgt);
  camera.lookAt(cam.tgt);
  const w = innerWidth, h = innerHeight;
  if (Math.abs(cam.off) > 1e-4 || Math.abs(cam.offY) > 1e-4) camera.setViewOffset(w, h, w * cam.off, h * cam.offY, w, h); else camera.clearViewOffset();
  corona.quaternion.copy(camera.quaternion);

  // labels sit just above each world
  if (phase === 'live') for (const p of planets) {
    tmp2.copy(p.pos); tmp2.y += p.size * 1.35;
    const v = tmp2.project(camera), on = v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2 && view !== 'arcade';
    if (on !== p.lblOn) { p.lblOn = on; p.lbl.style.visibility = on ? '' : 'hidden'; }
    if (!on) continue;   // only touch the page's styles when something changed: each write makes the browser restyle
    const tr = `translate(${Math.round((v.x * .5 + .5) * w)}px,${Math.round((-v.y * .5 + .5) * h)}px) translate(-50%,-100%)`;
    if (tr !== p.lblT) { p.lblT = tr; p.lbl.style.transform = tr; }
  }

  // the game's frame rides on the cabinet screen once the camera is nearly there
  if (view === 'arcade') {
    pinScreen();
    if (cab.hidden && performance.now() - arcadeAt > (calm ? 300 : 1500)) {
      cab.hidden = false; frame.src = arcadeHref; requestAnimationFrame(() => cab.classList.add('on')); setTimeout(() => frame.focus(), 700);
    }
  }

  if (bloomOn) composer.render(dt); else renderer.render(scene, camera);   // the canvas gets the same tone mapping either way
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
window.skyUp = true;
