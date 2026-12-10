// ひよこ（オリジナルキャラクター）SVG
// 座標系: viewBox 0 0 200 200。体の中心 (100,120)、頭のてっぺん y≈62、目 y=108、くちばし y=122、首まわり y≈150
// アイテムの slot: head（頭の上 100,62 付近）/ face（目の高さ）/ neck（y≈150）

export const GROWTH_STEPS = [0, 10, 25, 50, 100, 200];
export const STAGE_NAMES = ['たまごから でたて', 'ちびひよこ', 'げんきひよこ', 'もふもふひよこ', 'おおきいひよこ', 'きらきらひよこ'];

export function growthStage(fedCount) {
  let s = 0;
  GROWTH_STEPS.forEach((v, i) => { if (fedCount >= v) s = i; });
  return s;
}

const BODY = '#FFD84D';
const BODY_DARK = '#F2B81F';
const BEAK = '#FF9A3C';

function tuft(stage) {
  const n = stage >= 4 ? 3 : stage >= 2 ? 2 : 1;
  const parts = [];
  const xs = n === 1 ? [100] : n === 2 ? [94, 106] : [90, 100, 110];
  xs.forEach((x, i) => {
    const lean = (x - 100) * 0.9;
    const h = n === 3 && i === 1 ? 22 : 17;
    parts.push(`<path d="M${x - 4} 66 Q${x + lean - 2} ${66 - h} ${x + lean + 3} ${66 - h - 2} Q${x + lean / 2 + 2} ${62 - h / 2} ${x + 4} 66 Z" fill="${BODY_DARK}"/>`);
  });
  return parts.join('');
}

function eyes(mood) {
  if (mood === 'happy') {
    return `<path d="M73 110 Q80 101 87 110" class="eye-line"/><path d="M113 110 Q120 101 127 110" class="eye-line"/>`;
  }
  if (mood === 'cry') {
    return `<path d="M73 106 Q80 113 87 106" class="eye-line"/><path d="M113 106 Q120 113 127 106" class="eye-line"/>
      <g class="tears"><path class="tear t1" d="M79 114 q-4 8 0 11 q4 -3 0 -11z"/><path class="tear t2" d="M121 114 q-4 8 0 11 q4 -3 0 -11z"/></g>`;
  }
  return `<g class="eyes-open"><ellipse cx="80" cy="108" rx="6" ry="7" fill="#3a2a1a"/><ellipse cx="120" cy="108" rx="6" ry="7" fill="#3a2a1a"/>
    <circle cx="82" cy="105" r="2" fill="#fff"/><circle cx="122" cy="105" r="2" fill="#fff"/></g>`;
}

function beak(mood) {
  if (mood === 'eat' || mood === 'happy') {
    return `<path d="M91 119 L100 114 L109 119 Z" fill="${BEAK}"/><path d="M92 122 L100 130 L108 122 Z" fill="#E8772A"/>`;
  }
  if (mood === 'cry') {
    return `<path d="M92 124 L100 117 L108 124 L100 129 Z" fill="${BEAK}"/>`;
  }
  return `<path d="M91 120 L100 114 L109 120 L100 127 Z" fill="${BEAK}"/>`;
}

/**
 * @param {object} o
 * @param {number} o.stage 0..5
 * @param {'normal'|'happy'|'cry'|'eat'} o.mood
 * @param {object} o.equipped { head, face, neck } アイテムID
 * @param {object} o.items ID→アイテム定義
 */
export function chickSVG({ stage = 0, mood = 'normal', equipped = {}, items = {} } = {}) {
  const scale = [0.72, 0.8, 0.86, 0.92, 0.97, 1][stage] ?? 1;
  const ty = (1 - scale) * 190; // 足元をそろえる
  const tx = (1 - scale) * 100;
  const shell = stage === 0
    ? `<path d="M44 150 L56 140 L66 152 L78 140 L90 152 L100 140 L110 152 L122 140 L134 152 L144 140 L156 150 Q156 186 100 188 Q44 186 44 150 Z" fill="#FFF8EA" stroke="#E9D9B8" stroke-width="2"/>`
    : '';
  const tail = stage >= 4
    ? `<path d="M155 140 Q182 128 178 112 Q170 128 158 128 Z" fill="${BODY_DARK}"/>`
    : '';
  const star = stage >= 5
    ? `<path class="chest-star" d="M100 150 l3 6 7 1 -5 5 1 7 -6 -3 -6 3 1 -7 -5 -5 7 -1z" fill="#FFF3A6" stroke="#F2B81F" stroke-width="1.5"/>`
    : '';
  const cheek = stage >= 1 ? 'opacity="0.75"' : 'opacity="0.45"';
  const wear = (slot) => {
    const id = equipped?.[slot];
    const it = id && items[id];
    return it ? `<g class="wear wear-${slot}" data-item="${id}">${it.svg}</g>` : '';
  };
  return `<svg class="chick mood-${mood} stage-${stage}" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="ひよこ">
  <ellipse cx="100" cy="192" rx="${52 * scale}" ry="6" fill="rgba(0,0,0,.12)"/>
  <g transform="translate(${tx} ${ty}) scale(${scale})">
   <g class="chick-body">
    ${tail}
    <g class="feet"><path d="M82 172 l-8 12 M82 172 l0 13 M82 172 l8 12" stroke="${BEAK}" stroke-width="4" stroke-linecap="round"/>
      <path d="M118 172 l-8 12 M118 172 l0 13 M118 172 l8 12" stroke="${BEAK}" stroke-width="4" stroke-linecap="round"/></g>
    ${tuft(stage)}
    <ellipse cx="100" cy="120" rx="62" ry="58" fill="${BODY}"/>
    <ellipse cx="88" cy="96" rx="26" ry="16" fill="#FFF0A0" opacity=".7"/>
    <path class="wing wing-l" d="M42 122 Q26 138 40 156 Q52 150 54 132 Z" fill="${BODY_DARK}"/>
    <path class="wing wing-r" d="M158 122 Q174 138 160 156 Q148 150 146 132 Z" fill="${BODY_DARK}"/>
    <ellipse cx="68" cy="124" rx="9" ry="6" fill="#FF9EAA" ${cheek}/>
    <ellipse cx="132" cy="124" rx="9" ry="6" fill="#FF9EAA" ${cheek}/>
    ${eyes(mood)}
    ${beak(mood)}
    ${star}
    ${shell}
    ${wear('neck')}${wear('face')}${wear('head')}
   </g>
  </g>
</svg>`;
}
