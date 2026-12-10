import * as THREE from '../../../node_modules/three/build/three.module.js';

// A lightweight plan from the same entity graph; no second WebGL renderer.
export class SceneDocumentMiniMap{
 constructor(options={}){this.options=options;this.width=230;this.height=170;}
 mount(container){
  this.element=document.createElement('section');this.element.className='scene-document-minimap';this.element.setAttribute('aria-label','平面定位圖');
  const caption=document.createElement('p');caption.textContent='平面定位 · 雙擊前往';this.element.appendChild(caption);
  this.canvas=document.createElement('canvas');this.canvas.width=this.width*2;this.canvas.height=this.height*2;this.canvas.style.width='100%';this.canvas.style.height=this.height+'px';this.canvas.setAttribute('aria-label','目前樓層、位置與正面方向');this.element.appendChild(this.canvas);
  this.marker=document.createElement('span');this.marker.className='scene-document-map-marker';this.element.appendChild(this.marker);
  this.status=document.createElement('p');this.status.className='scene-document-map-position';this.element.appendChild(this.status);
  this.doubleClick=event=>{if(!this.viewport||!this.project)return;const rect=this.canvas.getBoundingClientRect(),x=(event.clientX-rect.left)/rect.width*this.width,z=(event.clientY-rect.top)/rect.height*this.height;this.viewport.teleportTo?.((x-this.width/2)/this.project.scale+this.project.x,(z-this.height/2)/this.project.scale+this.project.z,{floorHeight:this.floorHeight});};
  this.canvas.addEventListener('dblclick',this.doubleClick);container.appendChild(this.element);return this;
 }
 setViewport(viewport){this.viewport=viewport;this.refresh();}
 refresh(){this.key=null;this.base=null;this.updatePose();}
 drawPlan(eyeY){
  const view=this.viewport,bounds=view.bounds,size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
  this.project={x:center.x,z:center.z,scale:Math.min((this.width-20)/Math.max(.1,size.x),(this.height-20)/Math.max(.1,size.z))};
  this.floorHeight=view.floorAt?.(view.camera.position.x,view.camera.position.z,eyeY);if(!Number.isFinite(this.floorHeight))this.floorHeight=bounds.min.y;
  this.base=document.createElement('canvas');this.base.width=this.width*2;this.base.height=this.height*2;const ctx=this.base.getContext('2d');ctx.scale(2,2);ctx.fillStyle='#f5f1e8';ctx.fillRect(0,0,this.width,this.height);
  const rect=(box,color)=>{const p=this.project;ctx.fillStyle=color;ctx.fillRect((box.min.x-p.x)*p.scale+this.width/2,(box.min.z-p.z)*p.scale+this.height/2,Math.max(1,(box.max.x-box.min.x)*p.scale),Math.max(1,(box.max.z-box.min.z)*p.scale));};
  const entities=[...view.interior.entityMap.values()].sort((a,b)=>(a.kind==='floor'?-1:0)-(b.kind==='floor'?-1:0));
  for(const entity of entities){if(entity.kind==='detail'||entity.kind==='assembly')continue;const root=entity.group||entity.roots?.[0];if(!root)continue;const box=new THREE.Box3().setFromObject(root);if(box.isEmpty()||box.min.y>this.floorHeight+2.1||box.max.y<this.floorHeight-.2)continue;rect(box,entity.kind==='floor'?'#e2dbc9':entity.kind==='wall'?'#575b50':entity.kind==='opening'?'#8ca9a5':'#b8ad95');}
 }
 updatePose(){
  const view=this.viewport;if(!this.canvas||!view?.camera||!view.bounds||!view.interior?.entityMap)return;const position=view.vr?.presenting?view.vr.headWorld:view.camera.position;
  const forward=new THREE.Vector3();view.camera.getWorldDirection(forward);const floor=view.floorAt?.(position.x,position.z,position.y),level=Number.isFinite(floor)?Math.round(floor*100)/100:0,key=[position.x,position.y,position.z,forward.x,forward.z,level].map(n=>Math.round(n*1000)).join('|');if(this.key===key)return;this.key=key;
  if(!this.base||Math.abs(level-this.floorHeight)>.4)this.drawPlan(position.y);
  const ctx=this.canvas.getContext('2d');ctx.clearRect(0,0,this.canvas.width,this.canvas.height);ctx.drawImage(this.base,0,0);ctx.save();ctx.scale(2,2);const p=this.project,x=(position.x-p.x)*p.scale+this.width/2,z=(position.z-p.z)*p.scale+this.height/2;
  ctx.translate(x,z);ctx.rotate(Math.atan2(forward.x,-forward.z));ctx.fillStyle='#c33128';ctx.beginPath();ctx.moveTo(0,-13);ctx.lineTo(-5,-3);ctx.lineTo(5,-3);ctx.closePath();ctx.fill();ctx.restore();
  this.marker.style.left=(this.canvas.offsetLeft+x*this.canvas.clientWidth/this.width)+'px';this.marker.style.top=(this.canvas.offsetTop+z*this.canvas.clientHeight/this.height)+'px';this.marker.hidden=x<0||x>this.width||z<0||z>this.height;
  this.status.textContent=`X ${position.x.toFixed(1)} · Z ${position.z.toFixed(1)} · 地坪 ${level.toFixed(1)} m`;
 }
 destroy(){this.canvas?.removeEventListener('dblclick',this.doubleClick);this.element?.remove();this.viewport=null;this.base=null;}
}
