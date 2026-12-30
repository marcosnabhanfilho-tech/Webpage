// The painted worlds: every painting is a depth mesh plus a hidden layer behind its figures.
import * as THREE from '../vendor/three.module.min.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const ease = t => t * t * t * (t * (t * 6 - 15) + 10);

const NOISE = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+17.1;a*=.5;}return s;}`;

const PV = `
attribute float d; attribute float e; attribute vec2 g;
uniform vec2 uT; uniform float uFar,uInf; varying vec2 vUv; varying float vZ,vE,vD;
void main(){ vUv=g; vE=e; float z=1./(1./uFar+d*(1.-1./uFar)); vZ=z; z=pow(z,uInf);
 vec3 p=vec3((g.x-.5)*2.*uT.x,(.5-g.y)*2.*uT.y,-1.)*z; vec4 m=modelViewMatrix*vec4(p,1.); vD=-m.z;
 gl_Position=projectionMatrix*m; }`;
const PF = `
precision highp float;
uniform sampler2D uMap; uniform float uFront,uTime,uFog,uExp,uSat,uTintA,uFlick,uSpotA,uFar,uInf,uNear; uniform vec3 uFogC,uTint,uSpot; uniform vec2 uLight,uAsp;
varying vec2 vUv; varying float vZ,vE,vD;
${NOISE}
void main(){
 if(uFront>.5 && vE>.45) discard;
 float a=smoothstep(uNear*.35,uNear,vD); if(a<.01) discard;
 vec3 c=texture2D(uMap,vec2(vUv.x,1.-vUv.y)).rgb;
 // canvas tooth, only noticeable up close
 float close=smoothstep(2.2,.5,vD)*uInf; vec2 w=vUv*uAsp*620.; float tooth=(vn(w)+vn(w*vec2(.35,1.8))-1.);
 c*=1.+tooth*.13*close;
 float far=smoothstep(1.3,uFar,vZ);
 if(uFog>0.){ float n=fbm(vec2(vUv.x*3.*uAsp.x-uTime*.018,vUv.y*7.+uTime*.01)+far*2.); n=smoothstep(.32,.78,n);
  c=mix(c,uFogC,uFog*n*(.25+.75*far)); }
 float ld=length((vUv-uLight)*uAsp); float fl=vn(vec2(uTime*3.1,1.))*.6+vn(vec2(uTime*7.7,4.))*.4-.5;
 c*=1.+uFlick*fl*exp(-ld*ld*7.)*1.5;
 float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,uSat);
 c=mix(c,(l*1.15+.03)*uTint*1.5+c*uTint*.25,uTintA);
 float s=length((vUv-uSpot.xy)*uAsp); c*=mix(1.,.035+.965*smoothstep(uSpot.z,uSpot.z*.25,s),uSpotA);
 gl_FragColor=vec4(c*uExp,a);
}`;

const QV = `varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const QF = `
precision highp float; varying vec2 vUv; uniform sampler2D tA,tB; uniform float uP,uAsp,uTime,uPlain,uDim; uniform vec2 uC,uPx; uniform vec4 uSh;
${NOISE}
void main(){
 vec2 uv=vUv; vec3 col;
 if(uP<=0.) col=texture2D(tA,uv).rgb; else if(uP>=1.) col=texture2D(tB,uv).rgb;
 else if(uPlain>.5) col=mix(texture2D(tA,uv).rgb,texture2D(tB,uv).rgb,uP);
 else {
  vec2 q=(uv-uC)*vec2(uAsp,1.); float r=length(q), an=atan(q.y,q.x);
  // bristle marks: noise pulled along the rim, plus broad dabs
  float br=vn(vec2(an*22.,r*9.))*.17+vn(vec2(an*60.+4.,r*16.))*.09; float dab=fbm(q*4.2+3.)*1.25+vn(q*13.)*.16;
  float R=pow(uP,1.35)*(length(vec2(uAsp,1.))*1.5+.35)-.12;
  float f=r+(br+dab-.8)*.34*(0.35+R*.55);
  float m=smoothstep(R+.006,R-.012,f), rim=smoothstep(.075,.0,abs(f-R));
  vec2 push=normalize(q+1e-5)/vec2(uAsp,1.);
  vec3 a=texture2D(tA,uv+push*rim*.022*(1.-m)).rgb, b=texture2D(tB,uv-push*rim*.03*m).rgb;
  a*=1.-.55*smoothstep(R+.22,R,f);
  col=mix(a,b*(1.+rim*.35),m);
 }
 float v=length((uv-.5)*vec2(1.,.9)); col*=1.-smoothstep(.42,.86,v)*.5;
 col+= (h21(uv*uPx+fract(uTime)*91.)-.5)*.022;
 float sd=max(uSh.x*smoothstep(.68,.44,uv.x),uSh.y*smoothstep(.32,.56,uv.x)); sd=max(sd,uSh.z*smoothstep(uSh.w+.13,uSh.w-.1,uv.y)); col=mix(col,col*.12+vec3(.012,.009,.007),sd*.9);
 gl_FragColor=vec4(col*uDim,1.);
}`;

const WALLV = `varying vec3 vW; varying vec3 vN; varying vec2 vUv; void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vN=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*w;}`;

const SETTINGS = { // atmosphere per painting
  athens: { dust: .5, dustC: 0xffefcf }, avenue: { fog: .12, fogC: 0xbfcbd0, dust: .15, dustC: 0xffffff },
  meditation: { flick: .5, light: [.27, .45], dust: .9, dustC: 0xffd58a }, airpump: { flick: .8, light: [.5, .68], dust: .3, dustC: 0xffb060 },
  music: { dust: .8, dustC: 0xfff6e0 }, abbey: { fog: .3, fogC: 0x9a8f76, dust: .25, dustC: 0xd8cba8 },
  wanderer: { fog: .5, fogC: 0xdfe6ee, dust: .2, dustC: 0xffffff }, slave: { fog: .12, fogC: 0xffc98a, dust: .3, dustC: 0xffd9a0 },
  newborn: { flick: .9, light: [.42, .5], dust: .35, dustC: 0xffb46a }, maes: { dust: .4, dustC: 0xffe2b8 },
  cards: { dust: .5, dustC: 0xffe9c4 }, moon: { fog: .22, fogC: 0xd9b98c, dust: .3, dustC: 0xffe6bf },
  panini: { dust: .5, dustC: 0xfff0d0 }, doors: { dust: 1, dustC: 0xffffff }
};

export class World {
  constructor(canvas, meta, opts) {
    this.meta = meta; this.o = opts; this.p = {}; this.time = 0; this.fx = {}; this.fxT = {}; this.mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.LinearSRGBColorSpace; r.setClearColor(0x080706, 1); r.autoClear = true;
    const rt = () => new THREE.WebGLRenderTarget(4, 4, { samples: opts.low ? 0 : 4, depthBuffer: true });
    this.A = rt(); this.B = rt();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: QV, fragmentShader: QF, depthTest: false, depthWrite: false,
      uniforms: { tA: { value: this.A.texture }, tB: { value: this.B.texture }, uP: { value: 0 }, uAsp: { value: 1 }, uTime: { value: 0 }, uPlain: { value: opts.reduced ? 1 : 0 }, uDim: { value: 1 }, uSh: { value: new THREE.Vector4(0, 0, 0, .4) }, uC: { value: new THREE.Vector2(.5, .5) }, uPx: { value: new THREE.Vector2(1, 1) } } }));
    this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.Camera();
    this.tl = new THREE.TextureLoader(); this.tl.setCrossOrigin('anonymous');
    this.resize();
  }
  resize() {
    const w = innerWidth, h = innerHeight; this.w = w; this.h = h; this.asp = w / h;
    const dpr = Math.min(devicePixelRatio || 1, this.o.low ? 1.35 : 1.6) * (this.scale || 1); this.r.setPixelRatio(dpr); this.r.setSize(w, h, false);
    this.A.setSize(w * dpr | 0, h * dpr | 0); this.B.setSize(w * dpr | 0, h * dpr | 0);
    this.quad.material.uniforms.uAsp.value = this.asp; this.quad.material.uniforms.uPx.value.set(w, h);
  }
  tex(url) { return new Promise((ok, no) => this.tl.load(url, t => { t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; ok(t); }, undefined, no)); }
  load(key) {
    if (this.p[key]) return this.p[key].ready;
    const m = this.meta[key], P = this.p[key] = { key, m, ok: false }; const base = 'art/' + key;
    P.ready = (async () => {
      const [bin, front, back] = await Promise.all([fetch(base + '.bin').then(r => { if (!r.ok) throw new Error(key); return r.arrayBuffer(); }), this.tex(base + (this.o.low ? '-s' : '') + '.webp'), this.tex(base + '-b.webp')]);
      if (this.p[key] !== P) { front.dispose(); back.dispose(); return; }
      this.build(P, new Uint16Array(bin), front, back); if (key === 'athens') await this.gallery(P); P.ok = true;
    })().catch(e => { console.warn('painting failed to load', key, e); delete this.p[key]; throw e; });
    return P.ready;
  }
  drop(key) { const P = this.p[key]; if (!P || !P.ok) return; delete this.p[key]; P.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { const u = o.material.uniforms; if (u && u.uMap && u.uMap.value) u.uMap.value.dispose(); o.material.dispose(); } }); }
  build(P, bin, front, back) {
    const { gw, gh, a, far } = P.m, N = gw * gh, st = this.o.low ? 2 : 1;
    P.ty = a >= 1 ? .46 : .6; P.tx = P.ty * a; P.dF = bin.subarray(0, N);
    const s = SETTINGS[P.key] || {}; P.set = s;
    P.u = { uT: { value: new THREE.Vector2(P.tx, P.ty) }, uFar: { value: far }, uInf: { value: 1 }, uTime: { value: 0 }, uFog: { value: s.fog || 0 }, uFogC: { value: new THREE.Color().setHex(s.fogC || 0, THREE.LinearSRGBColorSpace) }, uExp: { value: 1 }, uSat: { value: 1 }, uTintA: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) }, uFlick: { value: this.o.reduced ? 0 : s.flick || 0 }, uLight: { value: new THREE.Vector2(...(s.light || [.5, .5])) }, uAsp: { value: new THREE.Vector2(a, 1) }, uSpot: { value: new THREE.Vector3(.5, .5, .3) }, uSpotA: { value: 0 }, uNear: { value: .5 } };
    const mk = (off, map, isF) => {
      const W = Math.floor((gw - 1) / st) + 1, H = Math.floor((gh - 1) / st) + 1, g = new Float32Array(W * H * 2), d = new Float32Array(W * H), e = new Float32Array(W * H), z = new Float32Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, sx = Math.min(gw - 1, x * st), sy = Math.min(gh - 1, y * st); g[i * 2] = x / (W - 1); g[i * 2 + 1] = y / (H - 1); d[i] = bin[off + sy * gw + sx] / 65535; z[i] = 1 / (1 / far + d[i] * (1 - 1 / far)); }
      if (isF) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; let m = 0; if (x) m = Math.max(m, Math.abs(z[i] - z[i - 1]) / Math.min(z[i], z[i - 1])); if (x < W - 1) m = Math.max(m, Math.abs(z[i] - z[i + 1]) / Math.min(z[i], z[i + 1])); if (y) m = Math.max(m, Math.abs(z[i] - z[i - W]) / Math.min(z[i], z[i - W])); if (y < H - 1) m = Math.max(m, Math.abs(z[i] - z[i + W]) / Math.min(z[i], z[i + W])); e[i] = smooth(.1 * st, .26 * st, m); }
      const ix = new Uint32Array((W - 1) * (H - 1) * 6); let k = 0;
      for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) { const i = y * W + x; ix[k++] = i; ix[k++] = i + W; ix[k++] = i + 1; ix[k++] = i + 1; ix[k++] = i + W; ix[k++] = i + W + 1; }
      const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(new Float32Array(W * H * 3), 3)); G.setAttribute('g', new THREE.BufferAttribute(g, 2)); G.setAttribute('d', new THREE.BufferAttribute(d, 1)); G.setAttribute('e', new THREE.BufferAttribute(e, 1)); G.setIndex(new THREE.BufferAttribute(ix, 1));
      const M = new THREE.Mesh(G, new THREE.ShaderMaterial({ vertexShader: PV, fragmentShader: PF, side: THREE.DoubleSide, transparent: true, uniforms: { ...P.u, uMap: { value: map }, uFront: { value: isF ? 1 : 0 } }, polygonOffset: !isF, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }));
      M.frustumCulled = false; M.renderOrder = isF ? 1 : 0; return M;
    };
    P.scene = new THREE.Scene(); P.body = new THREE.Group(); P.body.add(mk(N, back, false), mk(0, front, true)); P.scene.add(P.body);
    if (s.dust && !this.o.reduced) { // motes hanging in the painted air
      const n = Math.round((this.o.low ? 90 : 220) * s.dust), q = new Float32Array(n * 3), sd = new Float32Array(n);
      for (let i = 0; i < n; i++) { const z = .8 + Math.random() * Math.min(5, far - 1); q[i * 3] = (Math.random() * 2 - 1) * P.tx * z; q[i * 3 + 1] = (Math.random() * 2 - 1) * P.ty * z; q[i * 3 + 2] = -z; sd[i] = Math.random(); }
      const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(q, 3)); G.setAttribute('s', new THREE.BufferAttribute(sd, 1));
      P.dust = new THREE.Points(G, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: P.u.uTime, uC: { value: new THREE.Color().setHex(s.dustC, THREE.LinearSRGBColorSpace) }, uH: { value: 1 }, uA: { value: 1 } },
        vertexShader: `attribute float s;uniform float uTime,uH;varying float vA;void main(){vec3 p=position;float t=uTime*(.05+s*.07)+s*40.;p+=vec3(sin(t*1.3),sin(t)*.8+.0,cos(t*.7))*.12;vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=min(uH*(.0016+.0035*s*s)/max(.15,-m.z)*2.2,uH*.02);vA=(.18+.6*s)*(.5+.5*sin(t*5.))*smoothstep(.12,.7,-m.z);}`,
        fragmentShader: `varying float vA;uniform vec3 uC;uniform float uA;void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(uC,vA*uA*smoothstep(.5,.0,r)*.5);}` }));
      P.dust.frustumCulled = false; P.dust.renderOrder = 3; P.scene.add(P.dust);
    }
  }
  // the threshold: a dark gallery, the fresco hung on the end wall in a gilded frame
  async gallery(P) {
    const G = P.gal = new THREE.Group(), tx = P.tx, ty = P.ty, FY = -ty - .5, X = 1.6;
    const wall = extra => new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: WALLV, uniforms: { uFade: this.gf = this.gf || { value: 1 } }, transparent: true, fragmentShader: `precision highp float;varying vec3 vW;varying vec3 vN;varying vec2 vUv;uniform float uFade;${NOISE}
     float pool(vec3 p,vec3 c,float r){float k=length(p-c)/r;return exp(-k*k);}
     void main(){ vec3 b=vec3(.215,.105,.085); float n=fbm(vW.zy*3.+vW.xy*3.); float dm=vn(vec2(vW.x+vW.z,vW.y)*vec2(9.,5.)); b*=.82+.3*n+.07*dm;
      float L=.13+1.7*pool(vW,vec3(0.,.2,-1.),1.3); for(int i=0;i<3;i++){float z=-.2+float(i)*1.2; L+=.95*pool(vW,vec3(${(X).toFixed(2)},.08,z),.68)+.95*pool(vW,vec3(-${(X).toFixed(2)},.08,z),.68);} ${extra} gl_FragColor=vec4(b*L,uFade);}` });
    const add = (g, m, ro = -2) => { const x = new THREE.Mesh(g, m); x.renderOrder = ro; x.frustumCulled = false; G.add(x); return x; };
    const sh = new THREE.Shape(); sh.moveTo(-X, FY); sh.lineTo(X, FY); sh.lineTo(X, 3); sh.lineTo(-X, 3); const ho = new THREE.Path(); ho.moveTo(-tx, -ty); ho.lineTo(-tx, ty); ho.lineTo(tx, ty); ho.lineTo(tx, -ty); sh.holes.push(ho);
    const W = wall(`if(vW.y<${(FY + .11).toFixed(3)}) b*=.35;`); const end = add(new THREE.ShapeGeometry(sh), W); end.position.z = -.995;
    for (const s of [-1, 1]) { const m = add(new THREE.PlaneGeometry(9, 3 - FY), W); m.rotation.y = -s * Math.PI / 2; m.position.set(s * X, (3 + FY) / 2, 3.5); }
    const gilt = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: WALLV, transparent: true, uniforms: { uFade: this.gf }, fragmentShader: `precision highp float;varying vec3 vW;varying vec3 vN;varying vec2 vUv;uniform float uFade;${NOISE}
     void main(){ vec3 n=normalize(vN); if(dot(n,cameraPosition-vW)<0.) n=-n; float c=sin(vUv.x*95.)*.5+.5; float leaf=sin(vUv.x*47.5+sin(vUv.y*9.)*1.4);
      n=normalize(n+.35*vec3(leaf*.5,(c-.5)*step(.35,vUv.y)*step(vUv.y,.7),0.)); vec3 l=normalize(vec3(0.,1.7,1.6)-vW), v=normalize(cameraPosition-vW), h=normalize(l+v);
      float df=max(dot(n,l),0.), sp=pow(max(dot(n,h),0.),26.); float wear=fbm(vec2(vUv.x*34.,vUv.y*26.))*.7+vn(vec2(vUv.x*150.,vUv.y*40.))*.3;
      vec3 b=mix(vec3(.40,.20,.085),vec3(.72,.53,.26),smoothstep(.2,.46,wear))*(.55+.45*smoothstep(0.,.3,abs(fract(vUv.y*9.)-.5)+.12)); float fall=exp(-pow(length(vW.yz-vec2(0.,-1.))*.42,2.)); vec3 k=b*(.30+1.25*df)*(.55+.6*fall)+vec3(1.,.84,.52)*sp*.9*fall; gl_FragColor=vec4(k,uFade);}` });
    const prof = [[0, 0], [.012, .03], [.03, .03], [.045, .015], [.075, .05], [.105, .075], [.13, .075], [.145, .045], [.165, .04], [.175, 0]];
    const frame = (hx, hy, k) => { const pos = [], uv = [], nor = []; const C = [[-1, 1], [1, 1], [1, -1], [-1, -1]]; let len = 0;
      for (let s = 0; s < 4; s++) { const A = C[s], B = C[(s + 1) % 4], L = s % 2 ? hy * 2 : hx * 2; for (let i = 0; i < prof.length - 1; i++) { const [o, h] = prof[i], [o2, h2] = prof[i + 1]; const v = (c, o, h) => new THREE.Vector3(c[0] * (hx + o * k), c[1] * (hy + o * k), h * k); const a = v(A, o, h), b = v(B, o, h), c = v(B, o2, h2), d = v(A, o2, h2); const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a)).normalize(); if (n.z < 0) n.negate(); const t0 = i / 9, t1 = (i + 1) / 9; for (const [p, uu, vv] of [[a, len, t0], [d, len, t1], [b, len + L, t0], [b, len + L, t0], [d, len, t1], [c, len + L, t1]]) { pos.push(p.x, p.y, p.z); uv.push(uu, vv); nor.push(n.x, n.y, n.z); } } len += L; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g; };
    const mir = new THREE.Group(); // floor reflection
    const both = (g, m, pos, ry = 0, ro = -1) => { for (const par of [G, mir]) { const x = new THREE.Mesh(g, m); x.position.set(...pos); x.rotation.y = ry; x.renderOrder = par === mir ? -4 : ro; x.frustumCulled = false; par.add(x); } };
    both(frame(tx, ty, 1), gilt, [0, 0, -.995]);
    const tex = await Promise.all(['avenue', 'music', 'cards', 'moon', 'newborn', 'wanderer'].map(k => this.tex('art/' + k + '-t.webp').then(t => [k, t]).catch(() => null)));
    tex.filter(Boolean).forEach(([k, t], i) => { const s = i % 2 ? 1 : -1, z = -.2 + (i >> 1) * 1.2, a = this.meta[k].a, hy = a > 1 ? .3 : .38, hx = hy * a; const m = new THREE.ShaderMaterial({ vertexShader: WALLV, side: THREE.DoubleSide, transparent: true, uniforms: { uMap: { value: t }, uFade: this.gf }, fragmentShader: `varying vec2 vUv;uniform sampler2D uMap;uniform float uFade;void main(){vec3 c=texture2D(uMap,vUv).rgb;float r=length(vUv-vec2(.5,.7));gl_FragColor=vec4(c*(.95-.6*r),uFade);}` });
      both(new THREE.PlaneGeometry(hx * 2, hy * 2), m, [s * (X - .01), .08, z], -s * Math.PI / 2); both(frame(hx, hy, .5), gilt, [s * (X - .012), .08, z], -s * Math.PI / 2); });
    const img = new THREE.Mesh(new THREE.PlaneGeometry(tx * 2, ty * 2), new THREE.ShaderMaterial({ vertexShader: WALLV, side: THREE.DoubleSide, uniforms: { uMap: { value: P.body.children[1].material.uniforms.uMap.value } }, fragmentShader: `varying vec2 vUv;uniform sampler2D uMap;void main(){gl_FragColor=vec4(texture2D(uMap,vUv).rgb,1.);}` })); img.position.z = -.995; img.renderOrder = -4; mir.add(img);
    mir.scale.y = -1; mir.position.y = 2 * FY; G.add(mir);
    const fl = add(new THREE.PlaneGeometry(X * 2, 9), new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, vertexShader: WALLV, uniforms: { uFade: this.gf }, fragmentShader: `precision highp float;varying vec3 vW;uniform float uFade;${NOISE}
     void main(){ vec2 p=vW.xz*2.2; vec2 r=vec2(p.x+p.y,p.x-p.y)*.7071; vec2 c=floor(r), f=abs(fract(r)-.5); float k=mod(c.x+c.y,2.); float v=fbm(r*2.5+fbm(r*3.)*2.); vec3 b=mix(vec3(.045,.036,.034),vec3(.30,.25,.21),k)*(.7+.5*v); b*=smoothstep(.5,.488,max(f.x,f.y))*.4+.6;
      float L=.12+1.*exp(-pow(length(vW.xz-vec2(0.,-.5))/1.5,2.)); gl_FragColor=vec4(b*L,.86*uFade);}` }), -3); fl.rotation.x = -Math.PI / 2; fl.position.set(0, FY, 3.5);
    P.scene.add(G);
  }
  zAt(P, u, v) { const { gw, gh, far } = P.m; const x = clamp(Math.round(u * (gw - 1)), 0, gw - 1), y = clamp(Math.round(v * (gh - 1)), 0, gh - 1); return 1 / (1 / far + P.dF[y * gw + x] / 65535 * (1 - 1 / far)); }
  // how deep you may walk before you would be standing inside a figure
  near(P, u, v, s) { const { gw, gh } = P.m, A = this.asp, hh = Math.min(P.ty, P.tx / A) * s, hw = hh * A, du = hw / P.tx * .3, dv = hh / P.ty * .36, z = []; for (let j = 0; j < 22; j++) for (let i = 0; i < 22; i++) z.push(this.zAt(P, clamp(u + (i / 10.5 - 1) * du), clamp(v + (j / 10.5 - 1) * dv))); z.sort((a, b) => a - b); return z[z.length * .12 | 0]; }
  camera(P, c) {
    const cam = P.cam = P.cam || new THREE.PerspectiveCamera(); cam.matrixAutoUpdate = true;
    const inf = P.u.uInf.value, A = this.asp, hh = Math.min(P.ty, P.tx / A) * (c.s || 1), hw = hh * A;
    const rx = (c.u - .5) * 2 * P.tx, ry = (.5 - c.v) * 2 * P.ty, zf = Math.pow(c.z || 4, inf), wd = (c.w || 0) * zf;
    const px = this.mouse.x * (c.par ?? .05), py = this.mouse.y * (c.par ?? .05) * .6;
    const pos = cam.position; pos.set(rx * wd + px, ry * wd + py, -wd + (c.g || 0));
    const D = Math.max(.8, zf - wd), open = c.g > .02;
    let cx = rx - (c.ox || 0) * hw - px / D, cy = ry - (c.oy || 0) * hh - py / D;
    if (!open) { const mx = Math.max(0, P.tx - hw), my = Math.max(0, P.ty - hh); cx = clamp(cx, -mx, mx); cy = clamp(cy, -my, my); }
    const n = .04; cam.projectionMatrix.makePerspective((cx - hw) * n, (cx + hw) * n, (cy + hh) * n, (cy - hh) * n, n, 60); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld(true);
    return cam;
  }
  project(P, u, v) { const z = Math.pow(this.zAt(P, u, v), P.u.uInf.value); const p = new THREE.Vector3((u - .5) * 2 * P.tx * z, (.5 - v) * 2 * P.ty * z, -z); const c = P.cam.position; const front = -(p.z - c.z); p.project(P.cam); return { x: (p.x * .5 + .5) * this.w, y: (-p.y * .5 + .5) * this.h, front }; }
  setFx(key, o) { this.fxT[key] = { ...(this.fxT[key] || {}), ...o }; }
  applyFx(P, dt) {
    const t = this.fxT[P.key] || {}, u = P.u, k = 1 - Math.exp(-dt * 3.2);
    u.uExp.value = lerp(u.uExp.value, t.exp ?? 1, k); u.uSat.value = lerp(u.uSat.value, t.sat ?? 1, k); u.uTintA.value = lerp(u.uTintA.value, t.tintA ?? 0, k); if (t.tint) u.uTint.value.lerp(t.tint3 = t.tint3 && t.tint3.src === t.tint ? t.tint3 : Object.assign(new THREE.Color(...t.tint), { src: t.tint }), k);
    u.uSpotA.value = lerp(u.uSpotA.value, t.spotA ?? 0, k); if (t.spot) { u.uSpot.value.x = lerp(u.uSpot.value.x, t.spot[0], k); u.uSpot.value.y = lerp(u.uSpot.value.y, t.spot[1], k); u.uSpot.value.z = lerp(u.uSpot.value.z, t.spot[2], k); }
    u.uFog.value = lerp(u.uFog.value, t.fog ?? (P.set.fog || 0), k);
  }
  // a:{key,cam}, b:{key,cam}|null, p: portal progress
  render(dt, a, b, p, dim = 1, sh = null) {
    this.time += dt; const m = this.mouse, k = 1 - Math.exp(-dt * 4); m.x = lerp(m.x, m.tx, k); m.y = lerp(m.y, m.ty, k);
    const draw = (s, rt) => { const P = this.p[s.key]; if (!P || !P.ok) return false; const inf = s.cam.inf ?? 1; P.u.uInf.value = inf; P.u.uTime.value = this.time; P.u.uNear.value = s.cam.g > .02 ? .01 : lerp(.02, .5, clamp((s.cam.w || 0) * 5)); this.applyFx(P, dt); if (P.gal) { P.gal.visible = (s.cam.g || 0) > -.5 && (s.cam.w || 0) < .12; this.gf.value = 1 - smooth(.02, .11, s.cam.w || 0); } if (P.dust) P.dust.material.uniforms.uH.value = this.h * this.r.getPixelRatio(); this.camera(P, s.cam); this.r.setRenderTarget(rt); this.r.render(P.scene, P.cam); return true; };
    let okA = p < 1 && draw(a, this.A), okB = b && p > 0 && draw(b, this.B); const U = this.quad.material.uniforms;
    let pp = p; if (p > 0 && p < 1) { if (!okB) pp = 0; else if (!okA) pp = 1; } if (p >= 1 && !okB) dim = 0; if (p < 1 && !okA && !okB) dim = 0;
    if (pp > 0 && pp < 1) { const s = this.project(this.p[a.key], a.cam.fu ?? a.cam.u, a.cam.fv ?? a.cam.v); U.uC.value.set(clamp(s.x / this.w, .05, .95), clamp(1 - s.y / this.h, .05, .95)); }
    U.uP.value = pp; U.uTime.value = this.time; if (sh) U.uSh.value.set(...sh); U.uDim.value = dim; this.r.setRenderTarget(null); this.r.render(this.qs, this.qc); return okA || okB;
  }
}
export { lerp, clamp, smooth, ease };
