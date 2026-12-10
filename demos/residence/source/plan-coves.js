import { solidWalls, windows, roomRects } from './plan-data.js';

// 燈槽只沿實際牆面與門窗上方生成，不把開放房間的功能框變成橫梁。
// 天花完成面維持 3.30 公尺；本模組為 3.24–3.292 公尺的窄壁頂遮光槽示意。
export function buildCoves({ group, roof, m, box, rect, roomLed, X, Z, D }) {
  if (!roof || typeof rect !== 'function' || !m?.led) return [];
  const allowedIds = new Set(['living', 'dining', 'dining-appliances', 'entry', 'entry-coats', 'storage', 'storage-lower', 'storage-link', 'hall', 'game', 'study', 'study-left', 'child', 'master', 'master-entry', 'dressing', 'kitchen']);
  const allowedRooms = roomRects.filter(room => allowedIds.has(room.id));
  const excludedRects = roomRects.filter(room => room.id.includes('bath')).map(room => room.rect);
  // 廚房爐灶正上方不配置燈槽；區域直接沿原圖像素定義。
  excludedRects.push([1356, 675, 1445, 810]);
  const metresToPixels = metres => metres / D(1);
  const channelDepth = metresToPixels(.115);
  const lipDepth = metresToPixels(.014);
  const ledOffset = metresToPixels(.056);
  const ledDepth = metresToPixels(.018);
  const epsilon = .02;

  const headers = [
    ['玄關門楣', [427, 367.01, 450, 586.38]],
    ['儲藏室門楣', [694, 383, 710, 491]],
    ['後陽台門楣・廚房側', [1445, 314, 1463, 426]],
    ['客浴門楣・兒童房側', [1825, 554.38, 1841, 665.58]],
    ['客浴門楣・走道側', [1586.34, 946, 1717.08, 967]],
    ['小孩房入口門楣', [1841, 946, 1987, 967]],
    ['主臥入口門楣', [1942.8, 1254, 2095.09, 1270]],
    ['主浴門楣・更衣室側', [1715, 1530, 1835, 1546]],
    ['兒童房外窗上扇門楣', [2474, 480, 2497, 549]],
    ['兒童房外窗下扇門楣', [2474, 722, 2497, 797]],
    ['主臥外門門楣', [2474, 1789, 2497, 1858]],
    ['廚房拉門上方', [1213.88, 617.60, 1229, 967.05]],
    ['遊戲室橫拉門上方', [1198.19, 1127.92, 1564, 1134.01]],
    ['遊戲室側拉門上方', [1146.4, 1134.01, 1152.49, 1300.05]],
  ];
  for (const window of windows) {
    const a = window.axis === 'x'
      ? [window.a, window.line - 9, window.b, window.line + 9]
      : [window.line - 9, window.a, window.line + 9, window.b];
    headers.push([window.label + '窗上牆', a]);
  }
  const wallRects = [...solidWalls, ...headers];
  const contains = (a, x, p) => x > a[0] + epsilon && x < a[2] - epsilon && p > a[1] + epsilon && p < a[3] - epsilon;
  const overlaps = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > epsilon && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > epsilon;
  const footprint = (segment, fromOffset, toOffset) => {
    const a = segment.fixed + segment.normal * fromOffset;
    const b = segment.fixed + segment.normal * toOffset;
    return segment.axis === 'x'
      ? [segment.start, Math.min(a, b), segment.end, Math.max(a, b)]
      : [Math.min(a, b), segment.start, Math.max(a, b), segment.end];
  };
  const segments = [];
  for (let wallIndex = 0; wallIndex < wallRects.length; wallIndex++) {
    const [wallLabel, a] = wallRects[wallIndex];
    const faces = [
      { axis: 'x', start: a[0], end: a[2], fixed: a[1], normal: -1 },
      { axis: 'x', start: a[0], end: a[2], fixed: a[3], normal: 1 },
      { axis: 'p', start: a[1], end: a[3], fixed: a[0], normal: -1 },
      { axis: 'p', start: a[1], end: a[3], fixed: a[2], normal: 1 },
    ];
    for (const face of faces) {
      const axisIndex = face.axis === 'x' ? 0 : 1;
      const cuts = [face.start, face.end];
      for (const area of [...allowedRooms.map(room => room.rect), ...excludedRects, ...wallRects.map(wall => wall[1])]) {
        for (const value of [area[axisIndex], area[axisIndex + 2]]) {
          if (value > face.start + epsilon && value < face.end - epsilon) cuts.push(value);
        }
      }
      const sorted = [...new Set(cuts)].sort((left, right) => left - right);
      for (let i = 0; i < sorted.length - 1; i++) {
        const start = sorted[i], end = sorted[i + 1];
        if (D(end - start) < .035) continue;
        const sample = (start + end) / 2;
        const perpendicular = face.fixed + face.normal * channelDepth * .55;
        const x = face.axis === 'x' ? sample : perpendicular;
        const p = face.axis === 'x' ? perpendicular : sample;
        let rooms = allowedRooms.filter(room => contains(room.rect, x, p));
        // The broad hall rectangle overlaps the study; a study wall belongs to that room.
        if(rooms.some(room=>room.id!=='hall'))rooms=rooms.filter(room=>room.id!=='hall');
        // Entry/dining bounding rectangles overlap slightly; use the more specific local area.
        if(rooms.length>1)rooms=[rooms.reduce((a,b)=>(a.rect[2]-a.rect[0])*(a.rect[3]-a.rect[1])<=(b.rect[2]-b.rect[0])*(b.rect[3]-b.rect[1])?a:b)];
        if (!rooms.length) continue;
        // 牆體互相接合的內面不產生燈槽，避免重複或嵌入實牆。
        if (wallRects.some((wall, index) => index !== wallIndex && contains(wall[1], x, p))) continue;
        const segment = { ...face, start, end, rooms: rooms.map(room => room.id).sort(), labels: [wallLabel] };
        if (excludedRects.some(area => overlaps(footprint(segment, 0, channelDepth), area))) continue;
        segments.push(segment);
      }
    }
  }

  // 同一面牆上的區域切片重新合併；保留爐灶等排除區間的真正斷點。
  const merged = [];
  for (const segment of segments.sort((a, b) => a.axis.localeCompare(b.axis) || a.fixed - b.fixed || a.normal - b.normal || a.start - b.start)) {
    const previous = merged.at(-1);
    if (previous && previous.rooms.join('|')===segment.rooms.join('|') && previous.axis === segment.axis && Math.abs(previous.fixed - segment.fixed) < epsilon && previous.normal === segment.normal && segment.start <= previous.end + epsilon) {
      previous.end = Math.max(previous.end, segment.end);
      previous.labels = [...new Set([...previous.labels, ...segment.labels])];
    } else merged.push({ ...segment });
  }

  const lightRuns = [];
  for (const segment of merged) {
    if (D(segment.end - segment.start) < .08) continue;
    const label = segment.labels.join('／') + '・向上間接燈槽';
    const base = rect(footprint(segment, 0, channelDepth), .012, m.ceiling, 3.246, roof, label + '底托');
    const lip = rect(footprint(segment, channelDepth - lipDepth, channelDepth), .04, m.plaster, 3.272, roof, label + '遮光唇');
    const ledRect = footprint(segment, ledOffset - ledDepth / 2, ledOffset + ledDepth / 2);
    const ledMaterial=roomLed?roomLed(segment.rooms[0]):m.led;
    const strip = rect(ledRect, .004, ledMaterial, 3.258, roof, label + '燈帶');
    strip.userData.roomId=ledMaterial.userData?.roomId||segment.rooms[0];
    for (const object of [base, lip, strip]) {
      object.userData.cove = true;
      object.userData.indirectOnly = true;
    }
    strip.castShadow = false;
    strip.receiveShadow = false;
    lightRuns.push({
      x: X((ledRect[0] + ledRect[2]) / 2),
      z: Z((ledRect[1] + ledRect[3]) / 2),
      width: D(ledRect[2] - ledRect[0]),
      depth: D(ledRect[3] - ledRect[1]),
      label,
      rooms: segment.rooms,
      roomId: strip.userData.roomId,
      sourceRect: ledRect,
    });
  }
  return lightRuns;
}
