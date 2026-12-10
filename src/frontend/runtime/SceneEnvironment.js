import * as THREE from '../../../node_modules/three/build/three.module.js';

const WEATHER = Object.freeze({
  clear: { daylight: 1, direct: 1, cloud: .12, stars: 1, haze: 0 },
  cloudy: { daylight: .74, direct: .46, cloud: .62, stars: .44, haze: .18 },
  overcast: { daylight: .43, direct: .065, cloud: .94, stars: .035, haze: .52 },
  rain: { daylight: .27, direct: .025, cloud: 1, stars: .008, haze: .72 },
});
const TIME = Object.freeze({
  dawn: { top: '#405a80', horizon: '#f2b58d', ground: '#8c8b84', light: '#ffe0b6', sky: '#c8d7e7', floor: '#95846b', daylight: .47, direct: .55, exposure: 1.06, sun: true, azimuth: -56, altitude: 8, stars: .06 },
  noon: { top: '#3979b4', horizon: '#d6e7ee', ground: '#b4b8ad', light: '#fff3df', sky: '#e1edf3', floor: '#bca789', daylight: 1, direct: 1, exposure: 1, sun: true, azimuth: -18, altitude: 42, stars: 0 },
  dusk: { top: '#353a66', horizon: '#e5a07e', ground: '#777683', light: '#ffd2a0', sky: '#c5c4dd', floor: '#8c7569', daylight: .26, direct: .34, exposure: 1.1, sun: true, azimuth: 50, altitude: 6, stars: .12 },
  fullmoon: { top: '#071426', horizon: '#293a58', ground: '#151e2d', light: '#c3d7ff', sky: '#8da9d1', floor: '#344052', daylight: .075, direct: .075, exposure: 1.16, moon: true, azimuth: -10, altitude: 14, stars: .42 },
  newmoon: { top: '#02060e', horizon: '#101b2d', ground: '#090f1a', light: '#8ea5c3', sky: '#506281', floor: '#202a38', daylight: .009, direct: 0, exposure: 1.13, azimuth: -10, altitude: 14, stars: .8 },
  stars: { top: '#020713', horizon: '#15233b', ground: '#0c1320', light: '#91abce', sky: '#7189ac', floor: '#263348', daylight: .023, direct: 0, exposure: 1.18, azimuth: -10, altitude: 14, stars: 1 },
});

// 這是可切換的視覺採光情境，並非指定地點、日期的天文日照計算。
export class EnvironmentController {
  constructor({ scene, renderer, weather = 'clear', timeOfDay = 'noon', center = [0,0,0], rainBounds = {minX:-5,maxX:5,minZ:-5,maxZ:5}, rainZones = null, rainExclusions = null }) {
    this.scene = scene;
    this.renderer = renderer;
    this.center=new THREE.Vector3(...center);this.rainBounds={...rainBounds};this.rainZones=rainZones?.map(zone=>[...zone])||null;this.rainExclusions=rainExclusions?.map(rect=>({...rect}))||null;
    this.rainBottom=Number.isFinite(rainBounds.minY)?rainBounds.minY:0;this.rainHeight=Math.max(11,(rainBounds.maxY||0)-this.rainBottom+5);
    this.state = { weather: Object.hasOwn(WEATHER,weather) ? weather : 'clear', timeOfDay: Object.hasOwn(TIME,timeOfDay) ? timeOfDay : 'noon' };
    this.group = new THREE.Group();
    this.group.name = '程序天空與室外天氣';
    this.group.userData.environment = true;
    scene.add(this.group);
    this.canvas = document.createElement('canvas');
    this.canvas.width = 2048; this.canvas.height = 1024;
    this.context = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.wrapS = THREE.RepeatWrapping;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.skyGeometry = new THREE.SphereGeometry(49, 40, 22);
    this.skyMaterial = new THREE.MeshBasicMaterial({ map: this.texture, side: THREE.BackSide, depthWrite: false, toneMapped: false });
    this.sky = new THREE.Mesh(this.skyGeometry, this.skyMaterial);
    this.sky.name = '天空球・日月星雲';
    this.sky.position.copy(this.center);
    this.resizeSky();
    this.sky.renderOrder = -100;
    this.sky.frustumCulled = false;
    this.group.add(this.sky);
    this.elapsed = 0;
    this.createRain();
    this.refresh();
  }

  randomGenerator(seed = 76019) {
    return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  }

  direction(time) {
    const azimuth = time.azimuth * Math.PI / 180, altitude = time.altitude * Math.PI / 180;
    return [Math.sin(azimuth) * Math.cos(altitude), Math.sin(altitude), Math.cos(azimuth) * Math.cos(altitude)];
  }

  skyPoint(direction) {
    // SphereGeometry 的 u=0 指向 -x，u=.25 指向場景 +z。
    const angle = Math.atan2(direction[2], -direction[0]);
    return [((angle / (Math.PI * 2) + 1) % 1) * this.canvas.width, Math.acos(direction[1]) / Math.PI * this.canvas.height];
  }

  refresh() {
    if (this.disposed) return;
    const time = TIME[this.state.timeOfDay], weather = WEATHER[this.state.weather];
    const night = !time.sun;
    const mix = (a, b, factor) => new THREE.Color(a).lerp(new THREE.Color(b), factor).getStyle();
    this.lighting = {
      daylightMultiplier: time.daylight * weather.daylight,
      directMultiplier: time.direct * weather.direct,
      skyColor: mix(time.sky, night ? '#52617a' : '#c6cbd0', weather.haze),
      groundColor: time.floor,
      directColor: time.light,
      exposure: time.exposure,
      direction: this.direction(time),
    };
    const c = this.context, w = this.canvas.width, h = this.canvas.height;
    const top = mix(time.top, night ? '#101722' : '#778692', weather.haze);
    const horizon = mix(time.horizon, night ? '#273141' : '#b0b9be', weather.haze);
    const gradient = c.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, top); gradient.addColorStop(.34, top);
    gradient.addColorStop(.5, horizon); gradient.addColorStop(.55, time.ground);
    gradient.addColorStop(1, time.ground);
    c.globalAlpha = 1; c.fillStyle = gradient; c.fillRect(0, 0, w, h);

    const random = this.randomGenerator();
    const starOpacity = time.stars * weather.stars;
    if (starOpacity > .002) {
      if (this.state.timeOfDay === 'stars') {
        // 淡銀河帶只作情境背景，不是特定星座或實際天球位置。
        for (let i = 0; i < 420; i++) {
          const x = random() * w, center = 185 + Math.sin(x / w * Math.PI * 2) * 75;
          c.fillStyle = `rgba(148,170,209,${starOpacity * .013})`;
          c.beginPath(); c.ellipse(x, center + (random() - .5) * 72, 6 + random() * 25, 2 + random() * 8, -.35, 0, Math.PI * 2); c.fill();
        }
      }
      for (let i = 0; i < 1050; i++) {
        const x = random() * w, y = 18 + random() * h * .472;
        const bright = i % 41 === 0;
        const radius = bright ? 1.8 + random() * .7 : .4 + random() * .75;
        c.fillStyle = `rgba(${i % 7 === 0 ? '206,220,255' : '250,245,226'},${starOpacity * (bright ? .96 : .3 + random() * .5)})`;
        c.beginPath(); c.arc(x, y, radius, 0, Math.PI * 2); c.fill();
        if (bright) {
          c.strokeStyle = `rgba(216,231,255,${starOpacity * .23})`; c.lineWidth = .6;
          c.beginPath(); c.moveTo(x - 3.8, y); c.lineTo(x + 3.8, y); c.moveTo(x, y - 3.8); c.lineTo(x, y + 3.8); c.stroke();
        }
      }
    }

    const [bodyX, bodyY] = this.skyPoint(this.lighting.direction);
    if (time.sun) {
      const glow = c.createRadialGradient(bodyX, bodyY, 2, bodyX, bodyY, 88);
      glow.addColorStop(0, 'rgba(255,244,214,.92)'); glow.addColorStop(.13, 'rgba(255,226,179,.5)'); glow.addColorStop(1, 'rgba(255,220,165,0)');
      c.globalAlpha = Math.max(.05, weather.direct); c.fillStyle = glow; c.fillRect(bodyX - 88, bodyY - 88, 176, 176);
      c.fillStyle = '#fff8e5'; c.beginPath(); c.arc(bodyX, bodyY, 5.3, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1;
    } else if (time.moon) {
      const glow = c.createRadialGradient(bodyX, bodyY, 2, bodyX, bodyY, 35);
      glow.addColorStop(0, 'rgba(205,226,255,.4)'); glow.addColorStop(1, 'rgba(154,187,241,0)');
      c.globalAlpha = Math.max(.06, 1 - weather.haze);
      c.fillStyle = glow; c.fillRect(bodyX - 35, bodyY - 35, 70, 70);
      c.fillStyle = '#e3e9ee'; c.beginPath(); c.arc(bodyX, bodyY, 6.5, 0, Math.PI * 2); c.fill();
      c.save(); c.beginPath(); c.arc(bodyX, bodyY, 6.3, 0, Math.PI * 2); c.clip();
      for (let i = 0; i < 17; i++) {
        c.fillStyle = `rgba(98,113,130,${.1 + random() * .17})`;
        c.beginPath(); c.arc(bodyX + (random() - .5) * 12, bodyY + (random() - .5) * 12, .5 + random() * 1.7, 0, Math.PI * 2); c.fill();
      }
      c.restore(); c.globalAlpha = 1;
    }

    const clouds = this.state.weather === 'clear' ? 7 : this.state.weather === 'cloudy' ? 25 : 43;
    const cloudColor = night ? '59,69,88' : this.state.weather === 'rain' ? '103,114,126' : '239,242,242';
    for (let i = 0; i < clouds; i++) {
      const x = random() * w, y = 105 + random() * 390, rx = 25 + random() * 145, ry = 4 + random() * 24;
      for (const shift of [-w, 0, w]) {
        c.save(); c.translate(x + shift, y); c.scale(rx, ry);
        const puff = c.createRadialGradient(0, 0, .08, 0, 0, 1);
        puff.addColorStop(0, `rgba(${cloudColor},${weather.cloud * (night ? .42 : .58)})`);
        puff.addColorStop(.55, `rgba(${cloudColor},${weather.cloud * .24})`); puff.addColorStop(1, `rgba(${cloudColor},0)`);
        c.fillStyle = puff; c.beginPath(); c.arc(0, 0, 1, 0, Math.PI * 2); c.fill(); c.restore();
      }
    }
    this.texture.needsUpdate = true;
    this.scene.background = new THREE.Color(horizon);
    this.rain.visible = this.state.weather === 'rain';
    this.rainMaterial.opacity = night ? .18 : .46;
    this.rainMaterial.color.set(night ? '#a6b8d3' : '#dce5ec');
  }

  createRain() {
    const random = this.randomGenerator(38107);
    this.dropCount = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 330 : 560;
    this.dropData = [];
    const positions = new Float32Array(this.dropCount * 6);
    const zones = this.getRainZones();
    for (let i = 0; i < this.dropCount; i++) {
      const a = zones[i % zones.length],point=this.rainPoint(a,random);
      this.dropData.push({ ...point, y: this.rainBottom+random() * this.rainHeight, speed: 4.8 + random() * 4.1, length: .18 + random() * .28 });
    }
    this.rainGeometry = new THREE.BufferGeometry();
    this.rainGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.rainMaterial = new THREE.LineBasicMaterial({ color: '#dce5ec', transparent: true, opacity: .46, depthWrite: false, toneMapped: false });
    this.rain = new THREE.LineSegments(this.rainGeometry, this.rainMaterial);
    this.rain.name = '室外雨線・不穿過室內'; this.rain.frustumCulled = false;
    this.group.add(this.rain);
    this.writeRainPositions(0);
  }

  writeRainPositions(dt) {
    const positions = this.rainGeometry.attributes.position.array;
    for (let i = 0; i < this.dropData.length; i++) {
      const drop = this.dropData[i]; drop.y -= dt * drop.speed;
      if (drop.y < this.rainBottom-.2) drop.y += this.rainHeight+.2;
      const offset = i * 6;
      positions[offset] = drop.x; positions[offset + 1] = drop.y; positions[offset + 2] = drop.z;
      positions[offset + 3] = drop.x + .025; positions[offset + 4] = drop.y + drop.length; positions[offset + 5] = drop.z - .015;
    }
    this.rainGeometry.attributes.position.needsUpdate = true;
  }

  setWeather(value) {
    if (!Object.hasOwn(WEATHER, value) || this.disposed) return false;
    if (this.state.weather !== value) { this.state.weather = value; this.refresh(); }
    return true;
  }

  setTimeOfDay(value) {
    if (!Object.hasOwn(TIME, value) || this.disposed) return false;
    if (this.state.timeOfDay !== value) { this.state.timeOfDay = value; this.refresh(); }
    return true;
  }

  getState() { return { ...this.state }; }
  getLighting() { return { ...this.lighting, direction: [...this.lighting.direction] }; }
  get active(){return !this.disposed&&this.rain.visible;}

  resizeSky(){
    const b=this.rainBounds,span=Math.hypot(b.maxX-b.minX,b.maxZ-b.minZ,(b.maxY||0)-(b.minY||0));
    this.sky.scale.setScalar(Math.max(1,span*1.4/49));
  }
  getRainZones(){
    if(this.rainZones)return this.rainZones;
    const b=this.rainBounds,pad=Math.max(4,Math.max(b.maxX-b.minX,b.maxZ-b.minZ)*.18),gap=.8;
    if(this.rainExclusions!==null)return [[b.minX-pad,b.maxX+pad,b.minZ-pad,b.maxZ+pad]];
    return [[b.minX-pad,b.maxX+pad,b.maxZ+gap,b.maxZ+pad],[b.minX-pad,b.maxX+pad,b.minZ-pad,b.minZ-gap],[b.maxX+gap,b.maxX+pad,b.minZ-gap,b.maxZ+gap],[b.minX-pad,b.minX-gap,b.minZ-gap,b.maxZ+gap]];
  }
  rainPoint(zone,random){
    for(let attempt=0;attempt<100;attempt++){
      const x=zone[0]+random()*(zone[1]-zone[0]),z=zone[2]+random()*(zone[3]-zone[2]);
      if(!this.rainExclusions?.some(r=>x>=r.minX-.2&&x<=r.maxX+.2&&z>=r.minZ-.2&&z<=r.maxZ+.2))return {x,z};
    }
    // A fully roofed sampling zone falls back outside the coverage boundary.
    return {x:Math.max(this.rainBounds.maxX,...(this.rainExclusions||[]).map(r=>r.maxX))+1,z:Math.max(this.rainBounds.maxZ,...(this.rainExclusions||[]).map(r=>r.maxZ))+1};
  }
  setBounds(bounds,center=null,exclusions=null){
    if(this.disposed||!bounds||!['minX','maxX','minZ','maxZ'].every(k=>Number.isFinite(bounds[k]))||bounds.maxX<=bounds.minX||bounds.maxZ<=bounds.minZ)return false;
    if(['minY','maxY'].some(k=>bounds[k]!==undefined&&!Number.isFinite(bounds[k]))||(bounds.minY!==undefined&&bounds.maxY!==undefined&&bounds.maxY<bounds.minY))return false;
    if(center!==null&&(!Array.isArray(center)||center.length!==3||!center.every(Number.isFinite)))return false;
    if(exclusions!==null&&(!Array.isArray(exclusions)||exclusions.some(r=>!r||!['minX','maxX','minZ','maxZ'].every(k=>Number.isFinite(r[k]))||r.maxX<r.minX||r.maxZ<r.minZ)))return false;
    this.rainBounds={...bounds};this.rainZones=null;this.rainExclusions=exclusions?.map(rect=>({...rect}))||null;
    this.center.fromArray(center||[(bounds.minX+bounds.maxX)/2,0,(bounds.minZ+bounds.maxZ)/2]);this.sky.position.copy(this.center);this.resizeSky();
    this.rainBottom=Number.isFinite(bounds.minY)?bounds.minY:0;this.rainHeight=Math.max(11,(bounds.maxY||0)-this.rainBottom+5);
    const random=this.randomGenerator(38107),zones=this.getRainZones();
    this.dropData.forEach((drop,index)=>Object.assign(drop,this.rainPoint(zones[index%zones.length],random),{y:this.rainBottom+random()*this.rainHeight}));this.writeRainPositions(0);return true;
  }

  update(dt) {
    if (this.disposed) return;
    const elapsed = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, .06));
    this.elapsed += elapsed;
    if (this.rain.visible) this.writeRainPositions(elapsed);
  }

  dispose() {
    if (this.disposed) return; this.disposed = true;
    this.scene.remove(this.group);
    for (const resource of [this.texture, this.skyGeometry, this.skyMaterial, this.rainGeometry, this.rainMaterial]) resource.dispose();
    this.group.clear(); this.dropData.length = 0;
  }
}
