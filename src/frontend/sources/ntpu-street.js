import {applyCommand,emptyProject,validateProject} from '../designer/model.js';
import {fromSingle,validateBuilding} from '../designer/building-model.js';
import {campusBuildings} from '../designer/campus-street-catalog.js';
import {streets} from './ntpu-survey.js';

export const isNtpuGate=q=>/^(?:新北市)?(?:三峽區?)?(?:國立)?臺北大學(?:三峽校區)?(?:正門(?:口)?|大門(?:口)?|門口)(?:街景)?$/.test(q.normalize('NFKC').replaceAll('台','臺').replace(/\s+/g,''));
export const ntpuStreetPlace={label:'臺北大學三峽正門・離線街段',lat:24.945434,lon:121.373396,attribution:true,offlineStreet:true};
export const ntpuView=b=>({mode:'walk',levelId:b.activeLevelId,position:[21,1.8,-5],target:[-31,1.8,21],yaw:Math.atan2(52,-26),pitch:.038,roof:false,showPlan:false,showLabels:false,detail:'full'});
function clip(a,b,limit){
 const dx=b[0]-a[0],dz=b[1]-a[1];let lo=0,hi=1;
 for(const [p,q] of [[-dx,a[0]+limit],[dx,limit-a[0]],[-dz,a[1]+limit],[dz,limit-a[1]]]){
  if(!p){if(q<0)return null;continue;}if(p<0)lo=Math.max(lo,q/p);else hi=Math.min(hi,q/p);
 }return hi>lo?[lo,hi].map(t=>[a[0]+t*dx,a[1]+t*dz]):null;
}
export function ntpuStreetBuilding(){
 let p=applyCommand(emptyProject(),{type:'floorArea.add',name:'臺北大學正門路口',materialId:'stone',points:[[-40,-40],[40,-40],[40,40],[-40,40]].map(([x,z])=>({x,z}))});
 const add=(id,x,z,over={},label='')=>{p=applyCommand(p,{type:'addObject',assetId:id,x,z});const o=p.objects.at(-1);Object.assign(o,over);if(label)o.annotation=label;return o;};
 for(const x of [-120,120])for(const z of [-120,120])add('street-lawn',x,z,{width:240,depth:240,height:.045,elevation:-.04},'街廓地表');
 for(const s of campusBuildings)add(s.id,s.x,s.z,{},s.name);
 // All centrelines are surveyed. Pavement widths, street furniture and planting
 // are authored approximations; the file carries the same disclosure.
 const segment=(id,a,b,w,h,e,label)=>{
  const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(len<.41)return;
  const cross=id==='crosswalk';add(id,(a[0]+b[0])/2,(a[1]+b[1])/2,{rotation:Math.atan2(dz,dx)*180/Math.PI-(cross?0:90),width:cross?len:w,depth:cross?w:len+.16,height:h,elevation:e},label);
 };
 for(const [id,name,kind,foot,points] of streets){
  const cross=foot==='crossing',pave=!cross&&(kind==='footway'||kind==='pedestrian'),road=!pave&&!cross;
  // Preserve turns but discard redundant nearly collinear OSM intermediate nodes.
  let path=[points[0]];for(let i=1;i<points.length-1;i++){
   const a=path.at(-1),b=points[i],c=points[i+1],len=Math.hypot(c[0]-a[0],c[1]-a[1]);if(Math.abs((c[0]-a[0])*(b[1]-a[1])-(c[1]-a[1])*(b[0]-a[0]))>len*.34)path.push(b);
  }path.push(points.at(-1));
  for(let i=1;i<path.length;i++){const seg=clip(path[i-1],path[i],cross?38:163);if(!seg)continue;
   segment(cross?'crosswalk':pave?'street-pavers':'street-asphalt',...seg,cross?3.6:pave?(kind==='pedestrian'?5:3.5):name==='大學路'?16:name==='學勤路'?8.6:5.5,cross?.008:pave?.17:.105,cross?.176:pave?.008:((id%7)*.0009+.004),name||(cross?'行人穿越道':'人行步道'));
  }
 }
 for(const [a,b,w] of [[[19,-8],[86,-50],3.1],[[-15,10],[-31,20],2.1],[[-46,29],[-132,82],5]])segment('street-island',a,b,w,.53,.06,'中央植栽帶');
 // Verge trees and lamps follow the direction of the streets, outside the crossings.
 for(const [sx,sz,dx,dz,count,spacing] of [[-18,-14,-.58,-.81,10,9],[-2,24,.57,.82,11,9],[-43,9,-.84,.54,14,8.5],[-29,43,-.84,.54,13,9],[25,1,.85,-.53,10,9],[12,-23,.85,-.53,10,9]]){
  for(let i=0;i<count;i++){const x=sx+dx*i*spacing,z=sz+dz*i*spacing,h=6.5+1.5*Math.sin(i*7.17+sx);
   add('street-tree',x,z,{height:h,width:h*.8,depth:h*.82},'行道樹');
   if(i%4===2)add('street-lamp',x+1.8,z+1,{rotation:Math.atan2(dz,dx)*180/Math.PI+90},'街道路燈');}
 }
 for(const [x,z,r] of [[9.3,6.5,145],[-3,-12,25],[-7,12,210]]){
  add('traffic-signal',x,z,{height:4.1,width:.5,depth:.35,rotation:r},'路口號誌');
 }
 add('street-campus-sign',-19,3,{rotation:-121,width:8,height:1.6},'國立臺北大學');
 return validateBuilding(fromSingle(validateProject(p)));
}
