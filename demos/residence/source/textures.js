// 以固定亂數建立細緻素材，保持每次載入一致並避免外部素材依賴。
export function createInteriorTextures(THREE) {
  let seed = 21731;
  const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const textures = [];
  const create = (draw, size = 512, repeat = [1, 1]) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    draw(context, size);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(...repeat);
    texture.anisotropy = 8;
    textures.push(texture);
    return texture;
  };
  const wood = create((c, s) => {
    c.fillStyle = '#c5ab87'; c.fillRect(0, 0, s, s);
    for (let p = 0; p < 4; p++) {
      c.fillStyle = ['#c9b18f', '#c3a984', '#ceb797', '#c6ad89'][p];
      c.fillRect(0, p * s / 4, s, s / 4);
      for (let i = 0; i < 240; i++) {
        const y = p * s / 4 + random() * s / 4;
        c.beginPath(); c.moveTo(0, y);
        const bend = (random() - 0.5) * 6;
        c.bezierCurveTo(s * .25, y + bend, s * .75, y - bend, s, y);
        c.strokeStyle = `rgba(${random() > .45 ? '95,68,43' : '238,222,197'},${.025 + random() * .06})`;
        c.lineWidth = .35 + random() * .8; c.stroke();
      }
      c.fillStyle = 'rgba(80,59,40,.18)'; c.fillRect(0, p * s / 4, s, .65);
      const end = [0, .57, .22, .78][p] * s;
      c.fillRect(end, p * s / 4, .65, s / 4);
    }
  }, 512, [2, 4]);
  const stone = create((c, s) => {
    c.fillStyle = '#ded5c4'; c.fillRect(0, 0, s, s);
    for (let i = 0; i < 18000; i++) {
      const v = random() > .48 ? '116,104,84' : '255,250,236';
      c.fillStyle = `rgba(${v},${.018 + random() * .075})`;
      c.fillRect(random() * s, random() * s, .4 + random() * 2, .4 + random() * 1.4);
    }
    for (let i = 0; i < 44; i++) {
      const y = random() * s;
      c.beginPath(); c.moveTo(0, y);
      c.bezierCurveTo(s * .24, y + 26, s * .7, y - 21, s, y + 8);
      c.strokeStyle = `rgba(145,128,104,${.025 + random() * .04})`;
      c.lineWidth = .4 + random() * 3.5; c.stroke();
    }
  }, 512, [2, 2]);
  const fabric = create((c, s) => {
    c.fillStyle = '#e5ded1'; c.fillRect(0, 0, s, s);
    for (let i = 0; i < 32000; i++) {
      c.fillStyle = random() > .5 ? 'rgba(116,105,88,.075)' : 'rgba(255,253,246,.20)';
      c.fillRect(random() * s, random() * s, .5 + random() * 1.5, .6 + random() * 2);
    }
    for (let i = 0; i < s; i += 3) {
      c.strokeStyle = 'rgba(112,104,88,.025)'; c.beginPath(); c.moveTo(i, 0); c.lineTo(i, s); c.stroke();
    }
  }, 512, [2, 2]);
  const rug = create((c, s) => {
    c.fillStyle = '#d8ceba'; c.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 2) for (let x = 0; x < s; x += 2) {
      const value = random();
      c.fillStyle = `rgba(${value > .45 ? '247,240,222' : '121,110,92'},${.08 + random() * .2})`;
      c.fillRect(x, y, 1.4, 2.8);
    }
  }, 512, [3, 3]);
  const shadow = create((c, s) => {
    const gradient = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gradient.addColorStop(0, 'rgba(39,31,22,.26)');
    gradient.addColorStop(.45, 'rgba(39,31,22,.14)');
    gradient.addColorStop(1, 'rgba(39,31,22,0)');
    c.fillStyle = gradient; c.fillRect(0, 0, s, s);
  }, 128);
  const art = create((c, s) => {
    c.fillStyle = '#ddd6c7'; c.fillRect(0, 0, s, s);
    c.fillStyle = '#ad9a7f'; c.beginPath(); c.ellipse(s * .58, s * .36, s * .29, s * .41, -.4, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#efeadf'; c.beginPath(); c.ellipse(s * .32, s * .57, s * .22, s * .44, .35, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#6c6b5f'; c.beginPath(); c.ellipse(s * .57, s * .73, s * .2, s * .16, -.2, 0, Math.PI * 2); c.fill();
    for (let i = 0; i < 11000; i++) { c.fillStyle = 'rgba(255,255,255,.06)'; c.fillRect(random() * s, random() * s, 1, 1); }
  });
  return { wood, stone, fabric, rug, shadow, art, dispose() { textures.forEach(texture => texture.dispose()); } };
}
