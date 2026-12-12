import {geometry, trace, grips, canGrab, swipeHeading, guideEnds, imageView, zoomView, reflectedColor, GRIP_SCALE, REFERENCE} from './engine.mjs';
const $=s=>document.querySelector(s), cv=$('#board'), ctx=cv.getContext('2d'), frame=$('.frame');
const pathLayer=document.createElement('canvas'), paths=pathLayer.getContext('2d'), hide=$('#hide');
const zoomReadout=$('#zoomReadout'), zoomHeader=$('.zoomHeader'), brandLogo=$('#brandLogo');
const width=REFERENCE.width;
let heldPointer=null, heldKey=null;
const trajectoryOpacity=.7;
const firstReflectionRadius=36, reflectionRadius=12;
let height=REFERENCE.height, arena=geometry(width,height), image=null, ball=null, heading=null, drag=null, count=5, request=0;
let view={x:0,y:0,scale:1}, baseView=view, zoom=1, pinch=null, suppressTouchDrag=false;
let viewportWidth=0,viewportHeight=0,zoomAnchor=null;
const touches=new Map();
const maxCount=20;
const appShell=$('main');
// The canvas uses Pointer Events for taps and pinch zoom. Suppress native tap
// handling on the display surface, including beneath the logo and zoom badge.
appShell.addEventListener('touchend',event=>{
  if(event.cancelable&&!event.target.closest('button,input,label,a'))event.preventDefault();
},{passive:false,capture:true});
appShell.addEventListener('selectstart',event=>event.preventDefault());
appShell.addEventListener('contextmenu',event=>{
  if(event.pointerType!=='mouse')event.preventDefault();
});

function size(){
  const w=frame.clientWidth,h=frame.clientHeight,d=Math.min(devicePixelRatio||1,3);
  if(!w||!h)return;
  viewportWidth=w;viewportHeight=h;
  baseView=imageView(width,height,w,h,arena,{alignBottom:!!image});
  // Intermediate resize frames can clamp the pan position. Only a user pinch,
  // not a viewport resize, changes which image point we want at the center.
  view=zoomAnchor?zoomView(baseView,zoom,{x:w/2,y:h/2},zoomAnchor,width,height,w,h):baseView;
  if(pinch)beginPinch();
  cv.width=Math.max(1,Math.round(w*d));cv.height=Math.max(1,Math.round(h*d));
  pathLayer.width=cv.width;pathLayer.height=cv.height;
  paint();
}
function line(points,color,size){
  paths.beginPath();paths.moveTo(points[0].x,points[0].y);
  for(const p of points.slice(1))paths.lineTo(p.x,p.y);
  paths.strokeStyle=color;paths.lineWidth=size;paths.lineJoin='round';paths.lineCap='round';paths.stroke();
}
function ring(p,r,stroke,fill,thickness=5){
  ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);
  if(fill){ctx.fillStyle=fill;ctx.fill();}
  ctx.strokeStyle=stroke;ctx.lineWidth=thickness;ctx.stroke();
}
function drawBall(center,radius){
  const thickness=11;
  ctx.beginPath();ctx.arc(center.x,center.y,radius,0,Math.PI*2);
  ctx.fillStyle='#ff646924';ctx.fill();
  ring(center,radius-thickness/2,'#ff5259',null,thickness);
  for(const {ux,uy,start,end} of grips(center,radius)){
    const edge=(p,width)=>({x:p.x-uy*width*GRIP_SCALE,y:p.y+ux*width*GRIP_SCALE});
    const bevel={x:end.x-ux*radius*.16*GRIP_SCALE,y:end.y-uy*radius*.16*GRIP_SCALE};
    const poly=[edge(start,radius*.035),edge(bevel,radius*.13),edge(end,radius*.072),edge(end,-radius*.072),edge(bevel,-radius*.13),edge(start,-radius*.035)];
    ctx.beginPath();ctx.moveTo(poly[0].x,poly[0].y);
    for(const p of poly.slice(1))ctx.lineTo(p.x,p.y);
    ctx.closePath();
    ctx.fillStyle='#fff1fb';ctx.fill();
    ctx.strokeStyle='#362245';ctx.lineWidth=4*GRIP_SCALE;ctx.lineJoin='round';ctx.stroke();
  }
}
function paint(){
  if(!image||!cv.clientWidth||!cv.clientHeight)return;
  const zoomText=Math.round(zoom*100)+'%';
  if(zoomReadout.value!==zoomText)zoomReadout.value=zoomText;
  ctx.setTransform(1,0,0,1,0,0);
  ctx.clearRect(0,0,cv.width,cv.height);
  const sx=cv.width/cv.clientWidth,sy=cv.height/cv.clientHeight;
  ctx.setTransform(sx*view.scale,0,0,sy*view.scale,sx*view.x,sy*view.y);
  ctx.drawImage(image,0,0,width,height);
  const {x,y,w,h,radius}=arena;
  ctx.strokeStyle='#b684ffda';ctx.lineWidth=3;ctx.strokeRect(x,y,w,h);
  const isHeld=heldPointer!==null||heldKey!==null;
  if(ball){
    const pts=heading ? trace(ball,{x:ball.x+heading.x,y:ball.y+heading.y},arena,count) : [];
    const reflections=pts.slice(1,-1);
    if(isHeld){
      const first=reflections[0];
      if(first){
        ring(first,firstReflectionRadius,'#57ecea',null);
      }
    }else if(pts.length>1){
      paths.setTransform(1,0,0,1,0,0);
      paths.clearRect(0,0,pathLayer.width,pathLayer.height);
      paths.setTransform(sx*view.scale,0,0,sy*view.scale,sx*view.x,sy*view.y);
      const guide=guideEnds(ball,heading,arena,width,height);
      if(pts.length>2){
        const bounced=pts.slice(1);
        const segments=bounced.length-1;
        for(let i=0;i<segments;i++){
          const a=bounced[i],b=bounced[i+1];
          if(a.x===b.x&&a.y===b.y)continue;
          const fade=paths.createLinearGradient(a.x,a.y,b.x,b.y);
          fade.addColorStop(0,reflectedColor(i/segments));
          fade.addColorStop(1,reflectedColor((i+1)/segments));
          line([a,b],fade,6);
        }
      }
      line(guide,'#ff5154',7);
      // Composite all segments together so overlap does not increase opacity.
      ctx.save();ctx.setTransform(1,0,0,1,0,0);
      ctx.globalAlpha=trajectoryOpacity;ctx.drawImage(pathLayer,0,0);ctx.restore();
      reflections.forEach((p,i)=>ring(p,i===0?firstReflectionRadius:reflectionRadius,'#57ecea',null));
    }
    if(!isHeld)drawBall(ball,radius);
  }
  hide.disabled=!heading;
  hide.toggleAttribute('data-held',isHeld);
}
function canvasPoint(e){
  const b=cv.getBoundingClientRect();
  return {x:e.clientX-b.left,y:e.clientY-b.top};
}
function toImage(p){
  return {x:(p.x-view.x)/view.scale,y:(p.y-view.y)/view.scale};
}
function point(e){return toImage(canvasPoint(e));}
function touchPair(ids){
  const [a,b]=ids.map(id=>touches.get(id));
  return {center:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
}
function beginPinch(){
  const ids=[...touches.keys()].slice(0,2);
  const {center,distance}=touchPair(ids);
  pinch={ids,distance,zoom,anchor:toImage(center)};
}
function updatePinch(){
  const {center,distance}=touchPair(pinch.ids);
  zoom=Math.max(1,Math.min(4,pinch.zoom*distance/pinch.distance));
  if(zoom<1.005)zoom=1;
  cv.style.cursor=zoom>1?'default':'crosshair';
  view=zoomView(baseView,zoom,center,pinch.anchor,width,height,viewportWidth,viewportHeight);
  zoomAnchor=zoom>1?toImage({x:viewportWidth/2,y:viewportHeight/2}):null;
  paint();
}
function cancelDrag(){
  if(!drag)return;
  ball=drag.previousBall;heading=drag.previousHeading;
  drag=null;cv.style.cursor='crosshair';
}
function finishTouch(e){
  if(!touches.delete(e.pointerId)||!suppressTouchDrag)return false;
  if(pinch?.ids.includes(e.pointerId)){
    pinch=null;
    if(touches.size>=2)beginPinch();
  }
  if(!touches.size)suppressTouchDrag=false;
  return true;
}
function inside(p){
  const {x,y,w,h}=arena;
  return p.x>=x&&p.x<=x+w&&p.y>=y&&p.y<=y+h;
}
function clamp(p){
  const {x,y,w,h}=arena;
  return {x:Math.max(x,Math.min(x+w,p.x)),y:Math.max(y,Math.min(y+h,p.y))};
}
function onBall(p){
  return canGrab(p,ball,arena.radius,14/view.scale);
}
function updateDrag(p){
  if(drag.mode==='move'){
    ball=clamp({x:p.x-drag.offset.x,y:p.y-drag.offset.y});
  }else{
    heading=swipeHeading(drag.origin,p,drag.threshold)??drag.previousHeading;
  }
}
cv.addEventListener('pointerdown',e=>{
  if(!image||e.button>0)return;
  if(e.pointerType==='touch'){
    touches.set(e.pointerId,canvasPoint(e));
    cv.setPointerCapture(e.pointerId);
    if(touches.size>=2&&!pinch){
      cancelDrag();
      suppressTouchDrag=true;
      beginPinch();paint();
    }
    if(suppressTouchDrag)return;
  }else if(suppressTouchDrag)return;
  if(zoom>1||drag)return;
  const p=point(e), hit=onBall(p);
  if(!ball&&!inside(p))return;
  const scale=1/view.scale;
  const jitter=e.pointerType==='touch'?1.5*scale:0;
  drag={id:e.pointerId,mode:hit?'move':'aim',origin:p,lastPoint:p,threshold:6*scale,jitter,previousBall:ball,previousHeading:heading};
  if(e.pointerType!=='touch')cv.setPointerCapture(e.pointerId);
  if(hit){
    drag.offset={x:p.x-ball.x,y:p.y-ball.y};
    cv.style.cursor='grabbing';
  }else{
    if(!ball)ball=clamp(p);
  }
  paint();
});
cv.addEventListener('pointermove',e=>{
  if(touches.has(e.pointerId)){
    touches.set(e.pointerId,canvasPoint(e));
    if(pinch?.ids.includes(e.pointerId))updatePinch();
  }
  if(suppressTouchDrag||zoom>1)return;
  if(drag?.id===e.pointerId){
    const p=point(e), last=drag.lastPoint;
    if(Math.hypot(p.x-last.x,p.y-last.y)<drag.jitter)return;
    drag.lastPoint=p;updateDrag(p);paint();
  }else if(!drag){cv.style.cursor=onBall(point(e))?'grab':'crosshair';}
});
cv.addEventListener('pointerup',e=>{
  if(finishTouch(e))return;
  if(drag?.id!==e.pointerId)return;
  // Keep exactly the position and heading last shown during movement.
  const last=drag.lastPoint;
  drag=null;cv.style.cursor=onBall(last)?'grab':'crosshair';
});
for(const event of ['pointercancel','lostpointercapture'])cv.addEventListener(event,e=>{
  if(finishTouch(e)||drag?.id!==e.pointerId)return;
  cancelDrag();paint();
});
function countBy(delta){
  if(!image)return;
  count=Math.max(0,Math.min(maxCount,count+delta));
  $('#count').value=String(count);$('#minus').disabled=count===0;$('#plus').disabled=count===maxCount;paint();
}
$('#minus').onclick=()=>countBy(-1);
$('#plus').onclick=()=>countBy(1);
hide.addEventListener('pointerdown',event=>{
  if(hide.disabled||event.button!==0||heldPointer!==null)return;
  heldPointer=event.pointerId;
  hide.setPointerCapture(event.pointerId);
  paint();
});
for(const type of ['pointerup','pointercancel','lostpointercapture']){
  hide.addEventListener(type,event=>{
    if(heldPointer!==event.pointerId)return;
    heldPointer=null;paint();
  });
}
hide.addEventListener('keydown',event=>{
  if(event.key!==' '&&event.key!=='Enter')return;
  event.preventDefault();
  if(hide.disabled||event.repeat||heldKey!==null)return;
  heldKey=event.key;paint();
});
hide.addEventListener('keyup',event=>{
  if(heldKey!==event.key)return;
  event.preventDefault();heldKey=null;paint();
});
hide.addEventListener('blur',()=>{if(heldKey!==null){heldKey=null;paint();}});
function releaseHide(){
  if(heldPointer===null&&heldKey===null)return;
  heldPointer=null;heldKey=null;paint();
}
function releaseInput(){
  cancelDrag();
  touches.clear();pinch=null;suppressTouchDrag=false;
  releaseHide();
  paint();
}
window.addEventListener('blur',releaseInput);
let launchPending = document.hidden;
let launchTimer = 0;
let lastLaunch = -Infinity;
let pickingImage = false;
let pickerFinishedAt = -Infinity;
const fileInput = $('#file');
function endLaunchOverlay(){
  clearTimeout(launchTimer);
  launchTimer = 0;
  if(appShell.classList.contains('logo-returning')){
    appShell.classList.remove('logo-returning');
    if(image) brandLogo.setAttribute('hidden','');
  }
}
function replayLaunch(){
  if(!launchPending || document.hidden || landscapeNotice.matches)return;
  launchPending=false;
  const now=performance.now();
  if(pickingImage || now-pickerFinishedAt<300 || now-lastLaunch<100)return;
  lastLaunch=now;
  endLaunchOverlay();
  brandLogo.removeAttribute('hidden');
  if(image)appShell.classList.add('logo-returning');
  brandLogo.classList.remove('logo-playing');
  brandLogo.getBoundingClientRect();
  brandLogo.classList.add('logo-playing');
  if(image)launchTimer=setTimeout(endLaunchOverlay,1500);
}
brandLogo.addEventListener('animationend',event=>{
  if(event.animationName==='launch-endmark-turn')endLaunchOverlay();
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    launchPending=!pickingImage;
    releaseInput();
    endLaunchOverlay();
  }else replayLaunch();
});
window.addEventListener('pagehide',()=>{
  launchPending=!pickingImage;
  endLaunchOverlay();
});
function finishPickingImage(){
  pickingImage=false;
  pickerFinishedAt=performance.now();
}
$('#upload').onclick=()=>{
  pickingImage=true;
  fileInput.click();
};
fileInput.addEventListener('cancel',finishPickingImage);
window.addEventListener('focus',()=>{
  if(pickingImage)setTimeout(()=>{if(pickingImage&&!document.hidden)finishPickingImage();},150);
});
fileInput.onchange=()=>{
  finishPickingImage();
  const input=$('#file'), file=input.files[0];input.value='';if(!file)return;
  const id=++request, photo=new Image(), url=URL.createObjectURL(file), error=$('#fileError');
  error.hidden=true;
  photo.onload=()=>{
    URL.revokeObjectURL(url);if(id!==request)return;
    if(!photo.naturalWidth||!photo.naturalHeight)return;
    image=photo;height=width*photo.naturalHeight/photo.naturalWidth;
    endLaunchOverlay();brandLogo.setAttribute('hidden','');frame.hidden=false;zoomHeader.hidden=false;appShell.classList.add('has-image');
    $('#minus').disabled=count===0;$('#plus').disabled=count===maxCount;
    arena=geometry(width,height);ball=null;heading=null;drag=null;heldPointer=null;heldKey=null;touches.clear();pinch=null;suppressTouchDrag=false;zoom=1;zoomAnchor=null;cv.style.cursor='crosshair';size();
  };
  photo.onerror=()=>{
    URL.revokeObjectURL(url);if(id!==request)return;
    error.textContent='画像を開けませんでした。';error.hidden=false;
  };
  photo.src=url;
};
// Safari can expose intermediate viewport sizes during rotation. Re-read the
// live layout on the next frame as well as whenever the canvas frame resizes.
let pendingSize=0;
function scheduleSize(){
  if(pendingSize)return;
  pendingSize=requestAnimationFrame(()=>{
    pendingSize=0;
    size();
  });
}
const landscapeNotice=window.matchMedia('(orientation: landscape) and (any-pointer: coarse)');
landscapeNotice.addEventListener('change',()=>{
  if(landscapeNotice.matches)releaseInput();
  else replayLaunch();
  scheduleSize();
});
window.addEventListener('resize',scheduleSize);
window.addEventListener('pageshow',event=>{
  scheduleSize();
  if(event.persisted){
    if(performance.now()-lastLaunch>=180) launchPending=true;
    replayLaunch();
  }
});
window.visualViewport?.addEventListener('resize',scheduleSize);
new ResizeObserver(size).observe(frame);
size();
