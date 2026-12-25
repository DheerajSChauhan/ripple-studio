import * as THREE from 'three'

const body=document.body, panel=document.querySelector('main')
const button=document.createElement('button')
button.id='motion'
$('help').before(button)
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
let enabled=!reduced.matches
function preference(){
 body.classList.toggle('motion',enabled)
 button.textContent=enabled?'✧ Motion':'Motion off'
 button.title='Toggle animations'
 button.setAttribute('aria-pressed',String(enabled))
}
button.onclick=()=>{enabled=!enabled;preference()}
reduced.onchange=()=>{enabled=!reduced.matches&&localStorage.rippleMotion!=='off';preference()}
preference()
const analyser=ctx.createAnalyser()
analyser.fftSize=512
master.connect(analyser)
const bins=new Uint8Array(analyser.frequencyBinCount)
let renderer
try{
 const canvas=document.createElement('canvas')
 const gl=canvas.getContext('webgl2',{alpha:true,antialias:true})
 if(gl)renderer=new THREE.WebGLRenderer({canvas,context:gl,alpha:true,antialias:true})
}catch{}
const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,20)
camera.position.z=4
const uniforms={clockT:{value:0},energy:{value:0},pointer:{value:new THREE.Vector2()},loaded:{value:0}}
if(renderer){
 const canvas=renderer.domElement
 canvas.id='aurora';canvas.setAttribute('aria-hidden','true')
 panel.prepend(canvas)
 function size(){
  const rect=viewport.getBoundingClientRect(),box=panel.getBoundingClientRect()
  canvas.style.top=(rect.top-box.top-1)+'px'
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.6))
  renderer.setSize(viewport.clientWidth,viewport.clientHeight)
 }
 new ResizeObserver(size).observe(viewport);size()
 const vertexShader=`
 uniform float clockT,energy,loaded;
 uniform vec2 pointer;
 varying vec4 tint;
 void main(){
 float x=position.x,b=position.y,d=position.z;
 float t=clockT*.68;
 float phase=x*5.+b*2.4+t+pointer.x*.65;
 float y=.37*sin(phase)+.16*cos(8.*x-t*1.35+b)+b*.24;
 y+=.17*sin(3.*x+t*.7)+pointer.y*.18+energy*.16*sin(x*16.+t*4.);
 y+=d*.06*sin(phase*3.);
 vec3 purple=vec3(.60,.37,1.);
 vec3 color=mix(vec3(.19,.83,.98),purple,smoothstep(-1.,-.18,x));
 color=mix(color,vec3(1.,.30,.68),smoothstep(.3,1.,x));
 float veil=mix(.07,1.,smoothstep(.18,.72,abs(x)));
 tint=vec4(color,(.24+energy*.17+d*.34)*mix(veil,.55,loaded));
 gl_Position=projectionMatrix*modelViewMatrix*vec4(x,y,b*.6,1.);
 gl_PointSize=1.8+1.6*cos(phase*7.)+energy;
 }`
 for(const dots of [false,true]){
  const vertices=[]
  if(dots){
   for(let i=0;i<650;i++)vertices.push(Math.random()*2-1,Math.random()*2-1,1)
  }else{
   for(let i=0;i<52;i++)for(let j=0;j<220;j++)vertices.push(j/110-1,i/25.5-1,0,(j+1)/110-1,i/25.5-1,0)
  }
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  const material=new THREE.ShaderMaterial({uniforms,vertexShader,fragmentShader:'varying vec4 tint;void main(){gl_FragColor=tint;}',transparent:true,depthWrite:false,blending:THREE.AdditiveBlending})
  scene.add(dots?new THREE.Points(geometry,material):new THREE.LineSegments(geometry,material))
 }
 canvas.addEventListener('webglcontextlost',()=>body.classList.remove('webgl'))
 canvas.addEventListener('webglcontextrestored',()=>body.classList.add('webgl'))
 body.classList.add('webgl')
}
const aim=new THREE.Vector2()
window.addEventListener('pointermove',e=>aim.set(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2))
let last=0,beat=0
function animate(now){
 requestAnimationFrame(animate)
 if(now-last<32)return
 const dt=Math.min(.08,(now-last)/1000);last=now
 body.classList.toggle('running',playing)
 body.classList.toggle('populated',!!clips.length)
 if(!enabled||document.hidden)return
 let level=0
 if(playing){
  analyser.getByteFrequencyData(bins)
  for(let i=1;i<18;i++)level+=bins[i]/4335
 }
 beat+=(level-beat)*.24
 uniforms.energy.value=beat
 uniforms.clockT.value+=dt*(.68+beat*1.6)
 uniforms.pointer.value.lerp(aim,.06)
 uniforms.loaded.value=clips.length?1:0
 if(playing)body.style.setProperty('--pulse',(6+beat*28)+'px')
 if(renderer)renderer.render(scene,camera)
}
requestAnimationFrame(animate)
