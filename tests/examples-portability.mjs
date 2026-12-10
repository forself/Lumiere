import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import * as THREE from '../node_modules/three/build/three.module.js';
import {validateBuilding} from '../src/frontend/designer/building-model.js';
import {validateMaterialPack} from '../src/frontend/designer/material-pack.js';
const project=process.cwd(),root=path.join(project,'demos'),index=JSON.parse(await fs.readFile(path.join(root,'example-index.json'),'utf8'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
let buildings=0,packs=0,channels=0,pngs=0;const direct=[];
for(const example of index.examples){
 const file=path.resolve(root,example.path);if(!file.startsWith(root+path.sep))throw Error('Entry escapes demos: '+example.path);
 const raw=Buffer.from((await fs.readFile(file,'utf8')).replace(/\r\n?/g,'\n'));
 if(raw.length!==example.bytes||sha(raw)!==example.sha256)throw Error('Index bytes/hash mismatch: '+example.path);
 if(example.loadType==='direct-three'){
  const folder=path.dirname(file),map=JSON.parse(await fs.readFile(path.join(folder,'map-geometry.json'),'utf8'));
  const {buildScene}=await import(new URL('../demos/'+example.id+'/geometry.mjs',import.meta.url));const result=buildScene(THREE,map,{textures:false});let meshes=0,vertices=0,triangles=0;
  result.scene.updateMatrixWorld(true);result.scene.traverse(o=>{if(!o.isMesh)return;meshes++;const attr=o.geometry.getAttribute('position');for(const n of attr.array)if(!Number.isFinite(n))throw Error('Nonfinite vertex in '+example.id);vertices+=attr.count;triangles+=(o.geometry.index?.count||attr.count)/3;});
  if(!meshes||!result.surfaces.length||!result.colliders.length)throw Error('Incomplete direct scene: '+example.id);
  direct.push({id:example.id,meshes,vertices,triangles,surfaces:result.surfaces.length,colliders:result.colliders.length});continue;
 }
 const value=JSON.parse(raw);
 if(value.format!==example.format||value.version!==example.formatVersion)throw Error('Index format mismatch: '+example.path);
 if(example.loadType==='building'){validateBuilding(value);if(value.version!==example.buildingVersion)throw Error('Building version mismatch');buildings++;}
 else if(example.loadType==='material-pack'){validateMaterialPack(value);packs++;channels+=value.materials.length;for(const m of value.materials){const png=await fs.readFile(path.join(root,'material-library','textures',m.id,m.channel+'.png'));if(!png.equals(Buffer.from(m.data.split(',')[1],'base64')))throw Error('Embedded/raw channel mismatch: '+m.id+'/'+m.channel);}}
 else throw Error('Unknown load type: '+example.path);
}
const manifest=JSON.parse(await fs.readFile(path.join(root,'material-library','texture-manifest.json'),'utf8'));
for(const map of manifest.maps){const png=await fs.readFile(path.join(root,'material-library',map.file));if(sha(png)!==map.sha256||!png.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||png.readUInt32BE(16)!==map.width||png.readUInt32BE(20)!==map.height)throw Error('PNG manifest mismatch: '+map.file);pngs++;}
if(pngs!==112||channels!==112)throw Error('Expected all112 procedural channels');
console.log(JSON.stringify({result:'PASS',buildings,packs,embeddedChannels:channels,rawPngs:pngs,indexHashes:true,pngDimensionsAndHashes:true,embeddedRawParity:true,direct}));
