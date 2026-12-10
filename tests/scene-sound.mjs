import assert from 'node:assert/strict';
import {SceneSound} from '../src/frontend/runtime/SceneSound.js';
let checks=0;
const check=(value,label)=>{assert.ok(value,label);checks++;};
const equal=(actual,expected,label)=>{assert.deepEqual(actual,expected,label);checks++;};
class Param{
 constructor(value=0){this.value=value;this.events=[];}
 write(kind,value,time,extra){this.value=value;this.events.push({kind,value,time,extra});return this;}
 setValueAtTime(value,time){return this.write('set',value,time);}
 linearRampToValueAtTime(value,time){return this.write('linear',value,time);}
 exponentialRampToValueAtTime(value,time){return this.write('exponential',value,time);}
 setTargetAtTime(value,time,constant){return this.write('target',value,time,constant);}
 cancelScheduledValues(time){this.events.push({kind:'cancel',time});}
}
class Node{
 constructor(ctx,kind){this.ctx=ctx;this.kind=kind;this.connections=[];this.disconnects=0;this.stops=[];this.starts=[];ctx.nodes.push(this);}
 connect(destination){this.connections.push(destination);return destination;}
 disconnect(){this.disconnects++;this.connections=[];}
 start(...values){this.starts.push(values);}
 stop(...values){this.stops.push(values);}
}
class Context{
 constructor(){this.nodes=[];this.sampleRate=8000;this.currentTime=2;this.state='suspended';this.resumeCalls=0;this.suspendCalls=0;this.closeCalls=0;this.bufferCalls=0;this.events=new Map();this.listener={};for(const prefix of ['position','forward','up'])for(const axis of ['X','Y','Z'])this.listener[prefix+axis]=new Param();this.destination=new Node(this,'destination');}
 createGain(){const n=new Node(this,'gain');n.gain=new Param(1);return n;}
 createDynamicsCompressor(){const n=new Node(this,'compressor');for(const key of ['threshold','knee','ratio','attack','release'])n[key]=new Param();return n;}
 createBuffer(channels,length,rate){this.bufferCalls++;return {length,sampleRate:rate,numberOfChannels:channels,data:new Float32Array(length),getChannelData(){return this.data;}};}
 createBufferSource(){return new Node(this,'buffer');}
 createBiquadFilter(){const n=new Node(this,'filter');n.frequency=new Param();n.Q=new Param();return n;}
 createPanner(){const n=new Node(this,'panner');for(const axis of ['X','Y','Z'])n['position'+axis]=new Param();return n;}
 createOscillator(){const n=new Node(this,'oscillator');n.frequency=new Param();return n;}
 addEventListener(name,fn){this.events.set(name,fn);}
 removeEventListener(name,fn){if(this.events.get(name)===fn)this.events.delete(name);}
 resume(){this.resumeCalls++;if(this.pendingResume)return new Promise(resolve=>this.finishResume=()=>{this.state='running';resolve();});this.state='running';return Promise.resolve();}
 suspend(){this.suspendCalls++;this.state='suspended';return Promise.resolve();}
 close(){this.closeCalls++;this.state='closed';return Promise.resolve();}
}

let creations=0,changes=0;const ctx=new Context(),engine=new SceneSound({contextFactory:()=>{creations++;return ctx;},onChange:()=>changes++});
equal(engine.getState(),{enabled:false,volume:.45,supported:true,active:false,paused:false,message:'音效已靜音'},'safe default: no enabled audio');
equal(creations,0,'constructor does not create AudioContext');
check(!engine.effect('step',[0,0,0]),'muted events are discarded');
check(!engine.water('tap',true,[1,1,1]),'muted loop does not start');
equal(creations,0,'events do not unlock audio');
check(engine.setVolume(.7),'volume can be chosen before enabling');equal(creations,0,'volume setting does not unlock audio');
check(await engine.setEnabled(true),'explicit enabling resumes browser context');
equal(creations,1,'one context only');check(engine.getState().active,'running status reported');equal(ctx.bufferCalls,1,'one cached noise buffer');
check(engine.noise.data.some(n=>n!==0)&&engine.noise.data.every(n=>Number.isFinite(n)&&Math.abs(n)<=1),'bounded finite non-silent procedural signal');
equal(engine.master.connections,[engine.compressor],'master passes through limiter');equal(engine.compressor.connections,[ctx.destination],'limiter connects to destination');
check(engine.compressor.ratio.value>=8,'limiter has bounded voice output control');
engine.setListener([4,1.6,-3],[1,0,0],[0,1,0]);
equal([ctx.listener.positionX.value,ctx.listener.positionY.value,ctx.listener.positionZ.value],[4,1.6,-3],'listener world position');
equal([ctx.listener.forwardX.value,ctx.listener.forwardY.value,ctx.listener.forwardZ.value],[1,0,0],'listener orientation follows camera');
check(!engine.setListener([NaN,0,0]),'invalid listener does not poison graph');
for(const kind of ['step','door','slide','cabinet','switch']){
 check(engine.effect(kind,[2,.8,-4],{open:false}),kind+' produces sound');
 const voice=[...engine.voices].at(-1);
 equal([voice.panner.positionX.value,voice.panner.positionY.value,voice.panner.positionZ.value],[2,.8,-4],kind+' source world position');
 equal(voice.panner.panningModel,'HRTF',kind+' spatial panning');equal(voice.panner.distanceModel,'inverse',kind+' distance falloff');
 check(voice.panner.maxDistance<=35&&voice.panner.rolloffFactor>0,kind+' bounded distance model');
 check(voice.gain.gain.events.some(e=>e.kind==='linear'&&e.value>0)&&voice.gain.gain.events.some(e=>e.kind==='exponential'&&e.value===.0001),kind+' click-free transient envelope');
 check(voice.source.starts.length===1&&voice.source.stops.length===1,kind+' one bounded source lifetime');
 const callback=voice.source.onended;callback();callback();
 check(!engine.voices.has(voice),kind+' natural completion releases voice');
 check(voice.nodes.every(n=>n.disconnects===1),kind+' each node disconnects once');
}
check(!engine.effect('unknown',[0,0,0]),'unrecognized effects rejected');check(!engine.effect('step',[Infinity,0,0]),'non-finite effects rejected');
for(let n=0;n<40;n++)engine.effect('step',[0,0,0]);
equal(engine.voices.size,16,'transient voice cap');
equal(ctx.nodes.filter(n=>n.kind==='buffer'&&n.disconnects===0).length,16,'stolen voices release buffer sources');
for(let n=0;n<8;n++)check(engine.water('tap-'+n,true,[n,1,2]),'tap '+n+' loop starts');
check(!engine.water('tap-overflow',true,[0,1,2]),'water source cap');
const tap=engine.waters.get('tap-0'),nodes=ctx.nodes.length;
check(tap.source.loop&&tap.source.buffer===engine.noise,'water loops cached procedural buffer');
check(engine.water('tap-0',true,[10,2,4]),'open tap position can update');equal(ctx.nodes.length,nodes,'position update does not recreate graph');
equal([tap.panner.positionX.value,tap.panner.positionY.value,tap.panner.positionZ.value],[10,2,4],'water follows object world position');
engine.water('tap-0',false);check(!engine.waters.has('tap-0'),'tap off releases loop');
check(tap.nodes.every(n=>n.disconnects===1),'tap off disconnects nodes');
engine.setVolume(2);equal(engine.volume,1,'volume clamps high');engine.setVolume(-2);equal(engine.volume,0,'volume clamps low');check(!engine.setVolume(NaN),'invalid volume rejected');
await engine.suspend(true);check(engine.getState().enabled&&!engine.getState().active,'hidden pause preserves preference');equal(engine.voices.size+engine.waters.size,0,'pause stops all voices');
check(!engine.effect('step',[0,0,0]),'paused event not queued');await engine.suspend(false);check(engine.getState().active,'visible resume');equal(engine.voices.size+engine.waters.size,0,'resume never replays previous effects or taps');
await engine.setEnabled(false);check(!engine.getState().active&&!engine.getState().enabled,'mute reports inactive');equal(engine.master.gain.value,0,'mute gain immediately zero');
await engine.setEnabled(true);equal(creations,1,'reenable reuses context');equal(ctx.bufferCalls,1,'reenable reuses noise');
engine.water('destroy-tap',true,[0,0,0]);engine.effect('door',[0,0,0]);
engine.destroy();engine.destroy();equal(ctx.closeCalls,1,'destroy closes once');equal(ctx.events.size,0,'destroy removes context listeners');
equal(engine.voices.size+engine.waters.size,0,'destroy releases all sources');
check(ctx.nodes.filter(n=>n.kind!=='destination').every(n=>n.disconnects>=1),'all owned nodes disconnected');
check(!await engine.setEnabled(true),'destroy cannot reopen');check(!engine.setVolume(.4),'destroy cannot mutate volume');

const slowCtx=new Context();slowCtx.pendingResume=true;const slow=new SceneSound({contextFactory:()=>slowCtx});
const pending=slow.setEnabled(true);check(slowCtx.resumeCalls===1,'resume invoked within explicit enabling call');await slow.setEnabled(false);
check(slowCtx.suspendCalls>=1,'disable enqueues suspend even during pending resume');slowCtx.finishResume();await pending;
check(!slow.getState().enabled&&!slow.getState().active,'stale resume cannot reactivate effects');equal(slowCtx.state,'suspended','stale running context reconciled to latest mute intent');slow.destroy();
const goneCtx=new Context();goneCtx.pendingResume=true;const gone=new SceneSound({contextFactory:()=>goneCtx});
const gonePending=gone.setEnabled(true);gone.destroy();goneCtx.finishResume();await gonePending;
check(!gone.getState().active,'destroy during resume does not reactivate');equal(goneCtx.closeCalls,1,'pending context closed once');

const savedAudio=globalThis.AudioContext,savedWebkit=globalThis.webkitAudioContext;delete globalThis.AudioContext;delete globalThis.webkitAudioContext;
const unsupported=new SceneSound();check(!await unsupported.setEnabled(true),'unsupported browser gracefully rejects enabling');check(!unsupported.getState().supported,'unsupported state visible');unsupported.destroy();
if(savedAudio!==undefined)globalThis.AudioContext=savedAudio;if(savedWebkit!==undefined)globalThis.webkitAudioContext=savedWebkit;
let attempts=0;const bad=new Context();bad.createBuffer=()=>{throw new Error('allocation failed');};const good=new Context(),retry=new SceneSound({contextFactory:()=>++attempts===1?bad:good});
check(!await retry.setEnabled(true),'allocation failure does not throw into scene');equal(bad.closeCalls,1,'failed setup closes partial context');check(await retry.setEnabled(true),'setup can retry with a clean context');retry.destroy();
check(changes>10,'UI receives lifecycle and volume state');
const report={passed:true,checks,cachedProceduralNoise:true,networkAssets:false,maxTransientVoices:16,maxWaterSources:8,scenarios:['default mute','lazy explicit unlock','all five envelopes','spatial position + orientation','water reuse','voice stealing','volume clamp','pause/resume without replay','mute/resume race','destroy during resume','unsupported browser','failed setup retry','owned node cleanup']};
console.log(JSON.stringify(report));
