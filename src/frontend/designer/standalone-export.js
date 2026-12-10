import {exportStandaloneHtml} from '../tour/standalone-export.js';
import {downloadBlob} from './design-export.js';
import {floorElevation} from './building-model.js';
import {validateBundle} from './project-bundle.js';

// 編輯器單層視圖以樓層局部高度渲染，獨立導覽則以整棟世界座標渲染。
export function captureDesignerStandaloneView(page){
 const scene=page.views?.find(view=>view.renderer&&view.camera&&view.controls);
 if(!scene)return null;
 const building=page.store.building,position=scene.camera.position.toArray(),target=scene.controls.target.toArray();
 if([...position,...target].some(value=>!Number.isFinite(value)))return null;
 const walking=!!scene.walk?.active;
 if(walking&&(!scene.walk.body||!['x','y','z'].every(key=>Number.isFinite(scene.walk.body[key]))||!Number.isFinite(scene.walk.yaw)||!Number.isFinite(scene.walk.pitch)))return null;
 let levelId=building.activeLevelId;
 if(walking){const foot=scene.walk.body.y-1.65;levelId=building.levels[0].id;for(const level of building.levels)if(floorElevation(building,level.id)<=foot+.05)levelId=level.id;}
 const offset=scene.allFloors||walking?0:floorElevation(building,building.activeLevelId);
 position[1]+=offset;target[1]+=offset;
 return {mode:walking?'walk':'orbit',levelId,position,target,yaw:walking?scene.walk.yaw:0,pitch:walking?scene.walk.pitch:0,roof:!!scene.roof,showPlan:true,showLabels:scene.showLabels!==false,detail:scene.interiorMode==='full'&&scene.streetMode==='full'?'full':'auto'};
}

export function syncDesignerHtmlExportControls(page){
 const busy=!!page.htmlExportBusy;
 page.control('design-export-html')?.setDisabled(busy||!!page.viewerBusy);
 page.control('design-viewer')?.setDisabled(busy||!!page.viewerBusy);
 const cancel=page.control('design-export-html-cancel');
 if(cancel){if(cancel.element)cancel.element.hidden=!busy;cancel.setDisabled(!busy||!!page.htmlExportAbort?.signal.aborted);}
}

export function cancelDesignerStandaloneHtml(page){
 page.htmlExportAbort?.abort();syncDesignerHtmlExportControls(page);
}

// exporter/download 是可信程式及測試注入點，不從專案 JSON 或 B4A 事件資料選取。
export async function exportDesignerStandaloneHtml(page,{exporter=exportStandaloneHtml,download=downloadBlob}={}){
 if(page.destroyed||page.htmlExportBusy||page.viewerBusy)return null;
 const controller=new AbortController(),bundle=page.projectBundle;
 page.htmlExportAbort=controller;page.htmlExportBusy=true;syncDesignerHtmlExportControls(page);
 const guard=stamp=>{
  if(controller.signal.aborted||page.destroyed)throw Object.assign(new Error('已取消獨立網頁匯出。'),{name:'AbortError'});
  if(page.projectBundle!==bundle||stamp!==bundle.stamp())throw new Error('匯出期間設計或素材已變更，請重新匯出。');
 };
 try{
  page.message('正在將目前設計、素材與底圖封裝為單一 HTML，可取消。');
  const stamp=bundle.stamp(),pack=await bundle.capture();guard(stamp);
  validateBundle(pack);
  if(pack.ifc!==null)throw new Error('獨立網頁目前無法攜帶 IFC 參考模型；請先移除 IFC 參考後再匯出，或另存完整專案保留原檔。');
  const view=captureDesignerStandaloneView(page),level=pack.building.levels.find(item=>item.id===pack.building.activeLevelId);
  const result=await exporter(pack,{title:(level?.name||'目前設計')+' — 3D實境導覽',view,signal:controller.signal});guard(stamp);
  download(result.blob,result.filename);
  page.message('已匯出單一 HTML；場景與內嵌素材可獨立巡覽及調整物件，完整平面編輯請回主工具。');return result;
 }catch(error){if(!page.destroyed)page.message(error.name==='AbortError'?'已取消獨立網頁匯出，原設計保留。':'未匯出獨立網頁：'+error.message);return null;}
 finally{if(page.htmlExportAbort===controller)page.htmlExportAbort=null;page.htmlExportBusy=false;if(!page.destroyed)syncDesignerHtmlExportControls(page);}
}
