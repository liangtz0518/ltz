import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/* ============================================================
   HoloLentiViewer · 双图光栅渲染模块
   与 HoloViewer 接口一致，由 viewer-bridge.js 按 cfg.mode 选择
   ============================================================ */

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
let renderer, composer, scene, camera, root, inverse, uniforms, config, ro;
let mounted = false, destroyed = false;
let auto = false, gyroOn = false, gyroBase = null, gyroPauseUntil = 0;
let targetX = 0, targetY = 0, targetZoom = 1;
let rotationX = 0, rotationY = 0;
let lastTime = 0, elapsed = 0;
let stage = null, onInteraction = null;
const pointers = new Map(), downAt = new Map();
let pinchDist = 0;

const lvertex = `
varying vec2 vUv;
varying vec3 vView;
uniform mat4 uRootInverse;
void main(){
  vUv = vec2(uv.x, 1.0 - uv.y);
  vView = (uRootInverse * vec4(cameraPosition, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const common = `
precision highp float;
varying vec2 vUv;
varying vec3 vView;
uniform sampler2D tA,tB,tText,tLineA,tLineB;
uniform float uFlip,uSoft,uSweep,uPitch,uStripe,uRefract,uDepth,uFoil,uParticles,uGlow,uTime,uRidge;
uniform vec4 uFace;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
vec3 spectrum(float t){t=fract(t);vec3 pink=vec3(1.,.32,.62),yellow=vec3(1.,.85,.32),blue=vec3(.22,.62,1.);if(t<.35)return mix(pink,yellow,t/.35);if(t<.7)return mix(yellow,blue,(t-.35)/.35);return mix(blue,vec3(1.),(t-.7)/.3);}
float phase(vec3 V,out float lens){
  float aa=clamp(1.-fwidth(vUv.x*uPitch)*1.5,0.,1.);
  float a=degrees(atan(V.x,max(V.z,.05)))+(vUv.x-.5)*uSweep;
  float t=min(abs(a)/uFlip,1.);
  lens=fract(vUv.x*uPitch)-.5;
  t+=lens*uStripe*.5*aa;
  return smoothstep(.5-uSoft,.5+uSoft,t);
}
vec2 artUV(vec3 V,float lens){return clamp(vUv+V.xy/max(abs(V.z),.35)*uDepth*.14+vec2(lens*uRefract/uPitch,0.),0.,1.);}
float faceProtect(){return smoothstep(.9,1.2,length((vUv-uFace.xy)/max(uFace.zw,vec2(.001))));}
`;

const frontFrag = common + `
void main(){
  vec3 V=normalize(vView);
  float lens;
  float m=phase(V,lens);
  vec2 uv=artUV(V,lens);
  vec3 c=mix(texture2D(tA,uv).rgb,texture2D(tB,uv).rgb,m);
  c*=1.-.06*(1.-abs(2.*m-1.));
  float w=.5+.5*sin((vUv.x*.848-vUv.y*.530+V.x*2.4)*6.283*.55+7.*noise(vUv*1.5+V.xy*2.4));
  vec3 foil=spectrum(w*.8+V.x*.4+noise(vUv*5.)*.1);
  float sweep=pow(w,12.);
  c=mix(c,2.*c*foil,uFoil*.16);
  c+=foil*sweep*uFoil*.20*faceProtect();
  float ridge=pow(max(0.,sin(vUv.x*uPitch*6.283+V.x*9.)),26.);
  c+=vec3(1.,.94,.80)*ridge*uRidge*.09;
  vec4 txt=texture2D(tText,vUv);
  c=mix(c,txt.rgb,txt.a);
  gl_FragColor=vec4(pow(max(c,vec3(0.)),vec3(2.2)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const edgeFrag = common + `
void main(){
  vec3 V=normalize(vView);
  vec3 foil=spectrum(vUv.x*.9+vUv.y*.4+V.x*.5);
  gl_FragColor=vec4(foil*.55+vec3(.18,.14,.10),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const effectFrag = kind => common + `
void main(){
  vec3 V=normalize(vView);
  float lens;
  float m=phase(V,lens);
  vec2 uv=artUV(V,lens);
  vec3 c=vec3(0.);
  float a=0.;
  ` + (kind === 'foil'
    ? `float w=.5+.5*sin((vUv.x*.848-vUv.y*.530+V.x*2.4)*6.283*.55+7.*noise(vUv*1.5+V.xy*2.4));
       float sweep=pow(w,12.);
       c=spectrum(w*.8+V.x*.4)*1.7;
       a=sweep*uFoil*.12*faceProtect();`
    : kind === 'lines'
      ? `float line=mix(texture2D(tLineA,uv).r,texture2D(tLineB,uv).r,m);
         float sweep=.2+.8*pow(.5+.5*sin((vUv.x+vUv.y*.4+V.x*2.)*6.283),4.);
         a=line*uGlow*.10*sweep*faceProtect();
         c=vec3(3.,1.8,.65);`
      : `vec2 q=vUv*105.,id=floor(q),f=fract(q)-.5;
         float seed=hash(id);
         float dotMask=1.-smoothstep(.04,.17,length(f));
         float crossMask=(1.-smoothstep(.015,.05,min(abs(f.x),abs(f.y))))*(1.-smoothstep(.13,.28,max(abs(f.x),abs(f.y))));
         float blink=pow(.5+.5*sin(uTime*1.7+seed*28.+V.x*26.),8.);
         a=max(dotMask,crossMask*.6)*step(.96,seed)*blink*uParticles*faceProtect();
         c=vec3(3.5,3.,1.8);`) + `
  if(a<.0001) discard;
  gl_FragColor=vec4(c,a);
  #include <colorspace_fragment>
}`;

const backFrag = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tBack;
uniform float uFoil;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
void main(){
  vec4 art=texture2D(tBack,vec2(1.-vUv.x,vUv.y));
  vec2 p=vUv-.5;
  float filigree=.5+.5*sin(length(p*vec2(1.,1.5))*100.+noise(p*15.)*4.);
  vec3 col=mix(vec3(.025,.042,.064),vec3(.085,.092,.11),filigree*.35);
  float border=step(.465,max(abs(p.x),abs(p.y)));
  vec3 shimmer=mix(vec3(.9,.35,.55),vec3(.35,.65,1.),.5+.5*sin((vUv.x-vUv.y)*18.));
  col=mix(col,shimmer*.5,border);
  col+=shimmer*uFoil*.07;
  col=mix(col,art.rgb,art.a);
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`;

function themeColors() {
  const dark = document.documentElement.dataset.theme !== 'light';
  return dark
    ? { clear: 0x0a0b0e, backBg: 'rgba(13,15,20,.97)', backInk: '#e9dfc8', backSub: '#8b8f99', backBrand: '#d8b576' }
    : { clear: 0xf3f1ea, backBg: 'rgba(250,248,242,.97)', backInk: '#221f18', backSub: '#75705f', backBrand: '#9c7742' };
}
function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = String(text).split(/\s+/); let line = '', row = 0;
  for (const word of words) {
    const probe = line ? line + ' ' + word : word;
    if (ctx.measureText(probe).width > maxWidth && line) { ctx.fillText(line, x, y + row * lineHeight); line = word; row++; }
    else line = probe;
  }
  if (line) ctx.fillText(line, x, y + row * lineHeight);
}
function backTexture() {
  const t = themeColors();
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1536;
  const ctx = c.getContext('2d');
  ctx.fillStyle = t.backBg; ctx.fillRect(0, 0, 1024, 1536);
  ctx.strokeStyle = t.backBrand; ctx.globalAlpha = .55; ctx.lineWidth = 3; ctx.strokeRect(48, 48, 928, 1440); ctx.globalAlpha = 1;
  ctx.fillStyle = t.backBrand; ctx.textAlign = 'left'; ctx.font = '700 26px Arial, sans-serif'; ctx.fillText('IRIS MUSEUM', 86, 118);
  ctx.fillStyle = t.backInk; ctx.font = '800 82px Arial, sans-serif'; wrapCanvasText(ctx, String(config?.title || 'CARD TITLE').toUpperCase(), 86, 670, 850, 88);
  ctx.fillStyle = t.backSub; ctx.font = '600 21px Arial, sans-serif'; ctx.fillText('EDITION ' + String(config?.edition || '001'), 86, 1418);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.NoColorSpace; return tex;
}
function applyTheme() {
  if (!renderer) return;
  renderer.setClearColor(themeColors().clear, 1);
  if (uniforms && uniforms.tBack) {
    const old = uniforms.tBack.value;
    uniforms.tBack.value = backTexture();
    if (old) old.dispose();
  }
}

const CARD_W = 6.3, CARD_H = 9.45, FIT_MARGIN = 1.10;
let lastW = 0, lastH = 0;
function resize() {
  if (!renderer || !stage || !camera) return;
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h || w < 2 || h < 2) return;
  const aspect = w / h;
  const halfH = Math.max(CARD_H * FIT_MARGIN / 2, CARD_W * FIT_MARGIN / (2 * aspect)) / targetZoom;
  camera.left = -halfH * aspect; camera.right = halfH * aspect;
  camera.top = halfH; camera.bottom = -halfH;
  camera.updateProjectionMatrix();
  if (w === lastW && h === lastH) return;
  lastW = w; lastH = h;
  renderer.setSize(w, h); composer.setSize(w, h);
}
function notify() { if (onInteraction) onInteraction(); }

function bindPointers() {
  stage.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    downAt.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) { setAuto(false); gyroPauseUntil = Date.now() + 1800; }
    if (pointers.size === 2) {
      const p = [...pointers.values()];
      pinchDist = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
    }
    try { stage.setPointerCapture(e.pointerId); } catch (_) {}
    notify();
  });
  stage.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const p = [...pointers.values()];
      const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      if (pinchDist > 0) { targetZoom = THREE.MathUtils.clamp(targetZoom * (d / pinchDist), .82, 1.18); resize(); }
      pinchDist = d; return;
    }
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    targetY = THREE.MathUtils.clamp(targetY + dx * .006, -.62, .62);
    targetX = THREE.MathUtils.clamp(targetX + dy * .005, -.42, .42);
    notify();
  });
  const up = e => {
    pointers.delete(e.pointerId); downAt.delete(e.pointerId);
    if (pointers.size < 2) pinchDist = 0;
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('lostpointercapture', up);
  stage.addEventListener('wheel', e => { e.preventDefault(); targetZoom = THREE.MathUtils.clamp(targetZoom - e.deltaY * .001, .82, 1.18); resize(); }, { passive: false });
}

window.addEventListener('deviceorientation', e => {
  if (!gyroOn || e.beta == null || e.gamma == null || Date.now() < gyroPauseUntil) return;
  if (!gyroBase) gyroBase = { beta: e.beta, gamma: e.gamma };
  targetY = THREE.MathUtils.clamp((e.gamma - gyroBase.gamma) * .016, -.6, .6);
  targetX = THREE.MathUtils.clamp((e.beta - gyroBase.beta) * .012, -.4, .4);
}, true);

function animate(now) {
  if (!mounted || destroyed) return;
  const dt = Math.min((now - lastTime) / 1000, .1) || 0; lastTime = now;
  if (!document.hidden) elapsed += dt;
  if (auto) { targetY = Math.sin(elapsed * .65) * .38; targetX = Math.sin(elapsed * .85) * .1; }
  const ease = reduced ? 1 : 1 - Math.exp(-dt * 8);
  rotationX += (targetX - rotationX) * ease; rotationY += (targetY - rotationY) * ease;
  root.rotation.set(rotationX, rotationY, 0); root.updateMatrixWorld(true);
  inverse.copy(root.matrixWorld).invert();
  uniforms.uTime.value = reduced && !auto ? 0 : elapsed;
  composer.render();
}

const HoloLentiViewer = {
  async mount(stageEl, cfg, base, callbacks) {
    destroyed = false; mounted = false;
    stage = stageEl; onInteraction = (callbacks && callbacks.onInteraction) || null;
    config = cfg; inverse = new THREE.Matrix4();
    scene = new THREE.Scene();
    camera = new THREE.OrthographicCamera(-5, 5, 5.65, -5.65, .1, 100);
    camera.position.set(0, 0, 20); camera.lookAt(0, 0, 0);
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    renderer.setClearColor(themeColors().clear, 1);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    stage.appendChild(renderer.domElement);
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(720, 1000), .16, .32, 1.0));
    composer.addPass(new OutputPass());
    const loader = new THREE.TextureLoader();
    const names = [cfg.assets?.imageA || './assets/image_a.png', cfg.assets?.imageB || './assets/image_b.png',
                   cfg.assets?.text || './assets/text.png', cfg.assets?.lineA || './assets/line_a.png',
                   cfg.assets?.lineB || './assets/line_b.png'];
    const tex = await Promise.all(names.map(n => loader.loadAsync(base + String(n).replace(/^\.\//, ''))));
    tex.forEach(t => { t.colorSpace = THREE.NoColorSpace; t.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8); });
    const l = cfg.lenticular || {}, fx = cfg.effects || {}, bb = cfg.identity?.face_box;
    const iw = tex[0].image?.width || 1024, ih = tex[0].image?.height || 1536;
    uniforms = {
      uRootInverse: { value: inverse },
      tA: { value: tex[0] }, tB: { value: tex[1] }, tText: { value: tex[2] }, tLineA: { value: tex[3] }, tLineB: { value: tex[4] },
      tBack: { value: backTexture() }, uTime: { value: 0 },
      uFlip: { value: l.flipAngle ?? 18 }, uSoft: { value: l.softness ?? .22 }, uSweep: { value: l.sweep ?? 4 },
      uPitch: { value: l.pitch ?? 120 }, uStripe: { value: l.stripe ?? .22 }, uRefract: { value: l.refract ?? .3 },
      uDepth: { value: l.depth ?? .03 }, uRidge: { value: l.ridge ?? .5 }, uFoil: { value: l.foil ?? .8 },
      uParticles: { value: fx.particles ?? .8 }, uGlow: { value: fx.glow ?? .7 },
      uFace: { value: bb ? new THREE.Vector4((bb[0] + bb[2]) / (2 * iw), 1 - (bb[1] + bb[3]) / (2 * ih), (bb[2] - bb[0]) / iw * 1.2, (bb[3] - bb[1]) / ih * 1.25) : new THREE.Vector4(.5, .5, 2, 2) }
    };
    const mk = (fragment, transparent = false) => new THREE.ShaderMaterial({ uniforms, vertexShader: lvertex, fragmentShader: fragment, transparent, depthWrite: !transparent, side: THREE.FrontSide });
    const mats = {
      web_front: mk(frontFrag), web_edge: mk(edgeFrag),
      web_foil: mk(effectFrag('foil'), true), web_lines: mk(effectFrag('lines'), true), web_particles: mk(effectFrag('particles'), true)
    };
    const backMat = mk(backFrag);
    const goldMat = new THREE.MeshBasicMaterial({ color: 0xbfa26b });
    const gltf = await new GLTFLoader().loadAsync(base + String(cfg.assets?.model || './assets/card.glb').replace(/^\.\//, ''));
    root = new THREE.Group(); root.add(gltf.scene); scene.add(root);
    const order = { web_front: 0, web_foil: 1, web_lines: 2, web_particles: 3 };
    gltf.scene.traverse(ob => {
      if (!ob.isMesh) return;
      const role = ob.material?.name;
      if (role === 'web_text') { ob.visible = false; return; }
      if (role === 'web_back') ob.material = backMat;
      else if (role === 'web_gold') ob.material = goldMat;
      else ob.material = mats[role] || mats.web_edge;
      ob.renderOrder = order[role] ?? 0;
    });
    bindPointers();
    if (ro) ro.disconnect();
    ro = new ResizeObserver(resize); ro.observe(stage);
    targetX = 0; targetY = 0; rotationX = 0; rotationY = 0; root.rotation.set(0, 0, 0);
    inverse.copy(root.matrixWorld).invert();
    // 新建画布必须强制 setSize（lastW/lastH 跨 mount 残留会导致画布缓冲尺寸错误 → 发虚）
    lastW = 0; lastH = 0;
    resize(); mounted = true; lastTime = performance.now();
    renderer.setAnimationLoop(animate);
    return { config: cfg };
  },
  unmount() {
    mounted = false; destroyed = true;
    if (ro) { ro.disconnect(); ro = null; }
    if (renderer) { renderer.setAnimationLoop(null); renderer.dispose(); }
    if (composer && composer.dispose) composer.dispose();
    if (stage) stage.innerHTML = '';
    pointers.clear(); downAt.clear();
    gyroOn = false; gyroBase = null; gyroPauseUntil = 0; auto = false;
    lastW = 0; lastH = 0;
    renderer = composer = scene = camera = root = inverse = uniforms = stage = null;
  },
  setAuto(v) { auto = !!v; return auto; },
  toggleAuto() { this.setAuto(!auto); return auto; },
  setGyro(v) { gyroOn = !!v; gyroBase = null; gyroPauseUntil = 0; return gyroOn; },
  toggleGyro() { return this.setGyro(!gyroOn); },
  async requestGyro() {
    if (typeof DeviceOrientationEvent === 'undefined') return false;
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      const r = await DeviceOrientationEvent.requestPermission();
      if (r !== 'granted') return false;
    }
    return this.setGyro(true);
  },
  flip() {
    const toB = !this.getState().flipped;
    this.setAuto(false); gyroBase = null;
    targetX = 0;
    targetY = toB ? THREE.MathUtils.degToRad((config?.lenticular?.flipAngle ?? 18) * 1.2) : 0;
    return toB;
  },
  reset() {
    targetX = 0; targetY = 0; targetZoom = 1;
    this.setAuto(false); gyroBase = null; resize();
    const l = config?.lenticular || {}, fx = config?.effects || {};
    const defs = { uFlip: l.flipAngle ?? 18, uSoft: l.softness ?? .22, uSweep: l.sweep ?? 4, uPitch: l.pitch ?? 120, uStripe: l.stripe ?? .22, uRefract: l.refract ?? .3, uDepth: l.depth ?? .03, uRidge: l.ridge ?? .5, uFoil: l.foil ?? .8, uParticles: fx.particles ?? .8, uGlow: fx.glow ?? .7 };
    Object.keys(defs).forEach(k => { if (uniforms && uniforms[k]) uniforms[k].value = defs[k]; });
    return this.getState();
  },
  setParam(name, value) { if (uniforms && uniforms[name]) { uniforms[name].value = Number(value); return uniforms[name].value; } return null; },
  getParam(name) { return uniforms && uniforms[name] ? uniforms[name].value : null; },
  getState() {
    const flip = config?.lenticular?.flipAngle ?? 18;
    return {
      rotationX, rotationY, targetX, targetY,
      flipped: Math.abs(targetY) > THREE.MathUtils.degToRad(flip) * .8,
      auto, gyroOn, targetZoom,
      frustum: camera ? { l: camera.left, r: camera.right, t: camera.top, b: camera.bottom } : null,
      card: { w: CARD_W, h: CARD_H, margin: FIT_MARGIN }
    };
  },
  resize,
  capture() {
    if (!renderer || !composer) return null;
    composer.render();
    return renderer.domElement.toDataURL('image/png');
  },
  applyTheme
};

window.HoloLentiViewer = HoloLentiViewer;
