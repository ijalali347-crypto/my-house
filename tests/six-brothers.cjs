const P = require('../presets.js');
const assert = require('assert');

const des = P.generateSixBrothersDesign();
const FT = P.FT;

// Fixed 50 x 90 ft plot (DHA 1 Kanal), 3 floors.
assert(Math.abs(des.PL.w / FT - 50) < 0.05, 'width is 50 ft');
assert(Math.abs(des.PL.l / FT - 90) < 0.05, 'length is 90 ft');
assert.strictEqual(des.floors.length, 3, 'exactly 3 floors');

const ids = new Set();
const unitsSeen = new Set();
des.floors.forEach((f, fi) => {
  const count = t => f.rooms.filter(r => r.t === t).length;
  assert.strictEqual(count('kitchen'), 2, `floor ${fi}: 2 kitchens`);
  assert.strictEqual(count('bath'), 2, `floor ${fi}: 2 washrooms`);
  assert(count('bedroom') >= 4, `floor ${fi}: at least 4 bedrooms`);
  assert.strictEqual(count('living'), 2, `floor ${fi}: 2 living/TV lounges`);
  assert.strictEqual(f.items.filter(i => i.t === 'stairs').length, 1, `floor ${fi}: central stairs`);
  assert(f.items.filter(i => i.t === 'door').length >= 2, `floor ${fi}: separate unit doors`);

  // Exactly 2 units per floor, each complete on its own.
  const units = [...new Set(f.rooms.map(r => r.unit).filter(Boolean))];
  assert.strictEqual(units.length, 2, `floor ${fi}: exactly 2 units`);
  units.forEach(u => {
    unitsSeen.add(u);
    const rooms = f.rooms.filter(r => r.unit === u);
    const n = t => rooms.filter(r => r.t === t).length;
    assert(n('bedroom') >= 2, `${u}: at least 2 bedrooms`);
    assert.strictEqual(n('kitchen'), 1, `${u}: own kitchen`);
    assert.strictEqual(n('bath'), 1, `${u}: own washroom`);
    assert.strictEqual(n('living'), 1, `${u}: own living/TV lounge`);
  });

  f.rooms.forEach(r => {
    assert(r.w >= 1.49 && r.l >= 1.49, 'room not too small');
    assert(r.x >= -0.01 && r.y >= -0.01 && r.x + r.w <= des.PL.w + 0.01 && r.y + r.l <= des.PL.l + 0.01, 'room inside plot');
    assert(!ids.has(r.id), 'unique room id'); ids.add(r.id);
  });
  f.items.forEach(i => {
    assert(i.x >= 0 && i.y >= 0 && i.x <= des.PL.w && i.y <= des.PL.l, 'item inside plot');
    assert(!ids.has(i.id), 'unique item id'); ids.add(i.id);
  });
  f.walls.forEach(w => { assert(!ids.has(w.id), 'unique wall id'); ids.add(w.id); });
});
assert.deepStrictEqual([...unitsSeen].sort(),
  ['Brother 1', 'Brother 2', 'Brother 3', 'Brother 4', 'Brother 5', 'Brother 6'],
  'six brother units in total');

// Garden: ground floor only, one side only (left), porch on the gate (right) side.
const gardens = des.floors.flatMap((f, fi) => f.rooms.filter(r => r.t === 'garden').map(r => ({ ...r, fi })));
assert.strictEqual(gardens.length, 1, 'exactly one garden');
assert.strictEqual(gardens[0].fi, 0, 'garden on ground floor only');
const porch = des.floors[0].rooms.filter(r => r.t === 'hall' && r.y >= gardens[0].y);
assert.strictEqual(porch.length, 1, 'one car porch in front yard');
assert(gardens[0].x < 1, 'garden starts on the left side');
assert(gardens[0].x + gardens[0].w <= porch[0].x + 0.01, 'garden does not reach the porch/gate side');
assert(porch[0].x + porch[0].w > des.PL.w - 1, 'porch on the right side');
// Building pushed back: every unit room ends before the front yard begins.
const frontY = gardens[0].y;
des.floors.forEach(f => f.rooms.filter(r => r.unit).forEach(r =>
  assert(r.y + r.l <= frontY + 0.01, 'building pushed back behind front yard')));

// Privacy wall all around, with front gaps for car gate (right) + pedestrian door.
const walls = des.floors[0].walls;
assert(walls.length >= 6, 'privacy walls present');
const front = walls.filter(w => Math.abs(w.a.y - des.PL.l) < 0.01 && Math.abs(w.b.y - des.PL.l) < 0.01);
assert(front.length >= 3, 'front wall in segments (gate + pedestrian gaps)');
const covered = x => front.some(w => x >= Math.min(w.a.x, w.b.x) && x <= Math.max(w.a.x, w.b.x));
const porchCx = porch[0].x + porch[0].w / 2;
assert(!covered(porchCx), 'car gate gap in front of porch (front-right)');
const pedDoor = des.floors[0].items.filter(i => i.t === 'door' && i.y > des.PL.l - 0.5);
assert.strictEqual(pedDoor.length, 1, 'one separate pedestrian door at front wall');
assert(!covered(pedDoor[0].x), 'pedestrian gap in front wall');
assert(covered(1) && covered(des.PL.w - 0.5), 'rest of front wall is closed');
assert(walls.some(w => Math.abs(w.a.x) < 0.01 && Math.abs(w.b.x) < 0.01), 'left boundary wall');
assert(walls.some(w => Math.abs(w.a.x - des.PL.w) < 0.01 && Math.abs(w.b.x - des.PL.w) < 0.01), 'right boundary wall');
assert(walls.some(w => Math.abs(w.a.y) < 0.01 && Math.abs(w.b.y) < 0.01), 'back boundary wall');

console.log('six-brothers tests passed');
