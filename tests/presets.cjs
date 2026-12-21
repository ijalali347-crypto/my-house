const P = require('../presets.js');
const assert = require('assert');
let a = P.areas(25.2929, 'pakistan');
assert(Math.abs(a.marla - 1) < 0.01 && Math.abs(a.sqft - 272.25) < 1);
a = P.areas(505.857, 'pakistan');
assert(Math.abs(a.kanal - 1) < 0.01);
assert(Math.abs(P.presetDims(P.PRESETS[6], 'dha').lengthFt - 90) < 0.01);
assert(Math.abs(P.presetDims(P.PRESETS[6], 'pakistan').lengthFt - 108.9) < 0.01);
function inPoly(poly, p) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const A = poly[j], B = poly[i];
    if ((A.y > p.y) !== (B.y > p.y) && p.x < (B.x - A.x) * (p.y - A.y) / (B.y - A.y) + A.x) inside = !inside;
  }
  return inside;
}
for (const std of ['pakistan', 'dha']) for (const preset of P.PRESETS) {
  const dims = P.presetDims(preset, std);
  for (const corner of [false, true]) for (const cut of ['front-right', 'front-left', 'back-right', 'back-left']) for (const gate of ['front', 'left', 'right']) {
    const des = P.generateDesign({ w: dims.w, l: dims.l, floors: 3, corner, cutCorner: cut, gateSide: gate });
    const ids = new Set();
    des.floors.forEach(f => {
      f.rooms.forEach(r => {
        assert(r.w >= 1.49 && r.l >= 1.49, preset.label + ' room too small');
        assert(r.x >= -0.01 && r.y >= -0.01 && r.x + r.w <= des.PL.w + 0.01 && r.y + r.l <= des.PL.l + 0.01, preset.label + ' room outside');
        assert(inPoly(des.plot, { x: r.x + r.w / 2, y: r.y + r.l / 2 }), preset.label + ' ' + cut + ' room centre outside plot');
        assert(!ids.has(r.id)); ids.add(r.id);
      });
      f.items.forEach(i => { assert(!ids.has(i.id)); ids.add(i.id); });
      f.walls.forEach(w => { assert(!ids.has(w.id)); ids.add(w.id); });
    });
    if (dims.w >= 7) assert(des.floors[0].walls.length >= 4, 'privacy wall ' + preset.label);
    if (dims.l >= 9) assert(des.floors[0].rooms.some(r => r.t === 'garden'), 'garden ' + preset.label);
  }
}
console.log('presets tests passed');
