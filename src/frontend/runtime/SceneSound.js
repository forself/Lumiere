// 本機合成的互動音效；不下載音檔，也不依賴原網站或外部音訊服務。
const EFFECTS=Object.freeze({
  step:{duration:.16,gain:.12,low:850,high:65,tone:105},
  door:{duration:.20,gain:.055,low:1500,high:90,tone:145},
  slide:{duration:.34,gain:.065,low:2200,high:350},
  cabinet:{duration:.14,gain:.05,low:1250,high:120,tone:185},
  switch:{duration:.045,gain:.045,low:4500,high:1600},
});
const point=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);
const noOp=()=>{};

export class SceneSound {
  constructor({onChange,contextFactory}={}){
    const Context=globalThis.AudioContext||globalThis.webkitAudioContext;
    this.factory=contextFactory||(Context?()=>new Context():null);
    this.onChange=onChange;this.enabled=false;this.volume=.45;this.paused=false;this.destroyed=false;
    this.ctx=null;this.master=null;this.compressor=null;this.noise=null;
    this.voices=new Set();this.waters=new Map();this.operation=0;this.lastError='';
    this.listenerPosition=[0,0,0];this.listenerForward=[0,0,-1];this.listenerUp=[0,1,0];
  }
  getState(){
    const active=Boolean(!this.destroyed&&this.enabled&&!this.paused&&this.ctx?.state==='running');
    return {enabled:this.enabled,volume:this.volume,supported:Boolean(this.factory),active,paused:this.paused,
      message:this.lastError||(!this.factory?'瀏覽器不支援音效':!this.enabled?'音效已靜音':this.paused?'音效已暫停':active?'音效已啟用':'請點擊啟用音效以開始播放')};
  }
  notify(){try{this.onChange?.(this.getState());}catch{/* UI callback must not interrupt audio cleanup. */}}
  ensureContext(){
    if(this.ctx)return this.ctx;
    const ctx=this.factory();this.ctx=ctx;
    try{
    this.master=ctx.createGain();this.master.gain.value=0;
    this.compressor=ctx.createDynamicsCompressor();
    for(const [key,value] of Object.entries({threshold:-12,knee:24,ratio:8,attack:.003,release:.12}))this.compressor[key].value=value;
    this.master.connect(this.compressor);this.compressor.connect(ctx.destination);
    const frames=Math.max(1,Math.floor(ctx.sampleRate*1.25));
    this.noise=ctx.createBuffer(1,frames,ctx.sampleRate);
    const samples=this.noise.getChannelData(0);let seed=0x9e3779b9;
    for(let i=0;i<samples.length;i++){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;samples[i]=(seed>>>0)/2147483648-1;}
    this.stateChange=()=>{if(!this.destroyed){if(ctx.state!=='running')this.stopAll();this.notify();}};
    ctx.addEventListener?.('statechange',this.stateChange);
    this.setListener(this.listenerPosition,this.listenerForward,this.listenerUp);
    return ctx;
    }catch(error){
      try{this.master?.disconnect();this.compressor?.disconnect();ctx?.close()?.catch(noOp);}catch{}
      this.ctx=null;this.master=null;this.compressor=null;this.noise=null;throw error;
    }
  }
  async reconcileStaleContext(ctx){
    if(this.destroyed||this.ctx!==ctx)return;
    try{
      if(this.enabled&&!this.paused&&ctx.state==='suspended')await ctx.resume();
      else if((!this.enabled||this.paused)&&ctx.state==='running')await ctx.suspend();
    }catch{}
  }
  applyVolume(immediate=false){
    if(!this.master||!this.ctx)return;
    const gain=this.master.gain,value=this.enabled&&!this.paused&&!this.destroyed?this.volume:0,now=this.ctx.currentTime;
    gain.cancelScheduledValues(now);
    if(immediate||!gain.setTargetAtTime)gain.setValueAtTime(value,now);else gain.setTargetAtTime(value,now,.015);
  }
  async setEnabled(value){
    if(this.destroyed)return false;
    const token=++this.operation;this.enabled=Boolean(value);this.lastError='';
    if(!this.enabled){this.applyVolume(true);this.stopAll();}
    if(this.enabled&&!this.factory){this.enabled=false;this.notify();return false;}
    try{
      const ctx=this.enabled?this.ensureContext():this.ctx;
      this.applyVolume(true);this.notify();
      // Always enqueue suspend, even if a previous resume is still pending.
      if(ctx){if(this.enabled&&!this.paused)await ctx.resume();else await ctx.suspend();}
      if(this.destroyed||token!==this.operation){await this.reconcileStaleContext(ctx);return false;}
      this.applyVolume();this.notify();return this.enabled?this.getState().active:true;
    }catch(error){
      if(this.destroyed||token!==this.operation)return false;
      this.enabled=false;this.lastError='音效無法啟動，請再點擊啟用';this.applyVolume(true);this.stopAll();this.notify();return false;
    }
  }
  setVolume(value){
    if(this.destroyed||!Number.isFinite(value))return false;
    this.volume=Math.max(0,Math.min(1,value));this.applyVolume();this.notify();return true;
  }
  async suspend(value){
    if(this.destroyed)return false;
    const paused=Boolean(value);if(paused===this.paused)return true;
    const token=++this.operation;this.paused=paused;
    if(paused)this.stopAll();this.applyVolume(true);this.notify();
    try{
      if(this.ctx){if(this.enabled&&!paused)await this.ctx.resume();else await this.ctx.suspend();}
      if(this.destroyed||token!==this.operation){await this.reconcileStaleContext(this.ctx);return false;}
      this.applyVolume();this.notify();return true;
    }catch{if(!this.destroyed&&token===this.operation){this.lastError='音效已暫停，請再點擊啟用';this.notify();}return false;}
  }
  xyz(object,prefix,values){
    for(let i=0;i<3;i++){const param=object[prefix+'XYZ'[i]];if(param)param.setValueAtTime(values[i],this.ctx.currentTime);}
  }
  setListener(position,forward=[0,0,-1],up=[0,1,0]){
    if(this.destroyed||![position,forward,up].every(point))return false;
    this.listenerPosition=[...position];this.listenerForward=[...forward];this.listenerUp=[...up];
    if(this.ctx){
      const listener=this.ctx.listener;
      if(listener.positionX)this.xyz(listener,'position',position);else listener.setPosition?.(...position);
      if(listener.forwardX){this.xyz(listener,'forward',forward);this.xyz(listener,'up',up);}else listener.setOrientation?.(...forward,...up);
    }
    return true;
  }
  panner(position){
    const p=this.ctx.createPanner();p.panningModel='HRTF';p.distanceModel='inverse';p.refDistance=1.2;p.maxDistance=35;p.rolloffFactor=1.2;
    if(p.positionX)this.xyz(p,'position',position);else p.setPosition?.(...position);
    p.connect(this.master);return p;
  }
  voice(position,spec,{loop=false}={}){
    const ctx=this.ctx,source=ctx.createBufferSource(),high=ctx.createBiquadFilter(),low=ctx.createBiquadFilter(),gain=ctx.createGain(),panner=this.panner(position);
    source.buffer=this.noise;source.loop=loop;
    high.type='highpass';high.frequency.value=spec.high;high.Q.value=.6;
    low.type='lowpass';low.frequency.value=spec.low;low.Q.value=.7;
    source.connect(high);high.connect(low);low.connect(gain);gain.connect(panner);
    const sources=[source],nodes=[source,high,low,gain,panner];let ended=false;
    const voice={panner,gain,source,nodes,sources,stop:()=>{
      if(ended)return;ended=true;
      source.onended=null;
      for(const s of sources)try{s.stop();}catch{}
      for(const node of nodes)try{node.disconnect();}catch{}
      this.voices.delete(voice);for(const [id,current] of this.waters)if(current===voice)this.waters.delete(id);
    }};
    source.onended=voice.stop;
    const now=ctx.currentTime;
    if(loop){gain.gain.value=spec.gain;source.start(now);}
    else{
      gain.gain.setValueAtTime(.0001,now);gain.gain.linearRampToValueAtTime(spec.gain,now+.008);gain.gain.exponentialRampToValueAtTime(.0001,now+spec.duration);
      if(spec.tone){
        const tone=ctx.createOscillator(),toneGain=ctx.createGain();tone.type='sine';tone.frequency.setValueAtTime(spec.tone,now);tone.frequency.exponentialRampToValueAtTime(spec.tone*.5,now+spec.duration);
        toneGain.gain.setValueAtTime(.024,now);toneGain.gain.exponentialRampToValueAtTime(.0001,now+spec.duration);
        tone.connect(toneGain);toneGain.connect(panner);sources.push(tone);nodes.push(tone,toneGain);tone.start(now);tone.stop(now+spec.duration);
      }
      source.start(now,0,spec.duration);source.stop(now+spec.duration);
    }
    return voice;
  }
  effect(kind,position,{open}={}){
    if(!this.getState().active||!point(position)||!Object.hasOwn(EFFECTS,kind))return false;
    while(this.voices.size>=16)this.voices.values().next().value.stop();
    const spec={...EFFECTS[kind]};if(open===false&&kind!=='step')spec.gain*=1.12;
    try{const voice=this.voice(position,spec);this.voices.add(voice);return true;}catch{this.lastError='無法播放此音效';this.notify();return false;}
  }
  water(id,enabled,position){
    if(this.destroyed||typeof id!=='string'||id.length>100)return false;
    const previous=this.waters.get(id);
    if(!enabled){previous?.stop();return true;}
    if(!this.getState().active||!point(position))return false;
    if(previous){if(previous.panner.positionX)this.xyz(previous.panner,'position',position);else previous.panner.setPosition?.(...position);return true;}
    if(this.waters.size>=8)return false;
    try{this.waters.set(id,this.voice(position,{high:380,low:3500,gain:.035},{loop:true}));return true;}catch{this.lastError='無法播放出水音效';this.notify();return false;}
  }
  stopAll(){for(const voice of [...this.voices,...this.waters.values()])voice.stop();this.voices.clear();this.waters.clear();}
  destroy(){
    if(this.destroyed)return;this.destroyed=true;this.operation++;this.enabled=false;this.applyVolume(true);this.stopAll();
    this.ctx?.removeEventListener?.('statechange',this.stateChange);
    try{this.master?.disconnect();this.compressor?.disconnect();}catch{}
    try{this.ctx?.close()?.catch(noOp);}catch{}
    this.noise=null;this.onChange=null;
  }
}

export default SceneSound;
