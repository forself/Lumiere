import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import * as THREE from '../node_modules/three/build/three.module.js';
import {instantiateSceneDocument} from '../src/frontend/runtime/scene-document.js';

// Read only the serialized 3D graph. Source plans and recipe coordinates are not inputs.
const [sceneFile,configFile,outputFolder]=process.argv.slice(2);
if(!sceneFile||!configFile||!outputFolder)throw Error('Usage: node scripts/derive-scene-floorplan.mjs scene.json config.json output-directory');
const input=await fs.readFile(sceneFile),doc=JSON.parse(input),config=JSON.parse(await fs.readFile(configFile,'utf8'));
const cut=config.cutHeight??1.2;
if(!Number.isFinite(cut))throw Error('Invalid cut height');
const runtime=await instantiateSceneDocument(doc,{decodeImage:async (_uri,size)=>({width:size.width,height:size.height})});
const round=n=>Math.round(n*1e5)/1e5,point=p=>[round(p.x),round(p.z)],key=p=>p.map(round).join(','),escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const architecture=config.architecturalInteractionIds.map(id=>{const item=runtime.interactions.find(i=>i.id===id);if(!item)throw Error('Unknown architectural interaction '+id);return item;});
// A canonical closed state prevents an open bedroom door changing the apparent opening width.
for(const item of runtime.interactions){if(item.kind==='swing')item.pivot.rotation[item.axis]=item.closed;else if(item.kind==='slide')item.pivot.position[item.axis]=item.closed;}
runtime.group.updateMatrixWorld(true);
const owner=new Map(),windowEntities=new Set(config.windowEntityIds),archNodes=new Map(),excluded=new Set();
for(const entity of runtime.entityMap.values())for(const root of entity.roots)root.traverse(o=>owner.set(o,entity));
for(const id of [doc.roofId,doc.labelsId,doc.wallCapsId])runtime.nodeMap.get(id)?.traverse(o=>excluded.add(o));
for(const item of architecture)item.pivot.traverse(o=>archNodes.set(o,item));
const visible=object=>{for(let n=object;n;n=n.parent)if(n.visible===false)return false;return true;};
function vertices(mesh){const p=mesh.geometry.attributes.position,out=[];for(let i=0;i<p.count;i++)out.push(new THREE.Vector3().fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld));return out;}
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function hull(points){const sorted=[...new Map(points.map(p=>[key(p),p])).values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);if(sorted.length<3)return[];const lower=[],upper=[];for(const p of sorted){while(lower.length>1&&cross(lower.at(-2),lower.at(-1),p)<=1e-9)lower.pop();lower.push(p);}for(const p of sorted.toReversed()){while(upper.length>1&&cross(upper.at(-2),upper.at(-1),p)<=1e-9)upper.pop();upper.push(p);}return [...lower.slice(0,-1),...upper.slice(0,-1)];}
function slice(mesh,points,height){
 const ids=mesh.geometry.index?.array||Array.from({length:points.length},(_,i)=>i),segments=new Map();
 for(let i=0;i<ids.length;i+=3){const triangle=[points[ids[i]],points[ids[i+1]],points[ids[i+2]]],hits=new Map();for(let j=0;j<3;j++){const a=triangle[j],b=triangle[(j+1)%3],da=a.y-height,db=b.y-height;if(Math.abs(da)<1e-8)hits.set(key(point(a)),point(a));if(da*db<0){const p=point(a.clone().lerp(b,da/(da-db)));hits.set(key(p),p);}}const values=[...hits.values()];if(values.length===2&&key(values[0])!==key(values[1]))segments.set(values.map(key).sort().join('|'),values);}
 const edges=[...segments.values()],at=new Map();edges.forEach((edge,i)=>edge.forEach(p=>{const k=key(p);if(!at.has(k))at.set(k,[]);at.get(k).push(i);}));
 const used=new Set(),loops=[];
 for(let first=0;first<edges.length;first++){if(used.has(first))continue;used.add(first);const chain=[...edges[first]],start=key(chain[0]);let end=key(chain.at(-1));while(end!==start){const next=at.get(end)?.find(i=>!used.has(i));if(next===undefined)break;used.add(next);const edge=edges[next];chain.push(key(edge[0])===end?edge[1]:edge[0]);end=key(chain.at(-1));}if(chain.length>2)loops.push({closed:end===start,points:end===start?chain.slice(0,-1):chain});}
 return loops;
}
const floors=[],walls=[],windows=[],furniture=[],allBounds=new THREE.Box3(),stats={wallEntities:0,wallMeshesAtCut:0,wallMeshesAboveOrBelowCut:0};
const wallEntityIds=new Set();
runtime.group.traverse(mesh=>{
 if(!mesh.isMesh||excluded.has(mesh)||!visible(mesh))return;
 const entity=owner.get(mesh),interaction=archNodes.get(mesh),points=vertices(mesh),box=new THREE.Box3().setFromPoints(points),polygon=hull(points.map(point));
 if(polygon.length<3)return;
 const record={nodeId:[...runtime.nodeMap].find(([,o])=>o===mesh)?.[0],entityId:entity?.id||null,name:mesh.name||entity?.label||'',polygon};
 if(mesh.userData.floor){floors.push({...record,top:round(box.max.y)});allBounds.union(box);return;}
 if(entity?.kind==='wall'){
  allBounds.union(box);wallEntityIds.add(entity.id);const contours=slice(mesh,points,cut);
  if(contours.length){walls.push({...record,contours});stats.wallMeshesAtCut++;}else stats.wallMeshesAboveOrBelowCut++;
  return;
 }
 if(interaction){return;} // Draw true architectural leaves from their pivot state below.
 if(windowEntities.has(entity?.id)){
  if(/窗簾|簾布|curtain/i.test(record.name))return;
  const contours=slice(mesh,points,cut);if(contours.length)windows.push({...record,contours,atCut:true});
  else if(box.min.y<2.6&&box.max.y>.3)windows.push({...record,contours:[{closed:true,points:polygon}],atCut:false});
  return;
 }
 if(entity?.kind==='light'||box.max.y<.035||box.min.y>2.15||/窗簾|簾布|光暈|燈光|水流|水滴|splash/i.test(record.name))return;
 furniture.push({...record,top:round(box.max.y)});
});
stats.wallEntities=wallEntityIds.size;
const doors=[];
for(const item of architecture){
 const isWindow=/窗/.test(item.label)&&!/落地|拉門/.test(item.label),isSwing=item.kind==='swing';
 const before=verticesOf(item.pivot),pivot=item.pivot.getWorldPosition(new THREE.Vector3());
 if(!before.length)throw Error('Architectural leaf has no geometry: '+item.id);
 let far=before[0];for(const p of before)if(p.distanceToSquared(pivot)>far.distanceToSquared(pivot))far=p;
 // Select the leaf endpoint in XZ, not an upper handle or a node at the hinge.
 far=before.reduce((a,b)=>(b.x-pivot.x)**2+(b.z-pivot.z)**2>(a.x-pivot.x)**2+(a.z-pivot.z)**2?b:a);
 const base=item.pivot.position.clone(),q=item.pivot.quaternion.clone();
 const arc=[];
 if(isSwing&&item.axis==='y'){
  const relative=far.clone().applyMatrix4(item.pivot.matrixWorld.clone().invert());
  for(let i=0;i<=24;i++){item.pivot.rotation[item.axis]=THREE.MathUtils.lerp(item.closed,item.opened,i/24);item.pivot.updateWorldMatrix(true,false);arc.push(point(relative.clone().applyMatrix4(item.pivot.matrixWorld)));}
 }else if(item.kind==='slide'){
  for(const value of [item.closed,item.opened]){item.pivot.position[item.axis]=value;item.pivot.updateWorldMatrix(true,false);arc.push(point(new THREE.Vector3().applyMatrix4(item.pivot.matrixWorld)));}
 }
 item.pivot.position.copy(base);item.pivot.quaternion.copy(q);
 if(isSwing&&!isWindow)item.pivot.rotation[item.axis]=item.opened;
 item.pivot.updateWorldMatrix(true,true);
 const contours=[];
 item.pivot.traverse(mesh=>{if(!mesh.isMesh||!visible(mesh))return;const p=vertices(mesh);const cutLines=slice(mesh,p,cut);if(cutLines.length)contours.push(...cutLines);else if(isWindow){const h=hull(p.map(point));if(h.length>=3)contours.push({closed:true,points:h});}});
 const leaf={id:item.id,label:item.label,kind:item.kind,isWindow,hinge:point(pivot),closedEndpoint:point(far),arc,contours};
 if(isWindow)windows.push({entityId:null,nodeId:item.pivotId,name:item.label,interactionId:item.id,contours,atCut:before.some(p=>p.y>=cut)&&before.some(p=>p.y<=cut)});else doors.push(leaf);
 item.pivot.position.copy(base);item.pivot.quaternion.copy(q);item.pivot.updateWorldMatrix(true,true);
}
function verticesOf(root){const all=[];root.traverse(o=>{if(o.isMesh&&visible(o))all.push(...vertices(o));});return all;}
floors.sort((a,b)=>a.top-b.top);furniture.sort((a,b)=>a.top-b.top);
const labels=Object.entries(doc.metadata.spaces||{}).filter(([,s])=>['room','balcony'].includes(s.kind)).map(([id,s])=>({id,label:s.label,point:[s.marker[0],s.marker[2]]}));
if(allBounds.isEmpty()||!walls.length||!floors.length)throw Error('No usable architectural section');
const bounds={minX:round(allBounds.min.x),maxX:round(allBounds.max.x),minZ:round(allBounds.min.z),maxZ:round(allBounds.max.z)};
const width=1600,height=1450,marginX=130,top=195,scale=Math.min(1330/(bounds.maxX-bounds.minX),1050/(bounds.maxZ-bounds.minZ));
const xy=p=>[marginX+(p[0]-bounds.minX)*scale,top+(p[1]-bounds.minZ)*scale],fmt=n=>Number(n.toFixed(2)),coords=ps=>ps.map(p=>xy(p).map(fmt).join(',')).join(' ');
const poly=(p,attrs='')=>`<polygon points="${coords(p)}" ${attrs}/>`;
const contourPath=contours=>contours.map(c=>`${c.closed?'M':'M'}${c.points.map(p=>xy(p).map(fmt).join(',')).join('L')}${c.closed?'Z':''}`).join('');
const line=(a,b,attrs='')=>{const [x1,y1]=xy(a),[x2,y2]=xy(b);return `<line x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" ${attrs}/>`;};
function makeSvg(furnished){
 let out=`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1088" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title desc"><title id="title">${escape(config.title)}</title><desc id="desc">由現有三維幾何在模型高度 ${cut} 公尺剖切生成，門弧依互動軸計算；未使用原始平面設計圖。</desc><style>text{font-family:'Microsoft JhengHei','Noto Sans CJK TC',sans-serif;fill:#202d35}.room{font-size:18px;font-weight:600;paint-order:stroke;stroke:white;stroke-width:7px;stroke-linejoin:round}.small{font-size:17px;fill:#53616a}.dim{font-size:18px;fill:#53616a;text-anchor:middle}</style><rect width="1600" height="1450" fill="white"/><text x="80" y="74" font-size="36" font-weight="700">${escape(config.title)}</text><text x="82" y="111" class="small">${furnished?'家具配置版':'建築構造版'} · 水平剖切 ${cut.toFixed(2)} m · 來源：生成的 3D 場景 JSON</text><text x="82" y="145" class="small">尺寸沿用模型（未實測）　｜　X 向右、Z 向下；無地理北向資料</text>`;
 out+='<defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="#a36d30"/></marker></defs>';
 out+='<g id="floors">'+floors.map(f=>`<polygon points="${coords(f.polygon)}" fill="${/陽台/.test(f.name)?'#e8eff0':'#f8f6ef'}" stroke="#c5c9c4" stroke-width=".9"><title>${escape(f.name)}</title></polygon>`).join('')+'</g>';
 if(furnished)out+='<g id="furniture" fill="#e6e2d8" stroke="#aaa69d" stroke-width=".75">'+furniture.map(f=>poly(f.polygon)).join('')+'</g>';
 out+='<g id="walls" fill="#28343a" stroke="#28343a" stroke-width=".7" fill-rule="evenodd">'+walls.map(w=>`<path d="${contourPath(w.contours)}"><title>${escape(w.name)}</title></path>`).join('')+'</g>';
 out+='<g id="windows" fill="#d7edf2" stroke="#24829e" stroke-width="1.4" fill-rule="evenodd">'+windows.map(w=>`<path d="${contourPath(w.contours)}"${w.atCut?'':' stroke-dasharray="4 3"'}><title>${escape(w.name)}</title></path>`).join('')+'</g>';
 out+='<g id="doors" fill="#f8efe0" stroke="#a36d30" stroke-width="1.5">'+doors.map(d=>`<g data-interaction="${escape(d.id)}"><title>${escape(d.label)}</title><path d="${contourPath(d.contours)}"/>${d.arc.length>2?`<polyline points="${coords(d.arc)}" fill="none" stroke-dasharray="5 3"/>`:d.arc.length===2?line(d.arc[0],d.arc[1],'stroke-dasharray="4 3" marker-end="url(#arrow)"'):''}</g>`).join('')+'</g>';
 out+='<g id="room-labels" text-anchor="middle">'+labels.map(s=>{const p=xy(s.point),label=s.label.replace('輕起居室／遊戲室','輕起居／遊戲室').replace('客浴（小孩房側）','客浴 A').replace('客浴（走道側）','客浴 B').replace('書房外側陽台','書房陽台');return `<text class="room" x="${fmt(p[0])}" y="${fmt(p[1]+6)}">${escape(label)}</text>`;}).join('')+'</g>';
 const x0=bounds.minX,x1=bounds.maxX,z0=bounds.minZ,z1=bounds.maxZ,dimZ=z0-.38,dimX=x0-.45;
 out+='<g stroke="#7b858a" stroke-width="1">'+line([x0,dimZ],[x1,dimZ])+line([x0,z0-.1],[x0,z0-.5])+line([x1,z0-.1],[x1,z0-.5])+line([dimX,z0],[dimX,z1])+line([x0-.1,z0],[x0-.58,z0])+line([x0-.1,z1],[x0-.58,z1])+'</g>';
 let p=xy([(x0+x1)/2,dimZ]);out+=`<text class="dim" x="${fmt(p[0])}" y="${fmt(p[1]-12)}">模型外包 ${fmt(x1-x0)} m</text>`;p=xy([dimX,(z0+z1)/2]);out+=`<text class="dim" x="${fmt(p[0]-16)}" y="${fmt(p[1])}" transform="rotate(-90 ${fmt(p[0]-16)} ${fmt(p[1])})">模型外包 ${fmt(z1-z0)} m</text>`;
 const bottom=1320;out+=`<g transform="translate(82 ${bottom})"><rect width="28" height="15" fill="#28343a"/><text x="40" y="14" class="small">剖切牆體</text><rect x="190" width="28" height="15" fill="#d7edf2" stroke="#24829e"/><text x="230" y="14" class="small">窗／玻璃</text><path d="M430 15L450 15M430 15A20 20 0 0 1 450 -5" fill="none" stroke="#a36d30"/><text x="465" y="14" class="small">門扇與開啟軌跡</text><text x="720" y="14" class="small">虛線窗：位於剖切高度之外</text></g>`;
 const barX=1130,barY=1380;out+=`<g><rect x="${barX}" y="${barY}" width="${scale}" height="10" fill="#28343a"/><rect x="${barX+scale}" y="${barY}" width="${scale}" height="10" fill="white" stroke="#28343a"/><text x="${barX}" y="${barY-10}" class="small">0</text><text x="${barX+scale}" y="${barY-10}" class="small">1</text><text x="${barX+scale*2}" y="${barY-10}" class="small">2 m</text></g>`;
 out+=`<text x="82" y="1400" class="small">3D → 2D 幾何投影；不是原設計師圖面，亦非現況測量圖。</text></svg>`;return out;
}
const sourceHash=createHash('sha256').update(input).digest('hex');
const result={format:'lumiere-derived-floorplan',version:1,units:'m',source:{path:path.basename(sceneFile),sha256:sourceHash,originalFloorplanRead:false},method:{cutHeight:cut,worldTransforms:true,wallMethod:'triangle-plane intersection contours',floorMethod:'actual floor mesh XZ projection',furnitureMethod:'per-mesh XZ convex hull, architectural pivot branches excluded',doorMethod:'closed/opened interaction pivot transforms',axes:{right:'+X',down:'+Z',geographicNorth:null}},bounds,counts:{floors:floors.length,architecturalInteractions:architecture.length,swingDoors:doors.filter(d=>d.kind==='swing').length,slidingLeaves:doors.filter(d=>d.kind==='slide').length,windows:windows.length,furnitureMeshes:furniture.length,...stats},floors,walls,windows,doors,furniture,labels};
await fs.mkdir(outputFolder,{recursive:true});
for(const [name,value]of [['generated-floorplan.svg',makeSvg(false)],['generated-floorplan-furnished.svg',makeSvg(true)],['generated-floorplan.json',JSON.stringify(result,null,2)+'\n']])await fs.writeFile(path.join(outputFolder,name),value);
console.log(JSON.stringify({result:'PASS',sourceHash,bounds,counts:result.counts,outputFolder}));runtime.dispose();
