const EPS = 1e-7;
// Reflection rectangle measured on the 942px-wide reference screenshot.
const boardScale=946/942;
export const REFERENCE = {
  width:946,height:1838,left:40*boardScale,top:394*boardScale,
  right:902*boardScale,bottom:1374*boardScale,radius:76
};
export function geometry(width, height) {
  const s = Math.min(width/REFERENCE.width, height/REFERENCE.height);
  const left = (width - REFERENCE.width*s)/2;
  return {
    x:left+REFERENCE.left*s, y:REFERENCE.top*s,
    w:(REFERENCE.right-REFERENCE.left)*s, h:(REFERENCE.bottom-REFERENCE.top)*s,
    radius:REFERENCE.radius*s,
  };
}
// Uniformly fill the viewport without changing the board's position on the photo.
export function imageView(width,height,viewWidth,viewHeight,arena,{alignBottom=false}={}){
  const cover=Math.max(viewWidth/width,viewHeight/height);
  // Unusually wide/short views may crop the play area at cover scale.
  const visibleHeight=alignBottom&&viewWidth>=viewHeight
    ?Math.max(arena.h+6,height-arena.y+3):arena.h+6;
  const scale=Math.min(cover,viewWidth/(arena.w+6),viewHeight/visibleHeight);
  const offset=(viewport,full,start,length)=>{
    const centered=(viewport-full*scale)/2;
    return Math.min(0,Math.max(viewport-full*scale,
      Math.min(viewport-(start+length+3)*scale,Math.max(-(start-3)*scale,centered))));
  };
  const x=width*scale<=viewWidth?(viewWidth-width*scale)/2:offset(viewWidth,width,arena.x,arena.w);
  const y=alignBottom?viewHeight-height*scale
    :height*scale<=viewHeight?(viewHeight-height*scale)/2:offset(viewHeight,height,arena.y,arena.h);
  return {scale,x,y};
}

// Zoom relative to the default viewport, keeping the touched image point under the fingers.
export function zoomView(base, zoom, focus, anchor, width, height, viewportWidth, viewportHeight){
  if(zoom<=1)return base;
  const scale=base.scale*zoom;
  const offset=(desired,viewport,imageSize)=>imageSize<=viewport
    ?(viewport-imageSize)/2:Math.max(viewport-imageSize,Math.min(0,desired));
  return {
    scale,
    x:offset(focus.x-anchor.x*scale,viewportWidth,width*scale),
    y:offset(focus.y-anchor.y*scale,viewportHeight,height*scale)
  };
}

export function reflectedColor(progress){
  const blue=[55,148,255];
  const t=Math.max(0,Math.min(1,progress));
  return 'rgb('+blue.map(c=>Math.round(c+(255-c)*t)).join(',')+')';
}

export function trace(start, end, arena, reflections) {
  const dx=end.x-start.x, dy=end.y-start.y, len=Math.hypot(dx,dy);
  const {x,y,w,h}=arena;
  if (len<EPS || start.x<x || start.x>x+w || start.y<y || start.y>y+h) return [];
  const points=[start];
  let p=start, vx=dx/len, vy=dy/len;
  for(let i=0;i<=reflections;i++){
    const tx=vx>EPS?(x+w-p.x)/vx:vx<-EPS?(x-p.x)/vx:Infinity;
    const ty=vy>EPS?(y+h-p.y)/vy:vy<-EPS?(y-p.y)/vy:Infinity;
    const t=Math.min(tx,ty);
    const hitX=Math.abs(tx-t)<EPS, hitY=Math.abs(ty-t)<EPS;
    p={x:hitX?(vx>0?x+w:x):p.x+t*vx,y:hitY?(vy>0?y+h:y):p.y+t*vy};
    points.push(p);
    if(hitX)vx=-vx;
    if(hitY)vy=-vy;
  }
  return points;
}

export const GRIP_SCALE=.8;
const GRIP_START=.92;
const GRIP_END=GRIP_START+(2.7-GRIP_START)*GRIP_SCALE;

// Diagonal grips project away from the fixed-radius circle.
export function grips(ball,radius){
  const d=Math.SQRT1_2;
  return [[-1,-1],[1,-1],[-1,1],[1,1]].map(([sx,sy])=>{
    const ux=sx*d,uy=sy*d;
    return {ux,uy,start:{x:ball.x+ux*radius*GRIP_START,y:ball.y+uy*radius*GRIP_START},
                  end:{x:ball.x+ux*radius*GRIP_END,y:ball.y+uy*radius*GRIP_END}};
  });
}
export function canGrab(p,ball,radius,padding){
  if(!ball)return false;
  if(Math.hypot(p.x-ball.x,p.y-ball.y)<=radius)return true;
  return grips(ball,radius).some(({ux,uy,start,end})=>{
    const projected=(p.x-start.x)*ux+(p.y-start.y)*uy;
    const t=Math.max(0,Math.min((end.x-start.x)*ux+(end.y-start.y)*uy,projected));
    return Math.hypot(p.x-start.x-t*ux,p.y-start.y-t*uy)<=radius*.13*GRIP_SCALE+padding;
  });
}

export function swipeHeading(start,point,threshold){
  // Pull back from the touch origin to launch the ball in the opposite direction.
  const x=start.x-point.x,y=start.y-point.y,len=Math.hypot(x,y);
  return len>threshold ? {x:x/len,y:y/len} : null;
}

// The first red guide extends to the image edges, independently of the collision box.
export function guideEnds(ball,heading,arena,width,height){
  const padding=30*arena.radius/REFERENCE.radius;
  const top=Math.max(0,arena.y-padding);
  const bottom=Math.min(height,arena.y+arena.h+padding);
  const guide={x:0,y:top,w:width,h:bottom-top};
  return [-1,1].map(sign=>trace(ball,{x:ball.x+sign*heading.x,y:ball.y+sign*heading.y},guide,0)[1]);
}
