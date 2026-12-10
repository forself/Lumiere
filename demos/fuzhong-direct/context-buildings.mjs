// 外部量體取自本次 OSM；高度、窗格及色彩為來源街景視覺推估。
export function buildContext(T,map,{scene,colliders,surfaces,box,segment,poly,material,label}) {
 const styles={
  218099546:{name:'新北市政府警察局',levels:4,height:14.4,color:'#e1e0d7',band:'#c8ccc4'},
  218099547:{name:'板橋區公所',levels:4,height:15.2,color:'#e1e1da',band:'#d0d4cb'},
  288089699:{name:'銀行側建築',levels:2,height:8.8,color:'#c9c4b2',band:'#dddcd3',sign:'永豐銀行',arched:true},
  288089700:{name:'藍白四層建築',levels:4,height:14.2,color:'#d7dcd9',band:'#2d83ba',blue:true},
  288089701:{name:'府中15新北市動畫故事館',levels:5,height:18,color:'#c5c1b7',band:'#aba99e'},
  290153035:{name:'板橋區農會',levels:5,height:18,color:'#bda398',band:'#d4bcb3',sign:'板橋區農會'},
  337379761:{name:'路側街屋',levels:4,height:13,color:'#d3cbb6',band:'#ece4d6'},
  1247487106:{name:'交通設施',levels:1,height:3.4,color:'#babdb9',band:'#839493'}
 };
 const glass=material('#52727a',{roughness:.30,metalness:.25}),frame=material('#bfc8c7',{roughness:.45,metalness:.35});
 const result=[];
 for(const b of map.buildings||[]){
  if(!Array.isArray(b.points)||b.points.length<4)continue;
  const tagLevels=Number(b.tags?.['building:levels']),tagHeight=Number.parseFloat(b.tags?.height),style=styles[b.osmWayId]||{name:b.tags?.name||'周邊建築',levels:Number.isFinite(tagLevels)&&tagLevels>0?Math.min(tagLevels,20):3,height:Number.isFinite(tagHeight)&&tagHeight>0?Math.min(tagHeight,75):Number.isFinite(tagLevels)&&tagLevels>0?Math.min(tagLevels,20)*3.2:10.5,color:'#c6c7be',band:'#daddd4'};
  const wall=material(style.color),trim=material(style.band),p=b.points.slice(0,-1),height=style.height;
  poly(b.points,height,0,wall,`${style.name}｜OSM ${b.osmWayId}`,true);
  const area=p.reduce((a,q,i)=>a+q.x*p[(i+1)%p.length].z-p[(i+1)%p.length].x*q.z,0),orientation=area>0?1:-1;
  const floor=height/style.levels;
  for(let i=0;i<p.length;i++){
   const a=p[i],end=p[(i+1)%p.length],dx=end.x-a.x,dz=end.z-a.z,length=Math.hypot(dx,dz);if(length<2.2)continue;
   const limits=map.bounds||{};
   if((Math.abs(dx)<.001&&(Math.abs(a.x-limits.minX)<.01||Math.abs(a.x-limits.maxX)<.01))||(Math.abs(dz)<.001&&(Math.abs(a.z-limits.minZ)<.01||Math.abs(a.z-limits.maxZ)<.01)))continue;
   const nx=orientation*dz/length,nz=-orientation*dx/length;
   const point=(distance,offset=.16)=>({x:a.x+dx*distance/length+nx*offset,z:a.z+dz*distance/length+nz*offset});
   const columns=Math.max(1,Math.floor(length/(style.arched?2.4:3.2))),bay=length/columns;
   for(let level=0;level<style.levels;level++){
    const y=level*floor+.92,h=style.arched&&level===1?2.5:Math.min(1.75,floor-.9);
    for(let col=0;col<columns;col++){
     const mid=(col+.5)*bay,w=Math.min(style.arched?1.55:2.05,bay-(style.arched?.55:.75)),left=point(mid-w/2),right=point(mid+w/2);
     if(style.arched&&level===1){
      // 上層總高2.5m含半圓，頂點低於8.8m屋頂；只做外觀，不改碰撞量體。
      const radius=w/2,straight=h-radius,q=point(mid,.19),angle=Math.atan2(nx,nz),shape=new T.Shape();
      shape.moveTo(-radius,0);shape.lineTo(radius,0);shape.lineTo(radius,straight);shape.absarc(0,straight,radius,0,Math.PI,false);shape.lineTo(-radius,0);
      const pane=new T.Mesh(new T.ShapeGeometry(shape,16),glass);pane.name='銀行上層拱形窗';pane.position.set(q.x,y,q.z);pane.rotation.y=angle;pane.receiveShadow=true;scene.add(pane);
      const archPoint=point(mid,.30),arch=new T.Mesh(new T.TorusGeometry(radius,.055,6,24,Math.PI),trim);arch.name='銀行窗半圓拱楣';arch.position.set(archPoint.x,y+straight,archPoint.z);arch.rotation.y=angle;arch.castShadow=true;arch.receiveShadow=true;scene.add(arch);
      for(const t of [mid-radius,mid+radius]){const side=point(t,.30);box(side.x,y,side.z,.10,straight,.10,trim,'銀行拱窗直柱');}
      segment(point(mid-radius,.30),point(mid+radius,.30),.15,.08,y-.05,trim,'銀行拱窗下緣');
     }else{
      segment(left,right,.13,h,y,glass,`${style.name}窗 ${level+1}F`);
      segment(point(mid-w/2,.26),point(mid+w/2,.26),.15,.07,y-.05,frame,'窗下框');
      segment(point(mid-w/2,.26),point(mid+w/2,.26),.15,.07,y+h,frame,'窗上框');
      for(const t of [mid-w/2,mid,mid+w/2]){const q=point(t,.26);box(q.x,y,q.z,.055,h,.055,frame,'窗直框');}
     }
    }
    if(level>0||style.blue)segment(point(.04,.25),point(length-.04,.25),.23,style.blue?.5:.22,level*floor+.2,trim,'外牆水平腰帶');
   }
   segment(point(0,.18),point(length,.18),.32,.24,height,trim,'屋頂收邊');
   if(style.blue&&length>4){const q=point(.6,.24);box(q.x,0,q.z,.3,height,.3,trim,'藍色外牆角柱');}
  }
  if(style.sign&&typeof label==='function'){
   // 面向道路／廣場的最近輪廓邊；標示本身不加入碰撞。
   const target=map.streetViewCamera||{x:-25,z:10};let best;
   for(let i=0;i<p.length;i++){const a=p[i],z=p[(i+1)%p.length],len=Math.hypot(z.x-a.x,z.z-a.z);if(len<4)continue;const mid={x:(a.x+z.x)/2,z:(a.z+z.z)/2},distance=Math.hypot(mid.x-target.x,mid.z-target.z);if(!best||distance<best.distance)best={a,z,mid,len,distance};}
   if(best){const dx=best.z.x-best.a.x,dz=best.z.z-best.a.z,nx=orientation*dz/best.len,nz=-orientation*dx/best.len;let angle=Math.atan2(nx,nz);label(style.sign,best.mid.x+nx*.29,3.1,best.mid.z+nz*.29,Math.min(7,best.len-1),.65,angle,style.sign.includes('銀行')?'#1a4d84':'#385a44','#f2f0dc');}
  }
  result.push({osmWayId:b.osmWayId,name:style.name,height,levels:style.levels,basis:'OSM 輪廓；層高、窗格與配色視覺推估'});
 }
 return result;
}
