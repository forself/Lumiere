import * as THREE from '../../../node_modules/three/build/three.module.js';
import {DynamicPageRenderer} from '../../../lib/page-generator/DynamicPageRenderer.js';
import {BasicButton,Heading,Text} from '../extensions/ui-index.js';
import {UploadButton} from '../../../lib/ui_components/common/UploadButton/index.js';
import {Dropdown} from '../../../lib/ui_components/form/Dropdown/index.js';
import {NumberInput} from '../../../lib/ui_components/form/NumberInput/index.js';
import {SceneDocumentViewport} from './SceneDocumentViewport.js';
import {validateSceneDocument,instantiateSceneDocument,editSceneEntity,SCENE_DOCUMENT_BYTES} from './scene-document.js';
import {batchSceneDocument,entityGroup,entityLocalBounds,installDocumentEditing} from './document-editing.js';
import {exportSceneDocumentHtml,captureDocumentView,restoreDocumentView,validateRenderableDocument} from './scene-document-export.js';
import {COMMON_SCENE_ASSETS,appendCommonAsset,duplicateSceneEntity} from './scene-document-add.js';
import {getSceneDocumentSession,setSceneDocumentSession} from './scene-document-session.js';
import {SceneDocumentMiniMap} from './SceneDocumentMiniMap.js';

const group=(id,children,classes=[])=>({type:'group',id,class_names:classes,children});
const component=(id,name,options,events={},bindings={})=>({type:'component',id,component:name,options,...(Object.keys(events).length?{events}:{}),...(Object.keys(bindings).length?{bindings}:{})});
const button=(id,label,command,variant='plain')=>component(id,'BasicButton',{type:'custom',customLabel:label,showIcon:false,size:'small',variant},{onClick:command},({'doc-edit':'editLabel','doc-sound':'soundLabel','doc-vr':'vrLabel','doc-phone-vr':'phoneVRLabel'})[id]?{customLabel:({'doc-edit':'editLabel','doc-sound':'soundLabel','doc-vr':'vrLabel','doc-phone-vr':'phoneVRLabel'})[id]}:{});
const text=(id,value)=>component(id,'Text',{text:value,variant:'caption'});
const number=(id,label,min=-10000,max=10000)=>component(id,'NumberInput',{label,value:0,min,max,step:.01,precision:4,size:'small'});
const clone=value=>JSON.parse(JSON.stringify(value));
const kinds={object:'物件',assembly:'組件',wall:'牆體',opening:'門窗',floor:'地坪',light:'照明',detail:'細部'};

export function sceneDocumentDefinition(document,{standalone=false}={}){
 const spaces=document?.metadata?.spaces||{},views=Object.entries(spaces).filter(([,v])=>v.kind!=='map');
 const source=component('doc-file','UploadButton',{type:'file',customAccept:'.json',inputId:'scene-document-file',maxSize:SCENE_DOCUMENT_BYTES,multiple:false},{onSelect:'file.load'});
 const actions=[button('doc-load','載入場景','file.choose'),button('doc-save','匯出場景 JSON','file.save'),...(!standalone?[button('doc-html','匯出單一網頁','file.html')]:[]),button('doc-edit','編輯元件','edit.toggle','primary'),button('doc-sound','開啟音效','sound.toggle'),button('doc-settings','功能設定','panel.settings'),button('doc-properties','元件設定','panel.properties'),...(!standalone?[button('doc-exit','離開','page.exit')]:[])];
 return {schema_version:1,name:'LumiereSceneDocumentPage',type:'tool',description:'同一份 JSON 場景的精細編輯、平面、巡覽、VR 與獨立網頁。',root:group('doc-root',[
  document?component('doc-scene','SceneDocumentViewport',{}):text('doc-empty','載入 Lumiere 場景 JSON，開始編輯與巡覽。'),
  ...(document?[component('doc-minimap','SceneDocumentMiniMap',{})]:[]),
  group('doc-masthead',[component('doc-title','Heading',{text:document?.name||'3D 實境',level:1}),text('doc-caption','同一場景 · 編輯與巡覽')],['masthead']),
  group('doc-actions',actions,['settings-toggle-wrap']),
  group('doc-settings-panel',[component('doc-settings-title','Heading',{text:'場景功能',level:4}),source,
   component('doc-space','Dropdown',{label:'前往空間',items:views.map(([value,v])=>({value,label:v.label||value})),placeholder:'選擇空間'},{onChange:'view.choose'}),
   group('doc-sound-volume',[text('doc-volume-label','音量'),button('doc-low','低','sound.low'),button('doc-medium','中','sound.medium'),button('doc-high','高','sound.high')],['light-controls']),
   text('doc-sound-status','音效預設靜音'),button('doc-vr','進入 VR','vr.toggle'),text('doc-vr-status','正在檢查 VR 支援'),
   button('doc-phone-vr','手機 VR','phone-vr.toggle'),text('doc-phone-vr-status','Android 手機：雙眼畫面、感測器轉頭與凝視操作'),
   button('doc-roof','顯示／隱藏天花','view.roof'),button('doc-light-natural','自然光','light.natural'),button('doc-light-mixed','混合光','light.mixed'),button('doc-light-indoor','室內光','light.interior'),
   component('doc-weather','Dropdown',{label:'天氣',items:[['clear','晴'],['cloudy','多雲'],['overcast','陰'],['rain','雨']].map(([value,label])=>({value,label}))},{onChange:'weather.choose'}),
   component('doc-time','Dropdown',{label:'時段',items:[['dawn','清晨'],['noon','正午'],['dusk','黃昏'],['fullmoon','滿月夜'],['newmoon','新月夜'],['stars','星空']].map(([value,label])=>({value,label}))},{onChange:'time.choose'}),
   component('doc-palette','Dropdown',{label:'材質氛圍',items:Object.keys(document?.palettes||{}).map(value=>({value,label:value==='warm'?'暖木':value==='stone'?'米石':value}))},{onChange:'palette.choose'}),
   text('doc-readme','左鍵選取與拖移；右鍵開啟元件設定。關閉編輯後，點擊門窗或龍頭即可操作。')
  ],['settings']),
  group('doc-property-panel',[component('doc-property-title','Heading',{text:'元件設定',level:4}),
   component('doc-asset','Dropdown',{label:'新增家具設備',items:COMMON_SCENE_ASSETS.map(asset=>({value:asset.kind,label:asset.label})),value:'chair'},{onChange:'asset.choose'}),button('doc-add','新增至目前視點前方','entity.add'),
   component('doc-entity','Dropdown',{variant:'searchable',label:'場景元件',items:[],placeholder:'搜尋場景元件'},{onChange:'entity.choose'}),text('doc-selection','尚未選取元件'),
   ...[['x','X 位置（m）'],['y','Y 位置（m）'],['z','Z 位置（m）'],['yaw','左右旋轉（°）'],['pitch','前後旋轉（°）'],['roll','側向旋轉（°）'],['width','寬（m）'],['height','高（m）'],['depth','深（m）']].map(([id,label])=>number('doc-'+id,label,['width','height','depth'].includes(id)?.001:-10000)),
   button('doc-apply','套用調整','entity.apply','primary'),button('doc-duplicate','複製元件','entity.duplicate'),button('doc-delete','刪除元件','entity.delete'),button('doc-object-toggle','開啟／關閉','entity.activate'),
   group('doc-history',[button('doc-undo','復原','edit.undo'),button('doc-redo','重做','edit.redo')],['paired-controls']),text('doc-property-note','尺寸與位置直接修改目前場景，匯出後仍為同一份 JSON。')
  ],['objects-panel']),
  group('doc-bottom',[text('doc-mode','場景巡覽'),group('doc-views',[button('doc-plan','2D 平面','view.plan'),button('doc-overview','3D 環繞','view.overview'),button('doc-walk','自由走動','view.walk'),button('doc-home','起始視點','view.home')],['view-controls'])],['bottom-bar']),
  group('doc-status-bar',[text('doc-status','正在載入場景…'),text('doc-count',document?document.entities.length+' 個元件':'JSON 場景')],['status-bar'])
 ],['residence'])};
}

export class SceneDocumentPage{
 constructor(options={}){const session=!options.document&&!options.loadDocument&&!options.standalone?getSceneDocumentSession():null;this.options=options;this.document=options.document||session?.document||null;this.sessionView=session?.view||null;this.destroyed=false;this.editing=options.editing===undefined?!!session?.editing:!!options.editing;this.past=[];this.future=[];this.busy=false;this.loadSequence=0;this.selected=null;this.assetKind='chair';this.settingsOpen=false;this.propertiesOpen=false;this.downloads=new Map();}
 async mount(container){
  this.container=container;
  try{if(!this.document&&this.options.loadDocument)this.document=await this.options.loadDocument();if(this.destroyed)return;
   if(this.document){validateRenderableDocument(this.document);this.runtime=await instantiateSceneDocument(this.document);if(this.destroyed){this.runtime.dispose();return;}}
   await this.render();
  }catch(error){this.document=null;this.runtime?.dispose();this.runtime=null;if(!this.destroyed){await this.render();this.message(error.message);}}
 }
 async render(){
  this.viewportError=null;
  const definition=sceneDocumentDefinition(this.document,this.options),View=this.options.viewportClassForDocument?.(this.document)||this.options.viewportClass||SceneDocumentViewport;this.viewportClass=View;
  const classes=new Map(Object.entries({BasicButton,Heading,Text,UploadButton,Dropdown,NumberInput,SceneDocumentMiniMap,SceneDocumentViewport:View}));
  const factory={has:name=>classes.has(name),preload:async names=>{for(const name of names)if(!classes.has(name))throw Error('場景元件尚未註冊');},create:(name,options)=>{
   const C=classes.get(name);if(name!=='SceneDocumentViewport')return new C(options);
   return new C({...options,interior:this.runtime,document:this.document,metadata:this.document.metadata,views:this.document.metadata.spaces,batchInterior:batchSceneDocument,isEditing:()=>this.editing,onPose:()=>this.c('doc-minimap')?.updatePose?.(),
    onReady:({viewport})=>{this.viewport=viewport;},onSoundChange:()=>this.sync(),onEnvironmentChange:()=>this.sync(),onVRChange:()=>this.sync(),onPhoneVRChange:()=>this.sync(),onModeChange:()=>this.sync(),onViewChange:()=>this.sync(),onError:({message})=>{this.viewportError=message;this.message(message);},
    onDocumentInteraction:state=>this.saveInteraction(state),onDocumentReset:state=>this.saveInteraction(state)});
  }};
  const commands=new Map([
   ['file.choose',()=>this.c('doc-file')?.fileInput?.click()],['file.load',(_,files)=>this.loadFile(files?.[0])],['file.save',()=>this.saveJson()],['file.html',()=>this.exportHtml()],['page.exit',()=>this.leave()],
   ['edit.toggle',()=>this.toggleEditing()],['edit.undo',()=>this.history(-1)],['edit.redo',()=>this.history(1)],['entity.choose',(_,id)=>this.select(id)],['entity.apply',()=>this.applyProperties()],['entity.delete',()=>this.removeSelected()],['entity.activate',()=>this.activateSelected()],
   ['asset.choose',(_,kind)=>{if(COMMON_SCENE_ASSETS.some(asset=>asset.kind===kind))this.assetKind=kind;}],['entity.add',()=>this.addAsset()],['entity.duplicate',()=>this.duplicateSelected()],
   ['panel.settings',()=>{this.settingsOpen=!this.settingsOpen;this.propertiesOpen=false;this.sync();}],['panel.properties',()=>{this.propertiesOpen=!this.propertiesOpen;this.settingsOpen=false;this.sync();}],
   ['view.choose',(_,value)=>this.chooseView(value)],['view.plan',()=>this.chooseView('plan')],['view.overview',()=>this.chooseView('overview')],['view.home',()=>this.chooseView(this.homeView())],['view.walk',()=>{this.editing=false;this.viewport?.setWalkMode(!this.viewport.state.walking);this.sync();}],
   ['view.roof',()=>{if(this.runtime){this.runtime.roof.visible=!this.runtime.roof.visible;this.viewport.requestRender?.(true);}}],
   ...['natural','mixed','interior'].map(mode=>['light.'+mode,()=>this.viewport?.setLighting(mode)]),
   ['weather.choose',(_,value)=>{this.viewport?.setWeather?.(value);this.sync();}],['time.choose',(_,value)=>{this.viewport?.setTimeOfDay?.(value);this.sync();}],['palette.choose',(_,value)=>{this.viewport?.setPalette?.(value);this.sync();}],
   ['sound.toggle',()=>this.toggleSound()],...Object.entries({low:.2,medium:.45,high:.75}).map(([key,value])=>['sound.'+key,()=>{this.viewport?.setSoundVolume(value);this.sync();}]),
   ['vr.toggle',()=>this.toggleVR()],['phone-vr.toggle',()=>this.togglePhoneVR()]
  ]);
  const pageRenderer=new DynamicPageRenderer({mode:'tool',definition,factory,commandRegistry:commands,state:{editLabel:this.editing?'結束編輯':'編輯元件',soundLabel:'開啟音效',vrLabel:'進入 VR',phoneVRLabel:'手機 VR'}});await pageRenderer.init();if(this.destroyed){pageRenderer.destroy();return;}
  this.pageRenderer=pageRenderer;pageRenderer.mount(this.container);this.renderer=pageRenderer.getRenderer();this.viewport=this.document?this.c('doc-scene'):null;
  if(this.viewport&&this.viewport.state.ready!==false){
   this.c('doc-minimap')?.setViewport?.(this.viewport);
   this.editBinding=installDocumentEditing(this.viewport,{isEditing:()=>this.editing&&!this.busy&&!this.viewport?.getPhoneVRStatus?.().active&&!this.viewport?.getPhoneVRStatus?.().pending,onSelect:id=>this.select(id),onCommit:command=>this.commitEdit(command),onPreview:()=>this.selectionHelper?.update(),onContext:()=>{this.propertiesOpen=true;this.settingsOpen=false;this.sync();}});
   const view=this.options.initialView?.()||this.sessionView||this.document.metadata.savedView;if(view)restoreDocumentView(this.viewport,view);else if(this.editing)this.viewport.setView(this.homeView(),true);
  }
  this.renderer.getHost('doc-file').hidden=true;this.sync();this.message(this.viewportError||this.viewport?.state.error||(this.document?'目前編輯、巡覽及匯出使用同一份場景。':'請載入場景 JSON。'));
 }
 c(id){return this.renderer?.getComponent(id);}
 remember(){if(this.document&&!this.options.standalone){let view=this.sessionView;try{if(this.viewport?.camera)view=captureDocumentView(this.viewport);}catch{}this.sessionView=view||null;setSceneDocumentSession({document:this.document,editing:this.editing,view:this.sessionView});}}
 message(value){this.c('doc-status')?.setText(String(value||''));}
 homeView(){const spaces=this.document?.metadata?.spaces||{};return Object.keys(spaces).find(key=>!['plan','overview'].includes(key)&&spaces[key].kind!=='map')||'overview';}
 chooseView(value){if(!this.viewport||this.busy)return;this.editBinding?.cancel();this.viewport.setWalkMode(false);this.viewport.setView(value,true);this.sync();}
 toggleEditing(){if(!this.viewport||this.busy)return;this.editing=!this.editing;if(this.editing)this.viewport.setWalkMode(false);this.remember();this.sync();}
 sync(){
  if(!this.renderer||this.destroyed)return;const ready=!!this.document&&!!this.viewport&&this.viewport.state.ready!==false,vr=this.viewport?.getVRStatus?.()||{},phone=this.viewport?.getPhoneVRStatus?.()||{},busy=this.busy||vr.presenting||vr.pending||phone.active||phone.pending;
  this.renderer.getHost('doc-root')?.classList.toggle('is-settings-open',this.settingsOpen);this.renderer.getHost('doc-root')?.classList.toggle('is-objects-open',this.propertiesOpen);
  this.renderer.setState('editLabel',this.editing?'結束編輯':'編輯元件');this.c('doc-edit')?.element?.setAttribute('aria-pressed',String(this.editing));
  for(const id of ['doc-save','doc-html','doc-edit','doc-properties','doc-plan','doc-overview','doc-home','doc-walk','doc-roof'])this.c(id)?.setDisabled(!ready||busy);
  this.c('doc-load')?.setDisabled(busy);this.c('doc-undo')?.setDisabled(!this.past.length||busy);this.c('doc-redo')?.setDisabled(!this.future.length||busy);
  this.c('doc-mode')?.setText(this.viewport?.state.walking?'自由走動':this.editing?'場景編輯':'場景巡覽');
  const sound=this.viewport?.getSoundState?.();this.c('doc-sound')?.setDisabled(!ready||sound?.supported===false||this.soundBusy);this.renderer.setState('soundLabel',sound?.enabled?'靜音音效':'開啟音效');this.c('doc-sound-status')?.setText(sound?.message||'音效預設靜音');
  this.c('doc-vr')?.setDisabled(!ready||!vr.supported||vr.pending||phone.active||phone.pending);this.renderer.setState('vrLabel',vr.presenting?'退出 VR':'進入 VR');this.c('doc-vr-status')?.setText(vr.message||'');
  this.c('doc-phone-vr')?.setDisabled(!ready||this.busy||phone.pending||vr.presenting||vr.pending);this.renderer.setState('phoneVRLabel',phone.active?'退出手機 VR':'手機 VR');this.c('doc-phone-vr-status')?.setText(phone.message||'Android 手機：雙眼畫面、感測器轉頭與凝視操作');
  const environment=this.viewport?.getState?.()||this.viewport?.state;this.c('doc-weather')?.setValue(environment?.weather||'clear');this.c('doc-time')?.setValue(environment?.timeOfDay||'noon');this.c('doc-palette')?.setValue(environment?.palette||'warm');
  this.c('doc-weather')?.setDisabled(!ready||busy||typeof this.viewport?.setWeather!=='function');this.c('doc-time')?.setDisabled(!ready||busy||typeof this.viewport?.setTimeOfDay!=='function');this.c('doc-palette')?.setDisabled(!ready||busy||!Object.keys(this.document?.palettes||{}).length);
  const entity=this.document?.entities.find(entity=>entity.id===this.selected),editable=!!entity?.editable;
  this.c('doc-apply')?.setDisabled(!editable||busy);this.c('doc-duplicate')?.setDisabled(!editable||busy);this.c('doc-add')?.setDisabled(!ready||busy);this.c('doc-asset')?.setDisabled(!ready||busy);this.c('doc-delete')?.setDisabled(!editable||busy);this.c('doc-object-toggle')?.setDisabled(!ready||busy||!this.selectedInteractions().length);
  for(const id of ['x','y','z','yaw','pitch','roll','width','height','depth'])this.c('doc-'+id)?.setDisabled(!editable||busy);
  const revision=this.document?.entities.map(e=>e.id+'|'+e.label).join('\n');if(this.entityListKey!==revision){this.entityListKey=revision;this.c('doc-entity')?.setItems((this.document?.entities||[]).map(e=>({value:e.id,label:(kinds[e.kind]||e.kind)+' · '+e.label})));}
  this.c('doc-entity')?.setValue(this.selected);this.c('doc-count')?.setText(this.document?this.document.entities.length+' 個元件':'JSON 場景');
 }
 selectedInteractions(){const group=entityGroup(this.runtime,this.selected);if(!group)return [];return this.runtime.interactions.filter(item=>{for(let node=item.pivot;node;node=node.parent)if(node===group)return true;return false;});}
 select(id){
  if(!this.document?.entities.some(entity=>entity.id===id))return;this.selected=id;const entity=this.runtime.entityMap.get(id),root=entityGroup(this.runtime,id),box=entityLocalBounds(root),size=box.getSize(new THREE.Vector3()).multiply(root.scale),angles=new THREE.Euler().setFromQuaternion(root.quaternion,'YXZ');
  const values={x:root.position.x,y:root.position.y,z:root.position.z,yaw:angles.y*180/Math.PI,pitch:angles.x*180/Math.PI,roll:angles.z*180/Math.PI,width:size.x,height:size.y,depth:size.z};
  for(const [key,value] of Object.entries(values))this.c('doc-'+key)?.setValue(Math.round(value*10000)/10000);
  this.c('doc-selection')?.setText(entity.label+(entity.editable?'':' · 此項為建築參考構件'));
  this.selectionHelper?.removeFromParent();this.selectionHelper?.geometry.dispose();this.selectionHelper?.material.dispose();this.selectionHelper=new THREE.BoxHelper(root,0xc29355);this.selectionHelper.userData.ignorePicking=true;this.viewport.scene.add(this.selectionHelper);this.viewport.requestRender?.();this.viewport.invalidate?.();this.propertiesOpen=true;this.settingsOpen=false;this.sync();
 }
 async applyProperties(){
  if(!this.selected||this.busy)return;const root=entityGroup(this.runtime,this.selected),size=entityLocalBounds(root).getSize(new THREE.Vector3());
  const read=key=>Number(this.c('doc-'+key).getValue());
  return this.commitEdit({id:this.selected,position:[read('x'),read('y'),read('z')],rotation:[read('pitch'),read('yaw'),read('roll')],scale:[read('width')/size.x,read('height')/size.y,read('depth')/size.z]});
 }
 async commitEdit(command){
  if(this.destroyed||!this.document||this.busy)return false;try{const next=editSceneEntity(this.document,command);if(!await this.replaceDocument(next,{history:true}))return false;this.message('已調整同一份場景；巡覽與匯出將保留此次變更。');return true;}catch(error){this.message(error.message);return false;}
 }
 async removeSelected(){if(!this.selected)return;const id=this.selected;if(await this.commitEdit({id,delete:true})){this.selected=null;this.selectionHelper?.removeFromParent();this.sync();}}
 async addAsset(){
  if(this.destroyed||this.busy||!this.viewport?.camera)return;try{const point=this.viewport.camera.position.clone(),forward=new THREE.Vector3();this.viewport.camera.getWorldDirection(forward);forward.y=0;if(forward.lengthSq()<.001)forward.set(0,0,-1);point.addScaledVector(forward.normalize(),2);const floor=this.viewport.floorAt?.(point.x,point.z,this.viewport.camera.position.y);point.y=Number.isFinite(floor)?floor:0;
   const next=appendCommonAsset(this.document,{kind:this.assetKind,position:point.toArray()}),id=next.entities.at(-1).id;if(await this.replaceDocument(next,{history:true})){this.editing=true;this.select(id);this.message('已新增元件，可左鍵拖移或調整位置與尺寸。');}
  }catch(error){this.message(error.message);}
 }
 async duplicateSelected(){if(this.destroyed||this.busy||!this.selected)return;try{const next=duplicateSceneEntity(this.document,this.selected),id=next.entities.at(-1).id;if(await this.replaceDocument(next,{history:true})){this.editing=true;this.select(id);this.message('已複製元件。');}}catch(error){this.message(error.message);}}
 async replaceDocument(next,{history=false,sequence=++this.loadSequence}={}){
  if(this.destroyed||sequence!==this.loadSequence)return false;validateRenderableDocument(next);this.busy=true;this.sync();let runtime;
  try{runtime=await instantiateSceneDocument(next);if(this.destroyed||sequence!==this.loadSequence)return false;
   const before=this.document,View=this.options.viewportClassForDocument?.(next)||this.options.viewportClass||SceneDocumentViewport;
   this.editBinding?.cancel();this.selectionHelper?.removeFromParent();
   if(this.viewport&&(!this.viewportClass||this.viewportClass===View)){this.viewport.replaceInterior(runtime,next);this.runtime=runtime;runtime=null;this.document=next;}
   else{
    this.editBinding?.destroy();this.pageRenderer?.destroy();this.renderer=null;this.viewport=null;this.document=next;this.runtime=runtime;runtime=null;
    try{await this.render();}catch(error){this.pageRenderer?.destroy();this.runtime?.dispose();this.document=before;this.runtime=before?await instantiateSceneDocument(before):null;await this.render();throw error;}
   }
   if(this.destroyed||sequence!==this.loadSequence)return false;
   if(history&&before){this.past.push(before);this.future=[];const limit=Math.max(1,Math.min(20,Math.floor(48*1024*1024/JSON.stringify(before).length)));while(this.past.length>limit)this.past.shift();}
   this.options.onChange?.(next);this.remember();this.c('doc-minimap')?.refresh?.();this.entityListKey=null;if(this.selected&&next.entities.some(e=>e.id===this.selected))this.select(this.selected);else this.selected=null;return true;
  }finally{runtime?.dispose();if(!this.destroyed&&sequence===this.loadSequence){this.busy=false;this.sync();}}
 }
 async history(direction){if(this.busy||this.destroyed)return;const source=direction<0?this.past:this.future,target=direction<0?this.future:this.past;if(!source.length)return;const next=source.at(-1),before=this.document;try{if(!await this.replaceDocument(next))return;source.pop();target.push(before);this.sync();this.message(direction<0?'已復原。':'已重做。');}catch(error){this.message(error.message);}}
 saveInteraction({states}={}){if(!this.document||!states)return;const opens=new Map(states.map(state=>[state.id,state.open]));this.document={...this.document,interactions:this.document.interactions.map(item=>opens.has(item.id)?{...item,open:opens.get(item.id),target:opens.get(item.id)?1:0,progress:opens.get(item.id)?1:0}:item),lighting:{...this.document.lighting,mode:this.viewport?.state.lighting||this.document.lighting.mode,roomStates:Object.fromEntries(Object.keys(this.document.lighting.roomStates).map(id=>[id,this.runtime.getRoomLight(id)]))}};this.options.onChange?.(this.document);}
 activateSelected(){const items=this.selectedInteractions();if(!items.length)return;this.viewport.activateObject(items[0].id,!items[0].open);this.sync();}
 async toggleSound(){if(this.soundBusy||!this.viewport)return;this.soundBusy=true;this.sync();try{const state=this.viewport.getSoundState();await this.viewport.setSoundEnabled(state.enabled&&!state.active&&!state.paused?true:!state.enabled);}finally{this.soundBusy=false;this.sync();}}
 async toggleVR(){if(!this.viewport)return;this.editing=false;this.editBinding?.cancel();const state=this.viewport.getVRStatus();await(state.presenting?this.viewport.exitVR():this.viewport.enterVR());this.sync();}
 async togglePhoneVR(){if(!this.viewport||this.busy)return;this.editing=false;this.editBinding?.cancel();this.propertiesOpen=false;const state=this.viewport.getPhoneVRStatus();await(state.active?this.viewport.exitPhoneVR():this.viewport.enterPhoneVR());this.sync();}
 download(blob,name){const url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download=name.replace(/[<>:"/\\|?*]/g,'-');document.body.appendChild(anchor);anchor.click();anchor.remove();const timer=setTimeout(()=>{URL.revokeObjectURL(url);this.downloads.delete(url);},30000);this.downloads.set(url,timer);}
 exportDocument(){let value=this.options.decorateDocument?.(this.document,this.viewport)||this.document;value={...value,metadata:{...value.metadata,savedView:captureDocumentView(this.viewport)}};validateRenderableDocument(value);this.document=value;this.options.onChange?.(value);return value;}
 saveJson(){if(!this.document)return;try{const value=this.exportDocument();this.download(new Blob([JSON.stringify(value)],{type:'application/json'}),value.name+'.json');this.message('已匯出完整場景 JSON，包含精細元件與互動。');}catch(error){this.message(error.message);}}
 async exportHtml(){if(this.busy||!this.document)return;this.busy=true;this.sync();try{const result=await exportSceneDocumentHtml(this.exportDocument(),captureDocumentView(this.viewport));if(!this.destroyed)this.download(result.blob,result.filename);this.message('已匯出同一場景的單一網頁。');}catch(error){this.message(error.message);}finally{if(!this.destroyed){this.busy=false;this.sync();}}}
 async loadFile(file){
  if(!file||this.destroyed)return;if(file.size>SCENE_DOCUMENT_BYTES){this.message('場景 JSON 上限為 10 MB。');return;}
  const sequence=++this.loadSequence;this.busy=true;this.sync();
  try{const raw=await file.text();if(this.destroyed||sequence!==this.loadSequence)return;const next=validateRenderableDocument(JSON.parse(raw));if(await this.replaceDocument(next,{history:true,sequence}))this.message('已載入完整場景。');}
  catch(error){if(!this.destroyed&&sequence===this.loadSequence)this.message('未替換目前場景：'+error.message);}
  finally{if(!this.destroyed&&sequence===this.loadSequence){this.busy=false;this.sync();}}
 }
 saveView(){if(!this.viewport?.camera)return;try{const view=captureDocumentView(this.viewport);this.options.onViewChange?.(view);this.sessionView=view;this.remember();}catch{/* VR restores its desktop camera on exit. */}}
 async leave(){this.viewport?.exitPhoneVR?.();if(this.viewport?.getVRStatus?.().presenting)await this.viewport.exitVR();this.saveView();if(this.options.onExit)this.options.onExit();else location.hash='/design';}
 destroy(){if(this.destroyed)return;this.saveView();this.destroyed=true;this.loadSequence++;this.editBinding?.destroy();this.selectionHelper?.removeFromParent();this.selectionHelper?.geometry.dispose();this.selectionHelper?.material.dispose();for(const [url,timer]of this.downloads){clearTimeout(timer);URL.revokeObjectURL(url);}this.downloads.clear();this.pageRenderer?.destroy();if(!this.viewport)this.runtime?.dispose();}
}
