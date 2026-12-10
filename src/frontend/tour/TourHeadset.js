import * as THREE from '../../../node_modules/three/build/three.module.js';
import {walkStart,walkDestination,stepWalk} from '../designer/walk.js';
import {floorElevation} from '../designer/building-model.js';
import {XRHandInput} from '../runtime/XRHandInput.js';
import {TourFrameHold} from './TourFrameHold.js';
import {TourGaze} from './TourGaze.js';
import {tourHints} from './tour-hints.js';
const sources=session=>Array.from(session?.inputSources||[]);
const {Group}=THREE;
export function readXRStick(source){
 const pad=source?.gamepad;if(source?.hand||source?.targetRayMode!=='tracked-pointer'||pad?.mapping!=='xr-standard'||pad.axes?.length<4)return {x:0,y:0};
 let [x,y]=pad.axes.slice(2,4);if(!Number.isFinite(x)||!Number.isFinite(y))return {x:0,y:0};const length=Math.hypot(x,y);if(length<=.2)return {x:0,y:0};const amount=(Math.min(1,length)-.2)/.8;return {x:x/length*amount,y:y/length*amount};
}
const heading=q=>{const f=new THREE.Vector3(0,0,-1).applyQuaternion(q);return Math.atan2(-f.x,-f.z);};
const finitePose=p=>p&&[p.position?.x,p.position?.y,p.position?.z,p.orientation?.x,p.orientation?.y,p.orientation?.z,p.orientation?.w].every(Number.isFinite);
const helperKinds=new Set(['vertex','opening-marker','label','room-label','space-label','annotation','dimension','measurement','helper']);
const visibleSolid=hit=>{if(!hit.object.isMesh||helperKinds.has(hit.object.userData.kind))return false;for(let object=hit.object;object;object=object.parent)if(!object.visible)return false;return true;};
export function snapXR(rig,localPosition,angle){rig.updateMatrixWorld(true);const before=localPosition.clone().applyMatrix4(rig.matrixWorld);rig.rotation.y+=angle;rig.updateMatrixWorld(true);const after=localPosition.clone().applyMatrix4(rig.matrixWorld);rig.position.x+=before.x-after.x;rig.position.z+=before.z-after.z;rig.updateMatrixWorld(true);}

// The XR camera has its own floor origin. Three updates it from the headset
// pose, leaving the desktop orbit camera and walk controller intact.
export class TourHeadset {
  constructor(view, onChange, {actions={},phone=()=>false}={}) {
    this.view = view;
    this.onChange = onChange;
    this.actions=actions;this.phone=phone;
    this.onSources=this.onSources.bind(this);this.onGazeSelect=this.onGazeSelect.bind(this);this.onLegacySqueeze=this.onLegacySqueeze.bind(this);
    this.state = 'idle';
    this.available = null;
    this.resources=[];this.localPosition=new THREE.Vector3();this.localQuaternion=new THREE.Quaternion();this.headWorld=new THREE.Vector3();this.worldQuaternion=new THREE.Quaternion();this.ray=new THREE.Raycaster();this.ray.far=4.5;
    this.refreshSupport = this.refreshSupport.bind(this);
    this.exit = this.exit.bind(this);
    this.system = globalThis.isSecureContext ? globalThis.navigator?.xr : null;
    this.system?.addEventListener('devicechange', this.refreshSupport);
    this.refreshSupport();
  }

  async refreshSupport() {
    const check = this.supportCheck = {};
    let available = false;
    try { available = !!await this.system?.isSessionSupported('immersive-vr'); }
    catch { /* The browser may block spatial tracking for this document. */ }
    if (this.disposed || this.supportCheck !== check) return;
    this.available = available;
    this.onChange();
  }

  notify(message) {
    if (!this.disposed) this.onChange(message);
  }

  enter() {
    if (this.disposed || this.state !== 'idle' || !this.view.building) return;
    if(this.view.phoneVR?.active||this.view.phoneEntering||this.view.phoneEnterPromise){this.notify('請先退出手機 VR，再進入頭顯 VR。');return;}
    const hints=tourHints(this.phone());
    if (!this.available) {
      this.notify(hints.vrUnavailable);
      return;
    }
    this.ending = null;
    this.state = 'starting';
    this.notify(this.phone()?hints.vrStarting:'請在頭顯中確認進入。VR：張掌開選單、握拳停留 3 秒選取、拳指地坪定位、食指指向行走；亦支援控制器');
    this.starting = this.startSession();
    return this.starting;
  }

  async startSession() {
    const view = this.view;
    let session;
    try {
      const origin = view.walk.body || walkStart(view.building, view.building.activeLevelId);
      // Request synchronously in the click handler to retain user activation.
      session = await this.system.requestSession('immersive-vr', {requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking']});
      if (this.disposed) { await session.end(); return; }
      this.session = session;
      this.selectQueue=new Set();this.snapReady=true;this.sticksArmed=false;this.homeRequested=false;this.needsCalibration=true;this.lastTime=null;this.lastSafeHead=null;
      this.onEnd=()=>queueMicrotask(()=>this.finish(session));this.onSelect=e=>{if(e.inputSource&&!e.inputSource.hand)this.selectQueue.add(e.inputSource);};this.onGrip=e=>{if(!e.inputSource?.hand)this.homeRequested=true;};
      session.addEventListener('end',this.onEnd);session.addEventListener('selectstart',this.onSelect);session.addEventListener('squeezestart',this.onGrip);

      this.desktop = {
        controls: view.controls.enabled, interior: view.interiorMode, street: view.streetMode,
        position: view.camera.position.clone(), orientation: view.camera.quaternion.clone(),
        target: view.controls.target.clone(), orientationActive:!!view.orientation?.active
      };
      view.orientation?.disable();
      view.walk.keys.clear();
      view.controls.enabled = false;
      view.interiorMode = view.streetMode = 'full';
      cancelAnimationFrame(view.frameId);
      view.lastRender = -Infinity;
      view.frame(performance.now());
      cancelAnimationFrame(view.frameId);
      view.frameId = null;
      this.ownsFrames = true;

      const rig = new Group();
      this.rig=rig;
      rig.position.set(origin.x, origin.y - 1.65, origin.z);
      rig.rotation.y = view.walk.active ? view.walk.yaw : heading(view.camera.quaternion);
      this.home={position:new THREE.Vector3(origin.x,origin.y,origin.z),yaw:rig.rotation.y};
      const camera = view.camera.clone(false);
      this.camera=camera;
      camera.position.set(0, 0, 0);
      camera.quaternion.identity();
      rig.add(camera);
      view.scene.add(rig);this.createIndicators();
      this.hands=new XRHandInput({scene:view.scene,getMenuItems:()=>this.handMenuItems(),onAction:id=>this.handAction(id),pickTeleport:ray=>this.pickHandTeleport(ray),onTeleport:point=>this.teleportHand(point),onMove:(direction,distance)=>this.moveHand(direction,distance)});
      rig.updateMatrixWorld(true);

      const renderer = view.renderer;
      renderer.xr.enabled = true;
      renderer.xr.setReferenceSpaceType('local-floor');
      renderer.xr.setFramebufferScaleFactor?.(.8);renderer.xr.setFoveation?.(1);
      await renderer.xr.setSession(session);
      if (this.disposed || this.session !== session) return;
      this.referenceSpace=renderer.xr.getReferenceSpace?.()||await session.requestReferenceSpace?.('local-floor');
      this.onReferenceReset=()=>{this.calibrationTarget={position:new THREE.Vector3(this.headWorld.x,this.rig.position.y+1.65,this.headWorld.z),yaw:heading(this.worldQuaternion)};this.needsCalibration=true;this.homeRequested=false;this.resetHandInputs();};
      this.referenceSpace?.addEventListener?.('reset',this.onReferenceReset);
      const gaze=this.gaze=new TourGaze({view,rig,camera,actions:this.actions,referenceSpace:()=>this.referenceSpace||null});
      this.hold=new TourFrameHold(renderer);this.gazeSeen=false;
      session.addEventListener('select',this.onGazeSelect);session.addEventListener('inputsourceschange',this.onSources);session.addEventListener('squeeze',this.onLegacySqueeze);this.onSources();
      renderer.setAnimationLoop((now, frame) => {
        if(!frame||this.session!==session)return;
        const visible=session.visibilityState===undefined||session.visibilityState==='visible',dt=Math.min(.05,this.lastTime===null?.016:Math.max(0,(now-this.lastTime)/1000));this.lastTime=now;
        if(!visible){this.resetHandInputs();gaze.transition=null;gaze.setFade(0);gaze.time=null;gaze.reticle.visible=gaze.marker.visible=false;view.audio?.updateXR({visible:false});return;}
        if(view.syncHeadsetScene?.())gaze.rescan();view.prepareSceneForXR?.(now);
        if(gaze.enabled){
          this.resetHandInputs();this.mask.visible=false;gaze.update(now);camera.updateWorldMatrix(true,false);
          camera.getWorldPosition(this.headWorld);camera.getWorldQuaternion(this.worldQuaternion);
          view.audio?.updateXR({position:this.headWorld,quaternion:this.worldQuaternion,travel:0,visible:true});
        }else{gaze.update(now);this.update(dt,frame);}
        if(this.session===session&&this.state==='active'){if(gaze.enabled)this.hold.render(view.scene,camera,now);else renderer.render(view.scene,camera);}
      });
      this.state = 'active';
      this.notify(gaze.enabled?'已進入 VR。看著地面點一下螢幕可瞬移，看著門窗點一下可開關；按返回鍵或畫面上的關閉鈕退出。':'VR：張掌開選單、握拳停留 3 秒選取、拳指地坪定位、食指指向行走；亦支援控制器。握壓控制器側鍵回到起點，可用頭顯系統或「退出 VR」離開。');
    } catch (error) {
      if (session && this.session === session) {
        try { await session.end(); } catch { /* It may have already ended. */ }
        this.finish(session);
      }
      if (!this.session) this.state = 'idle';
      this.notify(error.name === 'NotAllowedError' ? '未取得 VR 權限，已保留桌面導覽。' : '無法進入 VR：' + error.message);
    }
  }

  onSources(){
    const list=sources(this.session);if(list.some(source=>source.targetRayMode==='gaze'))this.gazeSeen=true;
    const wasEnabled=!!this.gaze?.enabled,enabled=this.gazeSeen&&!list.some(source=>source.hand||source.targetRayMode==='tracked-pointer');this.gaze?.setEnabled(enabled);
    if(wasEnabled&&!enabled&&this.rig&&this.camera){this.camera.updateWorldMatrix(true,false);const position=this.camera.getWorldPosition(new THREE.Vector3()),quaternion=this.camera.getWorldQuaternion(new THREE.Quaternion());this.calibrationTarget={position:new THREE.Vector3(position.x,this.rig.position.y+1.65,position.z),yaw:heading(quaternion)};this.needsCalibration=true;}
    if(wasEnabled!==enabled){this.resetHandInputs();this.gaze.transition=null;this.gaze.setFade(0);this.gaze.time=null;}
  }
  onGazeSelect(event){
    if(event.inputSource?.targetRayMode!=='gaze'||this.state!=='active'||this.session?.visibilityState&&this.session.visibilityState!=='visible')return;
    if(!this.gazeSeen){this.gazeSeen=true;this.onSources();}this.gaze?.select(event);
  }
  onLegacySqueeze(){if(this.gaze?.enabled)this.exit();}

  createIndicators(){
    const geometry=new THREE.SphereGeometry(.22,12,8),material=new THREE.MeshBasicMaterial({color:0x080a09,side:THREE.BackSide,depthTest:false,depthWrite:false});
    this.mask=new THREE.Mesh(geometry,material);this.mask.renderOrder=10000;this.mask.visible=false;this.mask.frustumCulled=false;this.rig.add(this.mask);this.resources.push(geometry,material);
    this.pointers=[0,1].map(()=>{const root=new THREE.Group(),geo=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3(0,0,-1)]),mat=new THREE.LineBasicMaterial({color:0xb4c7bb}),line=new THREE.Line(geo,mat);root.add(line);root.visible=false;this.rig.add(root);this.resources.push(geo,mat);return {root,line};});
  }
  calibrate(position=this.home.position,yaw=this.home.yaw){
    this.rig.rotation.y=yaw-heading(this.localQuaternion);const offset=this.localPosition.clone().applyQuaternion(this.rig.quaternion);
    this.rig.position.set(position.x-offset.x,position.y-1.65,position.z-offset.z);this.rig.updateMatrixWorld(true);this.lastSafeHead=null;this.view.audio?.resetTravel();
  }
  resolveMove(position,dx,dz){
    if(this.view.resolveXRMove)return this.view.resolveXRMove(position,dx,dz);
    return stepWalk(this.view.building,position,dx,dz,this.view.design?.group,this.view.liftLevelId);
  }
  resetHandInputs(){
    this.hands?.reset();this.handSafe=false;this.handTravel=0;this.selectQueue?.clear();this.snapReady=false;this.sticksArmed=false;if(this.mask)this.mask.visible=true;for(const pointer of this.pointers||[])pointer.root.visible=false;
  }
  handReady(){return !this.disposed&&this.state==='active'&&this.session?.visibilityState==='visible'&&this.handSafe===true&&!!this.rig;}
  handMenuItems(){return [{id:'home',label:'回到起點'},{id:'left',label:'左轉 30°'},{id:'right',label:'右轉 30°'},{id:'sound',label:this.view.audio?.getState?.().enabled?'關閉音效':'開啟音效'},{id:'close',label:'關閉選單'},{id:'exit',label:'退出 VR'}];}
  handAction(id){
    if(!this.handReady())return false;
    if(id==='close')return true;
    if(id==='home'){
      const point=this.approveHandLanding(new THREE.Vector3(this.home.position.x,this.home.position.y-1.65,this.home.position.z));if(!point)return false;
      this.calibrate(new THREE.Vector3(point.x,point.y+1.65,point.z),this.home.yaw);this.headWorld.copy(this.localPosition).applyMatrix4(this.rig.matrixWorld);this.worldQuaternion.copy(this.rig.quaternion).multiply(this.localQuaternion);this.lastSafeHead=this.headWorld.clone();this.handTravel=0;return true;
    }
    if(id==='left'||id==='right'){snapXR(this.rig,this.localPosition,id==='left'?Math.PI/6:-Math.PI/6);this.worldQuaternion.copy(this.rig.quaternion).multiply(this.localQuaternion);return true;}
    if(id==='sound'){
      if(!this.view.audio?.setEnabled)return false;try{Promise.resolve(this.view.audio.setEnabled(!this.view.audio.getState?.().enabled)).catch(()=>this.notify('音效無法啟動，請重試。'));return true;}catch{return false;}
    }
    if(id==='exit'){this.hands?.reset();this.exit();return true;}
    return false;
  }
  handSurface(ray){
    const finite=v=>v&&[v.x,v.y,v.z].every(Number.isFinite);if(!ray?.origin?.isVector3||!ray?.direction?.isVector3||!finite(ray.origin)||!finite(ray.direction)||ray.direction.lengthSq()<1e-10||!this.view.design?.group)return null;
    const picker=new THREE.Raycaster(ray.origin,ray.direction.clone().normalize(),0,20);
    this.view.design.group.updateWorldMatrix(true,true);
    const hit=picker.intersectObject(this.view.design.group,true).find(visibleSolid);
    if(!hit||!['room','slab','stair','outdoor-ground','lift-cabin'].includes(hit.object.userData.kind)||!hit.face)return null;
    const normal=hit.face.normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize();if(normal.y<.65)return null;
    return hit;
  }
  handHeadClearance(point,from=null,eyeHeight=this.localPosition.y){
    if(!this.view.design?.group||![point?.x,point?.y,point?.z,eyeHeight].every(Number.isFinite)||eyeHeight<=.15||eyeHeight>=3.22)return false;
    this.view.design.group.updateWorldMatrix(true,true);
    const vertical=new THREE.Raycaster(new THREE.Vector3(point.x,point.y+.08,point.z),new THREE.Vector3(0,1,0),0,eyeHeight-.03);
    if(vertical.intersectObject(this.view.design.group,true).some(visibleSolid))return false;
    if(from){const distance=Math.hypot(point.x-from.x,point.z-from.z);if(distance>1e-9){const direction=new THREE.Vector3(point.x-from.x,0,point.z-from.z).normalize(),ray=new THREE.Raycaster(new THREE.Vector3(from.x,Math.max(from.y,point.y)+eyeHeight-.04,from.z),direction,0,distance+.04);if(ray.intersectObject(this.view.design.group,true).some(visibleSolid))return false;}}
    return true;
  }
  approveHandLanding(value){
    return this.handReady()?this.nativeLanding(value):null;
  }
  nativeLanding(value,eyeHeight=this.localPosition.y){
    if(this.disposed||!value||![value.x,value.y,value.z].every(Number.isFinite))return null;
    const point=new THREE.Vector3(value.x,value.y,value.z),hit=this.handSurface(new THREE.Ray(point.clone().add(new THREE.Vector3(0,.08,0)),new THREE.Vector3(0,-1,0)));if(!hit||Math.abs(hit.point.y-point.y)>.025)return null;
    let levelId=null;for(let object=hit.object;object;object=object.parent)if(object.userData.floorId){levelId=object.userData.floorId;break;}
    const building=this.view.building;if(!building?.levels?.length)return null;
    if(!levelId)levelId=building.levels.reduce((best,level)=>Math.abs(floorElevation(building,level.id)-point.y)<Math.abs(floorElevation(building,best.id)-point.y)?level:best,building.levels[0]).id;
    try{
      // stepWalk's zero-distance path checks support, while walkDestination also
      // checks the body's footprint, nearby furniture and floor-opening edges.
      const body={x:point.x,y:point.y+1.65,z:point.z},next=this.resolveMove(body,0,0),clear=walkDestination(building,point,levelId,{passengers:this.view.liftPassengers});
      const tolerance=hit.object.userData.kind==='stair'?.2:.025;
      if(!next||![next.x,next.y,next.z].every(Number.isFinite)||Math.hypot(next.x-point.x,next.z-point.z)>1e-6||Math.abs(next.y-1.65-point.y)>tolerance||Math.abs(clear.y-1.65-point.y)>tolerance)return null;
      // Verify physical head clearance as well as the conventional 1.65 m body
      // reference; the headset's real height is never replaced with that value.
      if(!this.handHeadClearance(point,null,eyeHeight))return null;
      point.levelId=levelId;return point;
    }catch{return null;}
  }
  pickHandTeleport(ray){
    if(!this.handReady())return null;const hit=this.handSurface(ray);return hit?this.approveHandLanding(hit.point):null;
  }
  teleportHand(value){
    const point=this.approveHandLanding(value);if(!point)return false;
    const offset=this.localPosition.clone().applyQuaternion(this.rig.quaternion);this.rig.position.set(point.x-offset.x,point.y,point.z-offset.z);this.rig.updateMatrixWorld(true);this.headWorld.copy(this.localPosition).applyMatrix4(this.rig.matrixWorld);this.worldQuaternion.copy(this.rig.quaternion).multiply(this.localQuaternion);this.lastSafeHead=this.headWorld.clone();this.handTravel=0;this.view.audio?.resetTravel();return true;
  }
  moveHand(direction,distance){
    if(!this.handReady()||!direction||![direction.x,direction.y,direction.z,distance].every(Number.isFinite)||Math.abs(direction.y)>1e-5||distance<=0||distance>.08)return false;
    const horizontal=new THREE.Vector3(direction.x,0,direction.z);if(horizontal.lengthSq()<1e-10)return false;horizontal.normalize().multiplyScalar(distance);
    const next=this.resolveMove({x:this.headWorld.x,y:this.rig.position.y+1.65,z:this.headWorld.z},horizontal.x,horizontal.z);
    if(!next||![next.x,next.y,next.z].every(Number.isFinite)||Math.hypot(next.x-this.headWorld.x,next.z-this.headWorld.z)>distance+1e-6||Math.abs(next.y-1.65-this.rig.position.y)>.35)return false;
    if(!this.handHeadClearance({x:next.x,y:next.y-1.65,z:next.z},{x:this.headWorld.x,y:this.rig.position.y,z:this.headWorld.z}))return false;
    const travel=Math.hypot(next.x-this.headWorld.x,next.z-this.headWorld.z);this.rig.position.x+=next.x-this.headWorld.x;this.rig.position.z+=next.z-this.headWorld.z;this.rig.position.y=next.y-1.65;this.rig.updateMatrixWorld(true);this.headWorld.copy(this.localPosition).applyMatrix4(this.rig.matrixWorld);this.worldQuaternion.copy(this.rig.quaternion).multiply(this.localQuaternion);this.lastSafeHead=this.headWorld.clone();this.handTravel=(this.handTravel||0)+travel;return travel>1e-9;
  }
  update(dt,frame){
    if(!this.session||this.session.visibilityState!==undefined&&this.session.visibilityState!=='visible'){this.resetHandInputs();this.view.audio?.updateXR({visible:false});return;}
    let pose;try{pose=frame.getViewerPose?.(this.referenceSpace)?.transform;}catch{pose=null;}if(!finitePose(pose)){this.resetHandInputs();this.view.audio?.updateXR({visible:false});return;}
    this.localPosition.copy(pose.position);this.localQuaternion.copy(pose.orientation);
    if(this.needsCalibration||this.homeRequested){const target=this.homeRequested?this.home:this.calibrationTarget||this.home;this.calibrate(target.position,target.yaw);this.calibrationTarget=null;this.needsCalibration=false;this.homeRequested=false;}
    this.rig.updateMatrixWorld(true);this.headWorld.copy(this.localPosition).applyMatrix4(this.rig.matrixWorld);this.mask.position.copy(this.localPosition);
    const physical=this.lastSafeHead?this.resolveMove({x:this.lastSafeHead.x,y:this.rig.position.y+1.65,z:this.lastSafeHead.z},this.headWorld.x-this.lastSafeHead.x,this.headWorld.z-this.lastSafeHead.z):this.resolveMove({x:this.headWorld.x,y:this.rig.position.y+1.65,z:this.headWorld.z},0,0);
    const safe=Boolean(physical)&&this.localPosition.y>.15&&this.localPosition.y<3.22;
    this.worldQuaternion.copy(this.rig.quaternion).multiply(this.localQuaternion);this.handSafe=safe&&this.state==='active';this.handTravel=0;
    const handActive=this.hands?.update({dt,frame,referenceSpace:this.referenceSpace,session:this.session,rig:this.rig,headPosition:this.headWorld,headQuaternion:this.worldQuaternion,safe:this.handSafe})?.active===true||this.state!=='active';
    if(!this.session||this.state!=='active')return;
    const sources=Array.from(this.session.inputSources||[]).filter(source=>!source.hand),left=readXRStick(sources.find(s=>s.handedness==='left')),right=readXRStick(sources.find(s=>s.handedness==='right'));
    if(!this.sticksArmed&&!Math.hypot(left.x,left.y,right.x,right.y))this.sticksArmed=true;
    if(handActive){this.sticksArmed=false;this.snapReady=false;}
    if(!this.sticksArmed){left.x=left.y=right.x=right.y=0;}
    if(Math.abs(right.x)<.25)this.snapReady=true;
    if(!handActive&&safe&&this.snapReady&&Math.abs(right.x)>.65){snapXR(this.rig,this.localPosition,-Math.sign(right.x)*Math.PI/6);this.snapReady=false;}
    this.worldQuaternion.copy(this.rig.quaternion).multiply(this.localQuaternion);let travel=this.handTravel;
    if(!handActive&&safe){
      const yaw=heading(this.worldQuaternion),speed=Math.max(0,Math.min(.05,dt))*1.2,c=Math.cos(yaw),s=Math.sin(yaw),next=this.resolveMove({x:this.headWorld.x,y:this.rig.position.y+1.65,z:this.headWorld.z},(c*left.x+s*left.y)*speed,(-s*left.x+c*left.y)*speed);
      if(next){travel=Math.hypot(next.x-this.headWorld.x,next.z-this.headWorld.z);this.rig.position.x+=next.x-this.headWorld.x;this.rig.position.z+=next.z-this.headWorld.z;this.rig.position.y=next.y-1.65;this.rig.updateMatrixWorld(true);this.headWorld.copy(this.localPosition).applyMatrix4(this.rig.matrixWorld);}
      this.lastSafeHead=this.headWorld.clone();
    }
    this.mask.visible=!safe;this.updatePointers(frame,sources,safe&&!handActive);
    this.view.audio?.updateXR({position:this.headWorld,quaternion:this.worldQuaternion,travel,visible:true});
    this.view.options?.onXRPosition?.({position:this.headWorld.clone(),quaternion:this.worldQuaternion.clone(),safe});
  }
  updatePointers(frame,sources,safe){
    const tracked=sources.filter(source=>!source.hand&&source.targetRayMode==='tracked-pointer').slice(0,2);
    for(let index=0;index<this.pointers.length;index++){
      const pointer=this.pointers[index],source=tracked[index],pose=source&&frame.getPose?.(source.targetRaySpace,this.referenceSpace)?.transform;
      pointer.root.visible=Boolean(safe&&finitePose(pose));if(!pointer.root.visible)continue;
      pointer.root.position.copy(pose.position);pointer.root.quaternion.copy(pose.orientation);pointer.root.updateWorldMatrix(true,true);
      this.ray.ray.origin.setFromMatrixPosition(pointer.root.matrixWorld);this.ray.ray.direction.set(0,0,-1).transformDirection(pointer.root.matrixWorld);
      const hit=this.ray.intersectObject(this.view.design?.group||new THREE.Group(),true).find(hit=>{for(let o=hit.object;o;o=o.parent)if(!o.visible)return false;return hit.object.isMesh&&!hit.object.userData.ignorePicking&&!['room','slab','roof'].includes(hit.object.userData.kind);});
      const actionable=hit&&['door','window','object'].includes(hit.object.userData.kind);pointer.line.scale.z=Math.min(4.5,hit?.distance??3);pointer.line.material.color.set(actionable?0xffdda1:0xb4c7bb);
      if(hit&&this.selectQueue.has(source)){let levelId=null;for(let o=hit.object;o;o=o.parent)if(o.userData.floorId){levelId=o.userData.floorId;break;}(this.view.options?.onXRPick||this.view.options?.onPick)?.({...hit.object.userData,levelId,point:hit.point});}
    }
    this.selectQueue.clear();
  }

  async exit() {
    if (this.state !== 'active' || !this.session) return;
    this.state = 'ending';
    this.notify();
    const session = this.session;
    try {
      this.ending = session.end();
      await this.ending;
    } catch (error) {
      if (this.session !== session) return;
      this.state = 'active';
      this.notify('無法退出 VR：' + error.message);
    }
  }

  finish(session) {
    if(session!==this.session)return;
    session.removeEventListener('end',this.onEnd);session.removeEventListener('selectstart',this.onSelect);session.removeEventListener('squeezestart',this.onGrip);
    session.removeEventListener('select',this.onGazeSelect);session.removeEventListener('inputsourceschange',this.onSources);session.removeEventListener('squeeze',this.onLegacySqueeze);
    this.referenceSpace?.removeEventListener?.('reset',this.onReferenceReset);this.onReferenceReset=null;
    const view=this.view,gaze=this.gaze,moved=!!gaze?.moved&&view.walk.active,movedHeading=moved?gaze.heading():null;
    gaze?.dispose();this.gaze=null;this.hold?.dispose();this.hold=null;
    this.resetHandInputs();this.hands?.destroy();this.hands=null;this.calibrationTarget=null;
    this.rig?.removeFromParent();for(const resource of this.resources)resource.dispose();this.resources=[];this.pointers=[];this.referenceSpace=null;
    this.session=null;this.state='idle';this.ownsFrames=false;
    view.renderer.setAnimationLoop(null);view.renderer.xr.enabled=false;
    if(this.desktop){
      if(moved){if(movedHeading!==null)view.walk.yaw=movedHeading;view.walk.pitch=0;}else{view.camera.position.copy(this.desktop.position);view.camera.quaternion.copy(this.desktop.orientation);}
      view.controls.target.copy(this.desktop.target);view.controls.enabled=moved?false:this.desktop.controls;view.interiorMode=this.desktop.interior;view.streetMode=this.desktop.street;
      if(this.desktop.orientationActive&&!this.disposed)view.orientation?.enable();this.desktop=null;
    }
    if(!this.disposed){view.walk.keys.clear();view.walk.last=0;this.restoreSize();view.audio?.resetTravel();view.audio?.update();this.notify(moved?'已退出 VR，停在剛才瞬移到的位置。':'已退出 VR，回到原來的導覽視角。');}
  }
  restoreSize(){
    const view=this.view,xr=view.renderer.xr;
    if(!xr.isPresenting||typeof xr.addEventListener!=='function'){view.resize();return;}
    const resize=()=>{xr.removeEventListener('sessionend',resize);if(!this.disposed&&!this.ownsFrames)view.resize();};xr.addEventListener('sessionend',resize);
  }

  destroy() {
    if(this.destroying)return this.destroying;
    this.disposed = true;
    this.resetHandInputs();
    this.system?.removeEventListener('devicechange', this.refreshSupport);
    this.destroying=this.teardown();return this.destroying;
  }
  async teardown(){
    await this.starting;
    // A route change can overlap a user's exit. Let the first end request
    // release the XR framebuffer before the viewport disposes its context.
    if (this.ending) await this.ending.catch(() => {});
    const session = this.session;
    if (session) {
      try { await session.end(); } catch { /* Browser teardown can end it first. */ }
      this.finish(session);
    }
  }
}
