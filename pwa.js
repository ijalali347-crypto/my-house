const statusLine = document.getElementById('app-status');
const notify = message => { statusLine.textContent = message; };
let installPrompt;
const installButton = document.getElementById('install-app');
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault(); installPrompt = event; installButton.hidden = false;
});
installButton.addEventListener('click', async () => {
  if (!installPrompt) return;
  await installPrompt.prompt(); await installPrompt.userChoice;
  installPrompt = null; installButton.hidden = true;
});
window.addEventListener('appinstalled', () => { installButton.hidden = true; notify('App installed.'); });
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => notify('Offline support is unavailable. Your design editor still works online.')));
}
window.addEventListener('offline', () => notify('You are offline. The 2D planner is available after your first visit; 3D needs its libraries to be cached.'));
window.addEventListener('online', () => notify('You are back online.'));
document.getElementById('export-design').onclick = () => {
  const blob = new Blob([JSON.stringify(projectData(),null,2)], {type:'application/json'});
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href=url; link.download='house-design.json'; link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000); notify('Design downloaded.');
};
document.getElementById('import-design').onclick=()=>document.getElementById('design-file').click();
function validDesign(s) {
  const finite = v => typeof v==='number' && Number.isFinite(v);
  const hex = v => typeof v==='string' && /^#[0-9a-f]{6}$/i.test(v);
  if (!s || !s.PL || !finite(s.PL.w) || !finite(s.PL.l) || s.PL.w<3 || s.PL.w>120 || s.PL.l<3 || s.PL.l>120 || !hex(s.WALL) || !Array.isArray(s.rooms) || !Array.isArray(s.items) || s.rooms.length>200 || s.items.length>1000) return false;
  const ids=new Set();
  const id=o=>Number.isSafeInteger(o.id) && o.id>0 && !ids.has(o.id) && !!ids.add(o.id);
  return s.rooms.every(r=>r && id(r) && Object.hasOwn(RT,r.t) && ['x','y','w','l'].every(k=>finite(r[k])) && r.x>=0 && r.y>=0 && r.w>=1.5 && r.l>=1.5 && r.x+r.w<=s.PL.w && r.y+r.l<=s.PL.l && hex(r.floor) && ['wood','tile','grass',''].includes(r.fk)) &&
    s.items.every(i=>i && id(i) && Object.hasOwn(T,i.t) && finite(i.x) && finite(i.y) && finite(i.r) && i.x>=0 && i.y>=0 && i.x<=s.PL.w && i.y<=s.PL.l && [0,90,180,270].includes(i.r) && (i.col==null || hex(i.col)));
}
document.getElementById('design-file').onchange=async event=>{
  const file=event.target.files[0]; if (!file) return;
  try {
    if(file.size>2000000) throw new Error('File too large');
    const data=JSON.parse(await file.text());
    if (!(data.version===2?validateProject(data):validDesign(data))) throw new Error('Invalid design');
    if (!confirm('Replace your current layout with this design? Download your current design first if you want to keep it.')) return;
    if(data.version===2)loadProject(data);
    else loadProject({version:2,PL:data.PL,WALL:data.WALL,plot:PlotGeometry.preset('rectangle',data.PL.w,data.PL.l),floors:[{rooms:data.rooms,items:data.items,walls:[]}],activeFloor:0,floorHeight:3,projectType:'home'});
    save(); draw(); notify('Design opened.');
  } catch { notify('Could not open this file. Choose a valid House Designer JSON export.'); }
  finally { event.target.value=''; }
};

let refreshingForUpdate=false;
const previouslyControlled=!!navigator.serviceWorker?.controller;
if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('controllerchange',()=>{
  if(previouslyControlled&&!refreshingForUpdate){refreshingForUpdate=true;location.reload();}
});
/* Pakistan plot presets: 1 Marla to 10 Kanal, custom size, corner plots, auto 3D.
   v8: adds the special "6 Brothers · 1 Kanal" preset. */
(function () {
  'use strict';
  var FT = 0.3048;                 /* 1 foot in metres */
  var SQFT_PER_SQM = 10.7639104;
  var MARLA_SQFT = { pakistan: 272.25, dha: 225 };  /* 1 Kanal = 20 Marla */
  var ROOM_STYLE = {
    living: ['#d9b98a', 'wood'], bedroom: ['#d9b98a', 'wood'], kitchen: ['#e8e5de', 'tile'],
    bath: ['#f1f3f2', 'tile'], hall: ['#bdc3c2', ''], garden: ['#6fa05a', 'grass'],
    reception: ['#f1f3f2', 'tile'], office: ['#bdc3c2', '']
  };
  var PRESETS = [
    { label: '1 Marla', marla: 1, widthFt: 16.5 }, { label: '2 Marla', marla: 2, widthFt: 20 },
    { label: '3 Marla', marla: 3, widthFt: 25 }, { label: '5 Marla', marla: 5, widthFt: 30 },
    { label: '7 Marla', marla: 7, widthFt: 35 }, { label: '10 Marla', marla: 10, widthFt: 40 },
    { label: '1 Kanal', marla: 20, widthFt: 50 }, { label: '2 Kanal', marla: 40, widthFt: 75 },
    { label: '5 Kanal', marla: 100, widthFt: 110 }, { label: '10 Kanal', marla: 200, widthFt: 165 }
  ];

  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function round2(v) { return Math.round(v * 100) / 100; }

  function areas(sqm, standard) {
    var sqft = sqm * SQFT_PER_SQM, marlaSqft = MARLA_SQFT[standard] || MARLA_SQFT.pakistan;
    return { sqm: sqm, sqft: sqft, gaz: sqft / 9, marla: sqft / marlaSqft, kanal: sqft / (marlaSqft * 20) };
  }
  function presetDims(preset, standard) {
    var marlaSqft = MARLA_SQFT[standard] || MARLA_SQFT.pakistan;
    var sqft = preset.marla * marlaSqft, widthFt = preset.widthFt, lengthFt = sqft / widthFt;
    return { widthFt: widthFt, lengthFt: lengthFt, w: widthFt * FT, l: lengthFt * FT, sqft: sqft };
  }

  /* Corner plot polygon: rectangle with one corner cut out (L / chamfered notch). */
  function plotPolygon(w, l, corner, cutCorner) {
    if (!corner) return [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: l }, { x: 0, y: l }];
    var frac = Math.min(w, l) < 7 ? 0.2 : 0.3, cw = Math.min(w * frac, 6), cd = Math.min(l * frac, 6);
    if (cutCorner === 'front-right') return [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: l - cd }, { x: w - cw, y: l - cd }, { x: w - cw, y: l }, { x: 0, y: l }];
    if (cutCorner === 'front-left') return [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: l }, { x: cw, y: l }, { x: cw, y: l - cd }, { x: 0, y: l - cd }];
    if (cutCorner === 'back-right') return [{ x: 0, y: 0 }, { x: w - cw, y: 0 }, { x: w - cw, y: cd }, { x: w, y: cd }, { x: w, y: l }, { x: 0, y: l }];
    return [{ x: cw, y: 0 }, { x: w, y: 0 }, { x: w, y: l }, { x: 0, y: l }, { x: 0, y: cd }, { x: cw, y: cd }]; /* back-left */
  }

  function rowsFor(area, floorIndex, floors) {
    var upper = floorIndex > 0;
    if (area < 40) return upper ? [['bedroom', 'bath'], ['living', 'kitchen']] : [['bedroom', 'bath'], ['living', 'kitchen']];
    if (area < 95) return upper ? [['bedroom', 'bedroom', 'bath'], ['living', 'kitchen', 'hall']]
                                 : [['bedroom', 'bedroom', 'bath'], ['living', 'kitchen', 'bath']];
    if (area < 190) return upper ? [['bedroom', 'bedroom', 'bath'], ['bedroom', 'living', 'bath'], ['hall', 'kitchen']]
                                  : [['bedroom', 'bedroom', 'bath'], ['bedroom', 'kitchen', 'bath'], ['living', 'reception', 'hall']];
    if (area < 650) return upper ? [['bedroom', 'bedroom', 'bath'], ['bedroom', 'bedroom', 'bath'], ['living', 'kitchen', 'hall']]
                                  : [['bedroom', 'bedroom', 'bedroom', 'bath'], ['bedroom', 'kitchen', 'bath', 'hall'], ['living', 'reception', 'kitchen']];
    return upper ? [['bedroom', 'bedroom', 'bedroom', 'bath'], ['bedroom', 'bedroom', 'living', 'bath'], ['hall', 'kitchen', 'office']]
                 : [['bedroom', 'bedroom', 'bedroom', 'bath'], ['bedroom', 'bedroom', 'kitchen', 'bath'], ['living', 'reception', 'office', 'hall']];
  }
  var WEIGHT = { living: 1.5, bedroom: 1.25, kitchen: 1, bath: 0.72, hall: 0.85, reception: 1.2, office: 1.1, garden: 1.5 };

  function generateDesign(opts) {
    var w = round2(clamp(opts.w, 3, 120)), l = round2(clamp(opts.l, 3, 120));
    var floorsCount = clamp(Math.round(opts.floors || 1), 1, 3);
    var corner = !!opts.corner, cutCorner = opts.cutCorner || 'front-right', gateSide = opts.gateSide || 'front';
    var area = w * l, id = 1;
    var plot = plotPolygon(w, l, corner, cutCorner);
    var frac = Math.min(w, l) < 7 ? 0.2 : 0.3, cw = Math.min(w * frac, 6), cd = Math.min(l * frac, 6);

    /* Front yard: garden on ONE side, car porch on the gate side, building pushed back. */
    var frontDepth = l >= 14 ? clamp(l * 0.25, 3.5, 9) : (l >= 9 ? 2.6 : (l >= 6.5 ? 1.8 : 0));
    if (corner && cutCorner.indexOf('front') === 0) frontDepth = Math.max(frontDepth, Math.min(cd, l * 0.45));
    var bx0 = 0.3, bx1 = w - 0.3, by0 = 0.3, by1 = l - frontDepth;
    if (corner && cutCorner.indexOf('back') === 0) by0 = Math.max(by0, Math.min(cd, l * 0.4));
    if (area > 650) { /* very large plot: house does not fill it, garden stays big */
      var bw = Math.min(bx1 - bx0, 26, w * 0.82), bd = Math.min(by1 - by0, 22);
      bx0 = clamp((w - bw) / 2 + bw * 0.12, 0.3, w - bw - 0.3); bx1 = bx0 + bw; by1 = by0 + bd;
      frontDepth = l - by1;
    }
    if (by1 - by0 < 3) { by1 = l - 0.3; frontDepth = 0; }

    function makeRoom(t, x, y, rw, rl) {
      var s = ROOM_STYLE[t] || ROOM_STYLE.hall;
      return { id: id++, t: t, x: round2(x), y: round2(y), w: round2(rw), l: round2(rl), floor: s[0], fk: s[1] };
    }
    function furniture(room, items) {
      var cx = room.x + room.w / 2, cy = room.y + room.l / 2;
      function add(t, x, y, r) { items.push({ id: id++, t: t, x: round2(clamp(x, 0.3, w - 0.3)), y: round2(clamp(y, 0.3, l - 0.3)), r: r || 0 }); }
      if (room.t === 'bedroom' && room.w >= 2.2 && room.l >= 2.2) { add('bed', cx, cy + 0.3); add('wardrobe', room.x + 0.8, room.y + 0.45); }
      else if (room.t === 'living' && room.w >= 2.6) { add('sofa', cx, cy + room.l * 0.22, 180); add('tv', cx, room.y + 0.35); add('coffee', cx, cy); }
      else if (room.t === 'kitchen' && room.w >= 2) { add('sink', room.x + 0.8, room.y + 0.45); add('stove', room.x + room.w - 0.6, room.y + 0.45); add('fridge', room.x + room.w - 0.55, room.y + room.l - 0.55); }
      else if (room.t === 'bath') { add('toilet', room.x + 0.45, room.y + 0.55); add('basin', room.x + room.w - 0.5, room.y + 0.45); if (room.w >= 2.2) add('shower', room.x + room.w - 0.6, room.y + room.l - 0.6); }
      else if (room.t === 'garden' && room.w >= 2.4) { add('tree', room.x + 1, room.y + 1); add('bench', cx, cy); add('flower', cx, room.y + room.l - 0.6); if (room.w >= 6) add('tree', room.x + room.w - 1.2, room.y + 1.1); }
      else if (room.t === 'reception' && room.w >= 2.6) { add('sofa', cx, cy, 180); add('plant', room.x + 0.5, room.y + 0.5); }
      else if (room.t === 'office' && room.w >= 2.4) { add('desk', cx, cy); add('chair', cx, cy + 0.8, 180); }
      else if (room.t === 'hall' && floorsCount > 1 && room.w >= 1.8 && room.l >= 2.6) add('stairs', cx, cy);
    }

    function buildFloor(fi) {
      var rooms = [], items = [], walls = [];
      var rows = rowsFor(area, fi, floorsCount);
      var bh = by1 - by0, rowH = bh / rows.length;
      rows.forEach(function (row, ri) {
        var y = by0 + ri * rowH, total = row.reduce(function (s, t) { return s + (WEIGHT[t] || 1); }, 0), x = bx0;
        var bw = bx1 - bx0, minW = Math.min(1.55, bw / row.length), extra = Math.max(0, bw - minW * row.length);
        row.forEach(function (t, ci) {
          var rw = ci === row.length - 1 ? bx1 - x : minW + extra * (WEIGHT[t] || 1) / total;
          var room = makeRoom(t, x, y, rw, rowH); rooms.push(room); furniture(room, items); x += rw;
        });
      });
      if (fi === 0 && frontDepth >= 1.8) {
        var fx0 = 0.15, fx1 = w - 0.15;
        if (corner && cutCorner === 'front-right') fx1 = w - cw - 0.1;
        if (corner && cutCorner === 'front-left') fx0 = cw + 0.1;
        var porchW = (fx1 - fx0 >= 6.5 && frontDepth >= 3) ? Math.min(5.5, (fx1 - fx0) * 0.4) : 0;
        var porchRight = gateSide !== 'left';
        if (corner && cutCorner === 'front-right') porchRight = false;
        if (corner && cutCorner === 'front-left') porchRight = true;
        var gy = by1, gl = l - by1 - 0.15;
        if (porchW > 0) {
          var px = porchRight ? fx1 - porchW : fx0;
          var porch = makeRoom('hall', px, gy, porchW, gl); rooms.push(porch);
          var gx = porchRight ? fx0 : fx0 + porchW + 0.15, gw = (fx1 - fx0) - porchW - 0.15;
          if (gw >= 1.6) { var garden = makeRoom('garden', gx, gy, gw, gl); rooms.push(garden); furniture(garden, items); }
        } else if (fx1 - fx0 >= 1.6) {
          var g2 = makeRoom('garden', fx0, gy, fx1 - fx0, gl); rooms.push(g2); furniture(g2, items);
        }
        /* Privacy boundary wall all around, with a gate gap on the gate side. */
        var gapW = porchW > 0 ? Math.min(3.4, porchW) : 1.2;
        var gapC = porchW > 0 ? (porchRight ? fx1 - porchW / 2 : fx0 + porchW / 2) : (fx0 + fx1) / 2;
        for (var i = 0; i < plot.length; i++) {
          var a = plot[i], b = plot[(i + 1) % plot.length];
          var isFront = Math.abs(a.y - l) < 0.01 && Math.abs(b.y - l) < 0.01;
          var isGateSide = (gateSide === 'left' && Math.abs(a.x) < 0.01 && Math.abs(b.x) < 0.01) ||
                           (gateSide === 'right' && Math.abs(a.x - w) < 0.01 && Math.abs(b.x - w) < 0.01);
          function wall(p, q) {
            if (Math.hypot(q.x - p.x, q.y - p.y) >= 0.15)
              walls.push({ id: id++, a: { x: round2(p.x), y: round2(p.y) }, b: { x: round2(q.x), y: round2(q.y) }, height: 2.6, thickness: 0.15, colour: '#d9c8a9' });
          }
          if (isFront && gateSide === 'front') {
            var lo = Math.min(a.x, b.x), hi = Math.max(a.x, b.x);
            wall({ x: lo, y: l }, { x: clamp(gapC - gapW / 2, lo, hi), y: l });
            wall({ x: clamp(gapC + gapW / 2, lo, hi), y: l }, { x: hi, y: l });
          } else if (isGateSide) {
            var loY = Math.min(a.y, b.y), hiY = Math.max(a.y, b.y), gc = hiY - Math.min(2.2, (hiY - loY) / 2);
            wall({ x: a.x, y: loY }, { x: a.x, y: clamp(gc - gapW / 2, loY, hiY) });
            wall({ x: a.x, y: clamp(gc + gapW / 2, loY, hiY) }, { x: a.x, y: hiY });
          } else wall(a, b);
        }
        /* Separate pedestrian door beside the car gate. */
        items.push({ id: id++, t: 'door', x: round2(clamp(gapC + gapW / 2 + 0.7, 0.5, w - 0.5)), y: round2(l - 0.1), r: 0 });
      }
      return { rooms: rooms, items: items, walls: walls };
    }

    var floors = [];
    for (var f = 0; f < floorsCount; f++) floors.push(buildFloor(f));
    return { PL: { w: w, l: l }, plot: plot, floors: floors };
  }

  /* Special preset: 6 brothers, 1 Kanal, fixed 50 x 90 ft (DHA 1 Kanal, the
     revised plan shown to the owner). Fixed on purpose: it does NOT follow the
     Marla-standard selector, so the layout always matches that 50 x 90 plan.
     3 floors, 2 separate units per floor (Brother 1..6), each unit with
     2 bedrooms, living/TV lounge, own kitchen and own washroom, around a
     shared central staircase/hall with a separate entrance door per unit.
     Ground floor: building pushed back, garden on the left side only, car
     porch + main car gate front-right, separate pedestrian door beside it,
     privacy wall all around. Room objects carry a `unit` tag ("Brother 1"
     etc.) for identification; the app still displays rooms by type name
     (Bedroom, Kitchen, ...) because it has no custom room-name field. */
  function generateSixBrothersDesign() {
    var w = round2(50 * FT), l = round2(90 * FT), id = 1;
    var plot = plotPolygon(w, l, false);
    var frontDepth = 8;                       /* deep front yard: more garden */
    var bx0 = 0.3, bx1 = w - 0.3, by0 = 0.3, by1 = l - frontDepth;
    var hallW = 2.4, hallX = round2((w - hallW) / 2), unitW = round2(hallX - bx0);
    /* Room rows from back (y small) to front: 2 bedrooms, kitchen+washroom, living. */
    var bedD = 5.3, wetD = 3.8;
    var livingY = round2(by0 + bedD * 2 + wetD), livingD = round2(by1 - livingY);

    function makeRoom(t, x, y, rw, rl, unit) {
      var s = ROOM_STYLE[t] || ROOM_STYLE.hall;
      var room = { id: id++, t: t, x: round2(x), y: round2(y), w: round2(rw), l: round2(rl), floor: s[0], fk: s[1] };
      if (unit) room.unit = unit;
      return room;
    }
    function addItem(items, t, x, y, r) {
      items.push({ id: id++, t: t, x: round2(clamp(x, 0.3, w - 0.3)), y: round2(clamp(y, 0.3, l - 0.3)), r: r || 0 });
    }
    function furniture(room, items) {
      var cx = room.x + room.w / 2, cy = room.y + room.l / 2;
      if (room.t === 'bedroom') { addItem(items, 'bed', cx, cy + 0.3); addItem(items, 'wardrobe', room.x + 0.8, room.y + 0.45); }
      else if (room.t === 'living') { addItem(items, 'sofa', cx, cy + room.l * 0.22, 180); addItem(items, 'tv', cx, room.y + 0.35); addItem(items, 'coffee', cx, cy); }
      else if (room.t === 'kitchen') { addItem(items, 'sink', room.x + 0.8, room.y + 0.45); addItem(items, 'stove', room.x + room.w - 0.6, room.y + 0.45); addItem(items, 'fridge', room.x + room.w - 0.55, room.y + room.l - 0.55); }
      else if (room.t === 'bath') { addItem(items, 'toilet', room.x + 0.45, room.y + 0.55); addItem(items, 'basin', room.x + room.w - 0.5, room.y + 0.45); addItem(items, 'shower', room.x + room.w - 0.6, room.y + room.l - 0.6); }
      else if (room.t === 'garden') { addItem(items, 'tree', room.x + 1.2, room.y + 1.2); addItem(items, 'bench', cx, cy); addItem(items, 'flower', cx, room.y + room.l - 0.6); addItem(items, 'tree', room.x + room.w - 1.2, room.y + 1.2); }
    }

    function buildUnit(rooms, items, x0, brother, bathNearHall) {
      var unit = 'Brother ' + brother, y = by0;
      [bedD, bedD].forEach(function (d) {
        var bed = makeRoom('bedroom', x0, y, unitW, d, unit); rooms.push(bed); furniture(bed, items); y = round2(y + d);
      });
      /* Kitchen + own washroom side by side; washrooms sit next to the hall. */
      var bathW = 2.62, kitchenW = round2(unitW - bathW);
      var kitchen = makeRoom('kitchen', bathNearHall ? x0 : x0 + bathW, y, kitchenW, wetD, unit);
      var bath = makeRoom('bath', bathNearHall ? x0 + kitchenW : x0, y, bathW, wetD, unit);
      rooms.push(kitchen, bath); furniture(kitchen, items); furniture(bath, items);
      var living = makeRoom('living', x0, livingY, unitW, livingD, unit);
      rooms.push(living); furniture(living, items);
    }

    function buildFloor(fi) {
      var rooms = [], items = [], walls = [];
      buildUnit(rooms, items, bx0, fi * 2 + 1, true);            /* left unit */
      buildUnit(rooms, items, round2(hallX + hallW), fi * 2 + 2, false); /* right unit */
      var hall = makeRoom('hall', hallX, by0, hallW, round2(by1 - by0));
      rooms.push(hall);
      addItem(items, 'stairs', hallX + hallW / 2, by0 + (by1 - by0) / 2);
      /* Separate entrance door for each unit, from the central hall into its living room. */
      addItem(items, 'door', hallX, livingY + 1.2, 90);
      addItem(items, 'door', hallX + hallW, livingY + 1.2, 90);

      if (fi === 0) {
        /* Front yard: garden on the left side only, car porch on the right. */
        var fx0 = 0.15, fx1 = w - 0.15, porchW = 5.2, porchX = round2(fx1 - porchW);
        var garden = makeRoom('garden', fx0, by1, round2(porchX - fx0 - 0.15), round2(l - by1 - 0.15));
        rooms.push(garden); furniture(garden, items);
        rooms.push(makeRoom('hall', porchX, by1, porchW, round2(l - by1 - 0.15))); /* car porch */
        /* Privacy wall all around; front wall has a main car-gate gap
           (front-right, in front of the porch) and a separate pedestrian gap. */
        var carGapW = 3.4, carGapC = porchX + porchW / 2;
        var pedGapW = 0.9, pedGapC = round2(carGapC - carGapW / 2 - 0.75);
        function wall(ax, ay, bx, by) {
          if (Math.hypot(bx - ax, by - ay) >= 0.15)
            walls.push({ id: id++, a: { x: round2(ax), y: round2(ay) }, b: { x: round2(bx), y: round2(by) }, height: 2.6, thickness: 0.15, colour: '#d9c8a9' });
        }
        wall(0, 0, w, 0);            /* back */
        wall(0, 0, 0, l);            /* left */
        wall(w, 0, w, l);            /* right */
        wall(0, l, pedGapC - pedGapW / 2, l);
        wall(pedGapC + pedGapW / 2, l, carGapC - carGapW / 2, l);
        wall(carGapC + carGapW / 2, l, w, l);
        addItem(items, 'door', pedGapC, l - 0.1, 0);  /* pedestrian door */
      }
      return { rooms: rooms, items: items, walls: walls };
    }

    var floors = [];
    for (var f = 0; f < 3; f++) floors.push(buildFloor(f));
    return { PL: { w: w, l: l }, plot: plot, floors: floors };
  }

  var api = { FT: FT, MARLA_SQFT: MARLA_SQFT, PRESETS: PRESETS, areas: areas, presetDims: presetDims, plotPolygon: plotPolygon, generateDesign: generateDesign, generateSixBrothersDesign: generateSixBrothersDesign };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  if (typeof document === 'undefined') return;

  /* ---------- Browser UI ---------- */
  var style = document.createElement('style');
  style.textContent = '.preset-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px}' +
    '.preset-grid button{min-height:52px;font-weight:600}.preset-grid button small{display:block;font-weight:400;color:var(--mute);font-size:11px}' +
    '#preset-calc{font-size:14px;line-height:1.6;background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:10px;margin-top:10px}' +
    '.ver-badge{font-size:12px;color:var(--mute);font-weight:600}';
  document.head.appendChild(style);

  var card = document.createElement('section');
  card.className = 'card'; card.id = 'preset-card'; card.style.marginBottom = '16px';
  card.innerHTML =
    '<h2>House design by plot size <span class="ver-badge">v8</span></h2>' +
    '<p class="hint">Tap a size — design is made and opens in 3D automatically. 1 Marla = 272.25 sq ft, 1 Kanal = 20 Marla (Pakistan standard). DHA plots use 225 sq ft per Marla — change below if needed.</p>' +
    '<div class="row"><label>Marla standard<select id="preset-standard"><option value="pakistan">Pakistan — 272.25 sq ft / Marla</option><option value="dha">DHA — 225 sq ft / Marla</option></select></label>' +
    '<label>Floors<select id="preset-floors"><option value="1">1 floor</option><option value="2">2 floors</option><option value="3" selected>3 floors</option></select></label></div>' +
    '<div class="preset-grid" id="preset-grid" style="margin-top:10px"></div>' +
    '<h3>Custom size — edit length &amp; width</h3>' +
    '<div class="row"><label>Width<input id="preset-width" type="number" inputmode="decimal" min="1" step="0.5" value="50"></label>' +
    '<label>Length<input id="preset-length" type="number" inputmode="decimal" min="1" step="0.5" value="90"></label>' +
    '<label>Unit<select id="preset-unit"><option value="ft">Feet</option><option value="m">Metres</option></select></label></div>' +
    '<div class="row checks" style="margin-top:8px"><label><input id="preset-corner" type="checkbox"> Corner plot</label>' +
    '<label>Cut corner<select id="preset-cut"><option value="front-right">Front right</option><option value="front-left">Front left</option><option value="back-right">Back right</option><option value="back-left">Back left</option></select></label>' +
    '<label>Gate side<select id="preset-gate"><option value="front">Front</option><option value="right">Right side</option><option value="left">Left side</option></select></label></div>' +
    '<div id="preset-calc" role="status"></div>' +
    '<button id="preset-build" style="width:100%;margin-top:10px;font-weight:700">Make this design &amp; open 3D</button>' +
    '<p class="hint">Privacy wall all around, garden on one side, car porch + separate small door where size allows. Rooms scale with plot size. You can edit every room after. Undo brings your old design back.</p>';
  var projectBar = document.querySelector('.project-bar');
  projectBar.parentNode.insertBefore(card, projectBar.nextSibling);

  function el(id) { return document.getElementById(id); }
  function fmt(n, d) { return n.toLocaleString('en-US', { maximumFractionDigits: d == null ? 1 : d, minimumFractionDigits: 0 }); }
  function customMetres() {
    var unit = el('preset-unit').value, k = unit === 'ft' ? FT : 1;
    return { w: parseFloat(el('preset-width').value) * k, l: parseFloat(el('preset-length').value) * k };
  }
  function showCalc(w, l) {
    var a = areas(w * l, el('preset-standard').value);
    el('preset-calc').innerHTML =
      '<strong>' + fmt(w / FT) + ' × ' + fmt(l / FT) + ' ft</strong> &nbsp;(' + fmt(w, 2) + ' × ' + fmt(l, 2) + ' m)<br>' +
      'Area: <strong>' + fmt(a.sqm) + ' m²</strong> · ' + fmt(a.sqft, 0) + ' sq ft · ' + fmt(a.gaz, 0) + ' gaz (sq yd)<br>' +
      '= <strong>' + fmt(a.marla, 2) + ' Marla</strong> · ' + fmt(a.kanal, 3) + ' Kanal';
  }
  function refreshGrid() {
    var grid = el('preset-grid'); grid.innerHTML = '';
    PRESETS.forEach(function (p) {
      var d = presetDims(p, el('preset-standard').value);
      var b = document.createElement('button');
      b.innerHTML = p.label + '<small>' + fmt(d.widthFt, 0) + '×' + fmt(d.lengthFt, 0) + ' ft · ' + fmt(d.w * d.l, 0) + ' m²</small>';
      b.onclick = function () {
        el('preset-unit').value = 'ft';
        el('preset-width').value = round2(d.widthFt); el('preset-length').value = round2(d.lengthFt);
        build(d.w, d.l, p.label);
      };
      grid.appendChild(b);
    });
    /* Special preset: fixed 50 x 90 ft, always 3 floors / 6 separate units. */
    var sb = document.createElement('button');
    sb.id = 'preset-six-brothers';
    sb.style.border = '2px solid var(--acc, #2f5bea)';
    sb.innerHTML = '6 Brothers · 1 Kanal<small>50×90 ft · 3 floors · 6 separate units</small>';
    sb.onclick = buildSixBrothers;
    grid.appendChild(sb);
    var c = customMetres(); if (c.w > 0 && c.l > 0) showCalc(c.w, c.l);
  }

  function buildSixBrothers() {
    el('preset-standard').value = 'dha';   /* 50 x 90 ft = 1 Kanal DHA */
    el('preset-floors').value = '3';
    el('preset-unit').value = 'ft';
    el('preset-width').value = 50; el('preset-length').value = 90;
    el('preset-corner').checked = false; el('preset-gate').value = 'front';
    applyDesign(generateSixBrothersDesign(), '6 Brothers · 1 Kanal (50×90 ft, 6 separate units)');
  }

  function build(w, l, label) {
    if (!(w >= 3 && l >= 3 && w <= 120 && l <= 120)) { message('Plot size must be between about 10 ft and 390 ft each side.'); return; }
    applyDesign(generateDesign({
      w: w, l: l, floors: Number(el('preset-floors').value),
      corner: el('preset-corner').checked, cutCorner: el('preset-cut').value, gateSide: el('preset-gate').value
    }), label);
  }

  function applyDesign(design, label) {
    PL = design.PL; plotVertices = design.plot; floors = design.floors;
    activeFloor = 0; rooms = floors[0].rooms; items = floors[0].items;
    projectType = 'home'; floorHeight = 3; sel = null; mode = null; pending = []; plotSelection = null;
    lastBounds = { w: PL.w, l: PL.l };
    nextId();
    el('pw').value = PL.w; el('pl').value = PL.l;
    el('plot-shape').value = 'custom'; el('floor-height').value = 3; el('project-type').value = 'home';
    viewFloors = floors.length > 1 ? 'all' : 'active'; el('floor-view').value = viewFloors;
    showCalc(PL.w, PL.l);
    save(); draw();
    var a = areas(PL.w * PL.l, el('preset-standard').value);
    message((label || 'Custom') + ' design ready: ' + fmt(a.sqm) + ' m², ' + fmt(a.marla, 2) + ' Marla, ' + floors.length + ' floor(s). Opening 3D…');
    tab(3);
    var stage = document.querySelector('.stage');
    if (stage && stage.scrollIntoView) stage.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  ['preset-width', 'preset-length', 'preset-unit', 'preset-standard'].forEach(function (id) {
    el(id).addEventListener('input', refreshGrid); el(id).addEventListener('change', refreshGrid);
  });
  el('preset-build').onclick = function () { var c = customMetres(); build(c.w, c.l, 'Custom ' + el('preset-width').value + '×' + el('preset-length').value + ' ' + el('preset-unit').value); };

  /* Wider plot limits (1 Marla to 10 Kanal) for save / import / reload. */
  var originalValidate = validateProject;
  validateProject = function (s) {
    if (s && s.PL && (s.PL.w < 8 || s.PL.w > 40 || s.PL.l < 8 || s.PL.l > 40)) {
      var copy = JSON.parse(JSON.stringify(s));
      var scaleOk = copy.PL.w >= 3 && copy.PL.w <= 120 && copy.PL.l >= 3 && copy.PL.l <= 120;
      if (!scaleOk) return false;
      /* Validate structure with clamped bounds by temporarily checking rooms fit real bounds. */
      var fits = Array.isArray(copy.floors) && copy.floors.every(function (f) {
        return f && Array.isArray(f.rooms) && f.rooms.every(function (r) { return r.x >= 0 && r.y >= 0 && r.x + r.w <= copy.PL.w + 0.01 && r.y + r.l <= copy.PL.l + 0.01; });
      });
      if (!fits) return false;
      copy.PL = { w: clamp(copy.PL.w, 8, 40), l: clamp(copy.PL.l, 8, 40) };
      copy.plot = PlotGeometry.preset('rectangle', copy.PL.w, copy.PL.l);
      copy.floors.forEach(function (f) {
        f.rooms = f.rooms.filter(function (r) { return r.x + r.w <= copy.PL.w && r.y + r.l <= copy.PL.l; });
        f.items = (f.items || []).filter(function (i) { return i.x <= copy.PL.w && i.y <= copy.PL.l; });
        f.walls = [];
      });
      return originalValidate(copy);
    }
    return originalValidate(s);
  };
  try {
    var saved = JSON.parse(localStorage.getItem(PROJECT_KEY) || 'null');
    if (saved && saved.PL && (saved.PL.w < 8 || saved.PL.w > 40 || saved.PL.l < 8 || saved.PL.l > 40) && validateProject(saved)) {
      loadProject(saved); lastBounds = { w: PL.w, l: PL.l }; draw();
    }
  } catch (e) { /* keep existing design */ }

  refreshGrid();
})();
