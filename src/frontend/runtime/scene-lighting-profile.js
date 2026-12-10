import * as THREE from '../../../node_modules/three/build/three.module.js';
import {RectAreaLightUniformsLib} from '../../../node_modules/three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import {validateSceneDocument} from './scene-document.js';

const MODES=['natural','mixed','interior'];
const TYPES=new Set(['AmbientLight','HemisphereLight','DirectionalLight','PointLight','SpotLight','RectAreaLight']);
const SINGLE_ROLES=['hemi','sun','windowLight','kitchenWindowLight','fillLight','kitchenLight','ceilingBounce'];
const ARRAY_ROLES=['extraDaylights','downlightPool','roomLights','coveLights'];
const clone=x=>JSON.parse(JSON.stringify(x)),finite=(x,max=100000)=>Number.isFinite(x)&&Math.abs(x)<=max,vec=(v,n=3)=>Array.isArray(v)&&v.length===n&&v.every(x=>finite(x));
const plain=x=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const keys=(x,list)=>plain(x)&&Object.keys(x).sort().join(',')===list.split(',').sort().join(',');
const fail=message=>{throw new Error('LightingProfile: '+message);};
const worldPosition=o=>o.getWorldPosition(new THREE.Vector3()).toArray(),worldQuaternion=o=>o.getWorldQuaternion(new THREE.Quaternion()).toArray();
function environmentLighting(value){if(value===null||value===undefined)return null;const out={};for(const key of ['daylightMultiplier','directMultiplier','exposure']){if(!finite(value[key],100)||value[key]<0)fail('invalid environment multiplier');out[key]=value[key];}if(!vec(value.direction))fail('invalid environment direction');out.direction=[...value.direction];for(const key of ['skyColor','groundColor','directColor']){const color=value[key];if(Array.isArray(color)){if(!vec(color))fail('invalid environment color');out[key]=[...color];}else{if(typeof color!=='string'||!/^#[0-9a-f]{6}$|^rgb\([\d\s.,%]+\)$/i.test(color))fail('invalid environment color');out[key]=new THREE.Color(color).toArray();}}return out;}
function roomList(metadata){return (metadata?.roomRects||[]).filter(r=>r&&typeof r.id==='string'&&typeof r.label==='string'&&['minX','maxX','minZ','maxZ'].every(k=>finite(r[k]))&&r.minX<=r.maxX&&r.minZ<=r.maxZ);}
function roomAt(rooms,aliases,position){const hit=rooms.filter(r=>position.x>=r.minX&&position.x<=r.maxX&&position.z>=r.minZ&&position.z<=r.maxZ).sort((a,b)=>(a.maxX-a.minX)*(a.maxZ-a.minZ)-(b.maxX-b.minX)*(b.maxZ-b.minZ))[0];return hit&&(hit.label?hit:rooms.find(r=>r.id===aliases[hit.id]));}
function shadowRecord(light){if(!light.shadow)return null;const s=light.shadow,c=s.camera,camera={};for(const k of ['near','far','left','right','top','bottom','fov','aspect','zoom'])if(Number.isFinite(c[k]))camera[k]=c[k];return {bias:s.bias,normalBias:s.normalBias,radius:s.radius,mapSize:s.mapSize.toArray(),camera};}
function lightRecord(light,id){return {id,type:light.type,color:light.color.toArray(),groundColor:light.groundColor?.toArray()||null,intensity:light.intensity,position:worldPosition(light),quaternion:worldQuaternion(light),target:light.target?worldPosition(light.target):null,width:light.width??null,height:light.height??null,distance:light.distance??null,decay:light.decay??null,angle:light.angle??null,penumbra:light.penumbra??null,castShadow:!!light.castShadow,shadow:shadowRecord(light)};}

/** Capture the actual lighting rig without retaining private constructors/coords. */
export function captureLightingProfile(viewport,{metadata=viewport.interior?.document?.metadata||{}}={}){
 if(!viewport.scene||!viewport.renderer||typeof viewport.setLighting!=='function')fail('source viewport is not ready');
 const lights=[];viewport.scene.traverse(o=>{if(o.isLight)lights.push(o);});if(lights.length>128)fail('too many lights');
 const ids=new Map(lights.map((o,i)=>[o,'light-'+(i+1)])),roles={};for(const key of SINGLE_ROLES)roles[key]=ids.get(viewport[key])||null;for(const key of ARRAY_ROLES)roles[key]=(viewport[key]||[]).map(o=>ids.get(o)).filter(Boolean);
 const originalMode=viewport.state?.lighting||'natural',position=viewport.camera?.position.clone(),quaternion=viewport.camera?.quaternion.clone(),rooms=roomList(metadata),aliases=metadata.roomAliases||{},interior=viewport.interior,environmentState=viewport.environmentController?.getState?.(),initialEnvironment=environmentLighting(viewport.environmentController?.getLighting?.()),environmentBackground=viewport.scene.background?.isColor?viewport.scene.background.toArray():null;let referenceEnvironment=initialEnvironment;
 const rawRooms=[...new Set((interior?.interactions||[]).filter(i=>i.kind==='light-switch').map(i=>i.roomId))].map(id=>[id,interior.getRoomLight(id)]),modes={},rates={};
 const taskRoom=viewport.kitchenLight?roomAt(rooms,aliases,viewport.kitchenLight.position):null;
 const proxyBase={fillHeight:viewport.fillLight?.position.y??0,fillQuaternion:viewport.fillLight?worldQuaternion(viewport.fillLight):[0,0,0,1],ceilingHeight:viewport.ceilingBounce?.position.y??0,ceilingQuaternion:viewport.ceilingBounce?worldQuaternion(viewport.ceilingBounce):[0,0,0,1],fillMargin:[.4,.4],minimumSpan:.5,taskRoom:taskRoom?.id||null};
 try{
  if(environmentState&&typeof viewport.setWeather==='function'&&typeof viewport.setTimeOfDay==='function'){viewport.setWeather('clear');viewport.setTimeOfDay('noon');referenceEnvironment=environmentLighting(viewport.environmentController.getLighting());}
  interior?.setAllRoomLights?.(true);
  for(const mode of MODES){
   viewport.setLighting(mode);viewport.scene.updateMatrixWorld(true);
   modes[mode]={lights:lights.map(light=>lightRecord(light,ids.get(light))),exposure:viewport.renderer.toneMappingExposure,environmentIntensity:viewport.scene.environmentIntensity??1,background:viewport.scene.background?.isColor?viewport.scene.background.toArray():null};
   const max={fill:0,ceiling:0,task:0,downlight:0};
   const sample=()=>{max.fill=Math.max(max.fill,viewport.fillLight?.intensity||0);max.ceiling=Math.max(max.ceiling,viewport.ceilingBounce?.intensity||0);max.task=Math.max(max.task,viewport.kitchenLight?.intensity||0);for(const l of viewport.downlightPool||[])max.downlight=Math.max(max.downlight,l.intensity||0);};sample();
   for(const room of rooms.filter(r=>r.label)){if(position)viewport.camera.position.set((room.minX+room.maxX)/2,position.y,(room.minZ+room.maxZ)/2);viewport.updateLocalLighting?.();sample();}
   rates[mode]=max;
  }
 }finally{
  if(position)viewport.camera.position.copy(position);if(quaternion)viewport.camera.quaternion.copy(quaternion);
  if(environmentState){viewport.setWeather?.(environmentState.weather);viewport.setTimeOfDay?.(environmentState.timeOfDay);}for(const [id,value] of rawRooms)interior.setRoomLight(id,value);viewport.setLighting(originalMode);viewport.updateLocalLighting?.();viewport.requestRender?.(true);
 }
 return validateLightingProfile({format:'lumiere-lighting',version:1,initialMode:originalMode,modes,roles,proxies:{...proxyBase,rates},environment:null,environmentLighting:initialEnvironment,referenceLighting:referenceEnvironment,environmentBackground,shadowType:viewport.renderer.shadowMap?.type??THREE.PCFShadowMap});
}

/** Attach a captured sky as a normal document texture, keeping metadata small. */
export function withSceneLightingProfile(input,viewport){
 const doc=clone(validateSceneDocument(input)),oldTextureId=doc.metadata.lightingProfile?.environment?.textureId,profile=captureLightingProfile(viewport,{metadata:doc.metadata}),environment=viewport.environmentController,sky=environment?.sky,map=sky?.material?.map;
 if(sky&&map?.image?.toDataURL){
  let id=oldTextureId&&doc.textures.some(t=>t.id===oldTextureId)?oldTextureId:'environment-sky';for(let n=1;id!==oldTextureId&&doc.textures.some(t=>t.id===id);n++)id='environment-sky-'+n;
  const image=map.image.toDataURL('image/png'),record={id,image,width:map.image.width,height:map.image.height,wrapS:map.wrapS,wrapT:map.wrapT,magFilter:map.magFilter,minFilter:map.minFilter,anisotropy:map.anisotropy,colorSpace:map.colorSpace||'',flipY:map.flipY,generateMipmaps:map.generateMipmaps,repeat:map.repeat.toArray(),offset:map.offset.toArray(),center:map.center.toArray(),rotation:map.rotation},at=doc.textures.findIndex(t=>t.id===id);if(at<0)doc.textures.push(record);else doc.textures[at]=record;
  profile.environment={textureId:id,position:worldPosition(sky),quaternion:worldQuaternion(sky),scale:sky.getWorldScale(new THREE.Vector3()).toArray(),radius:sky.geometry.parameters.radius,widthSegments:sky.geometry.parameters.widthSegments,heightSegments:sky.geometry.parameters.heightSegments,visible:sky.visible,renderOrder:sky.renderOrder,state:environment.getState?.()||null};
 }
 doc.metadata.lightingProfile=validateLightingProfile(profile);return validateSceneDocument(doc);
}

export function validateLightingProfile(profile){
 if(!keys(profile,'format,version,initialMode,modes,roles,proxies,environment,environmentLighting,referenceLighting,environmentBackground,shadowType')||profile.format!=='lumiere-lighting'||profile.version!==1||!MODES.includes(profile.initialMode)||!keys(profile.modes,MODES.join(','))||!plain(profile.roles)||Object.keys(profile.roles).sort().join(',')!==[...SINGLE_ROLES,...ARRAY_ROLES].sort().join(',')||![THREE.BasicShadowMap,THREE.PCFShadowMap,THREE.VSMShadowMap].includes(profile.shadowType))fail('invalid profile');
 for(const value of [profile.environmentLighting,profile.referenceLighting])if(value!==null){if(!keys(value,'daylightMultiplier,directMultiplier,skyColor,groundColor,directColor,exposure,direction'))fail('invalid environment lighting');environmentLighting(value);}if(profile.environmentBackground!==null&&!vec(profile.environmentBackground))fail('invalid environment background');
 let ids=null;
 for(const mode of MODES){const record=profile.modes[mode];if(!keys(record,'lights,exposure,environmentIntensity,background')||!Array.isArray(record.lights)||record.lights.length>128||!finite(record.exposure,10)||record.exposure<=0||!finite(record.environmentIntensity,100)||record.environmentIntensity<0||record.background!==null&&!vec(record.background))fail('invalid mode');const found=new Set();
  for(const light of record.lights){if(!keys(light,'id,type,color,groundColor,intensity,position,quaternion,target,width,height,distance,decay,angle,penumbra,castShadow,shadow')||typeof light.id!=='string'||!/^[a-z0-9-]{1,80}$/.test(light.id)||found.has(light.id)||!TYPES.has(light.type)||!vec(light.color)||light.groundColor!==null&&!vec(light.groundColor)||!finite(light.intensity)||light.intensity<0||!vec(light.position)||!vec(light.quaternion,4)||Math.abs(Math.hypot(...light.quaternion)-1)>1e-4||light.target!==null&&!vec(light.target)||typeof light.castShadow!=='boolean'||['width','height','distance','decay','angle','penumbra'].some(k=>light[k]!==null&&!finite(light[k])))fail('invalid light');found.add(light.id);
   if(light.shadow!==null){const s=light.shadow;if(!keys(s,'bias,normalBias,radius,mapSize,camera')||![s.bias,s.normalBias,s.radius].every(v=>finite(v))||!vec(s.mapSize,2)||s.mapSize.some(v=>!Number.isInteger(v)||v<1||v>4096)||!plain(s.camera)||Object.keys(s.camera).some(k=>!['near','far','left','right','top','bottom','fov','aspect','zoom'].includes(k))||Object.values(s.camera).some(v=>!finite(v)))fail('invalid shadow');}
  }
  if(ids&&[...ids].sort().join(',')!==[...found].sort().join(','))fail('mode light identity mismatch');ids=found;
 }
 for(const key of SINGLE_ROLES)if(profile.roles[key]!==null&&!ids.has(profile.roles[key]))fail('unknown light role');for(const key of ARRAY_ROLES)if(!Array.isArray(profile.roles[key])||profile.roles[key].length>128||profile.roles[key].some(id=>!ids.has(id)))fail('unknown light array role');
 const p=profile.proxies;if(!keys(p,'fillHeight,fillQuaternion,ceilingHeight,ceilingQuaternion,fillMargin,minimumSpan,taskRoom,rates')||![p.fillHeight,p.ceilingHeight,p.minimumSpan].every(v=>finite(v))||!vec(p.fillQuaternion,4)||!vec(p.ceilingQuaternion,4)||!vec(p.fillMargin,2)||p.taskRoom!==null&&(typeof p.taskRoom!=='string'||p.taskRoom.length>120)||!keys(p.rates,MODES.join(',')))fail('invalid room proxies');for(const r of Object.values(p.rates))if(!keys(r,'fill,ceiling,task,downlight')||Object.values(r).some(v=>!finite(v)||v<0))fail('invalid proxy rates');
 if(profile.environment!==null){const e=profile.environment;if(!keys(e,'textureId,position,quaternion,scale,radius,widthSegments,heightSegments,visible,renderOrder,state')||typeof e.textureId!=='string'||e.textureId.length>120||!vec(e.position)||!vec(e.quaternion,4)||!vec(e.scale)||e.scale.some(v=>v<=0)||!finite(e.radius,10000)||e.radius<=0||![e.widthSegments,e.heightSegments].every(v=>Number.isInteger(v)&&v>=3&&v<=128)||typeof e.visible!=='boolean'||!Number.isInteger(e.renderOrder)||Math.abs(e.renderOrder)>10000||e.state!==null&&(!keys(e.state,'weather,timeOfDay')||!['clear','cloudy','overcast','rain'].includes(e.state.weather)||!['dawn','noon','dusk','fullmoon','newmoon','stars'].includes(e.state.timeOfDay)))fail('invalid environment snapshot');}
 return profile;
}

function instantiateLight(spec){
 const color=new THREE.Color().fromArray(spec.color);let light;
 if(spec.type==='HemisphereLight')light=new THREE.HemisphereLight(color,new THREE.Color().fromArray(spec.groundColor||[0,0,0]),spec.intensity);
 else if(spec.type==='RectAreaLight')light=new THREE.RectAreaLight(color,spec.intensity,spec.width,spec.height);
 else light=new THREE[spec.type](color,spec.intensity);
 return light;
}
function applyLight(light,spec){
 light.color.fromArray(spec.color);light.intensity=spec.intensity;light.position.fromArray(spec.position);light.quaternion.fromArray(spec.quaternion);if(light.groundColor&&spec.groundColor)light.groundColor.fromArray(spec.groundColor);if(light.target&&spec.target)light.target.position.fromArray(spec.target);
 for(const k of ['width','height','distance','decay','angle','penumbra'])if(spec[k]!==null)light[k]=spec[k];light.castShadow=spec.castShadow;
 if(light.shadow&&spec.shadow){const s=spec.shadow;for(const k of ['bias','normalBias','radius'])light.shadow[k]=s[k];light.shadow.mapSize.fromArray(s.mapSize);Object.assign(light.shadow.camera,s.camera);light.shadow.camera.updateProjectionMatrix();light.shadow.autoUpdate=false;light.shadow.needsUpdate=true;}
}

/** Install data captured from any source rig; source coordinates stay in JSON. */
export function installLightingProfile(scene,renderer,input,{metadata={},interior}={}){
 const profile=clone(validateLightingProfile(input)),group=new THREE.Group(),lights=new Map(),rooms=roomList(metadata),aliases=metadata.roomAliases||{},resources=[],previous={background:scene.background,environmentIntensity:scene.environmentIntensity,exposure:renderer.toneMappingExposure,shadowType:renderer.shadowMap?.type,shadowEnabled:renderer.shadowMap?.enabled};let mode=profile.initialMode,disposed=false,capturedSky=null,capturedSkyEnabled=true,currentEnvironment=profile.environmentLighting;
 group.name='Scene lighting profile';scene.add(group);RectAreaLightUniformsLib.init();
 try{
  for(const spec of profile.modes[mode].lights){const light=instantiateLight(spec);lights.set(spec.id,light);group.add(light);if(light.target)group.add(light.target);applyLight(light,spec);}
  if(profile.environment){const e=profile.environment,texture=interior?.textureMap?.get(e.textureId);if(!texture)fail('environment texture was not decoded with the document');const geometry=new THREE.SphereGeometry(e.radius,e.widthSegments,e.heightSegments),material=new THREE.MeshBasicMaterial({map:texture,side:THREE.BackSide,depthWrite:false,toneMapped:false}),sky=new THREE.Mesh(geometry,material);capturedSky=sky;sky.name='Captured environment sky';sky.position.fromArray(e.position);sky.quaternion.fromArray(e.quaternion);sky.scale.fromArray(e.scale);sky.visible=e.visible;sky.renderOrder=e.renderOrder;sky.frustumCulled=false;group.add(sky);resources.push(geometry,material);}
  const role=key=>lights.get(profile.roles[key]),allRoles=Object.fromEntries(SINGLE_ROLES.map(key=>[key,role(key)])),effective=id=>interior?.getEffectiveRoomLight?.(id)??mode!=='natural';
  const update=position=>{
   if(disposed||!position)return;const p=Array.isArray(position)?new THREE.Vector3(...position):position,room=roomAt(rooms,aliases,p),rates=profile.proxies.rates[mode],config=profile.proxies,fill=role('fillLight'),bounce=role('ceilingBounce'),task=role('kitchenLight');
   if(fill){fill.intensity=room&&effective(room.id)?rates.fill:0;if(room){fill.position.set((room.minX+room.maxX)/2,config.fillHeight,(room.minZ+room.maxZ)/2);fill.width=Math.max(config.minimumSpan,room.maxX-room.minX-config.fillMargin[0]);fill.height=Math.max(config.minimumSpan,room.maxZ-room.minZ-config.fillMargin[1]);fill.quaternion.fromArray(config.fillQuaternion);}}
   const runs=(interior?.lightRuns||[]).filter(run=>room&&(run.roomId===room.id||run.rooms?.includes(room.id))&&effective(room.id));let nearest=null,distance=Infinity;for(const run of runs){const d=Math.hypot(p.x-run.x,p.z-run.z);if(d<distance){nearest=run;distance=d;}}
   if(bounce){bounce.intensity=nearest?rates.ceiling:0;if(nearest){bounce.position.set(nearest.x,config.ceilingHeight,nearest.z);bounce.width=Math.max(.18,nearest.width);bounce.height=Math.max(.18,nearest.depth);bounce.quaternion.fromArray(config.ceilingQuaternion);}}
   if(task)task.intensity=room?.id===config.taskRoom&&effective(room.id)?rates.task:0;
   const fixtures=(interior?.downlights||[]).filter(f=>!room||f.roomId===room.id).sort((a,b)=>Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(b.x-p.x,b.z-p.z));profile.roles.downlightPool.forEach((id,index)=>{const light=lights.get(id),f=fixtures[index];light.intensity=f&&room&&effective(f.roomId)?rates.downlight:0;if(f){light.position.set(f.x,f.y,f.z);light.target.position.set(f.x,0,f.z);}});
  };
  const applyEnvironment=value=>{
   if(disposed)return false;const environment=environmentLighting(value);if(!environment)return false;currentEnvironment=environment;const reference=profile.referenceLighting||environment,natural=profile.modes.natural,indoor=profile.modes.interior,base=new Map(natural.lights.map(l=>[l.id,l])),inside=new Map(indoor.lights.map(l=>[l.id,l])),daylight=mode!=='interior'?environment.daylightMultiplier:0,artificial=mode!=='natural',refDay=Math.max(.000001,reference.daylightMultiplier),refDirect=Math.max(.000001,reference.directMultiplier);
   const hemi=role('hemi');if(hemi){hemi.intensity=(base.get(profile.roles.hemi)?.intensity||0)/refDay*daylight+(artificial?(inside.get(profile.roles.hemi)?.intensity||0):0);if(mode!=='interior'){hemi.color.fromArray(environment.skyColor);hemi.groundColor?.fromArray(environment.groundColor);}}
   const sun=role('sun'),sunBase=base.get(profile.roles.sun);if(sun&&sunBase){sun.intensity=mode==='interior'?0:sunBase.intensity/refDirect*environment.directMultiplier;sun.color.fromArray(environment.directColor);if(sunBase.target){const target=new THREE.Vector3(...sunBase.target),distance=new THREE.Vector3(...sunBase.position).distanceTo(target);sun.position.copy(target).addScaledVector(new THREE.Vector3(...environment.direction),distance);}if(sun.shadow)sun.shadow.needsUpdate=true;}
   for(const id of [profile.roles.windowLight,profile.roles.kitchenWindowLight,...profile.roles.extraDaylights].filter(Boolean)){const light=lights.get(id);light.intensity=(base.get(id)?.intensity||0)/refDay*daylight;light.color.fromArray(environment.skyColor);}
   scene.environmentIntensity=natural.environmentIntensity/refDay*daylight+(artificial?indoor.environmentIntensity:0);renderer.toneMappingExposure=environment.exposure*profile.modes[mode].exposure/Math.max(.000001,reference.exposure);return true;
  };
  const setMode=value=>{if(disposed||!MODES.includes(value))return false;mode=value;const spec=profile.modes[mode];for(const light of spec.lights)applyLight(lights.get(light.id),light);scene.environmentIntensity=spec.environmentIntensity;if(capturedSkyEnabled&&(profile.environmentBackground||spec.background))scene.background=new THREE.Color().fromArray(profile.environmentBackground||spec.background);renderer.toneMappingExposure=spec.exposure;if(renderer.shadowMap){renderer.shadowMap.type=profile.shadowType;renderer.shadowMap.enabled=spec.lights.some(l=>l.castShadow);}interior?.setLighting?.(mode);if(currentEnvironment)applyEnvironment(currentEnvironment);return true;};
  const setEnvironmentEnabled=value=>{capturedSkyEnabled=Boolean(value);if(capturedSky)capturedSky.visible=capturedSkyEnabled&&profile.environment.visible;return true;};
  const dispose=()=>{if(disposed)return;disposed=true;group.removeFromParent();for(const light of lights.values())light.shadow?.map?.dispose();resources.forEach(r=>r.dispose());group.clear();lights.clear();scene.environmentIntensity=previous.environmentIntensity;scene.background=previous.background;renderer.toneMappingExposure=previous.exposure;if(renderer.shadowMap){renderer.shadowMap.type=previous.shadowType;renderer.shadowMap.enabled=previous.shadowEnabled;}};
  setMode(mode);return {...allRoles,group,ready:Promise.resolve(),setMode,update,applyEnvironment,setEnvironmentEnabled,fit(){},dispose};
 }catch(error){group.removeFromParent();resources.forEach(r=>r.dispose());group.clear();throw error;}
}
