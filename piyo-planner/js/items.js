// アイテム（オリジナル）。chick系は 200x200 のひよこ座標、room系は 400x240 のへや座標。
// slot: head / face / neck / room。room は spot（ROOM_SPOTS のキー）を持つ。

export const ROOM_SPOTS = {
  wallL: { x: 20, y: 25, w: 90, h: 90 },
  wallR: { x: 290, y: 25, w: 90, h: 90 },
  ceiling: { x: 150, y: 0, w: 100, h: 55 },
  floorL: { x: 10, y: 120, w: 90, h: 110 },
  floorR: { x: 300, y: 120, w: 90, h: 110 },
  rug: { x: 110, y: 192, w: 180, h: 44 },
};

const S = 'stroke-width="2" stroke-linejoin="round" stroke-linecap="round"';

function star(cx, cy, r, fill, stroke) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.45 : r;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy + rr * Math.sin(a)).toFixed(1)}`);
  }
  return `<path d="M${pts.join(' L')} Z" fill="${fill}" stroke="${stroke}" ${S}/>`;
}

function flower(cx, cy, r, petal) {
  let s = '';
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * Math.PI) / 5 - Math.PI / 2;
    s += `<circle cx="${(cx + r * Math.cos(a)).toFixed(1)}" cy="${(cy + r * Math.sin(a)).toFixed(1)}" r="${r * 0.8}" fill="${petal}" stroke="#c76a8a" stroke-width="1.5"/>`;
  }
  return s + `<circle cx="${cx}" cy="${cy}" r="${r * 0.7}" fill="#FFE27A" stroke="#d9a62b" stroke-width="1.5"/>`;
}

function heart(cx, cy) {
  return `<path d="M${cx} ${cy + 11} C${cx - 20} ${cy - 1} ${cx - 13} ${cy - 15} ${cx} ${cy - 6} C${cx + 13} ${cy - 15} ${cx + 20} ${cy - 1} ${cx} ${cy + 11} Z" fill="#FF8FB1" fill-opacity=".9" stroke="#b8456b" ${S}/>
    <path d="M${cx - 9} ${cy - 5} q3 -4 6 -2" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`;
}

function scarf() {
  let stripes = '';
  for (let i = 1; i < 7; i++) {
    const t = i / 7;
    const x = 56 + 88 * t;
    const y = 146 + 44 * t * (1 - t) * 0.5 * 2; // 帯の上端
    stripes += `<path d="M${x.toFixed(1)} ${(y + 1).toFixed(1)} L${(x + 1).toFixed(1)} ${(y + 15).toFixed(1)}" stroke="#fff" stroke-width="4.5" opacity=".85"/>`;
  }
  return `<path d="M118 164 L136 166 L140 192 L122 190 Z" fill="#FFB3C7" stroke="#d9577f" ${S}/>
    <path d="M121 176 L138 178 M121 184 L139 186" stroke="#fff" stroke-width="4" opacity=".85"/>
    <path d="M56 146 Q100 168 144 146 L146 161 Q100 183 54 161 Z" fill="#FFB3C7" stroke="#d9577f" ${S}/>${stripes}`;
}

function leaf(x, y, rot, fill = '#9ADBA0') {
  return `<ellipse cx="${x}" cy="${y}" rx="7" ry="16" transform="rotate(${rot} ${x} ${y})" fill="${fill}" stroke="#4a9a62" ${S}/>`;
}

function garland() {
  let s = '<path d="M150 4 Q200 30 250 4" fill="none" stroke="#b08a60" stroke-width="2"/>';
  const cols = [['#FFE27A', '#d9a62b'], ['#FFB3C7', '#d9577f'], ['#A9D8FF', '#4f86c6']];
  [0.12, 0.3, 0.5, 0.7, 0.88].forEach((t, i) => {
    const x = 150 + 100 * t;
    const y = 4 + 52 * t * (1 - t);
    s += `<path d="M${x} ${y.toFixed(1)} v6" stroke="#b08a60" stroke-width="1.5"/>` + star(x, +(y + 15).toFixed(1), 11, ...cols[i % 3]);
  });
  return s;
}

function rainbow() {
  const arcs = [[30, '#FF9AA2'], [24, '#FFD58A'], [18, '#A8E6B0'], [12, '#9CCBFF']];
  return `<rect x="25" y="30" width="80" height="80" rx="6" fill="#DFF3FF" stroke="#b9854f" stroke-width="4"/>
    ${arcs.map(([r, c]) => `<path d="M${65 - r} 98 A${r} ${r} 0 0 1 ${65 + r} 98" fill="none" stroke="${c}" stroke-width="6"/>`).join('')}
    <g fill="#fff" stroke="#bcd6ea" stroke-width="1.5"><circle cx="34" cy="98" r="7"/><circle cx="44" cy="100" r="6"/><circle cx="96" cy="98" r="7"/><circle cx="86" cy="100" r="6"/></g>`;
}

function clock() {
  const ticks = [[335, 40], [365, 70], [335, 100], [305, 70]]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.5" fill="#d98a4a"/>`).join('');
  return `<circle cx="335" cy="70" r="38" fill="#FFFDF5" stroke="#E0A060" stroke-width="5"/>${ticks}
    <path d="M335 70 L335 46" stroke="#7a5a3a" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M335 70 L353 76" stroke="#e46a8a" stroke-width="4.5" stroke-linecap="round"/>
    <circle cx="335" cy="70" r="4" fill="#7a5a3a"/>`;
}

export const ITEMS = [
  { id: 'ribbon', name: 'りぼん', slot: 'head', svg:
    `<path d="M114 62 Q90 38 88 62 Q90 86 114 62 Z" fill="#FFA6C1" stroke="#d9577f" ${S}/>
     <path d="M114 62 Q138 38 140 62 Q138 86 114 62 Z" fill="#FFA6C1" stroke="#d9577f" ${S}/>
     <circle cx="114" cy="62" r="7" fill="#FF7FA6" stroke="#d9577f" ${S}/>` },
  { id: 'strawhat', name: 'むぎわらぼうし', slot: 'head', svg:
    `<g transform="translate(0 6)"><ellipse cx="100" cy="68" rx="50" ry="11" fill="#F6DB9A" stroke="#c9a24e" ${S}/>
     <path d="M68 68 Q66 28 100 28 Q134 28 132 68 Q100 76 68 68 Z" fill="#F9E4AE" stroke="#c9a24e" ${S}/>
     <path d="M68 59 Q100 67 132 59 L132 68 Q100 76 68 68 Z" fill="#FF9EAA" stroke="#d9577f" stroke-width="1.5"/></g>` },
  { id: 'maruglasses', name: 'まるめがね', slot: 'face', svg:
    `<circle cx="80" cy="108" r="13" fill="#CFE9FF" fill-opacity=".4" stroke="#8a6a4a" stroke-width="3"/>
     <circle cx="120" cy="108" r="13" fill="#CFE9FF" fill-opacity=".4" stroke="#8a6a4a" stroke-width="3"/>
     <path d="M93 106 Q100 100 107 106 M67 106 L58 102 M133 106 L142 102" fill="none" stroke="#8a6a4a" stroke-width="3" stroke-linecap="round"/>` },
  { id: 'bowtie', name: 'ちょうネクタイ', slot: 'neck', svg:
    `<path d="M100 153 L72 139 Q68 152 72 167 Z" fill="#9CCBFF" stroke="#4f86c6" ${S}/>
     <path d="M100 153 L128 139 Q132 152 128 167 Z" fill="#9CCBFF" stroke="#4f86c6" ${S}/>
     <rect x="93" y="145" width="14" height="16" rx="5" fill="#6FA8E8" stroke="#4f86c6" ${S}/>
     <circle cx="82" cy="153" r="2" fill="#fff"/><circle cx="118" cy="153" r="2" fill="#fff"/>` },
  { id: 'plant', name: 'うえきばち', slot: 'room', spot: 'floorL', svg:
    `${leaf(55, 160, -35)}${leaf(65, 156, 35)}${leaf(60, 148, 0, '#B5E8B0')}
     <path d="M33 180 L77 180 L72 224 Q55 228 38 224 Z" fill="#F5B58A" stroke="#c4724a" ${S}/>
     <rect x="30" y="174" width="50" height="10" rx="4" fill="#F9C9A4" stroke="#c4724a" ${S}/>
     <circle cx="48" cy="204" r="2.5" fill="#c4724a"/><circle cx="62" cy="204" r="2.5" fill="#c4724a"/><path d="M52 211 q3 3 6 0" fill="none" stroke="#c4724a" stroke-width="2" stroke-linecap="round"/>` },
  { id: 'stargarland', name: 'ほしのかざり', slot: 'room', spot: 'ceiling', svg: garland() },
  { id: 'flowercrown', name: 'はなかんむり', slot: 'head', svg:
    `<path d="M60 74 Q100 46 140 74" fill="none" stroke="#6fbf84" stroke-width="7" stroke-linecap="round"/>
     ${flower(64, 71, 6, '#FFB3C7')}${flower(82, 62, 6, '#FFFFFF')}${flower(100, 58, 6.5, '#FFD1A0')}${flower(118, 62, 6, '#C9B6FF')}${flower(136, 71, 6, '#FFB3C7')}` },
  { id: 'heartglasses', name: 'ハートめがね', slot: 'face', svg:
    `${heart(80, 107)}${heart(120, 107)}
     <path d="M93 104 Q100 99 107 104 M63 102 L56 99 M137 102 L144 99" fill="none" stroke="#b8456b" stroke-width="3" stroke-linecap="round"/>` },
  { id: 'scarf', name: 'マフラー', slot: 'neck', svg: scarf() },
  { id: 'lamp', name: 'ランプ', slot: 'room', spot: 'floorR', svg:
    `<g transform="translate(18 0)"><ellipse cx="345" cy="226" rx="24" ry="6" fill="#C9B6FF" stroke="#8a74c9" ${S}/>
     <path d="M345 224 L345 152" stroke="#8a74c9" stroke-width="4" stroke-linecap="round"/>
     <ellipse cx="345" cy="140" rx="34" ry="24" fill="#FFF3B0" opacity=".35"/>
     <path d="M320 152 L370 152 L359 124 L331 124 Z" fill="#FFE9A8" stroke="#d9a62b" ${S}/>
     <path d="M338 128 L336 150 M352 128 L354 150" stroke="#fff" stroke-width="3" opacity=".7"/></g>` },
  { id: 'rug', name: 'ふわふわラグ', slot: 'room', spot: 'rug', svg:
    `<ellipse cx="200" cy="214" rx="88" ry="21" fill="#FFC8DD" stroke="#d9577f" ${S}/>
     <ellipse cx="200" cy="214" rx="68" ry="14" fill="#FFE3EE" stroke="#f08fb0" stroke-width="2" stroke-dasharray="3 5"/>
     <ellipse cx="200" cy="214" rx="36" ry="7" fill="#FFC8DD" opacity=".7"/>` },
  { id: 'rainbowpic', name: 'にじのえ', slot: 'room', spot: 'wallL', svg: rainbow() },
  { id: 'clock', name: 'とけい', slot: 'room', spot: 'wallR', svg: clock() },
  { id: 'crown', name: 'おうかん', slot: 'head', svg:
    `<g transform="translate(0 6)"><path d="M74 68 L70 36 L86 52 L100 32 L114 52 L130 36 L126 68 Q100 74 74 68 Z" fill="#FFE27A" stroke="#c9962b" ${S}/>
     <path d="M75 62 Q100 68 125 62" fill="none" stroke="#c9962b" stroke-width="2"/>
     <circle cx="70" cy="36" r="4" fill="#FF8FB1" stroke="#c9962b" stroke-width="1.5"/><circle cx="100" cy="32" r="4.5" fill="#9CCBFF" stroke="#c9962b" stroke-width="1.5"/><circle cx="130" cy="36" r="4" fill="#FF8FB1" stroke="#c9962b" stroke-width="1.5"/>
     <circle cx="100" cy="60" r="3.5" fill="#FF8FB1" stroke="#c9962b" stroke-width="1.5"/></g>` },
];

const NS = 'xmlns="http://www.w3.org/2000/svg"';

export function roomSVG(roomEquipped = {}, chickMarkup = '') {
  const planks = [195, 218].map(y => `<path d="M0 ${y} H400" stroke="#d3ac78" stroke-width="2"/>`).join('')
    + [60, 150, 250, 340].map(x => `<path d="M${x} 170 V195 M${x + 45} 195 V218 M${x - 20} 218 V240" stroke="#d3ac78" stroke-width="2"/>`).join('');
  const worn = Object.values(roomEquipped).map(id => ITEMS.find(i => i.id === id))
    .filter(it => it && it.slot === 'room')
    .map(it => `<g class="room-item" data-item="${it.id}">${it.svg}</g>`).join('');
  return `<svg viewBox="0 0 400 240" ${NS} class="room">
  <rect width="400" height="170" fill="#FFF1E0"/>
  <g fill="#FFE4C7"><circle cx="30" cy="140" r="3"/><circle cx="130" cy="20" r="3"/><circle cx="270" cy="150" r="3"/><circle cx="375" cy="12" r="3"/></g>
  <rect x="155" y="52" width="90" height="72" rx="6" fill="#CFEBFF" stroke="#b9854f" stroke-width="4"/>
  <path d="M200 52 V124 M155 88 H245" stroke="#b9854f" stroke-width="3"/>
  <g fill="#fff"><circle cx="175" cy="75" r="6"/><circle cx="184" cy="76" r="5"/></g>
  <rect y="160" width="400" height="12" fill="#F2D2A9" stroke="#d3ac78" stroke-width="2"/>
  <rect y="172" width="400" height="68" fill="#EBCB9C"/>${planks}
  ${worn}
  <g transform="translate(110 60) scale(0.9)">${chickMarkup}</g>
</svg>`;
}

const SLOT_VIEW = { head: '40 0 120 90', face: '55 85 90 50', neck: '60 125 80 45' };

export function itemPreviewSVG(item) {
  let vb = SLOT_VIEW[item.slot] || '0 0 200 200';
  if (item.slot === 'room') {
    const b = ROOM_SPOTS[item.spot];
    vb = `${b.x - 6} ${b.y - 6} ${b.w + 12} ${b.h + 12}`;
  }
  return `<svg viewBox="${vb}" ${NS} class="item-preview" role="img" aria-label="${item.name}">${item.svg}</svg>`;
}
