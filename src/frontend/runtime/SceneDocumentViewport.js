import * as THREE from '../../../node_modules/three/build/three.module.js';
import {OrbitControls} from '../../../node_modules/three/examples/jsm/controls/OrbitControls.js';
import {configureRenderer,createDefaultLighting,createDesktopPipeline,RENDER_PROFILE} from './SceneRenderCore.js';
import {SceneSound} from './SceneSound.js';
import {SceneNavigation,sweepVRMove} from './SceneNavigation.js';
import {PhoneVR} from './PhoneVR.js';
import {dynamicColliderOverlap} from './scene-collision.js';
import {EnvironmentController} from './SceneEnvironment.js';
import {installLightingProfile,validateLightingProfile} from './scene-lighting-profile.js';
import {batchSceneDocument,entityGroup} from './document-editing.js';

const finitePoint=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);
const maps=new Set(['overview','plan']);
function assertLightingReady(interior,metadata){const profile=metadata?.lightingProfile;if(profile){validateLightingProfile(profile);if(profile.environment&&!interior.textureMap?.has(profile.environment.textureId))throw new Error('場景天空貼圖尚未完成解碼。');}return profile;}

// Geometry, materials, interaction pivots and collisions come only from the
// validated document runtime. Editor and viewer use this same live scene.
export class SceneDocumentViewport{
 constructor(options={}){
  this.options=options;this.interior=options.interior;this.document=options.document||this.interior?.document;
  this.metadata=options.metadata||this.document?.metadata||{};this.listeners=[];this.keys=new Set();this.disposed=false;
  this.state={view:'overview',walking:false,ready:false,lighting:'natural',palette:'warm'};
  this.yaw=0;this.pitch=0;this.needsRender=true;this.shadowDirty=true;this.lastRender=-Infinity;this.lastShadow=-Infinity;this.soundTravel=0;this.captureResources=new Map();
  this.sound=new SceneSound({onChange:state=>{if(!this.disposed)this.options.onSoundChange?.(state);}});
  this.soundPose={rotation:new THREE.Quaternion(),forward:new THREE.Vector3(),up:new THREE.Vector3()};
 }
 mount(container){
  if(typeof container==='string')container=document.querySelector(container);if(!container)throw new Error('找不到場景容器。');
  this.element=document.createElement('div');this.element.className='scene-viewport';this.element.setAttribute('role','region');this.element.setAttribute('aria-label','可編輯三維場景');container.appendChild(this.element);
  try{
   if(!this.interior?.group)throw new Error('尚未提供完整場景資料。');
   this.renderer=configureRenderer(new THREE.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true,powerPreference:'default'}));
   this.canvas=this.renderer.domElement;this.canvas.className='residence-canvas';this.canvas.tabIndex=0;this.canvas.setAttribute('aria-label','3D 場景：拖曳轉頭，WASD 或方向鍵移動');this.element.appendChild(this.canvas);
   this.scene=new THREE.Scene();this.scene.background=new THREE.Color(RENDER_PROFILE.background);
   this.camera=this.perspectiveCamera=new THREE.PerspectiveCamera(62,1,.05,1000);this.camera.rotation.order='YXZ';
   this.planCamera=new THREE.OrthographicCamera(-10,10,10,-10,.05,2000);this.planCamera.up.set(0,0,-1);
   this.orbit=new OrbitControls(this.camera,this.canvas);this.orbit.enableDamping=true;this.orbit.maxPolarAngle=Math.PI*.48;this.orbit.maxDistance=1000;
   this.orbit.addEventListener('change',()=>this.requestRender());
   this.desktopPipeline=createDesktopPipeline(this.renderer,this.scene,this.camera,{ambientOcclusion:!globalThis.matchMedia?.('(pointer: coarse)').matches});
   this.composer=this.desktopPipeline.composer;this.renderPass=this.desktopPipeline.renderPass;this.ao=this.desktopPipeline.ao;
   const climate=this.metadata.lightingProfile?.environment?.state||this.metadata.environment||{};this.environmentController=new EnvironmentController({scene:this.scene,renderer:this.renderer,weather:this.options.weather||climate.weather,timeOfDay:this.options.timeOfDay||climate.timeOfDay});
   this.installInterior(this.interior);this.bindInputs();this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(this.element);
   const initial=this.metadata.initialView;this.setView(this.spaces[initial]?initial:Object.keys(this.spaces).find(id=>!maps.has(id))||'overview',true);this.resize();
   this.vr=new SceneNavigation(this,{homeView:this.getHomeView()});
   this.phoneVR=new PhoneVR({renderer:this.renderer,scene:this.scene,camera:this.perspectiveCamera,element:this.element,
    onMove:(direction,distance)=>this.movePhone(direction,distance),onTeleport:ray=>this.teleportPhone(ray),onInteract:ray=>this.interactPhone(ray),onAction:id=>this.phoneAction(id),onChange:()=>this.phoneChanged()});
   this.lastFrame=performance.now();this.renderer.setAnimationLoop((now,frame)=>this.frame(now,frame));
   this.state.ready=true;this.options.onReady?.({viewport:this,interior:this.interior});return this;
  }catch(error){this.state.error=String(error?.message||error);const text=document.createElement('p');text.className='scene-error';text.textContent='無法啟動 3D 場景：'+this.state.error;this.element.appendChild(text);this.options.onError?.({message:this.state.error});return this;}
 }
 listen(target,type,handler,options){target.addEventListener(type,handler,options);this.listeners.push(()=>target.removeEventListener(type,handler,options));}
 installInterior(interior){
  const profile=assertLightingReady(interior,this.metadata);
  this.interior=interior;this.batching=(this.options.batchInterior||batchSceneDocument)(interior);this.scene.add(interior.group);interior.group.updateWorldMatrix(true,true);
  this.bounds=new THREE.Box3().setFromObject(interior.group);if(this.bounds.isEmpty())this.bounds.set(new THREE.Vector3(-3,0,-3),new THREE.Vector3(3,3,3));
  this.collisionHeights=new Map();for(const collider of interior.colliders||[])if(collider.entityId&&!this.collisionHeights.has(collider.entityId)){const owner=entityGroup(interior,collider.entityId);if(owner){const bounds=new THREE.Box3().setFromObject(owner);this.collisionHeights.set(collider.entityId,{min:bounds.min.y,max:bounds.max.y,owner,version:owner.matrixWorld.elements.slice()});}}
  this.sceneLighting?.dispose();this.sceneLighting=profile?installLightingProfile(this.scene,this.renderer,profile,{metadata:this.metadata,interior}):createDefaultLighting(this.scene);this.lightingProfile=Boolean(profile);this.sun=this.sceneLighting.sun;this.sceneLighting.setEnvironmentEnabled?.(false);this.sceneLighting.fit(this.bounds);
  if(!this.state.ready&&profile)this.state.lighting=profile.initialMode;this.sceneLighting.setMode?.(this.state.lighting);
  if(this.environmentController){const roof=new THREE.Box3().setFromObject(interior.roof),exclusions=Array.isArray(this.metadata.rainExclusions)?this.metadata.rainExclusions:Array.isArray(this.metadata.roomRects)?this.metadata.roomRects.filter(room=>room.outdoor!==true&&room.type!=='balcony').map(({minX,maxX,minZ,maxZ})=>({minX,maxX,minZ,maxZ})):!roof.isEmpty()?[{minX:roof.min.x,maxX:roof.max.x,minZ:roof.min.z,maxZ:roof.max.z}]:[];this.environmentController.setBounds({minX:this.bounds.min.x,maxX:this.bounds.max.x,minY:this.bounds.min.y,maxY:this.bounds.max.y,minZ:this.bounds.min.z,maxZ:this.bounds.max.z},undefined,exclusions);this.applyEnvironmentLighting();}
  this.spaces={};const input=this.metadata.spaces||{};
  for(const [key,value] of Array.isArray(input)?input.map((value,index)=>[value.id||'space-'+index,value]):Object.entries(input))if(value&&finitePoint(value.position)&&finitePoint(value.target))this.spaces[key]={...value,label:String(value.label||key),fov:Number.isFinite(value.fov)?THREE.MathUtils.clamp(value.fov,1,179):62};
  this.roofVisible=this.metadata.roof!==false;this.wallPlane=new THREE.Plane(new THREE.Vector3(0,-1,0),this.bounds.min.y+1.35);this.requestRender(true);
 }
 replaceInterior(interior,document){
  if(this.disposed||!this.scene||!interior?.group)return false;if(this.vr?.presenting||this.vr?.snapshot||this.phoneVR?.active||this.phoneVR?.pending)throw new Error('請先退出 VR，再調整場景。');
  assertLightingReady(interior,document?.metadata||interior.document?.metadata||this.metadata);
  const saved={position:this.camera.position.clone(),quaternion:this.camera.quaternion.clone(),target:this.orbit.target.clone(),fov:this.camera.fov,zoom:this.camera.zoom,view:this.state.view};
  this.setWalkMode(false);this.sound.stopAll();this.selectObject(null);this.clearObjectHover();const previous=this.interior;previous.group.removeFromParent();
  this.document=document||interior.document||this.document;this.metadata=this.document?.metadata||this.metadata;this.options.document=this.document;this.installInterior(interior);this.setView(saved.view,true);this.setLighting(this.state.lighting);this.setPalette(this.state.palette);
  this.camera.position.copy(saved.position);this.camera.quaternion.copy(saved.quaternion);this.orbit.target.copy(saved.target);this.camera.fov=saved.fov;this.camera.zoom=saved.zoom;this.camera.updateProjectionMatrix();this.syncAngles();previous.dispose?.();this.updateSound();this.requestRender(true);return true;
 }
 viewPoint(){return this.camera.position;}
 getHomeView(){
  const configured=this.metadata.homeView,home=typeof configured==='string'?this.spaces?.[configured]:configured;
  if(home&&finitePoint(home.position)&&finitePoint(home.target))return home;
  const space=Object.entries(this.spaces||{}).find(([id])=>!maps.has(id));if(space)return space[1];
  const p=this.findSpawn(),center=this.bounds?.getCenter(new THREE.Vector3())||new THREE.Vector3();return {position:[p.x,p.y,p.z],target:[center.x,p.y,center.z-1],label:'起點'};
 }
 findSpawn(){
  const home=Object.values(this.spaces||{}).find(space=>this.canStand(space.position[0],space.position[2],space.position[1]));if(home)return new THREE.Vector3(...home.position);
  const regions=this.interior?.walkRects?.length?this.interior.walkRects:this.bounds?[{minX:this.bounds.min.x,maxX:this.bounds.max.x,minZ:this.bounds.min.z,maxZ:this.bounds.max.z}]:[];
  for(const r of regions)for(const a of [.5,.25,.75,.1,.9])for(const b of [.5,.25,.75,.1,.9]){const x=r.minX+(r.maxX-r.minX)*a,z=r.minZ+(r.maxZ-r.minZ)*b,y=this.floorAt(x,z,(this.bounds?.min.y||0)+1.65);if(Number.isFinite(y)&&this.canStand(x,z,y+1.65))return new THREE.Vector3(x,y+1.65,z);}
  const center=this.bounds?.getCenter(new THREE.Vector3())||new THREE.Vector3();return new THREE.Vector3(center.x,(this.bounds?.min.y||0)+1.65,center.z);
 }
 floorAt(x,z,eyeY=this.camera?.position.y){
  const floors=this.interior?.floors||[];if(!floors.length)return this.bounds?.min.y||0;
  const height=Number.isFinite(eyeY)?eyeY+.3:(this.bounds?.max.y||0)+1,ray=new THREE.Raycaster(new THREE.Vector3(x,height,z),new THREE.Vector3(0,-1,0),0,10000);
  const hits=ray.intersectObjects(floors,true);return hits.length?hits[0].point.y:null;
 }
 canStand(x,z,eyeY=this.camera?.position.y){
  if(!Number.isFinite(x)||!Number.isFinite(z))return false;const radius=.18,regions=this.interior?.walkRects||[];
  const inside=(px,pz)=>regions.length?regions.some(r=>px>=r.minX&&px<=r.maxX&&pz>=r.minZ&&pz<=r.maxZ):this.bounds&&px>=this.bounds.min.x&&px<=this.bounds.max.x&&pz>=this.bounds.min.z&&pz<=this.bounds.max.z;
  if(![[x,z],[x-radius,z],[x+radius,z],[x,z-radius],[x,z+radius]].every(([px,pz])=>inside(px,pz)))return false;
  const floor=this.floorAt(x,z,eyeY);if(!Number.isFinite(floor)||!this.interior?.floors?.length&&!regions.length)return false;
  for(const c of this.interior?.colliders||[]){if(c.active===false||x<=c.minX-radius||x>=c.maxX+radius||z<=c.minZ-radius||z>=c.maxZ+radius)continue;
   const dynamic=dynamicColliderOverlap(this.interior,c,x,z,{radius,minY:floor+.08,maxY:floor+1.55});if(dynamic!==null){if(dynamic)return false;continue;}
   const height=this.collisionHeights?.get(c.entityId);if(height){const matrix=height.owner.matrixWorld.elements;if(matrix.some((value,index)=>value!==height.version[index])){const bounds=new THREE.Box3().setFromObject(height.owner);height.min=bounds.min.y;height.max=bounds.max.y;height.version=height.owner.matrixWorld.elements.slice();}if(height.max<=floor+.08||height.min>=floor+1.55)continue;}return false;
  }return true;
 }
 isHeadPoseSafe(position){const floor=this.floorAt(position.x,position.z,position.y);return Number.isFinite(floor)&&position.y>floor+.15&&position.y<floor+(Number.isFinite(this.metadata.ceiling)?this.metadata.ceiling:3.3)-.06;}
 moveWorld(dx,dz){
  if(this.vr?.presenting||this.vr?.snapshot||this.phoneVR?.active||this.phoneVR?.pending||!this.camera)return;const p=this.camera.position,start=p.clone(),steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.07));
  for(let i=0;i<steps;i++){const floor=this.floorAt(p.x,p.z,p.y),x=p.x+dx/steps,z=p.z+dz/steps;if(this.canStand(x,p.z,p.y)&&Math.abs(this.floorAt(x,p.z,p.y)-floor)<.35)p.x=x;if(this.canStand(p.x,z,p.y)&&Math.abs(this.floorAt(p.x,z,p.y)-floor)<.35)p.z=z;}
  if(this.state.walking){p.y=this.floorAt(p.x,p.z,p.y)+1.65;this.addSoundTravel(Math.hypot(p.x-start.x,p.z-start.z),p);}if(p.distanceToSquared(start)>1e-12)this.requestRender();
 }
 moveLocal(side,forward){this.moveWorld(Math.cos(this.yaw)*side-Math.sin(this.yaw)*forward,-Math.sin(this.yaw)*side-Math.cos(this.yaw)*forward);}
 move(direction){if(!this.state.walking)this.setWalkMode(true);if(direction==='forward')this.moveLocal(0,.3);if(direction==='back')this.moveLocal(0,-.3);if(direction==='left')this.moveLocal(-.3,0);if(direction==='right')this.moveLocal(.3,0);}
 teleportTo(x,z,{floorHeight,heading}={}){if(this.disposed||this.vr?.presenting||this.vr?.snapshot||this.phoneVR?.active||this.phoneVR?.pending||this.options.isEditing?.()||!Number.isFinite(x)||!Number.isFinite(z))return false;const floor=Number.isFinite(floorHeight)?this.floorAt(x,z,floorHeight+1.65):this.floorAt(x,z,(this.bounds?.max.y||0)+1.65);if(!Number.isFinite(floor)||!this.canStand(x,z,floor+1.65))return false;const rotation=this.perspectiveCamera.quaternion.clone();this.setView('walk');this.camera.position.set(x,floor+1.65,z);this.camera.quaternion.copy(rotation);if(Number.isFinite(heading))this.camera.rotation.y=heading;this.syncAngles();if(!this.setWalkMode(true))return false;this.soundTravel=0;this.updateSound();this.requestRender();this.options.onWalkTarget?.({x,y:floor,z});return true;}
 syncAngles(){this.yaw=this.camera.rotation.y;this.pitch=this.camera.rotation.x;}
 applyAngles(){this.camera.rotation.set(this.pitch,this.yaw,0,'YXZ');this.requestRender();}
 setWalkMode(value){
  if(this.vr?.presenting||this.vr?.snapshot||this.phoneVR?.active||this.phoneVR?.pending||!this.camera)return false;
  if(value&&maps.has(this.state.view)){const home=this.getHomeView();this.camera=this.perspectiveCamera;this.orbit.object=this.camera;this.camera.position.fromArray(home.position);this.camera.lookAt(new THREE.Vector3(...home.target));this.state.view=Object.keys(this.spaces).find(id=>this.spaces[id]===home)||'walk';this.applyCutaway(false);}
  if(value&&!this.canStand(this.camera.position.x,this.camera.position.z,this.camera.position.y)){const spawn=this.findSpawn();if(!this.canStand(spawn.x,spawn.z,spawn.y))return false;this.camera.position.copy(spawn);}
  this.state.walking=Boolean(value);this.soundTravel=0;this.keys.clear();this.orbit.enabled=maps.has(this.state.view)&&!value;this.syncAngles();this.element?.classList.toggle('is-walking',this.state.walking);if(value)this.canvas?.focus({preventScroll:true});this.options.onModeChange?.({walking:this.state.walking});this.requestRender();return true;
 }
 applyCutaway(value){
  this.interior.roof.visible=!value&&this.roofVisible;this.interior.wallCaps.visible=value;this.interior.labels.visible=Boolean(value&&this.spaceLabelsVisible);
  this.interior.group.traverse(object=>{if(object.isMesh)for(const material of Array.isArray(object.material)?object.material:[object.material]){material.clippingPlanes=value?[this.wallPlane]:null;material.clipShadows=true;material.needsUpdate=true;}});
 }
 setView(id){
  if(this.disposed||this.vr?.presenting||this.vr?.snapshot||this.phoneVR?.active||this.phoneVR?.pending||!this.camera)return false;
  if(id==='living'&&!this.spaces.living)id=Object.keys(this.spaces).find(key=>!maps.has(key))||'overview';const space=this.spaces[id];if(!space&&!maps.has(id)&&id!=='walk')return false;
  this.setWalkMode(false);this.state.view=id;this.camera=id==='plan'?this.planCamera:this.perspectiveCamera;this.orbit.object=this.camera;this.orbit.enabled=maps.has(id);this.orbit.enableRotate=id!=='plan';const center=this.bounds.getCenter(new THREE.Vector3()),size=this.bounds.getSize(new THREE.Vector3()),span=Math.max(size.x,size.y,size.z,4);
  if(space){this.camera.position.fromArray(space.position);this.camera.lookAt(new THREE.Vector3(...space.target));this.camera.fov=space.fov;this.orbit.target.fromArray(space.target);}
  else if(id==='walk'){const home=this.getHomeView();this.camera.position.fromArray(home.position);this.camera.lookAt(new THREE.Vector3(...home.target));}
  else{this.orbit.target.copy(center);if(id==='plan'){this.planSpan=span*.65;this.camera.position.set(center.x,this.bounds.max.y+span*2+10,center.z);this.camera.lookAt(center);}else{this.camera.position.copy(center).add(new THREE.Vector3(span*.75,span*1.25,span*.85));this.camera.lookAt(center);this.camera.fov=47;}}
  this.applyCutaway(maps.has(id));this.syncAngles();this.resize();this.updateSound();this.requestRender(true);this.options.onViewChange?.({view:id,label:space?.label||id});return true;
 }
 setLighting(mode){if(!['natural','interior','mixed'].includes(mode)||!this.sceneLighting)return false;this.state.lighting=mode;if(this.sceneLighting.setMode)this.sceneLighting.setMode(mode);else this.interior.setLighting?.(mode);this.applyEnvironmentLighting();this.updateLocalLighting();this.requestRender(true);this.options.onLightingChange?.({lighting:mode});return true;}
 applyEnvironmentLighting(){if(!this.sceneLighting||!this.renderer)return;const environment=this.environmentController?.getLighting();if(this.lightingProfile){if(environment)this.sceneLighting.applyEnvironment?.(environment);}else{const interior=this.state.lighting==='interior',hemi=this.sceneLighting.hemi,sun=this.sun;hemi.intensity=(interior?.45:.85)*(environment?.daylightMultiplier??1);sun.intensity=(interior?.35:1.7)*(environment?.directMultiplier??1);this.renderer.toneMappingExposure=RENDER_PROFILE.exposure*(environment?.exposure??1);if(environment){hemi.color.set(environment.skyColor);hemi.groundColor.set(environment.groundColor);sun.color.set(environment.directColor);const center=this.bounds.getCenter(new THREE.Vector3()),distance=Math.max(25,this.bounds.getSize(new THREE.Vector3()).length()*1.5);sun.position.copy(center).addScaledVector(new THREE.Vector3(...environment.direction),distance);this.scene.environmentIntensity=RENDER_PROFILE.environmentIntensity*Math.max(.035,environment.daylightMultiplier);}}this.requestRender(true);}
 setWeather(value){if(!this.environmentController?.setWeather(value))return false;this.applyEnvironmentLighting();this.options.onEnvironmentChange?.(this.environmentController.getState());return true;}
 setTimeOfDay(value){if(!this.environmentController?.setTimeOfDay(value))return false;this.applyEnvironmentLighting();this.options.onEnvironmentChange?.(this.environmentController.getState());return true;}
 updateLocalLighting(){this.sceneLighting?.update?.(this.vr?.presenting?this.vr.headWorld:this.camera?.position);this.requestRender();}
 setPalette(value){if(this.interior?.setPalette?.(value)===false)return false;this.state.palette=value;this.requestRender(true);return true;}
 setSpaceLabelsVisible(value){this.spaceLabelsVisible=Boolean(value);this.interior.labels.visible=Boolean(value&&maps.has(this.state.view));this.requestRender();return true;}
 setSpaceLinksSuspended(){}
 getSelectedObject(){const item=this.interior?.interactions.find(value=>value.id===this.selectedObjectId);if(item)return {id:item.id,label:item.label,kind:item.kind,open:item.open,entityId:item.pivot.userData.sceneEntityId||item.pivot.userData.entityId};const entity=this.interior?.entityMap?.get(this.selectedObjectId);return entity?{id:entity.id,entityId:entity.id,label:entity.label,kind:entity.kind}:null;}
 focusEntity(id){const group=entityGroup(this.interior,id);if(!group||this.vr?.presenting||this.vr?.snapshot||this.phoneVR?.active||this.phoneVR?.pending)return false;this.setWalkMode(false);const bounds=new THREE.Box3().setFromObject(group),center=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3()),span=Math.max(1,size.length());this.camera=this.perspectiveCamera;this.orbit.object=this.camera;this.state.view='walk';this.applyCutaway(false);this.camera.position.copy(center).add(new THREE.Vector3(span*.8,span*.7,span));this.camera.lookAt(center);this.orbit.target.copy(center);this.syncAngles();this.selectObject(id);this.resize();this.requestRender();return true;}
 selectObject(id,direct=false){this.selectedObjectId=id;this.selectionHelper?.removeFromParent();this.selectionHelper?.dispose();const item=this.interior.interactions.find(value=>value.id===id),group=item?.pivot||entityGroup(this.interior,id);if(group){this.selectionHelper=new THREE.BoxHelper(group,0xc29355);this.scene.add(this.selectionHelper);}this.options.onObjectSelect?.(this.getSelectedObject()?{...this.getSelectedObject(),direct}:null);this.requestRender();}
 clearObjectHover(){this.hoveredObjectId=null;if(this.canvas)this.canvas.style.cursor=this.state.walking?'crosshair':'grab';this.options.onObjectHover?.(null);}
 pickRayHit(ray){const visible=object=>{for(let node=object;node;node=node.parent)if(!node.visible)return false;return true;};return ray.intersectObject(this.interior.group,true).find(hit=>hit.object.isMesh&&!hit.object.userData.floor&&!hit.object.userData.ignorePicking&&visible(hit.object)&&!(hit.object.material?.transparent&&hit.object.material.opacity<.35&&!hit.object.userData.interactionId))||null;}
 hitAt(x,y){const rect=this.canvas.getBoundingClientRect(),ray=new THREE.Raycaster();this.camera.updateMatrixWorld(true);ray.setFromCamera(new THREE.Vector2((x-rect.left)/rect.width*2-1,-(y-rect.top)/rect.height*2+1),this.camera);return this.pickRayHit(ray);}
 interactionStates(){return this.interior.interactions.map(({id,open})=>({id,open:Boolean(open)}));}
 activateObject(id,open){const item=this.interior?.interactions.find(value=>value.id===id);if(!item)return false;const value=typeof open==='boolean'?open:!item.open,changed=value!==item.open;if(item.kind==='light-switch'){if(value&&this.state.lighting==='natural'){this.interior.setAllRoomLights(false);this.setLighting('mixed');}this.interior.setRoomLight(item.roomId,value);}else this.interior.setObjectOpen(id,value);
  this.updateSound();this.updateLocalLighting();if(changed&&item.kind!=='faucet')this.sound.effect(item.kind==='light-switch'?'switch':item.kind==='slide'?'slide':/櫃|冰箱|烤箱|微波|洗碗|抽屜/.test(item.label)?'cabinet':'door',item.pivot.getWorldPosition(new THREE.Vector3()).toArray(),{open:value});
  if(changed)this.options.onDocumentInteraction?.({id,open:item.open,states:this.interactionStates()});this.requestRender(true);return true;
 }
 toggleSelectedObject(open){if(!this.selectedObjectId)return false;const result=this.activateObject(this.selectedObjectId,open);this.options.onObjectSelect?.(this.getSelectedObject());return result;}
 resetObjects(){this.interior.resetObjects();this.updateSound();this.updateLocalLighting();this.requestRender(true);this.options.onDocumentReset?.({states:this.interactionStates()});this.options.onObjectSelect?.(this.getSelectedObject());}
 getSoundState(){return this.sound.getState();}
 async setSoundEnabled(value){if(this.disposed||typeof value!=='boolean')return false;const result=await this.sound.setEnabled(value);if(!this.disposed){this.soundTravel=0;this.updateSound();}const state=this.getSoundState();return result||Boolean(value&&state.enabled&&state.paused);}
 setSoundVolume(value){return !this.disposed&&Number.isFinite(value)&&value>=0&&value<=1&&this.sound.setVolume(value);}
 addSoundTravel(distance,position=this.camera?.position){if(!this.getSoundState().active||!Number.isFinite(distance)||distance<=0||!position)return;this.soundTravel+=distance;if(this.soundTravel>=.62){this.soundTravel%=.62;this.sound.effect('step',[position.x,this.floorAt(position.x,position.z,position.y)+.04,position.z]);}}
 updateSound(){if(this.disposed||!this.camera)return;const paused=Boolean(globalThis.document?.hidden||this.vr?.snapshot&&!this.vr?.presenting||this.vr?.presenting&&this.vr.session?.visibilityState!=='visible'||!this.vr?.presenting&&maps.has(this.state.view));if(this.soundPaused!==paused){this.soundPaused=paused;this.sound.suspend(paused);this.soundTravel=0;}if(paused||!this.getSoundState().enabled)return;const pose=this.soundPose,vr=this.vr?.presenting;if(vr)pose.rotation.copy(this.vr.rig.quaternion).multiply(this.vr.localQuaternion);else this.camera.getWorldQuaternion(pose.rotation);pose.forward.set(0,0,-1).applyQuaternion(pose.rotation);pose.up.set(0,1,0).applyQuaternion(pose.rotation);const p=vr?this.vr.headWorld:this.camera.position;this.sound.setListener(p.toArray(),pose.forward.toArray(),pose.up.toArray());for(const item of this.interior.interactions)if(item.faucet){const outlet=item.faucet.outlet;this.sound.water(item.id,item.open,[outlet.x,item.faucet.bottom+.05,outlet.z]);}}
 bindInputs(){
  this.listen(this.canvas,'pointerdown',event=>{if(this.vr?.presenting||this.vr?.snapshot||this.phoneVR?.active||this.phoneVR?.pending||maps.has(this.state.view))return;this.press={x:event.clientX,y:event.clientY,pointerId:event.pointerId};this.look={...this.press};this.canvas.focus({preventScroll:true});this.canvas.setPointerCapture(event.pointerId);this.syncAngles();});
  this.listen(this.canvas,'pointermove',event=>{if(this.phoneVR?.active||this.phoneVR?.pending)return;if(this.look){this.yaw+=(event.clientX-this.look.x)*.003;this.pitch=THREE.MathUtils.clamp(this.pitch+(event.clientY-this.look.y)*.003,-1.3,1.3);this.look={x:event.clientX,y:event.clientY};this.applyAngles();}});
  this.listen(this.canvas,'pointerup',event=>{if(this.phoneVR?.active||this.phoneVR?.pending){this.releaseInputs();return;}const press=this.press;this.press=null;this.look=null;if(!press||Math.hypot(press.x-event.clientX,press.y-event.clientY)>5)return;const hit=this.hitAt(event.clientX,event.clientY),id=hit?.object.userData.interactionId;if(id){this.activateObject(id);this.selectObject(id,true);}else{let node=hit?.object,entityId;while(node&&!entityId){entityId=node.userData.sceneEntityId||node.userData.entityId;node=node.parent;}this.selectObject(entityId||null,true);}});
  const release=()=>{this.press=null;this.look=null;};this.listen(this.canvas,'pointercancel',release);this.listen(this.canvas,'lostpointercapture',release);
  this.listen(this.canvas,'dblclick',event=>{if(event.button!==0||this.state.view!=='plan'||this.vr?.presenting||this.vr?.snapshot||this.phoneVR?.active||this.phoneVR?.pending||this.options.isEditing?.())return;const rect=this.canvas.getBoundingClientRect(),ray=new THREE.Raycaster();this.camera.updateMatrixWorld(true);ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1),this.camera);const hit=ray.intersectObjects(this.interior.floors||[],true).find(hit=>this.wallPlane.distanceToPoint(hit.point)>=-.001&&this.canStand(hit.point.x,hit.point.z,hit.point.y+1.65));if(hit&&this.teleportTo(hit.point.x,hit.point.z,{floorHeight:hit.point.y})){event.preventDefault();event.stopPropagation?.();}});
  this.listen(this.canvas,'wheel',event=>{if(maps.has(this.state.view)||this.vr?.presenting||this.phoneVR?.active||this.phoneVR?.pending)return;event.preventDefault();if(this.state.walking)this.moveLocal(0,-event.deltaY*.004);else{this.camera.fov=THREE.MathUtils.clamp(this.camera.fov+event.deltaY*.025,42,78);this.camera.updateProjectionMatrix();this.requestRender();}},{passive:false});
  this.listen(window,'keydown',event=>{if(this.phoneVR?.active||this.phoneVR?.pending){if(event.code==='Escape')this.exitPhoneVR();return;}if(this.vr?.presenting||this.vr?.snapshot||event.target?.closest?.('input,textarea,select,button,[role="button"],[contenteditable="true"]'))return;if(event.code==='Escape'){this.setWalkMode(false);return;}if(event.code==='ShiftLeft'||event.code==='ShiftRight'){this.interior.setWallsTransparent?.(true);this.requestRender(true);}if(this.state.walking&&['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.code)){event.preventDefault();this.keys.add(event.code);}});
  this.listen(window,'keyup',event=>{this.keys.delete(event.code);if(event.code==='ShiftLeft'||event.code==='ShiftRight'){this.interior.setWallsTransparent?.(false);this.requestRender(true);}});
  this.listen(window,'blur',()=>this.releaseInputs());this.listen(document,'visibilitychange',()=>{if(document.hidden)this.releaseInputs();this.updateSound();});
 }
 releaseInputs(){this.keys.clear();this.press=null;this.look=null;this.soundTravel=0;this.interior?.setWallsTransparent?.(false);this.requestRender(true);}
 requestRender(shadows=false){this.needsRender=true;if(shadows)this.shadowDirty=true;}
 invalidate(){this.requestRender();}
 frame(now,xrFrame){
  if(this.disposed||!this.renderer)return;const dt=Math.max(0,Math.min(.04,(now-this.lastFrame)/1000||.016));this.lastFrame=now;
  if(this.vr?.presenting){this.vr.update(dt,xrFrame);if(this.vr.session?.visibilityState==='visible'){this.interior.update(dt);this.environmentController?.update(dt);this.sceneLighting.update?.(this.vr.headWorld);}this.updateSound();this.desktopPipeline.render({camera:this.perspectiveCamera,xr:true,now,shadowsDirty:true});if(this.vr.session?.visibilityState==='visible')this.options.onPose?.();return;}
  if(this.vr?.snapshot||document.hidden){this.updateSound();return;}
  if(this.phoneVR?.active){
   this.phoneVR.update(dt);if(!this.phoneVR.active)return;
   const moving=this.interior.interactions.some(item=>item.progress!==item.target);this.interior.update(dt);this.environmentController?.update(dt);this.sceneLighting.update?.(this.camera.position);this.updateSound();
   if((this.shadowDirty||moving)&&now-this.lastShadow>=100){this.scene.traverse(object=>{if(object.isLight&&object.castShadow&&object.shadow)object.shadow.needsUpdate=true;});this.renderer.shadowMap.needsUpdate=true;this.lastShadow=now;this.shadowDirty=false;}
   this.phoneVR.render();this.options.onPose?.();return;
  }
  if(this.phoneVR?.pending)return;
  this.environmentController?.update(dt);if(this.environmentController?.active)this.requestRender();
  const moving=this.interior.interactions.some(item=>item.progress!==item.target),flow=this.interior.interactions.some(item=>item.faucet&&item.open);this.interior.update(dt);if(moving||flow)this.requestRender(moving);
  if(this.state.walking){let forward=Number(this.keys.has('KeyW')||this.keys.has('ArrowUp'))-Number(this.keys.has('KeyS')||this.keys.has('ArrowDown')),side=Number(this.keys.has('KeyD')||this.keys.has('ArrowRight'))-Number(this.keys.has('KeyA')||this.keys.has('ArrowLeft'));const length=Math.max(1,Math.hypot(forward,side));if(forward||side)this.moveLocal(side/length*dt*1.6,forward/length*dt*1.6);}else if(this.orbit.enabled)this.orbit.update();
  this.selectionHelper?.update();this.updateSound();if(!this.needsRender||now-this.lastRender<1000/30-.75)return;
  const refresh=this.shadowDirty&&now-this.lastShadow>=100;if(refresh){this.shadowDirty=false;this.lastShadow=now;}
  this.sceneLighting.update?.(this.camera.position);this.desktopPipeline.render({camera:this.camera,now,shadowsDirty:refresh,forceShadows:refresh,ambientOcclusion:!maps.has(this.state.view)&&!globalThis.matchMedia?.('(pointer: coarse)').matches});this.needsRender=this.shadowDirty;this.lastRender=now;this.options.onPose?.();
 }
 resize(){if(this.disposed||!this.renderer||this.vr?.presenting||this.vr?.snapshot)return;if(this.phoneVR?.active){this.phoneVR.resize();return;}const rectangle=this.element.getBoundingClientRect(),width=Math.max(1,rectangle.width),height=Math.max(1,rectangle.height);this.perspectiveCamera.aspect=width/height;this.perspectiveCamera.updateProjectionMatrix();const span=this.planSpan||10,ratio=width/height;Object.assign(this.planCamera,{left:-span*Math.max(1,ratio),right:span*Math.max(1,ratio),top:span*Math.max(1,1/ratio),bottom:-span*Math.max(1,1/ratio)});this.planCamera.updateProjectionMatrix();this.desktopPipeline.resize(width,height);this.requestRender();}
 getState(){return {...this.state,...(this.environmentController?.getState()||{weather:'clear',timeOfDay:'noon'}),position:(this.vr?.presenting?this.vr.headWorld:this.camera?.position)?.toArray(),sound:this.getSoundState(),vr:this.getVRStatus(),batching:this.batching,phoneVR:this.getPhoneVRStatus(),targetFps:this.vr?.presenting||this.phoneVR?.active?null:30};}
 getVRStatus(){return this.vr?.getStatus()||{supported:false,secure:Boolean(globalThis.isSecureContext),presenting:false,pending:false,message:'場景尚未完成 VR 初始化'};}
 enterVR(){if(this.phoneVR?.active||this.phoneVR?.pending||this.phoneSnapshot)return Promise.resolve(false);return this.vr?.enter()||Promise.resolve(false);}
 exitVR(){return this.vr?.exit()||Promise.resolve(false);}
 getPhoneVRStatus(){return this.phoneVR?.getStatus()||{active:false,pending:false,message:'手機 VR 尚未初始化'};}
 async enterPhoneVR(){
  if(this.disposed||!this.phoneVR||this.phoneVR.active||this.phoneVR.pending||this.phoneSnapshot||this.vr?.presenting||this.vr?.pending||this.vr?.enterInFlight||this.vr?.snapshot)return false;
  try{this.phoneSnapshot=this.prepareVR();this.state.walking=true;const entered=await this.phoneVR.enter();if(!entered)this.phoneChanged();return entered;}
  catch(error){this.phoneVR.exit();this.phoneChanged();this.options.onError?.({message:error.message});return false;}
 }
 exitPhoneVR(){return this.phoneVR?.exit()||false;}
 phoneChanged(){
  if(this.disposed)return;
  if(this.phoneSnapshot&&!this.phoneVR?.active&&!this.phoneVR?.pending){const saved=this.phoneSnapshot;this.phoneSnapshot=null;this.restoreVR(saved);}
  this.options.onPhoneVRChange?.(this.getPhoneVRStatus());this.requestRender(true);
 }
 canOccupyPhone(x,z,floor){
  if(!Number.isFinite(floor)||!this.canStand(x,z,floor+1.65)||!this.isHeadPoseSafe(new THREE.Vector3(x,floor+1.65,z)))return false;
  for(const collider of this.interior.colliders||[]){if(collider.active===false||x<=collider.minX-.18||x>=collider.maxX+.18||z<=collider.minZ-.18||z>=collider.maxZ+.18)continue;const dynamic=dynamicColliderOverlap(this.interior,collider,x,z,{radius:.18,minY:floor+.08,maxY:floor+1.77});if(dynamic!==null){if(dynamic)return false;continue;}const height=this.collisionHeights?.get(collider.entityId);if(height&&height.max>floor+.08&&height.min<floor+1.77)return false;}
  for(const [dx,dz]of [[-.18,0],[.18,0],[0,-.18],[0,.18]]){const support=this.floorAt(x+dx,z+dz,floor+1.65);if(!Number.isFinite(support)||Math.abs(support-floor)>.35)return false;}
  return true;
 }
 movePhone(direction,distance){
  if(!this.phoneVR?.active||globalThis.document?.hidden||![direction?.x,direction?.z,distance].every(Number.isFinite)||distance<=0)return false;
  const p=this.perspectiveCamera.position,floor=this.floorAt(p.x,p.z,p.y),length=Math.hypot(direction.x,direction.z);if(length<.15||!this.canOccupyPhone(p.x,p.z,floor))return false;
  const step=Math.min(.04,distance),next=sweepVRMove(p,direction.x/length*step,direction.z/length*step,(x,z)=>{const y=this.floorAt(x,z,p.y);return Number.isFinite(y)&&Math.abs(y-floor)<.35&&this.canOccupyPhone(x,z,y);});
  const travel=Math.hypot(next.x-p.x,next.z-p.z);if(travel<1e-8)return false;
  p.set(next.x,this.floorAt(next.x,next.z,p.y)+1.65,next.z);this.addSoundTravel(travel,p);this.requestRender();return true;
 }
 teleportPhone(ray){
  if(!this.phoneVR?.active||!ray?.origin||!ray?.direction)return false;
  const cast=new THREE.Raycaster(ray.origin,ray.direction,0,20),visible=object=>{for(let node=object;node;node=node.parent)if(!node.visible)return false;return true;};
  const hit=cast.intersectObject(this.interior.group,true).find(item=>item.object.isMesh&&visible(item.object));if(!hit?.face)return false;
  const floors=new Set(this.interior.floors||[]);let floorMesh=false;for(let node=hit.object;node;node=node.parent)if(floors.has(node)){floorMesh=true;break;}
  if(!floorMesh||hit.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).y<.65)return false;
  const p=hit.point,floor=this.floorAt(p.x,p.z,p.y+1.65);if(!Number.isFinite(floor)||Math.abs(floor-p.y)>.08||!this.canOccupyPhone(p.x,p.z,floor))return false;
  this.perspectiveCamera.position.set(p.x,floor+1.65,p.z);this.soundTravel=0;this.requestRender();return true;
 }
 interactPhone(ray){
  if(!this.phoneVR?.active||!ray?.origin||!ray?.direction)return false;
  const hit=this.pickRayHit(new THREE.Raycaster(ray.origin,ray.direction,0,4.5)),id=hit?.object.userData.interactionId;
  return !!id&&this.activateObject(id);
 }
 phoneAction(id){
  if(!this.phoneVR?.active)return false;
  if(id==='sound'){this.setSoundEnabled(!this.getSoundState().enabled);return true;}
  if(id==='home'){const home=this.getHomeView(),p=home?.position;if(!finitePoint(p))return false;const floor=this.floorAt(p[0],p[2],p[1]);if(!this.canOccupyPhone(p[0],p[2],floor))return false;this.camera.position.set(p[0],floor+1.65,p[2]);this.soundTravel=0;return true;}
  return false;
 }
 prepareVR(){const destination=!maps.has(this.state.view)&&this.canStand(this.camera.position.x,this.camera.position.z,this.camera.position.y)&&this.isHeadPoseSafe(this.camera.position)?this.camera.position.clone():this.findSpawn();if(!this.canStand(destination.x,destination.z,destination.y)){const error=new Error('此場景尚未提供可行走地面。');error.name='SceneNavigationError';throw error;}const desktop={view:this.state.view,position:this.camera.position.clone(),quaternion:this.camera.quaternion.clone(),target:this.orbit.target.clone(),fov:this.camera.fov,zoom:this.camera.zoom};this.setWalkMode(false);this.releaseInputs();if(maps.has(this.state.view))this.setView('walk');this.camera.position.copy(destination);this.syncAngles();this.orbit.enabled=false;this.clearObjectHover();this.selectObject(null);return {position:this.camera.position.clone(),yaw:this.yaw,desktop};}
 restoreVR(saved){if(this.disposed)return;this.setView(saved.desktop.view);this.camera.position.copy(saved.desktop.position);this.camera.quaternion.copy(saved.desktop.quaternion);this.camera.fov=saved.desktop.fov;this.camera.zoom=saved.desktop.zoom;this.orbit.target.copy(saved.desktop.target);this.camera.updateProjectionMatrix();this.syncAngles();this.resize();this.requestRender(true);}
 reset(){return this.setView(Object.keys(this.spaces).find(id=>!maps.has(id))||'overview');}
 async capture(){if(!this.renderer||this.vr?.presenting||this.vr?.snapshot||this.phoneVR?.active||this.phoneVR?.pending)return null;this.desktopPipeline.render({camera:this.camera,forceShadows:true,ambientOcclusion:!maps.has(this.state.view)});const blob=await new Promise((resolve,reject)=>this.canvas.toBlob(value=>value?resolve(value):reject(new Error('無法擷取場景。')),'image/png'));const url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download='lumiere-scene.png';document.body.appendChild(anchor);anchor.click();anchor.remove();const timer=setTimeout(()=>{URL.revokeObjectURL(url);this.captureResources.delete(url);},30000);this.captureResources.set(url,timer);return blob;}
 destroy(){if(this.disposed)return;this.disposed=true;this.phoneVR?.destroy();this.phoneSnapshot=null;this.vr?.destroy();this.sound.destroy();this.renderer?.setAnimationLoop(null);this.listeners.forEach(remove=>remove());this.listeners=[];this.observer?.disconnect();this.orbit?.dispose();this.selectionHelper?.dispose();this.interior?.dispose?.();this.environmentController?.dispose();this.desktopPipeline?.dispose();this.sceneLighting?.dispose();for(const [url,timer] of this.captureResources){clearTimeout(timer);URL.revokeObjectURL(url);}this.captureResources.clear();this.renderer?.dispose();this.renderer?.forceContextLoss();this.element?.remove();}
}
export default SceneDocumentViewport;
