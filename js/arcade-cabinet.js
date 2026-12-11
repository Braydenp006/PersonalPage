// The Arcade planet: an upright cabinet with Meteor Shower running in attract mode on its screen.
// The attract mode is a small JavaScript copy of my Pygame game (arcade/meteor-shower), drawn with the game's own sprites
// (arcade/meteor-shower/attract/, packed from its images folder) and played by a simple bot. Pressing Play on the page
// loads the real game (pygbag) into the same screen.
//
// buildCabinet(height) returns a THREE.Group, front facing +z, standing on y = 0, plus:
//   group.userData.screen  the screen mesh (its corners are where the real game's frame is pinned)
//   group.userData.tick(dt) advances the attract mode; call it every frame
import * as THREE from 'three';

// ---------- the attract mode: Meteor Shower, played by a bot, on a 400 x 400 canvas ----------
// Same layout as the game at half size: the 400 x 300 board on top, the grey score board under it.
const W = 400, BOARD = 300;
const SPR = { ship1: [0, 0, 40, 25], pelletG: [40, 0, 13, 30], BigMeteor: [53, 0, 30, 30], star: [83, 0, 28, 28], pelletE: [111, 0, 28, 28],
  exp1: [139, 0, 40, 40], exp2: [179, 0, 40, 40], exp3: [219, 0, 40, 40], exp4: [259, 0, 40, 40], exp5: [299, 0, 40, 40], HEALTH: [339, 0, 25, 25] };
const rand = (a, b) => a + Math.random() * (b - a);

function attract() {
  const c = document.createElement('canvas'); c.width = c.height = W;
  const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  const sheet = new Image(), space = new Image();
  sheet.src = 'arcade/meteor-shower/attract/sprites.png'; space.src = 'arcade/meteor-shower/attract/space.jpg';
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.LinearFilter;

  let ship, meteors, shots, booms, score, hi = 0, lives, over, cool, bgX = 0, t = 0;
  const meteor = () => {   // the game's own mix: 4 in 14 are big (3 hits), 1 in 14 is a fast star, the rest are small
    const k = Math.floor(Math.random() * 14), big = k >= 2 && k <= 5, star = k === 1, s = SPR[big ? 'BigMeteor' : star ? 'star' : 'pelletG'];
    return { x: rand(10, W - 40), y: rand(-260, -30), w: s[2], h: s[3], v: (star ? rand(6, 12) : rand(2, 8)) * 30, hp: big ? 3 : 1, big, star, s };
  };
  const reset = () => {
    ship = { x: W / 2 - 20, y: 255 }; meteors = Array.from({ length: 9 }, meteor); shots = []; booms = [];
    score = 0; lives = 3; over = 0; cool = 0;
  };
  reset();

  const hit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  function step(dt) {
    t += dt; bgX = (bgX + dt * 6) % 100;
    if (over) { over -= dt; if (over <= 0) reset(); return; }
    // the bot: line up under the lowest meteor it can reach, slide away from anything about to land on it, fire when lined up
    const box = { x: ship.x, y: ship.y, w: 40, h: 25 };
    let goal = ship.x, low = -1;
    for (const m of meteors) if (m.y > low && m.y < ship.y - 40 && m.y > 0) { low = m.y; goal = m.x + m.w / 2 - 20; }
    for (const m of meteors) if (m.y > ship.y - 110 && m.y < ship.y && Math.abs(m.x + m.w / 2 - (ship.x + 20)) < 34) goal = ship.x + (m.x + m.w / 2 < ship.x + 20 ? 90 : -90);
    goal += Math.sin(t * 1.7) * 6;   // a little wobble, so it reads as a person playing
    ship.x += Math.max(-150 * dt, Math.min(150 * dt, goal - ship.x)); ship.x = Math.max(0, Math.min(W - 40, ship.x));
    cool -= dt;
    if (cool <= 0 && meteors.some(m => m.y > 0 && Math.abs(m.x + m.w / 2 - (ship.x + 20)) < 14)) { shots.push({ x: ship.x + 6, y: ship.y - 20, w: 28, h: 28 }); cool = .28; }
    for (const s of shots) s.y -= 360 * dt;
    shots = shots.filter(s => s.y > -30);
    for (const m of meteors) {
      m.y += m.v * dt;
      if (m.y > BOARD) Object.assign(m, meteor());
      for (const s of shots) if (s.y > -20 && hit(s, m)) {
        s.y = -99;
        if (--m.hp <= 0) { score += m.star ? 50 : m.big ? 20 : 10; booms.push({ x: m.x + m.w / 2 - 20, y: m.y + m.h / 2 - 20, f: 0 }); Object.assign(m, meteor()); }
      }
      if (hit(box, m)) {
        booms.push({ x: ship.x, y: ship.y - 8, f: 0 }); Object.assign(m, meteor());
        if (--lives <= 0) { over = 2.6; hi = Math.max(hi, score); }
      }
    }
    for (const b of booms) b.f += dt * 15;   // the game shows each of its 5 frames for 4 ticks
    booms = booms.filter(b => b.f < 5);
  }

  const spr = (n, x, y, w, h) => { const s = SPR[n]; g.drawImage(sheet, s[0], s[1], s[2], s[3], Math.round(x), Math.round(y), w ?? s[2], h ?? s[3]); };
  function draw() {
    g.fillStyle = '#000'; g.fillRect(0, 0, W, W);
    if (space.complete && space.naturalWidth) g.drawImage(space, -bgX, 0, 500, BOARD);
    if (sheet.complete && sheet.naturalWidth) {
      for (const m of meteors) spr(m.big ? 'BigMeteor' : m.star ? 'star' : 'pelletG', m.x, m.y);
      for (const s of shots) spr('pelletE', s.x, s.y);
      if (!over) spr('ship1', ship.x, ship.y);
      for (const b of booms) spr('exp' + (1 + Math.min(4, Math.floor(b.f))), b.x, b.y);
    }
    // score board, as the game lays it out
    g.fillStyle = '#464646'; g.fillRect(0, BOARD, W, W - BOARD);
    g.fillStyle = '#b400c8'; g.textAlign = 'center'; g.font = 'bold 16px Arial, Helvetica, sans-serif';
    g.fillText('HIGHSCORE: ' + hi, W / 2, BOARD + 22); g.fillText('SCORE', 58, BOARD + 44);
    g.font = 'bold 24px Arial, Helvetica, sans-serif'; g.fillText(String(score), 58, BOARD + 76);
    g.font = 'bold 16px Arial, Helvetica, sans-serif'; g.fillText('LIVES', 340, BOARD + 44);
    if (sheet.complete) for (let i = 0; i < lives; i++) spr('HEALTH', 295 + i * 30, BOARD + 52);
    if (over) {
      g.fillStyle = '#ff9600'; g.font = 'bold 28px Arial, Helvetica, sans-serif'; g.fillText('GAME OVER', W / 2, 150);
    } else if (Math.floor(t * 1.25) % 2 === 0) {
      g.fillStyle = 'rgba(255,255,255,.9)'; g.font = 'bold 14px Arial, Helvetica, sans-serif'; g.fillText('PRESS PLAY', W / 2, 150);
    }
    tex.needsUpdate = true;
  }
  let acc = 0;
  return { tex, tick(dt) { step(Math.min(dt, .05)); acc += dt; if (acc > 1 / 30) { acc = 0; draw(); } } };
}

// ---------- the cabinet ----------
// Side profile (z forward, y up), about 2.14 tall: back, toe, the control panel jutting out, the screen face leaning back,
// and the marquee hood. Extruded across x for the body.
const PROFILE = [[-.42, 0], [.46, 0], [.46, .92], [.66, 1.0], [.66, 1.07], [.4, 1.16], [.28, 1.84], [.46, 1.88], [.46, 2.14], [-.42, 2.14]];
const WIDTH = .9;

function sideArt() {   // a quiet sunset band across the side panels, in the site's dark pastels
  const c = document.createElement('canvas'); c.width = 256; c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#17171d'; g.fillRect(0, 0, 256, 512);
  const bands = ['#b08a86', '#b59a63', '#8c9e8f', '#7e8fa6'];
  bands.forEach((col, i) => { g.fillStyle = col; g.globalAlpha = .85; g.beginPath(); const y = 250 + i * 34; g.moveTo(0, y + 120); g.lineTo(256, y - 60); g.lineTo(256, y - 40); g.lineTo(0, y + 140); g.fill(); });
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function marqueeTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 128); grd.addColorStop(0, '#2a2233'); grd.addColorStop(1, '#141019'); g.fillStyle = grd; g.fillRect(0, 0, 512, 128);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 54px Satoshi, system-ui, sans-serif';
  g.fillStyle = '#ffd9a0'; g.fillText('METEOR SHOWER', 256, 62);
  g.fillStyle = 'rgba(255,217,160,.5)'; g.fillRect(40, 104, 432, 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function buildCabinet(height) {
  const g = new THREE.Group(), game = attract();
  const shape = new THREE.Shape(PROFILE.map(([z, y]) => new THREE.Vector2(z, y)));
  const body = new THREE.ExtrudeGeometry(shape, { depth: WIDTH - .04, bevelEnabled: true, bevelThickness: .02, bevelSize: .02, bevelSegments: 3, curveSegments: 1 });
  body.rotateY(-Math.PI / 2); body.translate(WIDTH / 2 - .02, 0, 0);   // profile x becomes world z; width runs across x, centred
  const art = sideArt(); art.wrapS = art.wrapT = THREE.ClampToEdgeWrapping;
  // the caps' UVs are the profile's own coordinates: map them onto the art canvas
  art.repeat.set(1 / 1.1, 1 / 2.2); art.offset.set(.42 / 1.1, 0);
  const sides = new THREE.MeshStandardMaterial({ map: art, roughness: .55, metalness: .1 });
  const shell = new THREE.MeshStandardMaterial({ color: 0x1b1b22, roughness: .45, metalness: .2 });
  g.add(new THREE.Mesh(body, [sides, shell]));

  // T-molding: a thin lit edge round each side panel
  const edge = new THREE.LineBasicMaterial({ color: new THREE.Color(1.6, 1.15, .75) });
  for (const x of [-WIDTH / 2 - .001, WIDTH / 2 + .001]) {
    const pts = [...PROFILE, PROFILE[0]].map(([z, y]) => new THREE.Vector3(x, y, z));
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), edge));
  }

  // the screen, set into the leaning face, behind a black bezel
  const [z0, y0] = PROFILE[5], [z1, y1] = PROFILE[6], lean = Math.atan2(z0 - z1, y1 - y0);
  const mid = new THREE.Vector3(0, (y0 + y1) / 2, (z0 + z1) / 2);
  const face = new THREE.Group(); face.position.copy(mid); face.rotation.x = -lean; g.add(face);
  const bezel = new THREE.Mesh(new THREE.PlaneGeometry(.78, .66), new THREE.MeshStandardMaterial({ color: 0x050506, roughness: .3 }));
  bezel.position.z = .004; face.add(bezel);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(.56, .56), new THREE.MeshBasicMaterial({ map: game.tex, toneMapped: false, color: new THREE.Color(1.15, 1.15, 1.15) }));
  screen.position.z = .008; face.add(screen);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(.58, .58), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: .08, roughness: .05, metalness: 0, clearcoat: 1 }));
  glass.position.z = .012; face.add(glass);

  // the marquee: lit from inside
  const [mz] = PROFILE[7];
  const marquee = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH - .06, .22), new THREE.MeshBasicMaterial({ map: marqueeTex(), toneMapped: false, color: new THREE.Color(1.4, 1.4, 1.4) }));
  marquee.position.set(0, 2.01, mz + .003); g.add(marquee);

  // control panel: joystick and two buttons on the sloped top
  const [pz0, py0] = PROFILE[4], [pz1, py1] = PROFILE[5], tilt = Math.atan2(py1 - py0, pz0 - pz1);
  const panel = new THREE.Group(); panel.position.set(0, (py0 + py1) / 2 + .005, (pz0 + pz1) / 2); panel.rotation.x = tilt; g.add(panel);
  const metal = new THREE.MeshStandardMaterial({ color: 0x2c2c33, roughness: .3, metalness: .8 });
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .12, 12), metal); stick.position.set(-.18, .06, 0); panel.add(stick);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(.035, 20, 14), new THREE.MeshStandardMaterial({ color: 0xc4574a, roughness: .35 })); knob.position.set(-.18, .125, 0); panel.add(knob);
  [[.08, 0xe2c27a], [.2, 0x9fb7d6]].forEach(([x, col]) => {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(.032, .032, .025, 20), new THREE.MeshStandardMaterial({ color: col, roughness: .4, emissive: col, emissiveIntensity: .25 }));
    b.position.set(x, .012, 0); panel.add(b);
  });

  // coin door: two warm slots on the lower front
  const door = new THREE.Mesh(new THREE.PlaneGeometry(.34, .26), new THREE.MeshStandardMaterial({ color: 0x24242b, roughness: .5, metalness: .4 }));
  door.position.set(0, .5, PROFILE[1][0] + .021); g.add(door);
  [-.07, .07].forEach(x => {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(.04, .07), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.1, .35), toneMapped: false }));
    s.position.set(x, .54, PROFILE[1][0] + .023); g.add(s);
  });

  // a soft pool of the screen's light on the control panel
  const spill = new THREE.PointLight(0x9fc3ff, .6, 1.2, 2); spill.position.set(0, 1.35, .6); g.add(spill);

  g.scale.setScalar(height / 2.14);
  g.userData.screen = screen;
  g.userData.tick = dt => game.tick(dt);
  return g;
}
