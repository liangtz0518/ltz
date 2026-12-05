import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';

const stage=document.querySelector('#stage'), loading=document.querySelector('#loading');
const $=id=>document.getElementById(id);
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
let renderer,composer,root,face,uniforms,config,auto=false,flipped=false;
let targetX=0.025,targetY=-0.13,targetZoom=1,rotationX=targetX,rotationY=targetY;
let last={x:0,y:0},lastTime=0,elapsed=0;
const pointers=new Map();
const downAt=new Map();
let pinchDist=0,lastTap={t:0,x:0,y:0};
let gyroOn=false,gyroBase=null;
const scene=new THREE.Scene();
const camera=new THREE.OrthographicCamera(-5,5,5.65,-5.65,.1,100); camera.position.set(0,0,20); camera.lookAt(0,0,0);
const vertex=`varying vec2 vUv;
void main(){vUv=vec2(uv.x,1.0-uv.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`;
const shared=`precision highp float;
varying vec2 vUv;
uniform float uTime,uFoil,uScale,uDepth,uBgDepth,uSafeScale;
uniform vec2 uSafeOffset;
uniform vec3 uView;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
vec3 spectrum(float t){t=fract(t);vec3 pink=vec3(1.,.32,.62),yellow=vec3(1.,.85,.32),blue=vec3(.22,.62,1.);if(t<.35)return mix(pink,yellow,t/.35);if(t<.7)return mix(yellow,blue,(t-.35)/.35);return mix(blue,vec3(1.),(t-.7)/.3);}
vec3 overlay(vec3 b,vec3 f){return mix(2.*b*f,1.-2.*(1.-b)*(1.-f),step(vec3(.5),b));}
float inside(vec2 p){return step(0.,p.x)*step(0.,p.y)*step(p.x,1.)*step(p.y,1.);}
vec2 parallax(vec2 p,float s,float d){return (p-.5)*s+.5+uView.xy/max(abs(uView.z),.35)*d*.14;}
float wave(vec2 p){vec2 a=p+uView.xy*2.4;return .5+.5*sin((a.x*.848-a.y*.530)*6.283*.55+7.*noise(a*1.5));}
float star(vec2 p){vec2 q=p*105.,id=floor(q),f=fract(q);float first=9.,second=9.;for(int y=-1;y<=1;y++){for(int x=-1;x<=1;x++){vec2 g=vec2(float(x),float(y));vec2 o=vec2(hash(id+g),hash(id+g+43.3));float d=length(g+o-f);if(d<first){second=first;first=d;}else second=min(second,d);}}float edge=1.-smoothstep(.01,.035,second-first);float sparse=step(.90,hash(id+8.8));float twinkle=pow(.5+.5*sin(uTime*1.8+hash(id)*30.+uView.x*27.+uView.y*21.),6.);return edge*sparse*twinkle;}
`;
const fragment=shared+`
uniform sampler2D tSubject,tBackground,tText,tLine;
void main(){
 vec2 uv=vUv;
 vec2 su=parallax(uv,uScale,uDepth)*uSafeScale+uSafeOffset;
 vec2 bu=parallax(uv,1.,uBgDepth);
 vec4 sub=texture2D(tSubject,clamp(su,0.,1.));sub.a*=inside(su);
 vec3 bg=texture2D(tBackground,clamp(bu,0.,1.)).rgb;
 float w=wave(uv); vec3 foil=spectrum(w*.8+noise(uv*5.)*.12);
 vec3 subject=mix(sub.rgb,overlay(sub.rgb,foil),uFoil*.28);
 bg=mix(bg,overlay(bg,foil),uFoil*.36);
 vec3 col=mix(bg,subject,sub.a);
 float sweep=pow(max(0.,sin((uv.x*.83+uv.y*.35+uView.x*1.8+uView.y*.9)*6.283)),12.);
 col+=foil*sweep*uFoil*.28;
 float line=1.-smoothstep(.06,.25,texture2D(tLine,clamp(su,0.,1.)).r);
 col+=vec3(1.,.94,.78)*line*inside(su)*sub.a*sweep*uFoil*.22;
 col+=vec3(.66,.86,1.)*star(bu)*uFoil*.65*(1.-sub.a*.7);
 vec4 text=texture2D(tText,uv);col=mix(col,text.rgb,text.a);
 gl_FragColor=vec4(pow(max(col,vec3(0.)),vec3(2.2)),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
const edgeFragment=shared+`void main(){vec3 col=mix(vec3(.55,.34,.1),spectrum(wave(vUv)),.65+uFoil*.2);gl_FragColor=vec4(col*.8+.14,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;
const backFragment=shared+`uniform sampler2D tBack;
void main(){vec4 art=texture2D(tBack,vec2(1.-vUv.x,vUv.y));vec2 p=vUv-.5;float filigree=.5+.5*sin(length(p*vec2(1.,1.5))*100.+noise(p*15.)*4.);vec3 col=mix(vec3(.025,.042,.064),vec3(.085,.092,.11),filigree*.35);float border=step(.465,max(abs(p.x),abs(p.y)));col=mix(col,spectrum(wave(vUv))*.55,border);col+=spectrum(wave(vUv))*uFoil*.08;col=mix(col,art.rgb,art.a);gl_FragColor=vec4(pow(col,vec3(2.2)),1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

/* ---------- 主题 ---------- */
function themeColors(){
 const dark=document.documentElement.dataset.theme!=='light';
 return dark
  ?{clear:0x0a0b0e,backBg:'rgba(13,15,20,.97)',backInk:'#e9dfc8',backSub:'#8b8f99',backBrand:'#d8b576'}
  :{clear:0xf3f1ea,backBg:'rgba(250,248,242,.97)',backInk:'#221f18',backSub:'#75705f',backBrand:'#9c7742'};
}
function backTexture(){
 const t=themeColors();
 const c=document.createElement('canvas');c.width=1024;c.height=1536;const ctx=c.getContext('2d');
 ctx.clearRect(0,0,1024,1536);ctx.fillStyle=t.backBg;ctx.fillRect(0,0,1024,1536);
 ctx.strokeStyle=t.backBrand;ctx.globalAlpha=.55;ctx.lineWidth=3;ctx.strokeRect(48,48,928,1440);ctx.globalAlpha=1;
 ctx.fillStyle=t.backBrand;ctx.textAlign='left';ctx.font='700 26px Arial, sans-serif';ctx.fillText('LTZ COLLECTION',86,118);
 ctx.fillStyle=t.backInk;ctx.font='800 82px Arial, sans-serif';wrapCanvasText(ctx,String(config.title||'CARD TITLE').toUpperCase(),86,670,850,88);
 ctx.fillStyle=t.backSub;ctx.font='600 21px Arial, sans-serif';ctx.fillText('EDITION '+String(config.edition||'001'),86,1418);
 const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.NoColorSpace;return tex;
}
function wrapCanvasText(ctx,text,x,y,maxWidth,lineHeight){
 const words=text.split(/\s+/);let line='';let row=0;
 for(const word of words){const probe=line?line+' '+word:word;if(ctx.measureText(probe).width>maxWidth&&line){ctx.fillText(line,x,y+row*lineHeight);line=word;row++;}else line=probe;}
 if(line)ctx.fillText(line,x,y+row*lineHeight);
}
function applyThemeToScene(){
 const t=themeColors();
 if(renderer)renderer.setClearColor(t.clear,1);
 if(uniforms&&config){const old=uniforms.tBack.value;uniforms.tBack.value=backTexture();if(old)old.dispose();}
}
window.__holoApplyTheme=applyThemeToScene;

/* ---------- 初始化 ---------- */
async function init(){
 config=window.__HOLO_CONFIG;
 if(!config)throw Error('Card configuration was not found.');
 for(const [id,key]of Object.entries({'card-title':'title','subtitle':'subtitle','edition':'edition'}))if(config[key]&&$(id))$(id).textContent=config[key];
 renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
 renderer.setClearColor(themeColors().clear,1);
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
 renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.NoToneMapping;renderer.toneMappingExposure=1;
 stage.append(renderer.domElement);
 composer=new EffectComposer(renderer);composer.addPass(new RenderPass(scene,camera));composer.addPass(new UnrealBloomPass(new THREE.Vector2(720,1000),.18,.35,1.0));composer.addPass(new OutputPass());
 const loader=new THREE.TextureLoader();const names=['subject','background','text','lineart'];
 const textures=await Promise.all(names.map(name=>loader.loadAsync(config.assets[name])));
 textures.forEach(t=>{t.colorSpace=THREE.NoColorSpace;t.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),8);});
 const prm=config.parameters||{};
 uniforms={tSubject:{value:textures[0]},tBackground:{value:textures[1]},tText:{value:textures[2]},tLine:{value:textures[3]},tBack:{value:backTexture()},uTime:{value:0},uView:{value:new THREE.Vector3(0,0,1)},uFoil:{value:prm.foil??.65},uScale:{value:prm.subjectScale??1.25},uDepth:{value:prm.subjectDepth??.4},uBgDepth:{value:prm.backgroundDepth??-.25},uSafeScale:{value:config.safeArea?.scale??1.12},uSafeOffset:{value:new THREE.Vector2(...(config.safeArea?.offset??[-.06,-.085]))}};
 const frontMat=new THREE.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:fragment,side:THREE.FrontSide});
 const edgeMat=new THREE.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:edgeFragment});
 const backMat=new THREE.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:backFragment});
 const goldMat=new THREE.MeshBasicMaterial({color:0xbfa26b});
 const gltf=await new GLTFLoader().loadAsync(config.assets.model);
 root=new THREE.Group();root.add(gltf.scene);scene.add(root);
 gltf.scene.traverse(ob=>{if(!ob.isMesh)return;const role=ob.material?.name;if(role==='web_front'){ob.material=frontMat;face=ob;}else if(role==='web_back')ob.material=backMat;else if(role==='web_gold')ob.material=goldMat;else if(role==='web_text')ob.visible=false;else ob.material=edgeMat;});
 if(!face)throw Error('The Blender model is missing the web_front material.');
 setupControls();new ResizeObserver(resize).observe(stage);resize();loading.remove();
 window.__holo={ready:true,config,renderer,root,uniforms,reset,modelSource:config.assets.model};
 renderer.setAnimationLoop(animate);
}
function resize(){const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h||!renderer)return;const aspect=w/h;const halfH=5.65/targetZoom;camera.left=-halfH*aspect;camera.right=halfH*aspect;camera.top=halfH;camera.bottom=-halfH;camera.updateProjectionMatrix();renderer.setSize(w,h);composer.setSize(w,h);}

/* ---------- 视角操作 ---------- */
function setAuto(value){auto=value;$('auto').setAttribute('aria-pressed',String(auto));}
function setGyro(value){
 gyroOn=value;gyroBase=null;
 $('gyro').setAttribute('aria-pressed',String(gyroOn));
}
async function toggleGyro(){
 if(gyroOn){setGyro(false);return;}
 try{
  if(typeof DeviceOrientationEvent==='undefined')throw new Error('unsupported');
  if(typeof DeviceOrientationEvent.requestPermission==='function'){
   const p=await DeviceOrientationEvent.requestPermission();
   if(p!=='granted')throw new Error('denied');
  }
  setAuto(false);setGyro(true);
 }catch(e){
  const b=$('gyro');b.style.borderColor='#c05353';
  setTimeout(()=>{b.style.borderColor='';},900);
 }
}
window.addEventListener('deviceorientation',e=>{
 if(!gyroOn||e.beta==null||e.gamma==null)return;
 if(!gyroBase)gyroBase={beta:e.beta,gamma:e.gamma};
 const base=flipped?Math.PI:0;
 targetY=base+THREE.MathUtils.clamp((e.gamma-gyroBase.gamma)*.016,-.6,.6);
 targetX=THREE.MathUtils.clamp((e.beta-gyroBase.beta)*.012,-.4,.4);
},true);

function reset(){
 targetX=.025;targetY=-.13;targetZoom=1;flipped=false;setAuto(false);setGyro(false);
 $('view-label').textContent='正面';
 const prm=config.parameters||{};
 const defs=[['foil','uFoil',prm.foil??.65],['scale','uScale',prm.subjectScale??1.25],['depth','uDepth',prm.subjectDepth??.4],['bg-depth','uBgDepth',prm.backgroundDepth??-.25]];
 for(const [id,name,val]of defs){const input=$(id);if(!input)continue;input.value=val;input.dispatchEvent(new Event('input',{bubbles:true}));}
 resize();
}
function flip(){
 flipped=!flipped;setAuto(false);
 targetY=flipped?Math.PI:0;targetX=0;
 $('view-label').textContent=flipped?'背面':'正面';
}

function setupControls(){
 for(const [id,name,label] of [['foil','uFoil','foil-value'],['scale','uScale','scale-value'],['depth','uDepth','depth-value'],['bg-depth','uBgDepth','bg-depth-value']]){
  const input=$(id);if(!input)continue;
  input.value=uniforms[name].value;
  const update=()=>{uniforms[name].value=Number(input.value);$(label).value=id==='foil'?Math.round(input.value*100)+'%':Number(input.value).toFixed(2);};
  input.addEventListener('input',update);update();
  input.dispatchEvent(new Event('input',{bubbles:true}));
 }

 /* 指针：单指拖动 / 双指缩放 / 双击翻面 */
 stage.addEventListener('pointerdown',e=>{
  if(e.button!==undefined&&e.button!==0&&e.pointerType==='mouse')return;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  downAt.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===1){setAuto(false);last={x:e.clientX,y:e.clientY};}
  if(pointers.size===2){const p=[...pointers.values()];pinchDist=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);}
  try{stage.setPointerCapture(e.pointerId);}catch(_){}
  stage.focus({preventScroll:true});
 });
 stage.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId))return;
  const prev=pointers.get(e.pointerId);
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===2){
   const p=[...pointers.values()];
   const d=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);
   if(pinchDist>0){targetZoom=THREE.MathUtils.clamp(targetZoom*(d/pinchDist),.82,1.18);resize();}
   pinchDist=d;return;
  }
  const dx=e.clientX-prev.x,dy=e.clientY-prev.y;
  const base=flipped?Math.PI:0;
  targetY=THREE.MathUtils.clamp(targetY+dx*.006,base-.65,base+.65);
  targetX=THREE.MathUtils.clamp(targetX+dy*.005,-.43,.43);
 });
 const up=e=>{
  const d0=downAt.get(e.pointerId);
  pointers.delete(e.pointerId);
  downAt.delete(e.pointerId);
  if(pointers.size<2)pinchDist=0;
  if(!d0)return;
  /* 双击翻面：相对按下点的位移小、间隔短 */
  const now=performance.now();
  const moved=Math.hypot(e.clientX-d0.x,e.clientY-d0.y);
  if(moved<8){
   const dt=now-lastTap.t;
   const d=Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y);
   if(dt<320&&d<32){flip();lastTap={t:0,x:0,y:0};return;}
   lastTap={t:now,x:e.clientX,y:e.clientY};
  }
 };
 stage.addEventListener('pointerup',up);
 stage.addEventListener('pointercancel',up);
 stage.addEventListener('lostpointercapture',up);

 stage.addEventListener('wheel',e=>{e.preventDefault();targetZoom=THREE.MathUtils.clamp(targetZoom-e.deltaY*.001,.82,1.18);resize();},{passive:false});
 stage.addEventListener('keydown',e=>{
  if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','f','F','r','R'].includes(e.key)){e.preventDefault();setAuto(false);}
  const base=flipped?Math.PI:0;
  if(e.key==='ArrowLeft')targetY-=.07;if(e.key==='ArrowRight')targetY+=.07;
  if(e.key==='ArrowUp')targetX-=.06;if(e.key==='ArrowDown')targetX+=.06;
  if(e.key.toLowerCase()==='f')flip();if(e.key.toLowerCase()==='r')reset();
  const currentBase=flipped?Math.PI:0;
  targetY=THREE.MathUtils.clamp(targetY,currentBase-.65,currentBase+.65);
  targetX=THREE.MathUtils.clamp(targetX,-.43,.43);
 });
 $('auto').onclick=()=>{if(flipped)flip();setAuto(!auto);};
 $('flip').onclick=flip;
 $('reset').onclick=reset;
 $('gyro').onclick=toggleGyro;
 $('save').onclick=()=>{try{composer.render();const a=document.createElement('a');a.download=(config.title||'card')+'-holographic.png';a.href=renderer.domElement.toDataURL('image/png');a.click();}catch(e){}};
}

function animate(now){
 const dt=Math.min((now-lastTime)/1000,.1)||0;lastTime=now;
 if(!document.hidden)elapsed+=dt;
 if(auto){targetY=Math.sin(elapsed*.65)*.38;targetX=Math.sin(elapsed*.85)*.12;}
 const ease=reduced?1:1-Math.exp(-dt*8);
 rotationX+=(targetX-rotationX)*ease;rotationY+=(targetY-rotationY)*ease;
 root.rotation.set(rotationX,rotationY,0);root.updateMatrixWorld(true);
 uniforms.uView.value.copy(camera.position).applyMatrix4(new THREE.Matrix4().copy(root.matrixWorld).invert()).normalize();
 uniforms.uTime.value=reduced&&!auto?0:elapsed;
 composer.render();
}
init().catch(error=>{
 console.error(error);
 loading.textContent='卡牌加载失败\n'+error.message;
 loading.setAttribute('role','alert');
 window.__holo={ready:false,error:error.message};
});
