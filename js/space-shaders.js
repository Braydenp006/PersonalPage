// Materials for the Projects page's solar system (js/projects.js). Everything is procedural: no textures to download.
// Colours above 1.0 are on purpose: the bloom pass picks up only what is brighter than white.
import * as THREE from 'three';

// 3D simplex noise (Ashima Arts / Stefan Gustavson, MIT) and a few octaves of it.
const NOISE = /* glsl */`
vec4 permute(vec4 x){return mod(((x*34.)+1.)*x,289.);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1./6.,1./3.);const vec4 D=vec4(0.,.5,1.,2.);
  vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+2.*C.xxx;vec3 x3=x0-1.+3.*C.xxx;
  i=mod(i,289.);
  vec4 p=permute(permute(permute(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
  float n_=1./7.;vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.*floor(p*ns.z*ns.z);vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.*x_);
  vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.+1.;vec4 s1=floor(b1)*2.+1.;vec4 sh=-step(h,vec4(0.));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.);m=m*m;
  return 42.*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
float fbm(vec3 p){float f=0.,a=.5;for(int i=0;i<FBM_OCTAVES;i++){f+=a*snoise(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return f;}
`;
// quality.lite (set by js/projects.js on phones and other low-power devices, before any material is made) works out 3
// octaves of noise instead of 5 in the materials drawn every frame: under half the work per pixel, and the lost octaves are
// fine detail a phone screen barely shows. The sky is drawn only once, so it always gets all 5.
export const quality = { lite: false };
const noise = (octaves = quality.lite ? 3 : 5) => `#define FBM_OCTAVES ${octaves}\n` + NOISE;

// ---------- the sky: a faint galactic band with dust lanes, on a big sphere seen from inside ----------
export function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uReveal: { value: 0 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: noise(5) + /* glsl */`
      uniform float uReveal; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = dot(d, normalize(vec3(.32, 1., .14)));              // height above the galactic plane
        float band = exp(-h*h*14.);
        float core = exp(-pow(length(d - normalize(vec3(.8,-.25,-.55))), 2.) * 2.2);   // the bright middle of the galaxy, off to one side
        float cloud = fbm(d*3.2)*.5+.5, fine = fbm(d*9. + 4.)*.5+.5;
        float dust = smoothstep(.45, .75, fbm(d*5.5 + vec3(2.,0.,7.))*.5+.5) * exp(-h*h*60.);
        vec3 col = vec3(.11,.10,.16) * band * cloud * (.6 + fine)            // cool haze
                 + vec3(.36,.24,.17) * band * core * cloud * 1.4             // warm core
                 + vec3(.05,.06,.11) * smoothstep(.4,.9,fbm(d*2.1+9.)*.5+.5) * .7;   // a hint of nebula away from the band
        col *= 1. - dust * .85;
        gl_FragColor = vec4(col * uReveal, 1.);
      }`,
  });
}

// ---------- stars: real-looking colours (blue-white to orange), sizes and a slow twinkle ----------
export function stars(count, rMin, rMax) {
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), size = new Float32Array(count), seed = new Float32Array(count);
  const temps = [[.62, .72, 1], [.8, .86, 1], [1, 1, 1], [1, .95, .82], [1, .82, .6], [1, .7, .48]];
  for (let i = 0; i < count; i++) {
    // more stars along the galactic band than away from it
    let v; do { v = new THREE.Vector3().randomDirection(); } while (Math.random() > .35 + .65 * Math.exp(-Math.pow(v.dot(new THREE.Vector3(.32, 1, .14).normalize()), 2) * 10));
    v.multiplyScalar(rMin + Math.random() * (rMax - rMin));
    pos.set([v.x, v.y, v.z], i * 3);
    const t = temps[Math.min(5, Math.floor(Math.pow(Math.random(), 1.4) * 6))], b = .5 + Math.random() * .6;
    col.set([t[0] * b, t[1] * b, t[2] * b], i * 3);
    size[i] = Math.random() < .015 ? 3.2 + Math.random() * 2 : .8 + Math.pow(Math.random(), 3) * 2.2;
    seed[i] = Math.random() * 100;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('size', new THREE.BufferAttribute(size, 1)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uReveal: { value: 0 }, uPx: { value: 1 } },
    vertexShader: /* glsl */`
      attribute float size; attribute float seed; attribute vec3 color; uniform float uTime, uPx, uReveal; varying vec3 vC; varying float vA;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position,1.);
        float tw = .75 + .25*sin(uTime*(.6+fract(seed)*1.7) + seed);
        vC = color; vA = tw * smoothstep(seed*.004, seed*.004+.25, uReveal);   // stars come on one by one as the sky clears
        gl_PointSize = size * uPx * (1. + .25*tw);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vC; varying float vA;
      void main(){ vec2 p = gl_PointCoord - .5; float r = length(p);
        float a = exp(-r*r*28.) + .25*exp(-r*r*6.);
        gl_FragColor = vec4(vC * a * vA, 1.); }`,
  });
  return new THREE.Points(g, m);
}

// ---------- the sun: boiling granulation, darker at the rim, very bright ----------
// GLARE sets how bright the sun and its corona are, and so how much the bloom pass makes it glare. 1 was the first look.
const GLARE = .6;
export function sunMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uHeat: { value: 1 } },
    vertexShader: `varying vec3 vP; varying vec3 vN; varying vec3 vV;
      void main(){ vP = position; vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: noise() + /* glsl */`
      uniform float uTime, uHeat; varying vec3 vP; varying vec3 vN; varying vec3 vV;
      void main(){
        vec3 p = normalize(vP);
        float g = fbm(p*4. + vec3(0., uTime*.05, uTime*.03));
        float cells = 1. - abs(snoise(p*16. + uTime*.12));
        float n = g*.6 + cells*.5;
        float mu = max(dot(normalize(vN), normalize(vV)), 0.);
        float limb = pow(mu, .45);
        vec3 col = mix(vec3(2.2,.85,.28), vec3(3.4,2.4,1.35), smoothstep(-.2,.9,n)) * (.55 + .45*limb);
        gl_FragColor = vec4(col * uHeat * ${GLARE.toFixed(3)}, 1.);
      }`,
  });
}

// the corona: a camera-facing glow with slow rays; size it about 7x the sun
export function coronaMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uHeat: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv*2.-1.;
      vec4 mv = modelViewMatrix * vec4(0.,0.,0.,1.); mv.xy += position.xy * vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
      gl_Position = projectionMatrix * mv; }`,
    fragmentShader: noise() + /* glsl */`
      uniform float uTime, uHeat; varying vec2 vUv;
      void main(){
        float r = length(vUv), a = atan(vUv.y, vUv.x);
        float rays = .55 + .45*snoise(vec3(cos(a)*2.2, sin(a)*2.2, uTime*.06));
      #if FBM_OCTAVES > 3
        rays += .35*snoise(vec3(cos(a)*7., sin(a)*7., uTime*.1));   // fine rays; the lite version skips them (the corona covers a lot of screen)
      #endif
        float glow = exp(-r*7.5)*1.6 + exp(-r*3.2)*.35 * rays + exp(-r*1.4)*.05;
        glow *= smoothstep(1., .55, r);
        gl_FragColor = vec4(vec3(1.,.62,.32) * glow * uHeat * ${(GLARE * .9).toFixed(3)}, 1.);
      }`,
  });
}

// ---------- planets ----------
// kind: 0 rocky, 1 gas giant, 2 ice, 3 ocean world, 4 terminal (Oni), 5 paper (Styli)
export const KIND = { rock: 0, gas: 1, ice: 2, ocean: 3, terminal: 4, paper: 5 };
export function planetMaterial({ color, color2, kind, seed = 0 }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) }, uColor2: { value: new THREE.Color(color2 ?? color).offsetHSL(0, -.1, -.22) },
      uKind: { value: kind }, uSeed: { value: seed }, uTime: { value: 0 }, uSun: { value: new THREE.Vector3() }, uHover: { value: 0 }, uFade: { value: 1 },
    },
    vertexShader: /* glsl */`
      varying vec3 vObj; varying vec3 vN; varying vec3 vW;
      void main(){ vObj = normalize(position); vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: noise() + /* glsl */`
      uniform vec3 uColor, uColor2, uSun; uniform int uKind; uniform float uSeed, uTime, uHover, uFade;
      varying vec3 vObj; varying vec3 vN; varying vec3 vW;
      void main(){
        vec3 p = vObj + uSeed;
        vec3 N = normalize(vN), L = normalize(uSun - vW), V = normalize(cameraPosition - vW);
        vec3 alb = uColor; float spec = 0.; vec3 glow = vec3(0.); float rough = 1.;
        if (uKind == 0) {                       // rocky: mottled plains and bright ridged highlands
          float n = fbm(p*2.6), r = 1. - abs(snoise(p*7.));
          alb = mix(uColor2, uColor, smoothstep(-.35,.45,n)) * (.75 + .35*r*r);
        } else if (uKind == 1) {                // gas giant: warped bands and a storm
          float w = fbm(p*vec3(1.2,4.,1.2) + vec3(uTime*.01,0.,0.));
          float b = sin(vObj.y*18. + w*3.2);
          alb = mix(uColor2, uColor, b*.5+.5) * (.85 + .2*snoise(p*vec3(3.,22.,3.)));
          float storm = smoothstep(.22,.0,length((vObj.xy - vec2(.4,-.25))*vec2(1.,1.8))) * step(0.,vObj.z);
          alb = mix(alb, uColor*1.25, storm*.7);
        } else if (uKind == 2) {                // ice: pale, cracked, glossy
          float c = smoothstep(.06,.0,abs(snoise(p*5.))) * .6;
          alb = mix(uColor, vec3(.95,.98,1.), .45) * (1. - c*.5) + uColor2*c;
          spec = .5; rough = .35;
        } else if (uKind == 3) {                // ocean world: deep water, a few islands, moving cloud
          float land = smoothstep(.12,.18, fbm(p*2.2));
          alb = mix(uColor2*.7, vec3(.42,.5,.33), land);
          float cloud = smoothstep(.1,.5, fbm(p*3.1 + vec3(uTime*.015,0.,uTime*.01)));
          alb = mix(alb, vec3(.92), cloud*.75);
          spec = (1.-land)*(1.-cloud)*1.2; rough = .12;
        } else if (uKind == 4) {                // terminal: dark glass with phosphor scanlines and a sweeping read head
          float lat = asin(clamp(vObj.y,-1.,1.));
          float lines = smoothstep(.455,.5,abs(fract(lat*11.)-.5));          // thin lines of latitude
          float scan = exp(-pow(fract(vObj.y*.5+.5 - uTime*.08)*6.-3., 2.)*2.);
          float cells = step(.62, snoise(vec3(floor(atan(vObj.z,vObj.x)*14.), floor(lat*22.), floor(uTime*1.5))*.37));
          alb = vec3(.035,.04,.045);
          glow = vec3(.4,1.6,.75) * (lines*.35 + cells*lines*.9 + scan*.5) * uColor;
          spec = .35; rough = .25;
        } else {                                // paper: warm off-white with faint ruled lines, like a page of notes
          float rule = smoothstep(.46,.5,abs(fract(vObj.y*13.)-.5));
          alb = mix(uColor, uColor2, fbm(p*3.)*.3+.15) * (1. - rule*.22);
          alb = mix(alb, vec3(.75,.35,.33), smoothstep(.02,.0,abs(vObj.x+.55)) * step(0.,vObj.z) * .5);   // the margin line
        }
        float ndl = dot(N, L);
        float day = smoothstep(-.18, .55, ndl);                   // a soft terminator
        vec3 H = normalize(L + V);
        float s = spec * pow(max(dot(N,H),0.), mix(18., 140., 1.-rough)) * step(0.,ndl);
        float rim = pow(1. - max(dot(N,V),0.), 3.);
        vec3 col = alb * (day*1.15 + .025) + vec3(1.,.93,.82)*s*1.6 + glow
                 + uColor * rim * (.12 + .5*day) + uColor * rim * uHover * .9;
        gl_FragColor = vec4(col * uFade, 1.);
      }`,
  });
}

// a thin atmosphere: a shell a little larger than the planet, bright at its edge and on the sunlit side
export function atmosphereMaterial(color, strength = 1) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uSun: { value: new THREE.Vector3() }, uK: { value: strength }, uFade: { value: 1 } },
    vertexShader: `varying vec3 vN; varying vec3 vW; void main(){ vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor, uSun; uniform float uK, uFade; varying vec3 vN; varying vec3 vW;
      void main(){ vec3 N = normalize(vN), V = normalize(cameraPosition - vW), L = normalize(uSun - vW);
        float f = pow(1. - abs(dot(N,V)), 4.);
        float lit = smoothstep(-.35, .6, dot(N,L));
        gl_FragColor = vec4(uColor * f * lit * 1.6 * uK * uFade, 1.); }`,
  });
}

// ---------- orbits: a hairline circle with a glowing trail behind the planet, drawn in as the system forms ----------
export function orbitLine(R, color, segments = 256) {
  const pos = new Float32Array((segments + 1) * 3), a = new Float32Array(segments + 1);
  for (let k = 0; k <= segments; k++) { const t = k / segments, th = t * Math.PI * 2; pos.set([Math.cos(th) * R, 0, Math.sin(th) * R], k * 3); a[k] = t; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('a', new THREE.BufferAttribute(a, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uHead: { value: 0 }, uDraw: { value: 1 }, uBase: { value: .07 }, uHi: { value: 0 } },
    vertexShader: `attribute float a; varying float vA; void main(){ vA = a; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uHead, uDraw, uBase, uHi; varying float vA;
      void main(){
        float behind = fract(uHead - vA);                          // 0 at the planet, growing backwards along the orbit
        float trail = exp(-behind*9.) * .55;
        float drawn = uDraw >= 1. ? 1. : smoothstep(uDraw, uDraw - .02, fract(vA - uHead));   // the circle draws out from the planet
        float a = (uBase*(1.+uHi*2.) + trail) * drawn;
        gl_FragColor = vec4(mix(vec3(.85,.88,1.), uColor, .55) * a, 1.);
      }`,
  });
  return new THREE.Line(g, m);
}

// ---------- Styli's ring: a disc of ruled lines, in the planet's shadow on the night side ----------
export function ringMaterial(color, inner, outer) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uIn: { value: inner }, uOut: { value: outer }, uSun: { value: new THREE.Vector3() },
      uCenter: { value: new THREE.Vector3() }, uR: { value: 1 }, uFade: { value: 1 } },
    vertexShader: `varying vec3 vL; varying vec3 vW; void main(){ vL = position; vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: noise() + /* glsl */`
      uniform vec3 uColor, uSun, uCenter; uniform float uIn, uOut, uR, uFade; varying vec3 vL; varying vec3 vW;
      void main(){
        float r = length(vL.xy), t = (r - uIn) / (uOut - uIn);
        if (t < 0. || t > 1.) discard;
        float ruled = smoothstep(.36,.5,abs(fract(t*16.)-.5));            // evenly ruled lines, like a page
        float grain = .65 + .35*(snoise(vec3(t*60., 0., 1.))*.5+.5);
        float gap = smoothstep(.55,.57,t) * smoothstep(.63,.61,t);       // one clear gap, like a margin
        float edge = smoothstep(0.,.08,t) * smoothstep(1.,.85,t);
        // shadow: does the ray from here toward the sun pass through the planet?
        vec3 d = normalize(uSun - vW), oc = vW - uCenter; float b = dot(oc,d), c = dot(oc,oc) - uR*uR;
        float shadow = (b < 0. && b*b - c > 0.) ? .12 : 1.;
        vec3 col = uColor * (.35 + ruled*.9) * grain * shadow;
        float a = (.18 + ruled*.55) * edge * (1. - gap*.85) * uFade;
        gl_FragColor = vec4(col, a);
      }`,
  });
}

// ---------- the big bang's shockwave: a thin bright shell seen edge-on, plus a soft disc of light ----------
export function shockMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uT: { value: 0 }, uColor: { value: new THREE.Color(1.6, 1.25, 2.2) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv*2.-1.; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: noise() + /* glsl */`
      uniform float uT; uniform vec3 uColor; varying vec2 vUv;
      void main(){
        float r = length(vUv), a = atan(vUv.y, vUv.x);
        float front = uT, w = .02 + .08*uT;
        float wob = snoise(vec3(cos(a)*3., sin(a)*3., uT*2.))*.03*uT;
        float ring = exp(-pow((r - front + wob)/w, 2.));
        float fill = smoothstep(front, 0., r) * .25 * (1.-uT);
        float k = (ring + fill) * (1. - smoothstep(.55, 1., uT));
        gl_FragColor = vec4(uColor * k, 1.);
      }`,
  });
}
