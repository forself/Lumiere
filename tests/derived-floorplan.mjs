import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';

const folder='demos/residence',sceneBytes=await fs.readFile(folder+'/residence.scene.json'),scene=JSON.parse(sceneBytes),plan=JSON.parse(await fs.readFile(folder+'/generated-floorplan.json','utf8'));
assert.equal(plan.source.sha256,createHash('sha256').update(sceneBytes).digest('hex'));
assert.equal(plan.source.originalFloorplanRead,false);
assert.equal(plan.floors.length,scene.floors.length);
assert.equal(plan.counts.wallEntities,90);
assert.equal(plan.counts.wallMeshesAtCut,69);
assert.equal(plan.counts.wallMeshesAboveOrBelowCut,21);
assert.equal(plan.doors.filter(d=>d.kind==='swing').length,9);
assert.equal(plan.doors.filter(d=>d.kind==='slide').length,9);
assert.equal(plan.labels.length,19);
assert.ok(plan.bounds.maxX>scene.bounds.maxX+.7,'Side balcony must not be cropped by stale scene bounds');
for(const wall of plan.walls)for(const c of wall.contours){assert.equal(c.closed,true);assert.ok(c.points.length>=3);}
const nodeMap=new Map(scene.nodes.map(n=>[n.id,n])),architecturalPivots=new Set(JSON.parse(await fs.readFile(folder+'/derived-plan.config.json','utf8')).architecturalInteractionIds.map(id=>scene.interactions.find(i=>i.id===id).pivotId));
for(const mesh of plan.furniture){let n=nodeMap.get(mesh.nodeId);while(n){assert.ok(!architecturalPivots.has(n.id),'Architectural leaves must not appear as furniture');n=nodeMap.get(n.parentId);}}
for(const id of ['child-door','master-door'])assert.ok(plan.doors.some(d=>d.id===id),'Door grouped with a bed must still be included');
for(const door of plan.doors.filter(d=>d.kind==='swing')){
 const distance=p=>Math.hypot(p[0]-door.hinge[0],p[1]-door.hinge[1]),radius=distance(door.closedEndpoint);
 assert.ok(radius>.45&&radius<1.6,'Door arc must have plausible model leaf radius');
 assert.ok(door.arc.every(p=>Math.abs(distance(p)-radius)<3e-5),'World-space swing arc must keep its radius');
 assert.ok(Math.hypot(door.arc[0][0]-door.closedEndpoint[0],door.arc[0][1]-door.closedEndpoint[1])<3e-5);
}
for(const file of ['generated-floorplan.svg','generated-floorplan-furnished.svg']){
 const svg=await fs.readFile(path.join(folder,file),'utf8');
 assert.ok(!/<image\b|\bhref\s*=|data:|https?:\/\/(?!www\.w3\.org\/2000\/svg)/i.test(svg),'No raster or external source dependencies');
 assert.ok(svg.includes('id="arrow"'));
 assert.ok(!/NaN|Infinity|undefined/.test(svg));
 assert.ok(svg.includes('id="walls"')&&svg.includes('id="windows"')&&svg.includes('id="doors"'));
}
await fs.mkdir('output',{recursive:true});
const temp=await fs.mkdtemp(path.join('output','derived-plan-check-'));
try{
 execFileSync(process.execPath,['scripts/derive-scene-floorplan.mjs',folder+'/residence.scene.json',folder+'/derived-plan.config.json',temp],{stdio:'pipe'});
 for(const name of ['generated-floorplan.svg','generated-floorplan-furnished.svg','generated-floorplan.json'])assert.equal((await fs.readFile(path.join(temp,name),'utf8')).replace(/\r\n?/g,'\n'),(await fs.readFile(path.join(folder,name),'utf8')).replace(/\r\n?/g,'\n'),'Derived artifacts must regenerate exactly');
}finally{
 const resolved=path.resolve(temp),allowed=path.resolve('output')+path.sep;
 if(!resolved.startsWith(allowed))throw Error('Temporary directory outside output');
 await fs.rm(resolved,{recursive:true,force:true});
}
console.log('PASS derived 3D plan: 69 closed wall sections, 31 floors, 18 door leaves, 19 labels, architectural/furniture separation, stable regeneration, no source images.');
