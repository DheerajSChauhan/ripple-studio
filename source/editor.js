const $=id=>document.getElementById(id),ctx=new AudioContext(),buffers={},undo=[],redo=[],fields=['start','in','out','fi','fo','vol','pan'],colors=['#ad96ff','#5ddbc5','#fcaf84','#77baff','#fc8dbb']
let clips=[],sel=0,pos=0,scale=10,zoom=1,playing=false,base,nodes=[],busy=false
const length=c=>c.out-c.in,end=c=>c.start+length(c),total=()=>clips.reduce((v,c)=>Math.max(v,end(c)),0),clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),current=()=>clips[sel],fmt=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+(t%60).toFixed(2).padStart(5,'0')
for(let i=0;i<52;i++)$('waves').innerHTML+='<path d="M-50 '+(40+i*4)+' C145 '+(360-i*6)+' 140 '+(-110+i*9)+' 350 165 S760 '+(410-i*10)+' 1050 '+(40+i*4)+'" fill="none" stroke="hsl('+(250+i*.65)+' 92% 73% / .65)" stroke-width="1.3"/>'
let nextId=0,dirty=false
function warn(e){e.preventDefault();e.returnValue=true}
function changed(value=true){
 dirty=value
 window.removeEventListener('beforeunload',warn)
 if(dirty)window.addEventListener('beforeunload',warn)
 $('status').textContent=dirty?'Unsaved • This tab only':'On device only'
}
function releaseUnused(){
 const keep=new Set()
 for(const group of [clips,...undo,...redo])for(const clip of group)keep.add(clip.id)
 for(const key of Object.keys(buffers))if(!keep.has(key))delete buffers[key]
}
function pause(){if(playing)pos=clamp(ctx.currentTime-base,0,total());playing=false;nodes.forEach(n=>n.stop());nodes=[];gates.forEach(g=>g.disconnect());gates.clear();levelsLive.clear();feedbackNodes.splice(0).forEach(node=>node.disconnect());$('play').textContent='▶'}
function snapshot(){pause();undo.push(structuredClone(clips));if(undo.length>80)undo.shift();redo.length=0}
function commit(){releaseUnused();draw();changed(clips.length>0)}
function historyMove(a,b){if(!a.length||busy)return;pause();b.push(clips);clips=a.pop();sel=0;commit()}
$('undo').onclick=()=>historyMove(undo,redo);$('redo').onclick=()=>historyMove(redo,undo)
function normalize(c){c.start=Math.max(0,c.start);c.in=clamp(c.in,0,buffers[c.id].duration-.001);c.out=clamp(c.out,c.in+.001,buffers[c.id].duration);c.fi=clamp(c.fi,0,length(c));c.fo=clamp(c.fo,0,length(c)-c.fi);c.vol=clamp(c.vol,0,200);c.pan=clamp(c.pan,-100,100)}
function wave(canvas,c){
 let w=canvas.width=Math.min(8192,Math.ceil(length(c)*scale)),h=canvas.height=120,g=canvas.getContext('2d'),b=buffers[c.id],data=b.getChannelData(0),step=length(c)*b.sampleRate/w
 g.fillStyle=c.color
 for(let x=0;x<w;x+=2){let m=0,k=Math.floor(c.in*b.sampleRate+x*step);for(let j=0;j<2*step;j+=Math.max(1,Math.floor(step/50)))m=Math.max(m,Math.abs(data[k+j]||0));g.fillRect(x,59-m*58,1.6,2+m*116)}

}

const speaker='<path d="M11 4 5 9H2v6h3l6 5z"/>'
const icons={
 mute:speaker+'<path d="M15 8q4 4 0 8M18 5q7 7 0 14"/>',
 silent:speaker+'<path d="m16 9 6 6m0-6-6 6"/>',
 solo:'<path d="M3 15v-3a9 9 0 1 1 18 0v3"/><rect x="3" y="12" width="5" height="9" rx="2"/><rect x="16" y="12" width="5" height="9" rx="2"/>'
}
function icon(btn,key,on,label){
 btn.innerHTML='<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+icons[on&&key==='mute'?'silent':key]+'</svg>'
 btn.title=label;btn.setAttribute('aria-label',label);btn.setAttribute('aria-pressed',!!on)
 btn.classList.toggle('silent',key==='mute'&&!!on)
 btn.classList.toggle('isolated',key==='solo'&&!!on)
}
let monitoringMuted=false
const gates=new Map()
function audible(c,solo){return !c.mute&&(!solo||!!c.solo)}
function mixChange(i,key){
 if(busy||!clips.length)return
 undo.push(structuredClone(clips));if(undo.length>80)undo.shift();redo.length=0
 if(key){
  sel=i;let c=clips[i];c[key]=!c[key]
  if(c[key])c[key==='mute'?'solo':'mute']=false
 }else clips.forEach(c=>{c.mute=false;c.solo=false})
 const solo=clips.some(c=>c.solo)
 gates.forEach((g,c)=>g.gain.setTargetAtTime(+audible(c,solo),ctx.currentTime,.004))
 commit()
}
function mixButton(btn,c,i,key){
 const label=key==='mute'?(c?.mute?'Unmute':'Mute'):(c?.solo?'Disable solo':'Solo')
 icon(btn,key,c?.[key],label+' '+(c?.name||'selected clip'))
 btn.disabled=!c
 btn.onclick=()=>mixChange(i,key)
}

function nextLane(){return clips.reduce((n,c)=>Math.max(n,(c.lane??-1)+1),0)}
function laneLayout(){
 let lanes=new Map()
 for(const c of [...clips].sort((a,b)=>a.lane-b.lane||a.start-b.start)){
  let entry=lanes.get(c.lane)
  if(!entry){
   const row=document.createElement('div')
   row.className='row';row.dataset.lane=c.lane
   $('rows').append(row)
   entry={row,ends:[],levels:new Map()};lanes.set(c.lane,entry)
  }
  let level=entry.ends.findIndex(t=>t<=c.start+1e-7)
  if(level<0)level=entry.ends.length
  entry.ends[level]=end(c);entry.levels.set(c,level)
  entry.row.style.height=108*entry.ends.length+'px'
 }
 if(clips.length){
  const extra=document.createElement('div')
  extra.className='row extra';extra.dataset.lane=nextLane()
  extra.innerHTML='<span>＋ Drop on a new lane</span>'
  $('rows').append(extra)
 }
 return lanes
}
function pointTime(e){return clamp((e.clientX-$('board').getBoundingClientRect().left)/scale,0,total())}
function targetLane(e){
 return [...$('rows').children].find(row=>{
  const r=row.getBoundingClientRect()
  return e.clientY>=r.top&&e.clientY<r.bottom
 })
}
function clearDrop(){
 document.querySelectorAll('.destination').forEach(el=>el.classList.remove('destination'))
 $('dropmark')?.remove()
}
function preview(row,t){
 clearDrop()
 if(!row)return
 row.classList.add('destination')
 const mark=document.createElement('div')
 mark.id='dropmark';mark.style.left=t*scale+'px'
 mark.dataset.time=fmt(t);row.append(mark)
}
const levelsLive=new Map(),feedbackNodes=[]
function remember(){
 undo.push(structuredClone(clips));if(undo.length>80)undo.shift();redo.length=0
}
function handles(el,c,i){
 el.insertAdjacentHTML('beforeend','<svg class="curve" viewBox="0 0 100 60" preserveAspectRatio="none"><path/></svg><div class="grip fi" title="Drag right for fade in"></div><div class="grip fo" title="Drag left for fade out"></div><div class="grip vol" title="Drag up or down for volume"></div><output class="hint"></output>')
 const q=k=>el.querySelector('.'+k)
 function paint(){
  const a=100*c.fi/length(c),b=100-100*c.fo/length(c)
  q('curve').firstChild.setAttribute('d','M0 60 L'+a+' 1 H'+b+' L100 60')
  q('fi').style.left='clamp(15px,'+a+'%,calc(100% - 27px))'
  q('fo').style.left='clamp(27px,'+b+'%,calc(100% - 15px))';q('fo').style.top=(b-a)*el.clientWidth/100<16?'12px':'28px'
  q('vol').style.top=(86-c.vol*.20)+'px'
 }
 paint()
 for(const k of ['fi','fo','vol']){
  const grip=q(k)
  grip.onpointerdown=e=>{
   if(e.altKey||e.button!==0||busy)return
   e.stopPropagation();e.preventDefault()
   const initial=c[k],resume=playing&&k!=='vol'
   if(resume)pause()
   sel=i;let moved=false
   grip.setPointerCapture(e.pointerId)
   grip.onpointermove=v=>{
    const dx=v.clientX-e.clientX,dy=e.clientY-v.clientY
    if(!moved){if(Math.abs(k==='vol'?dy:dx)<1)return;remember();moved=true}
    if(k==='vol'){
     c.vol=clamp(Math.round(initial+dy*(v.shiftKey?1:5)),0,200)
     levelsLive.get(c)?.gain.setTargetAtTime(c.vol/100,ctx.currentTime,.008)
    }else{
     c[k]=clamp(initial+(k==='fi'?dx:-dx)/scale,0,length(c)-c[k==='fi'?'fo':'fi'])
    }
    paint()
    $(k).value=+c[k].toFixed(4)
    const tip=q('hint')
    tip.textContent=k==='vol'?c.vol+'%':(k==='fi'?'In ':'Out ')+c[k].toFixed(2)+' s'
    tip.style.left=clamp(v.clientX-el.getBoundingClientRect().left-34,2,el.clientWidth-80)+'px'
   }
   grip.onlostpointercapture=()=>{
    grip.onpointermove=grip.onlostpointercapture=null
    moved?commit():draw()
    if(resume&&pos<total())play()
   }
  }
 }
}
const presets={'Reset':[0,0,0,0,0,0],'Warm':[4,1,-2,25,0,6],'Clarity':[-2,2,4,35,0,0],'Wide room':[0,0,2,10,8,32],'Echo':[-2,0,1,0,35,12]}
function effects(ac,input,output,c){
 if(!c.fx||c.bypass||!c.fx.some(Boolean)){input.connect(output);return}
 let tail=input
 const [lo,mid,hi,comp,echo,room]=c.fx
 ;[lo,mid,hi].forEach((gain,i)=>{
  if(!gain)return
  const filter=ac.createBiquadFilter()
  filter.type=['lowshelf','peaking','highshelf'][i]
  filter.frequency.value=[160,1200,6000][i];filter.gain.value=gain
  tail.connect(filter);tail=filter
 })
 if(comp){
  const unit=ac.createDynamicsCompressor()
  unit.threshold.value=-6-comp*.32;unit.ratio.value=1+comp*.09
  unit.attack.value=.012;unit.release.value=.18
  tail.connect(unit);tail=unit
 }
 tail.connect(output)
 function tap(seconds,amt){
  const delay=ac.createDelay(2),gain=ac.createGain()
  delay.delayTime.value=seconds;gain.gain.value=amt
  tail.connect(delay).connect(gain).connect(output)
 }
 if(echo)for(let n=1;n<=4;n++)tap(.285*n,echo/100*.48**(n-1))
 if(room){
  const wet=ac.createGain();wet.gain.value=room/100
  wet.connect(output)
  for(const seconds of [.0297,.0371,.0411,.0437]){
   const d=ac.createDelay(),fb=ac.createGain(),tone=ac.createBiquadFilter(),send=ac.createGain()
   d.delayTime.value=seconds;fb.gain.value=.73;tone.frequency.value=4200;send.gain.value=.22
   tail.connect(send).connect(d).connect(tone).connect(fb).connect(d)
   tone.connect(wet);if(ac===ctx)feedbackNodes.push(fb)
  }
 }
}
function showFX(){
 const c=current()
 $('fxname').textContent=c.name
 $('bypass').classList.toggle('on',!!c.bypass)
 $('bypass').setAttribute('aria-pressed',!!c.bypass)
 $('knobs').querySelectorAll('input').forEach((el,i)=>{
  el.value=c.fx?.[i]??0;el.oninput()
 })
}
function applyFX(change){
 const resume=playing
 snapshot();change(current());commit();showFX()
 if(resume)play()
}
for(const [name,values] of Object.entries(presets)){
 const b=document.createElement('button');b.textContent=name
 b.onclick=()=>applyFX(c=>{c.fx=[...values];c.bypass=false})
 $('presets').append(b)
}
;['Bass','Mid','Treble','Compression','Delay','Reverb'].forEach((name,i)=>{
 const label=document.createElement('label')
 label.innerHTML=name+'<input type="range" min="'+(i<3?-12:0)+'" max="'+(i<3?12:100)+'"><output></output>'
 const input=label.querySelector('input')
 input.oninput=()=>label.lastChild.textContent=input.value+(i<3?' dB':'%')
 input.onchange=()=>applyFX(c=>{c.fx=[...(c.fx||presets.Reset)];c.fx[i]=+input.value;c.bypass=false})
 $('knobs').append(label)
})
$('fx').onclick=()=>{showFX();$('rack').showModal()}
$('done').onclick=()=>$('rack').close()
$('listen').onclick=()=>{if(!playing&&(pos<current().start||pos>=end(current())))pos=current().start;play()}
$('bypass').onclick=()=>applyFX(c=>c.bypass=!c.bypass)

function draw(){
 sel=clamp(sel,0,Math.max(0,clips.length-1));pos=Math.min(pos,total())
 if(!clips.length)zoom=1; $('level').textContent=+zoom.toFixed(2)+'×';let t=total(),width=$('scroll').clientWidth*zoom
 scale=width/Math.max(1,t||60);$('board').style.width=width+'px'
 $('empty').style.display=clips.length?'none':'grid';$('count').textContent=clips.length+' clips'
 $('ruler').innerHTML=''
 let tick=[.01,.05,.1,.25,.5,1,2,5,10,15,30,60,120,300,600,1800,3600].find(n=>n*scale>=76)||7200
 let marks='';for(let x=0;x*scale<width;x+=tick)marks+='<em style="left:'+x*scale+'px">'+fmt(x).slice(0,tick>=1?-3:undefined)+'</em>'
 $('ruler').innerHTML=marks; $('rows').replaceChildren()
 const soloActive=clips.some(c=>c.solo)
 $('clear').hidden=!clips.some(c=>c.mute||c.solo)
 for(const key of ['mute','solo'])mixButton($(key),current(),sel,key)
 const lanes=laneLayout()
 clips.forEach((c,i)=>{
 const {row,levels}=lanes.get(c.lane)
 row.insertAdjacentHTML('beforeend','<div class="clip"><div class="title"><button title="Mute">M</button><button title="Solo">S</button><div></div></div><canvas></canvas><div class="edge"></div><div class="edge right"></div></div>')
 let el=row.lastChild;el.style.cssText='top:'+(6+108*levels.get(c))+'px;'+'color:'+c.color+';left:'+c.start*scale+'px;width:'+Math.max(4,length(c)*scale)+'px;opacity:'+(audible(c,soloActive)?1:.68)
 if(i===sel)el.classList.add('active')
 el.querySelector('.title div').textContent=c.name
 el.querySelectorAll('button').forEach((btn,j)=>mixButton(btn,c,i,j?'solo':'mute'))
 wave(el.querySelector('canvas'),c);handles(el,c,i)
 el.onpointerdown=e=>{
 if(e.button!==0||e.target.closest('button')||busy||e.altKey)return
 pause();sel=i;let x=e.clientX+viewport.scrollLeft,y=e.clientY,old={...c},changed=false,edge=e.target.classList.contains('edge'),right=e.target.classList.contains('right')
 el.setPointerCapture(e.pointerId)
 el.onpointermove=v=>{
 let dx=(v.clientX+viewport.scrollLeft-x)/scale
 if(!changed&&Math.abs(dx*scale)<3&&(edge||Math.abs(v.clientY-y)<4))return
 if(!changed)snapshot();changed=true
 if(right)c.out=old.out+dx
 else if(edge){dx=clamp(dx,-Math.min(old.in,old.start),length(old)-.01);c.start=old.start+dx;c.in=old.in+dx}
 else {
  c.start=Math.max(0,old.start+dx)
  const dest=targetLane(v)
  c.lane=dest?Number(dest.dataset.lane):old.lane
  preview(dest,c.start)
  el.style.transform='translateY('+(v.clientY-y)+'px)'
  el.style.zIndex=5;el.style.opacity=.75
 }
 normalize(c);el.style.left=c.start*scale+'px';el.style.width=length(c)*scale+'px'
 }
 el.onpointerup=el.onpointercancel=()=>{el.onpointermove=null;clearDrop();changed?commit():draw()}
 }
 })
 $('fx').classList.toggle('on',!!current()?.fx?.some(Boolean)&&!current()?.bypass); $('settings').disabled=!current();$('selected').textContent=current()?.name||'Select a clip to edit'
 fields.forEach(k=>$(k).value=current()?+current()[k].toFixed(4):'')
 for(let k of ['split','all','delete','play','export','arrange','plus','minus','fit'])$(k).disabled=!clips.length||busy
 $('undo').disabled=!undo.length;$('redo').disabled=!redo.length
 $('duration').textContent='/　'+fmt(t);time()
}
const cap=document.createElement('div')
cap.id='cap'
$('line').append(cap)
function time(){
 const label=fmt(pos),x=pos*scale
 $('clock').textContent=label
 $('line').style.left=Math.min(x,Math.max(0,$('board').clientWidth-2))+'px'
 cap.dataset.time=label
 cap.classList.toggle('flip',x-$('scroll').scrollLeft>$('scroll').clientWidth-100)
}
fields.forEach(k=>{let el=$(k);el.type='number';el.step='any';el.onchange=()=>{snapshot();current()[k]=Number(el.value);normalize(current());commit()}})
$('copy').onclick=()=>{snapshot();clips.splice(sel+1,0,{...current(),start:end(current())});sel++;commit()}
$('delete').onclick=()=>{snapshot();clips.splice(sel,1);commit()}
function split(all){
 pause();let next=[],cut=false
 clips.forEach((c,i)=>{
 if((all||i===sel)&&pos>c.start+.001&&pos<end(c)-.001){
 let at=c.in+pos-c.start,a={...c,out:at,fo:0},b={...c,start:pos,in:at,fi:0};normalize(a);normalize(b);next.push(a,b);cut=true
 }else next.push(c)})
 if(!cut)return alert('Click the ruler inside '+(all?'a clip':'the selected clip')+' first.')
 snapshot();clips=next;commit()
}
$('split').onclick=()=>split(false);$('all').onclick=()=>split(true)
function arrange(){clips.forEach((c,i)=>{let prev=clips[i-1],seq=$('mode').selectedIndex;c.fo=c.fi=c.start=0;if(seq&&prev){let d=Math.max(0,Math.min(+$('cross').value,length(prev)/2,length(c)/2));c.start=end(prev)-d;c.fi=prev.fo=d}})}
$('arrange').onclick=()=>{snapshot();arrange();commit()}

$('ruler').title='Drag to seek • Alt + drag to pan'
$('scroll').addEventListener('pointerdown',e=>{
 if(!clips.length||busy)return
 const pan=e.button===1||e.altKey||(!e.target.closest('#ruler,.clip')&&e.target.closest('.row'))
 if(!pan&&(!e.target.closest('#ruler')||e.button!==0))return
 e.preventDefault()
 const area=$('scroll'),x=e.clientX,left=area.scrollLeft,resume=playing
 area.setPointerCapture(e.pointerId)
 let pointer=x,raf=0,last=performance.now(),fraction=0
 function update(){
  const right=area.clientWidth
  const local=pointer-area.getBoundingClientRect().left
  pos=clamp((area.scrollLeft+clamp(local,0,right))/scale,0,total())
  time()
  return local
 }
 function followEdge(now){
  const dt=clamp(now-last,0,50)/1000
  last=now
  const local=pointer-area.getBoundingClientRect().left
  const width=area.clientWidth,zone=Math.min(56,width/5)
  const speed=clamp((local-width+zone)/zone,0,1)-clamp((zone-local)/zone,0,1)
  if(speed){
   const pixels=fraction+speed*width*1.15*dt
   fraction=pixels-Math.trunc(pixels)
   area.scrollLeft+=Math.trunc(pixels)
   update()
  }
  raf=requestAnimationFrame(followEdge)
 }
 function move(v){
  if(v.pointerId!==e.pointerId)return
  pointer=v.clientX
  if(pan){area.scrollLeft=left+x-pointer;return}
  update()
 }
 if(!pan){
  pause()
  area.classList.add('scrubbing')
  raf=requestAnimationFrame(followEdge)
 }
 area.style.cursor=pan?'grabbing':'ew-resize'
 move(e)
 area.onpointermove=move
 function finish(v){
  if(v.pointerId!==undefined&&v.pointerId!==e.pointerId)return
  cancelAnimationFrame(raf)
  area.onpointermove=area.onlostpointercapture=area.onpointerup=area.onpointercancel=null
  window.removeEventListener('blur',finish)
  area.classList.remove('scrubbing')
  area.style.cursor=''
  if(!pan&&resume&&pos<total())play()
 }
 area.onlostpointercapture=area.onpointerup=area.onpointercancel=finish
 window.addEventListener('blur',finish)
},true)


const viewport=$('scroll')
let follow=false
$('follow').onclick=()=>{
 follow=!follow
 $('follow').classList.toggle('on',follow)
 $('follow').setAttribute('aria-pressed',follow)
 if(follow)reveal()
}
function reveal(){
 const x=pos*scale-viewport.scrollLeft
 if(x<0||x>viewport.clientWidth-6)viewport.scrollLeft=pos*scale-viewport.clientWidth*.2
}
function zoomTo(value,x){
 if(!clips.length||busy)return
 const next=clamp(value,1,128)
 if(next===zoom)return
 const head=pos*scale-viewport.scrollLeft
 x??=head>=0&&head<viewport.clientWidth?head:viewport.clientWidth/2
 const anchor=(viewport.scrollLeft+x)/scale
 zoom=next
 draw()
 viewport.scrollLeft=anchor*scale-x
}
viewport.addEventListener('wheel',e=>{
 if(!clips.length||busy)return
 const delta=(e.deltaY||e.deltaX)*(e.deltaMode===1?16:e.deltaMode===2?viewport.clientWidth:1)
 if(e.ctrlKey||e.metaKey){
  e.preventDefault()
  zoomTo(zoom*2**(-clamp(delta,-240,240)/300),e.clientX-viewport.getBoundingClientRect().left)
 }else if(e.shiftKey){
  e.preventDefault()
  viewport.scrollLeft+=delta
 }
},{passive:false})
$('plus').onclick=()=>zoomTo(zoom*2)
$('minus').onclick=()=>zoomTo(zoom/2)
$('fit').onclick=()=>zoomTo(1)
function seek(t){
 const resume=playing
 pause();pos=clamp(t,0,total());time();reveal()
 if(resume&&pos<total())play()
}

$('help').onclick=()=>document.querySelector('dialog').showModal()
$('name').onchange=()=>changed(!!clips.length)
function lock(value){busy=value;document.querySelector('main').inert=value;$('add').disabled=$('reset').disabled=$('master').disabled=$('name').disabled=value;draw()}
async function load(files,drop){
 let at=drop?.time??0
 if(busy||!files.length)return
 lock(true);let failed=[],added=0;const previous=dirty;changed()
 for(let f of files){
 $('state').textContent='Importing '+(files.indexOf(f)+1)+' / '+files.length
 try{
 let b=await ctx.decodeAudioData(await f.arrayBuffer())
 if(!b.length||!Number.isFinite(b.duration)||b.duration<.001)throw Error('Empty audio')
 if(!added)snapshot()
 added++
 const id='clip-'+(++nextId)
 buffers[id]=b;sel=clips.length;clips.push({id,lane:drop?.lane??nextLane(),name:f.name,start:at,in:0,out:b.duration,fi:0,fo:0,vol:100,pan:0,color:colors[sel%colors.length]});if(drop)at+=b.duration
 }catch{failed.push(f.name)}
 }
 if(added&&!drop&&$('mode').selectedIndex)arrange()
 releaseUnused();lock(false);changed(previous||added>0);$('state').textContent='●　Ready'
 if(failed.length)alert('Could not import '+failed.join(', ')+'. Check the audio format or available memory.')
}
$('add').onclick=$('browse').onclick=()=>$('files').click()
$('files').onchange=e=>{load([...e.target.files]);e.target.value=''}
window.ondragover=e=>{
 e.preventDefault()
 if(!busy)preview(e.target.closest('#scroll')?targetLane(e):null,pointTime(e))
}
window.ondragleave=e=>{if(!e.relatedTarget)clearDrop()}
window.ondrop=e=>{
 e.preventDefault()
 const row=e.target.closest('#scroll')&&targetLane(e)
 clearDrop()
 load([...e.dataTransfer.files],row?{lane:Number(row.dataset.lane),time:pointTime(e)}:null)
}
let master=ctx.createGain();master.connect(ctx.destination)
$('clear').onclick=()=>mixChange()
$('master').oninput=()=>{
 master.gain.setTargetAtTime(monitoringMuted?0:$('master').value/100,ctx.currentTime,.005)
 icon($('monitor'),'mute',monitoringMuted,monitoringMuted?'Unmute playback (Shift + M)':'Mute playback only (Shift + M)')
 $('percent').textContent=monitoringMuted?'Muted':$('master').value+'%'
}
$('monitor').onclick=()=>{monitoringMuted=!monitoringMuted;$('master').oninput()}
$('master').onchange=()=>changed(!!clips.length)
function schedule(ac,dest,from,now){
 let solo=clips.some(c=>c.solo),sources=[]
 for(let c of clips){
 if(end(c)<=from||ac!==ctx&&!audible(c,solo))continue
 let s=ac.createBufferSource(),g=ac.createGain(),p=ac.createStereoPanner(),d=length(c),offset=Math.max(0,from-c.start),when=now+Math.max(0,c.start-from)
 s.buffer=buffers[c.id];const level=ac.createGain();level.gain.value=c.vol/100;s.connect(g).connect(level);effects(ac,level,p,c);if(ac===ctx)levelsLive.set(c,level)
 if(ac===ctx){
  const gate=ac.createGain();gate.gain.value=+audible(c,solo);gates.set(c,gate);p.connect(gate).connect(dest)
 }else p.connect(dest);
 p.pan.value=c.pan/100
 let v=1
 g.gain.setValueAtTime(v*Math.min(1,c.fi?offset/c.fi:1,c.fo?(d-offset)/c.fo:1),when)
 if(c.fi>offset)g.gain.linearRampToValueAtTime(v,when+c.fi-offset)
 if(c.fo){if(d-c.fo>offset)g.gain.setValueAtTime(v,when+d-c.fo-offset);g.gain.linearRampToValueAtTime(0,when+d-offset)}
 s.start(when,c.in+offset,d-offset);sources.push(s)
 }return sources
}
function play(){
 if(playing)return pause()
 if(!clips.length||busy)return
 ctx.resume();if(pos>=total())pos=0
 let now=ctx.currentTime+.04;base=now-pos;nodes=schedule(ctx,master,pos,now);playing=true;$('play').textContent='Ⅱ'
}
function frame(){if($('rack').open&&$('listen').textContent!==(playing?'Pause':'Play'))$('listen').textContent=playing?'Pause':'Play';if(playing){pos=Math.max(0,ctx.currentTime-base);if(pos>=total())pause();time();if(follow)reveal()}requestAnimationFrame(frame)}frame()
$('play').onclick=play;$('stop').onclick=()=>{pause();pos=0;time();reveal()};$('home').onclick=()=>{let r=playing;$('stop').click();if(r)play()}
window.onkeydown=e=>{
 if(busy||e.target.matches('input,select,textarea')||document.querySelector('dialog[open]')||e.altKey)return
 const k=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey
 if(mod){
  if(k!=='z'&&k!=='y')return
  e.preventDefault();$(k==='y'||e.shiftKey?'redo':'undo').click();return
 }
 const step=e.shiftKey?.1:1
 const actions={m:()=>$(e.shiftKey?'monitor':'mute').click(),' ':play,'+':()=>zoomTo(zoom*2),'=':()=>zoomTo(zoom*2),'-':()=>zoomTo(zoom/2),f:()=>zoomTo(1),
 arrowleft:()=>seek(pos-step),arrowright:()=>seek(pos+step),home:()=>seek(0),end:()=>seek(total()),
 s:()=>$(e.shiftKey?'all':'split').click(),delete:()=>$('delete').click()}
 if(Object.hasOwn(actions,k)){e.preventDefault();if(!e.repeat||k.startsWith('arrow'))actions[k]()}
}
function wav(b){
 let size=b.length*4,buf=new ArrayBuffer(44+size),v=new DataView(buf),str=(i,s)=>[...s].forEach((c,j)=>v.setUint8(i+j,c.charCodeAt(0))),u=(i,n)=>v.setUint32(i,n,true)
 str(0,'RIFF');u(4,size+36);str(8,'WAVEfmt ');u(16,16);u(20,131073);u(24,b.sampleRate);u(28,b.sampleRate*4);u(32,1048580);str(36,'data');u(40,size)
 for(let j=0;j<2;j++){let a=b.getChannelData(j);for(let i=0;i<a.length;i++)v.setInt16(44+i*4+j*2,clamp(a[i],-1,1)*32767,true)}
 return new Blob([buf],{type:'audio/wav'})
}
$('export').onclick=async()=>{
 pause();lock(true);$('state').textContent='Rendering…'
 try{
 let ac=new OfflineAudioContext(2,Math.ceil(total()*44100),44100),g=ac.createGain();g.gain.value=$('master').value/100;g.connect(ac.destination);schedule(ac,g,0,0)
 let a=document.createElement('a');a.href=URL.createObjectURL(wav(await ac.startRendering()));a.download=($('name').value||'Ripple')+'.wav';a.click();changed(false);setTimeout(()=>URL.revokeObjectURL(a.href),60000)
 }catch(e){alert('Export failed. Try a shorter mix. '+e.message)}
 finally{lock(false);$('state').textContent='●　Ready'}
}
window.onresize=draw
$('guideDone').onclick=()=>document.querySelector('dialog').close()
$('reset').onclick=()=>{
 if(busy||((clips.length||undo.length||redo.length)&&!confirm('Clear this mix and all undo history? Export a WAV first if you want to keep the audio.')))return
 pause();clips=[];undo.length=redo.length=0;sel=pos=0;zoom=1
 releaseUnused();$('name').value='Untitled mix';$('master').value=85;monitoringMuted=false
 $('mode').selectedIndex=0;$('cross').value=3;$('master').oninput();changed(false);draw()
}
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
$('master').oninput();changed(false);draw()
