import assert from 'node:assert/strict';
import * as THREE from '../node_modules/three/build/three.module.js';
import {EnvironmentController} from '../src/frontend/runtime/SceneEnvironment.js';

const savedDocument=globalThis.document,savedMatchMedia=globalThis.matchMedia;
const context={createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}}),fillRect(){},beginPath(){},arc(){},ellipse(){},fill(){},stroke(){},save(){},restore(){},clip(){},translate(){},scale(){},moveTo(){},lineTo(){}};
globalThis.document={createElement:()=>({getContext:()=>context})};globalThis.matchMedia=()=>({matches:false});
let checks=0;const check=(condition,label)=>{assert.ok(condition,label);checks++;};
const scene=new THREE.Scene(),environment=new EnvironmentController({scene,renderer:{},weather:'__proto__',timeOfDay:'constructor'});
try{
 assert.deepEqual(environment.getState(),{weather:'clear',timeOfDay:'noon'});checks++;
 check(environment.sky.position.length()===0,'Generic sky is centered on the scene origin');
 check(!environment.active,'Static skies do not request continuous redraws');
 const bounds={minX:100,maxX:130,minY:4,maxY:26,minZ:200,maxZ:250};
 check(environment.setBounds(bounds),'Generic bounds accepted');
 assert.deepEqual(environment.sky.position.toArray(),[115,0,225]);checks++;
 check(environment.sky.scale.x*49>Math.hypot(30,22,50),'Sky encloses the whole scene');
 check(environment.dropData.every(d=>d.x<bounds.minX||d.x>bounds.maxX||d.z<bounds.minZ||d.z>bounds.maxZ),'Conservative default keeps rain outside the entire footprint');
 const roofs=[{minX:100,maxX:110,minZ:200,maxZ:250},{minX:125,maxX:130,minZ:200,maxZ:250}];
 check(environment.setBounds(bounds,undefined,roofs),'Explicit roof exclusions accepted');
 check(environment.dropData.some(d=>d.x>110&&d.x<125&&d.z>200&&d.z<250),'An open street between roofs receives rain');
 check(environment.dropData.every(d=>!roofs.some(r=>d.x>=r.minX-.2&&d.x<=r.maxX+.2&&d.z>=r.minZ-.2&&d.z<=r.maxZ+.2)),'Drops stay outside all roof exclusions, with streak padding');
 check(environment.setBounds(bounds,[115,15,225],[]),'Outdoor coverage can explicitly have no roof exclusions');
 check(environment.dropData.some(d=>d.x>100&&d.x<130&&d.z>200&&d.z<250),'Explicit outdoor scene receives rain within its bounds');
 check(environment.dropData.every(d=>d.y>=4&&d.y<=31),'Rain height follows arbitrary scene floor and upper elevation');
 environment.setWeather('rain');check(environment.active,'Only rain enables active environmental animation');
 const position=environment.rainGeometry.attributes.position.array.slice();environment.update(1/60);
 check(position.some((value,i)=>value!==environment.rainGeometry.attributes.position.array[i]),'Visible rain animates');
 for(const weather of ['clear','cloudy','overcast','rain'])for(const time of ['dawn','noon','dusk','fullmoon','newmoon','stars']){
  check(environment.setWeather(weather)&&environment.setTimeOfDay(time),'Every palette combination is supported');
  const light=environment.getLighting();check([light.exposure,light.daylightMultiplier,light.directMultiplier,...light.direction].every(Number.isFinite),'Lighting stays finite');
  light.direction[0]=999;check(environment.getLighting().direction[0]!==999,'Lighting results cannot mutate runtime state');
 }
 const state=environment.getState(),positions=environment.rainGeometry.attributes.position.array.slice();
 for(const bad of [{...bounds,maxX:NaN},{...bounds,maxY:Infinity},{...bounds,minY:50},{...bounds,maxZ:199}])check(!environment.setBounds(bad),'Invalid bounds rejected without update');
 check(!environment.setBounds(bounds,[0,NaN,0])&&!environment.setBounds(bounds,null,[{minX:1,maxX:0,minZ:0,maxZ:2}]),'Invalid center and exclusion rejected');
 assert.deepEqual(environment.getState(),state);assert.deepEqual(environment.rainGeometry.attributes.position.array,positions);checks+=2;
 environment.setWeather('clear');const frozen=environment.rainGeometry.attributes.position.array.slice();environment.update(1000);assert.deepEqual(environment.rainGeometry.attributes.position.array,frozen);checks++;
 const version=environment.texture.version;environment.setWeather('clear');check(environment.texture.version===version,'Unchanged environment avoids redrawing the texture');
 const resources=[environment.texture,environment.skyGeometry,environment.skyMaterial,environment.rainGeometry,environment.rainMaterial],disposed=new Map(resources.map(r=>[r,0]));
 resources.forEach(r=>r.addEventListener('dispose',()=>disposed.set(r,disposed.get(r)+1)));environment.dispose();environment.dispose();
 check(resources.every(r=>disposed.get(r)===1)&&!scene.children.includes(environment.group)&&!environment.active,'Resources are released exactly once');
 check(!environment.setBounds(bounds)&&!environment.setWeather('rain')&&!environment.setTimeOfDay('noon'),'Disposed runtime stays inactive');
 console.log(`PASS scene environment: ${checks} checks, 24 weather/time palettes, generic scene bounds, indoor exclusion, animation and disposal.`);
}finally{environment.dispose();if(savedDocument===undefined)delete globalThis.document;else globalThis.document=savedDocument;if(savedMatchMedia===undefined)delete globalThis.matchMedia;else globalThis.matchMedia=savedMatchMedia;}
