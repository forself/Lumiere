import * as THREE from '../../../node_modules/three/build/three.module.js';
import {RoomEnvironment} from '../../../node_modules/three/examples/jsm/environments/RoomEnvironment.js';
import {EffectComposer} from '../../../node_modules/three/examples/jsm/postprocessing/EffectComposer.js';
import {RenderPass} from '../../../node_modules/three/examples/jsm/postprocessing/RenderPass.js';
import {GTAOPass} from '../../../node_modules/three/examples/jsm/postprocessing/GTAOPass.js';
import {OutputPass} from '../../../node_modules/three/examples/jsm/postprocessing/OutputPass.js';

// Shared presentation policy. This module contains no project geometry or case data.
export const RENDER_PROFILE=Object.freeze({
  pixelRatio:1.25,exposure:1.06,environmentIntensity:.26,
  shadowMap:2048,shadowInterval:100,aoScale:.5,aoSamples:12,
  aoRadius:.42,aoBlend:.55,background:'#ece8de',
});

export function configureRenderer(renderer,{pixelRatio=globalThis.devicePixelRatio||1,exposure=RENDER_PROFILE.exposure}={}){
  renderer.setPixelRatio(Math.max(.5,Math.min(Number.isFinite(pixelRatio)?pixelRatio:1,RENDER_PROFILE.pixelRatio)));
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=exposure;
  renderer.transmissionResolutionScale=.5;renderer.localClippingEnabled=true;
  if(renderer.shadowMap){renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;}
  if(renderer.info)renderer.info.autoReset=false;
  return renderer;
}

export function prepareGeometryShadows(root){
  root?.traverse(object=>{
    if(!object.isMesh||object.userData.renderHelper||['vertex','opening-marker'].includes(object.userData.kind))return;
    const materials=Array.isArray(object.material)?object.material:[object.material];
    const opaque=materials.length&&materials.every(material=>material&&(!material.transparent||material.opacity>=.98));
    object.castShadow=Boolean(opaque);object.receiveShadow=Boolean(opaque);
  });
}

export function createDefaultLighting(scene){
  const hemi=new THREE.HemisphereLight(0xeef3f5,0xbca789,.85),sun=new THREE.DirectionalLight(0xfff3df,1.7);
  sun.castShadow=true;sun.shadow.autoUpdate=false;sun.shadow.needsUpdate=true;
  sun.shadow.mapSize.set(RENDER_PROFILE.shadowMap,RENDER_PROFILE.shadowMap);
  sun.shadow.bias=-.00035;sun.shadow.normalBias=.035;sun.shadow.radius=4;
  scene.add(hemi,sun,sun.target);
  const direction=new THREE.Vector3(.35,.8,.55).normalize(),center=new THREE.Vector3(),size=new THREE.Vector3();
  let disposed=false;
  const fit=bounds=>{
    if(disposed)return;
    if(bounds&&!bounds.isEmpty()){bounds.getCenter(center);bounds.getSize(size);}else{center.set(0,0,0);size.set(12,6,12);}
    const span=Math.max(8,Math.min(64,Math.max(size.x,size.z,size.y)*.65)),distance=Math.max(25,size.y+span*2);
    sun.target.position.copy(center);sun.position.copy(center).addScaledVector(direction,distance);
    Object.assign(sun.shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:.5,far:distance+Math.max(size.length(),20)});
    sun.shadow.camera.updateProjectionMatrix();sun.shadow.needsUpdate=true;
  };
  fit();
  return {sun,hemi,fit,dispose(){if(disposed)return;disposed=true;hemi.removeFromParent();sun.removeFromParent();sun.target.removeFromParent();sun.shadow.map?.dispose();sun.shadow.mapPass?.dispose();}};
}

export function createDesktopPipeline(renderer,scene,camera,{environment=true,ambientOcclusion=true,factories={}}={}){
  const make=factories;
  const target=make.target?.()||new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,samples:2});
  const composer=make.composer?.(renderer,target)||new EffectComposer(renderer,target);
  const renderPass=make.renderPass?.(scene,camera)||new RenderPass(scene,camera);
  const ao=make.ao?.(scene,camera)||new GTAOPass(scene,camera,1,1);
  const output=make.output?.()||new OutputPass();
  ao.updateGtaoMaterial?.({radius:RENDER_PROFILE.aoRadius,distanceExponent:1.4,thickness:.7,distanceFallOff:1,scale:.7,samples:RENDER_PROFILE.aoSamples});
  ao.updatePdMaterial?.({radius:5,lumaPhi:10,depthPhi:2,normalPhi:3,samples:8});ao.blendIntensity=RENDER_PROFILE.aoBlend;
  composer.addPass(renderPass);composer.addPass(ao);composer.addPass(output);
  let environmentTarget=null,disposed=false,shadowDirty=true,lastShadow=-Infinity,activeCamera=camera,composerRatio=renderer.getPixelRatio?.()||1;
  if(environment){
    const room=make.environment?.()||new RoomEnvironment(),generator=make.pmrem?.(renderer)||new THREE.PMREMGenerator(renderer);
    try{environmentTarget=generator.fromScene(room,.035);scene.environment=environmentTarget.texture;scene.environmentIntensity=RENDER_PROFILE.environmentIntensity;}
    finally{room.dispose();generator.dispose();}
  }
  const core={composer,renderPass,ao,output,environmentTarget,
    resize(width,height){
      if(disposed)return;
      const w=Math.max(1,Math.round(width)),h=Math.max(1,Math.round(height)),ratio=renderer.getPixelRatio?.()||1;renderer.setSize(w,h,false);
      if(composerRatio!==ratio){composer.setPixelRatio?.(ratio);composerRatio=ratio;}composer.setSize(w,h);
      ao.setSize?.(Math.max(1,Math.round(w*ratio*RENDER_PROFILE.aoScale)),Math.max(1,Math.round(h*ratio*RENDER_PROFILE.aoScale)));
    },
    markShadowsDirty(){shadowDirty=true;},
    render({camera:nextCamera=activeCamera,shadowsDirty=false,ambientOcclusion:allowAo=ambientOcclusion,xr=false,now=globalThis.performance?.now?.()||0,forceShadows=false}={}){
      if(disposed)return false;
      activeCamera=nextCamera;renderPass.camera=nextCamera;ao.camera=nextCamera;
      shadowDirty||=Boolean(shadowsDirty||forceShadows);
      if(shadowDirty&&(forceShadows||now-lastShadow>=RENDER_PROFILE.shadowInterval)){
        scene.traverse(object=>{if(object.isLight&&object.castShadow&&object.shadow)object.shadow.needsUpdate=true;});
        if(renderer.shadowMap)renderer.shadowMap.needsUpdate=true;lastShadow=now;shadowDirty=false;
      }
      renderer.info?.reset?.();
      if(xr||renderer.xr?.isPresenting){renderer.render(scene,nextCamera);return true;}
      // External orthographic/section captures use the same scene but no screen-space AO.
      ao.enabled=Boolean(allowAo&&!nextCamera.isOrthographicCamera);
      composer.render();return true;
    },
    dispose(){
      if(disposed)return;disposed=true;
      for(const pass of new Set([renderPass,ao,output]))pass.dispose?.();composer.dispose();
      if(environmentTarget){if(scene.environment===environmentTarget.texture)scene.environment=null;environmentTarget.dispose();environmentTarget=null;}
    },
  };
  return core;
}
