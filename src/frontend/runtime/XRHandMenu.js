import * as THREE from '../../../node_modules/three/build/three.module.js';

const finiteVector=v=>v&&['x','y','z'].every(k=>Number.isFinite(v[k]));
const canvasDefault=()=>globalThis.document?.createElement?.('canvas')||null;

// A world-anchored, ray-pickable menu with no DOM overlay dependency in XR.
export class XRHandMenu {
 constructor({scene,canvasFactory=canvasDefault}={}){
  this.scene=scene;this.canvasFactory=canvasFactory;this.group=new THREE.Group();this.group.name='裸手操作選單';this.group.userData.xrHandUI=true;this.group.visible=false;scene?.add(this.group);
  this.items=[];this.rects=[];this.resources=[];this.disposed=false;this.signature=null;this.textAvailable=false;
 }
 build(input){
  const seen=new Set(),items=[];
  for(const item of Array.isArray(input)?input:[]){if(items.length>=7)break;if(!item||typeof item.id!=='string'||!item.id||item.id==='close'||seen.has(item.id))continue;seen.add(item.id);items.push({id:item.id,label:String(item.label||item.id).slice(0,48)});}
  items.push({id:'close',label:'關閉選單'});const signature=JSON.stringify(items);if(signature===this.signature)return;
  this.signature=signature;this.resources.forEach(resource=>resource.dispose());this.resources=[];this.group.clear();this.items=items;
  const external=items.slice(0,-1),cols=external.length>4?2:1,rows=Math.ceil(external.length/cols),gap=.025,pad=.065,rowHeight=.16,header=.12,closeGap=rows?.035:0;
  this.width=cols===2?1.38:.95;this.height=header+pad*2+rows*rowHeight+Math.max(0,rows-1)*gap+closeGap+rowHeight;
  const itemWidth=(this.width-pad*2-gap*(cols-1))/cols,top=this.height/2-header-pad;
  this.rects=external.map((item,i)=>({id:item.id,label:item.label,x:-this.width/2+pad+(i%cols)*(itemWidth+gap),y:top-Math.floor(i/cols)*(rowHeight+gap)-rowHeight,width:itemWidth,height:rowHeight}));
  this.rects.push({id:'close',label:'關閉選單',x:-this.width/2+pad,y:-this.height/2+pad,width:this.width-pad*2,height:rowHeight});
  let canvas,ctx;try{canvas=this.canvasFactory?.();if(canvas){canvas.width=1024;canvas.height=Math.ceil(1024*this.height/this.width);ctx=canvas.getContext?.('2d');}}catch{}
  let texture;
  if(ctx){
   const sx=canvas.width/this.width,sy=canvas.height/this.height,rect=r=>[(r.x+this.width/2)*sx,(this.height/2-r.y-r.height)*sy,r.width*sx,r.height*sy];
   ctx.fillStyle='#15232d';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#ffffff';ctx.font='bold 34px "Microsoft JhengHei", "Noto Sans TC", sans-serif';ctx.fillText('裸手操作',canvas.width/2,header*sy*.57);
   for(const r of this.rects){const [x,y,w,h]=rect(r);ctx.fillStyle=r.id==='close'?'#344450':'#233f50';ctx.fillRect(x,y,w,h);ctx.strokeStyle='#8faebf';ctx.lineWidth=2;ctx.strokeRect?.(x,y,w,h);ctx.fillStyle='#ffffff';let font=28;ctx.font=font+'px "Microsoft JhengHei", "Noto Sans TC", sans-serif';while(font>16&&ctx.measureText?.(r.label).width>w-22){font--;ctx.font=font+'px "Microsoft JhengHei", "Noto Sans TC", sans-serif';}ctx.fillText(r.label,x+w/2,y+h/2,w-20);}
   texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;this.textAvailable=true;
  }else{texture=new THREE.DataTexture(new Uint8Array([21,35,45,255]),1,1);texture.needsUpdate=true;this.textAvailable=false;}
  const geometry=new THREE.PlaneGeometry(this.width,this.height),material=new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false});this.panel=new THREE.Mesh(geometry,material);this.panel.renderOrder=1000;this.group.add(this.panel);this.resources.push(texture,geometry,material);
  const progressGeometry=new THREE.PlaneGeometry(1,.012),progressMaterial=new THREE.MeshBasicMaterial({color:0xffcc52,depthTest:false,depthWrite:false,toneMapped:false});this.progress=new THREE.Mesh(progressGeometry,progressMaterial);this.progress.renderOrder=1002;this.progress.visible=false;this.group.add(this.progress);this.resources.push(progressGeometry,progressMaterial);
  const outlineGeometry=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-.5,-.5,0),new THREE.Vector3(.5,-.5,0),new THREE.Vector3(.5,.5,0),new THREE.Vector3(-.5,.5,0)]),outlineMaterial=new THREE.LineBasicMaterial({color:0xffdd88,depthTest:false,depthWrite:false,toneMapped:false});this.hover=new THREE.LineLoop(outlineGeometry,outlineMaterial);this.hover.renderOrder=1001;this.hover.visible=false;this.group.add(this.hover);this.resources.push(outlineGeometry,outlineMaterial);
 }
 show(items,position,quaternion){
  if(this.disposed||!finiteVector(position)||!quaternion)return;this.build(items);this.scene?.updateWorldMatrix?.(true,false);this.group.position.copy(position);this.group.quaternion.copy(quaternion);
  if(this.group.parent){this.group.parent.worldToLocal(this.group.position);this.group.quaternion.premultiply(this.group.parent.getWorldQuaternion(new THREE.Quaternion()).invert());}
  this.group.visible=true;this.group.updateWorldMatrix(true,true);this.setProgress(null,0);
 }
 hit(ray){
  if(this.disposed||!this.group.visible||!this.panel)return {panel:false,item:null};this.group.updateWorldMatrix(true,false);
  const local=ray.clone().applyMatrix4(new THREE.Matrix4().copy(this.group.matrixWorld).invert()),point=local.intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),-.01),new THREE.Vector3());
  if(!point||Math.abs(point.x)>this.width/2||Math.abs(point.y)>this.height/2)return {panel:false,item:null};
  const item=this.rects.find(r=>point.x>=r.x&&point.x<=r.x+r.width&&point.y>=r.y&&point.y<=r.y+r.height),world=point.applyMatrix4(this.group.matrixWorld);
  return {panel:true,item:item?.id||null,point:world,distance:ray.origin.distanceTo(world)};
 }
 setProgress(id,amount=0){
  const rect=this.rects.find(item=>item.id===id);if(!this.progress||!this.hover)return;this.progress.visible=!!rect&&amount>0;this.hover.visible=!!rect;
  if(rect){const progress=THREE.MathUtils.clamp(amount,0,1);this.progress.scale.x=rect.width*progress;this.progress.position.set(rect.x+rect.width*progress/2,rect.y+.007,.023);this.progress.material.color.set(progress>=1?0x67f1a5:0xffcc52);this.hover.position.set(rect.x+rect.width/2,rect.y+rect.height/2,.022);this.hover.scale.set(rect.width,rect.height,1);}
 }
 hide(){this.group.visible=false;this.setProgress(null,0);}
 destroy(){if(this.disposed)return;this.disposed=true;this.hide();this.group.removeFromParent();this.resources.forEach(resource=>resource.dispose());this.resources=[];this.group.clear();this.rects=[];this.items=[];}
}
