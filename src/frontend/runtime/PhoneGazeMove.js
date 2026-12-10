import * as THREE from '../../../node_modules/three/build/three.module.js';

const FORWARD=new THREE.Vector3(0,0,-1),ONE=new THREE.Vector3(1,1,1),PLANE=new THREE.Plane(new THREE.Vector3(0,0,1),0);
const clamp=(value,min,max)=>THREE.MathUtils.clamp(value,min,max);
const finiteRay=ray=>ray?.origin&&ray?.direction&&[...ray.origin.toArray(),...ray.direction.toArray()].every(Number.isFinite)&&ray.direction.lengthSq()>.5;
function worldPose(object,position,quaternion){const matrix=new THREE.Matrix4().compose(position,quaternion,ONE);if(object.parent){object.parent.updateWorldMatrix(true,false);matrix.premultiply(object.parent.matrixWorld.clone().invert());}object.matrixAutoUpdate=false;object.matrix.copy(matrix);object.matrixWorldNeedsUpdate=true;object.updateWorldMatrix(false,true);}

/** Head-direction dwell controls, not eye tracking. Buttons follow translation
 * and neutral horizontal turns; their pitch stays anchored so a center head ray
 * can reach the upper/lower target. No media, timers or direct scene movement.
 */
export class PhoneGazeMove{
 constructor({scene,document=globalThis.document,onMove}={}){
  this.scene=scene;this.onMove=onMove;this.resources=[];this.dwellSeconds=2;this.maxSpeed=.8;this.acceleration=1.6;this.distance=1.15;this.destroyed=false;this.needsAnchor=true;
  this.group=new THREE.Group();this.group.name='手機 VR 上下凝視移動';this.group.userData.phoneVRUI=true;this.group.visible=false;scene?.add(this.group);
  this.anchor=new THREE.Quaternion();this.anchorPitch=0;this.anchorRoll=0;this.resetProgress();
  const shape=new THREE.Shape();shape.moveTo(0,.5);shape.lineTo(.5,0);shape.lineTo(.2,0);shape.lineTo(.2,-.5);shape.lineTo(-.2,-.5);shape.lineTo(-.2,0);shape.lineTo(-.5,0);shape.closePath();
  const arrowGeometry=new THREE.ShapeGeometry(shape),planeGeometry=new THREE.PlaneGeometry(1,1);this.resources.push(arrowGeometry,planeGeometry);
  this.buttons=[['forward',1,'前進'],['back',-1,'後退']].map(([id,sign,label])=>{
   const group=new THREE.Group();group.name=`中央準星凝視 2 秒：${label}`;this.group.add(group);
   const backgroundMaterial=new THREE.MeshBasicMaterial({color:0x122b35,transparent:true,opacity:.24,side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false});
   const iconMaterial=new THREE.MeshBasicMaterial({color:0xe5f6f3,transparent:true,opacity:.65,side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false});
   const progressMaterial=new THREE.MeshBasicMaterial({color:0xffd56b,transparent:true,opacity:.95,side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false});this.resources.push(backgroundMaterial,iconMaterial,progressMaterial);
   const background=new THREE.Mesh(planeGeometry,backgroundMaterial),icon=new THREE.Mesh(arrowGeometry,iconMaterial),progress=new THREE.Mesh(planeGeometry,progressMaterial);background.renderOrder=1002;icon.renderOrder=1002.1;progress.renderOrder=1002.3;icon.rotation.z=sign<0?Math.PI:0;icon.position.z=.005;progress.position.z=.01;progress.visible=false;group.add(background,icon,progress);
   let text=null;try{const canvas=document?.createElement?.('canvas'),ctx=canvas?.getContext?.('2d');if(ctx?.fillText){canvas.width=384;canvas.height=96;ctx.fillStyle='#e5f6f3';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 60px "Microsoft JhengHei",sans-serif';ctx.fillText(label+' 2秒',192,48);const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;const material=new THREE.MeshBasicMaterial({map:texture,transparent:true,opacity:.85,side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false});text=new THREE.Mesh(planeGeometry,material);text.renderOrder=1002.2;text.position.z=.007;group.add(text);this.resources.push(texture,material);}}catch{}
   return {id,sign,group,background,backgroundMaterial,icon,iconMaterial,progress,progressMaterial,text,width:.4,height:.15};
  });
  const geometry=new THREE.RingGeometry(.006,.009,24),material=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.9,side:THREE.DoubleSide,depthTest:false,depthWrite:false,toneMapped:false});this.cursor=new THREE.Mesh(geometry,material);this.cursor.name='手機 VR 中央頭向準星';this.cursor.userData.phoneVRUI=true;this.cursor.renderOrder=1003;this.cursor.visible=false;scene?.add(this.cursor);this.resources.push(geometry,material);
 }
 resetProgress(){this.target=null;this.elapsed=0;this.speed=0;this.moving=false;this.blocked=false;}
 getState(){return {visible:!!this.group?.visible,target:this.target,progress:this.target?Math.min(1,this.elapsed/this.dwellSeconds):0,moving:this.moving,speed:this.speed,blocked:this.blocked,dwellSeconds:this.dwellSeconds};}
 recenter(camera){if(!camera?.getWorldQuaternion)return false;const q=camera.getWorldQuaternion(new THREE.Quaternion());if(!q.toArray().every(Number.isFinite))return false;this.anchor.copy(q);const e=new THREE.Euler().setFromQuaternion(q,'YXZ');this.anchorPitch=e.x;this.anchorRoll=e.z;this.needsAnchor=false;this.resetProgress();return true;}
 stop({hide=false}={}){this.resetProgress();if(hide){this.group.visible=false;this.cursor.visible=false;this.needsAnchor=true;}this.paint();}
 paint(){for(const button of this.buttons){const active=button.id===this.target,amount=active?Math.min(1,this.elapsed/this.dwellSeconds):0;button.backgroundMaterial.opacity=active?.55:.24;button.iconMaterial.opacity=active?1:.65;button.iconMaterial.color.set(active?(this.blocked?0xffaa8a:this.moving?0x70f0d3:0xffe1a0):0xe5f6f3);button.progress.visible=active&&amount>0;button.progress.scale.x=button.width*.9*amount;button.progress.position.x=-button.width*.45+button.width*.45*amount;button.progressMaterial.color.set(this.blocked?0xffaa8a:this.moving?0x70f0d3:0xffd56b);}if(this.cursor)this.cursor.material.color.set(this.target?(this.blocked?0xffaa8a:this.moving?0x70f0d3:0xffd56b):0xffffff);}
 layout(fov){
  if(this.fov===fov)return;this.fov=fov;this.resetProgress();const half=clamp(fov,30,120)*Math.PI/360,angle=Math.min(26*Math.PI/180,half-3*Math.PI/180),heightAngle=Math.min(6*Math.PI/180,2*(half-angle-.5*Math.PI/180));
  const offset=this.distance*Math.tan(angle),height=this.distance*(Math.tan(angle+heightAngle/2)-Math.tan(angle-heightAngle/2));
  for(const button of this.buttons){button.height=height;button.group.position.set(0,button.sign*offset,0);button.background.scale.set(button.width,height,1);button.icon.scale.set(height*.58,height*.48,1);button.icon.position.y=height*.14;button.progress.scale.y=height*.045;button.progress.position.y=-height*.46;if(button.text){button.text.scale.set(button.width*.65,height*.3,1);button.text.position.y=-height*.29;}}
 }
 hit(ray){
  this.group.updateWorldMatrix(true,true);const local=ray.clone().applyMatrix4(this.group.matrixWorld.clone().invert()),point=local.intersectPlane(PLANE,new THREE.Vector3());if(!point)return null;
  return this.buttons.find(button=>Math.abs(point.x)<=button.width/2&&Math.abs(point.y-button.group.position.y)<=button.height/2)||null;
 }
 update(dt,{camera,ray,enabled=true,menuHit=false}={}){
  if(this.destroyed||!enabled||!camera?.isPerspectiveCamera||!finiteRay(ray)){this.stop({hide:true});return {consumed:false,...this.getState()};}
  const delta=clamp(Number.isFinite(dt)?dt:0,0,.05);camera.updateWorldMatrix(true,false);const position=camera.getWorldPosition(new THREE.Vector3()),quaternion=camera.getWorldQuaternion(new THREE.Quaternion());
  if(![...position.toArray(),...quaternion.toArray()].every(Number.isFinite)){this.stop({hide:true});return {consumed:false,...this.getState()};}
  if(this.needsAnchor&&!this.recenter(camera))return {consumed:false,...this.getState()};this.layout(camera.fov);
  // Looking sideways away from a held arrow must stop, not chase the target.
  const local=FORWARD.clone().applyQuaternion(quaternion).applyQuaternion(this.anchor.clone().invert());if(!this.target&&Math.abs(Math.asin(clamp(local.y,-1,1)))<.12){const f=FORWARD.clone().applyQuaternion(quaternion);this.anchor.setFromEuler(new THREE.Euler(this.anchorPitch,Math.atan2(-f.x,-f.z),this.anchorRoll,'YXZ'));}
  const center=position.clone().add(FORWARD.clone().applyQuaternion(this.anchor).multiplyScalar(this.distance));worldPose(this.group,center,this.anchor);this.group.visible=true;worldPose(this.cursor,ray.at(.8,new THREE.Vector3()),quaternion);this.cursor.visible=true;
  const button=menuHit?null:this.hit(ray);if(!button){this.resetProgress();this.paint();return {consumed:false,...this.getState()};}
  if(this.target!==button.id){this.resetProgress();this.target=button.id;}this.elapsed=Math.min(this.dwellSeconds,this.elapsed+delta);this.moving=false;this.blocked=false;
  const armed=this.elapsed>=this.dwellSeconds-1e-7;
  if(armed&&delta>0){const direction=FORWARD.clone().applyQuaternion(quaternion);direction.y=0;if(direction.length()>.15){direction.normalize().multiplyScalar(button.sign);this.speed=Math.min(this.maxSpeed,this.speed+this.acceleration*delta);let accepted=false;try{accepted=typeof this.onMove==='function'&&this.onMove(direction,this.speed*delta)!==false;}catch{}this.blocked=!accepted;this.moving=accepted;if(!accepted)this.speed=0;}else this.speed=0;}
  this.paint();return {consumed:true,armed,...this.getState()};
 }
 destroy(){if(this.destroyed)return;this.stop({hide:true});this.destroyed=true;this.group.removeFromParent();this.group.clear();this.cursor.removeFromParent();for(const resource of new Set(this.resources))resource.dispose();this.resources=[];this.onMove=null;}
}
