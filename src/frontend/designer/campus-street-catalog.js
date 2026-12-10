import {footprints} from '../sources/ntpu-survey.js';

function asset(id,name,shape,width,depth,height,materialId){
 return {id,name,shape,width,depth,height,materialId,category:'outdoor',outdoor:true,street:true,elevation:0};
}
export const campusBuildings=footprints.map(([id,name,type,knownHeight,knownLevels,polygon])=>{
 const xs=polygon.map(p=>p[0]),zs=polygon.map(p=>p[1]);
 const w=Math.max(...xs)-Math.min(...xs),d=Math.max(...zs)-Math.min(...zs),x=Math.min(...xs)+w/2,z=Math.min(...zs)+d/2;
 const lodge=id===294649850||id===541912127,faculty=type==='university',small=id===1320382003;
 const floors=knownLevels||(faculty?7:small?2:9+id%7);
 return {...asset('ntpu-'+id,name||(small?'路口街屋':'學勤路街廓 '+id),'street-building',w,d,knownHeight||(lodge?6.8:floors*(faculty?3.7:3.15)),lodge||faculty?'brick-red':'concrete-raw'),
  x,z,floors,lodge,faculty,way:id,ring:polygon.map(([a,b])=>[(a-x)/w,(b-z)/d])};
});
export const CAMPUS_STREET_ASSETS=[...campusBuildings,
 asset('street-asphalt','街段柏油鋪面','street-asphalt',8,15,.12,'stone'),
 asset('street-pavers','街段人行道鋪磚','street-pavers',3,15,.18,'stone'),
 asset('street-lawn','街段草地','street-lawn',12,14,.05,'stone'),
 asset('street-tree','街道喬木','street-tree',5,5,7,'oak'),
 asset('street-lamp','彎臂路燈','street-lamp',2,.3,7,'metal-steel-matte'),
 asset('street-campus-sign','臺北大學入口標示','street-campus-sign',6,.45,1.4,'stone'),
 asset('street-island','植栽分隔島','street-island',3,12,.68,'stone')
];
