import { RANK_LABELS } from '../engine/constants.js';

const FACE_CACHE = new Map();
const BACK_CACHE = new Map();

function suitColor(suit, fourColor) {
  if (fourColor) {
    if (suit === 'spades') return '#182128';
    if (suit === 'hearts') return '#d42030';
    if (suit === 'diamonds') return '#0a65d1';
    return '#137c36';
  }
  return suit === 'hearts' || suit === 'diamonds' ? '#cf222e' : '#182128';
}

// Centered in a 24x24 viewBox
export function getSuitPath(suit) {
  switch (suit) {
    case 'hearts':
      return 'M12 21.2C11.1 20.4 3 14.3 3 8.4C3 5.2 5.4 3 8.3 3C10 3 11.3 3.9 12 5C12.7 3.9 14 3 15.7 3C18.6 3 21 5.2 21 8.4C21 14.3 12.9 20.4 12 21.2Z';
    case 'diamonds':
      return 'M12 2.2L20.5 12L12 21.8L3.5 12Z';
    case 'spades':
      return 'M12 2.1C12 2.1 4 8.2 4 13.3C4 16 6 17.8 8.4 17.8C9.8 17.8 10.9 17.1 11.4 16.3L10.2 21.4H13.8L12.6 16.3C13.1 17.1 14.2 17.8 15.6 17.8C18 17.8 20 16 20 13.3C20 8.2 12 2.1 12 2.1Z';
    case 'clubs':
    default:
      return 'M12 2.6C9.4 2.6 7.4 4.6 7.4 7.1C7.4 8.1 7.8 9 8.4 9.7C7.9 9.4 7.2 9.2 6.5 9.2C4.2 9.2 2.4 11 2.4 13.2C2.4 15.4 4.2 17.2 6.5 17.2C8.3 17.2 9.9 16 10.4 14.4L9.4 21.4H14.6L13.6 14.4C14.1 16 15.7 17.2 17.5 17.2C19.8 17.2 21.6 15.4 21.6 13.2C21.6 11 19.8 9.2 17.5 9.2C16.8 9.2 16.1 9.4 15.6 9.7C16.2 9 16.6 8.1 16.6 7.1C16.6 4.6 14.6 2.6 12 2.6Z';
  }
}

function pip(suit, color, cx, cy, size, rotate = 0) {
  const half = size / 2;
  const tx = cx - half;
  const ty = cy - half;
  const tf = rotate
    ? `transform="translate(${tx.toFixed(1)} ${ty.toFixed(1)}) rotate(${rotate} ${half} ${half}) scale(${(size / 24).toFixed(3)})"`
    : `transform="translate(${tx.toFixed(1)} ${ty.toFixed(1)}) scale(${(size / 24).toFixed(3)})"`;
  return `<path d="${getSuitPath(suit)}" fill="${color}" ${tf}/>`;
}

// Standard pip layout coords inside card viewBox (0 0 100 140), safe below jumbo top strip
const PIP_LAYOUTS = {
  1: [[50, 82, 44, 0]],
  2: [[50, 56, 20, 0], [50, 108, 20, 180]],
  3: [[50, 52, 18, 0], [50, 82, 18, 0], [50, 112, 18, 180]],
  4: [[30, 56, 18, 0], [70, 56, 18, 0], [30, 108, 18, 180], [70, 108, 18, 180]],
  5: [[30, 54, 18, 0], [70, 54, 18, 0], [50, 82, 18, 0], [30, 110, 18, 180], [70, 110, 18, 180]],
  6: [[30, 53, 18, 0], [70, 53, 18, 0], [30, 82, 18, 0], [70, 82, 18, 0], [30, 111, 18, 180], [70, 111, 18, 180]],
  7: [[30, 53, 17, 0], [70, 53, 17, 0], [50, 67, 17, 0], [30, 82, 17, 0], [70, 82, 17, 0], [30, 111, 17, 180], [70, 111, 17, 180]],
  8: [[30, 51, 16, 0], [70, 51, 16, 0], [50, 66, 16, 0], [30, 82, 16, 0], [70, 82, 16, 0], [50, 98, 16, 180], [30, 113, 16, 180], [70, 113, 16, 180]],
  9: [[29, 51, 15.5, 0], [71, 51, 15.5, 0], [29, 72, 15.5, 0], [71, 72, 15.5, 0], [50, 82, 15.5, 0], [29, 93, 15.5, 180], [71, 93, 15.5, 180], [29, 114, 15.5, 180], [71, 114, 15.5, 180]],
  10: [[29, 50, 15, 0], [71, 50, 15, 0], [50, 61, 15, 0], [29, 71, 15, 0], [71, 71, 15, 0], [29, 93, 15, 180], [71, 93, 15, 180], [50, 103, 15, 180], [29, 114, 15, 180], [71, 114, 15, 180]],
};

function renderCourtArt(rank, suit, color) {
  const isRed = suit === 'hearts' || suit === 'diamonds';
  const robe = isRed ? '#b6202a' : '#20374d';
  const robeAlt = isRed ? '#d99b26' : '#c7972d';
  const accent = isRed ? '#274667' : '#a92c34';
  const skin = '#f5d4b1';

  const crown =
    rank === 13
      ? `<path d="M-12 -14 L-10 -24 L-4 -18 L0 -26 L4 -18 L10 -24 L12 -14 Z" fill="#f0c243" stroke="#7c560d" stroke-width="1.2"/>`
      : rank === 12
        ? `<path d="M-11 -14 L-8 -22 L-3 -17 L0 -23 L3 -17 L8 -22 L11 -14 Z" fill="#f5cf5e" stroke="#7c560d" stroke-width="1.1"/><circle cx="0" cy="-24" r="1.8" fill="${color}"/>`
        : `<path d="M-11 -15 C-11 -23 11 -23 11 -15 Z" fill="${accent}" stroke="#7c560d" stroke-width="1.2"/><rect x="-12" y="-16" width="24" height="3.5" rx="1.6" fill="#f0c243"/>`;

  const prop =
    rank === 13
      ? `<line x1="15" y1="-2" x2="15" y2="-25" stroke="#8597a8" stroke-width="2.4" stroke-linecap="round"/><line x1="11" y1="-9" x2="19" y2="-9" stroke="#e5b334" stroke-width="2.6" stroke-linecap="round"/>`
      : rank === 12
        ? `<line x1="15" y1="0" x2="15" y2="-20" stroke="#2d7d46" stroke-width="1.8" stroke-linecap="round"/><circle cx="15" cy="-21" r="4.2" fill="#e64652"/><circle cx="15" cy="-21" r="1.7" fill="#ffd966"/>`
        : `<line x1="15" y1="2" x2="15" y2="-24" stroke="#6c4d1f" stroke-width="2"/><path d="M15 -28 L19 -19 L15 -21 L11 -19 Z" fill="#9fb0be"/>`;

  const bust = `
    <path d="M-17 0 C-17 -8 -10 -12 0 -12 C10 -12 17 -8 17 0 Z" fill="${robe}" stroke="${robeAlt}" stroke-width="1.4"/>
    <path d="M-8 0 L0 -9 L8 0 Z" fill="${accent}" opacity="0.9"/>
    <ellipse cx="0" cy="-11" rx="7.6" ry="8.4" fill="${skin}" stroke="#a0744e" stroke-width="0.9"/>
    <path d="M-5 -10 Q0 -7 5 -10" fill="none" stroke="#9b6c46" stroke-width="0.9" stroke-linecap="round"/>
    <circle cx="-2.6" cy="-12.5" r="1" fill="#1e2428"/>
    <circle cx="2.6" cy="-12.5" r="1" fill="#1e2428"/>
    ${crown}
    ${prop}
  `;

  return `
    <rect x="14" y="49" width="72" height="80" rx="6" fill="#fcfaf2" stroke="${robeAlt}" stroke-width="1.6"/>
    <rect x="17" y="52" width="66" height="74" rx="4" fill="none" stroke="${color}" stroke-width="0.7" opacity="0.4"/>
    <line x1="17" y1="89" x2="83" y2="89" stroke="${robeAlt}" stroke-width="1" opacity="0.55"/>
    <g transform="translate(50 88)">${bust}</g>
    <g transform="translate(50 90) rotate(180)">${bust}</g>
    ${pip(suit, color, 28, 62, 12.5)}
    ${pip(suit, color, 72, 116, 12.5, 180)}
  `;
}

export function getCardFaceSvg(suit, rank, { fourColor = false } = {}) {
  const key = `${suit}-${rank}-${fourColor ? 4 : 2}`;
  const cached = FACE_CACHE.get(key);
  if (cached) return cached;

  const color = suitColor(suit, fourColor);
  const label = RANK_LABELS[rank];
  const isTen = rank === 10;

  let centerArt = '';
  if (rank >= 11) {
    centerArt = renderCourtArt(rank, suit, color);
  } else if (rank === 1 && suit === 'spades') {
    // Classic ornate Ace of Spades emblem
    centerArt = `
      <circle cx="50" cy="84" r="28" fill="none" stroke="#1d2b36" stroke-width="1.2" opacity="0.22"/>
      ${pip('spades', color, 50, 84, 52)}
    `;
  } else {
    centerArt = PIP_LAYOUTS[rank]
      .map(([cx, cy, size, rot]) => pip(suit, color, cx, cy, size, rot))
      .join('');
  }

  // Jumbo top header strip + compact left mini-pip so Draw 3 fanned cards show full rank & suit
  const svg = `<svg viewBox="0 0 100 140" xmlns="http://www.w3.org/2000/svg">
    <rect x="0.8" y="0.8" width="98.4" height="138.4" rx="8" fill="#fbfcfd" stroke="#cfd7de" stroke-width="1.4"/>
    <rect x="2.2" y="2.2" width="95.6" height="135.6" rx="6.6" fill="none" stroke="#ffffff" stroke-width="1.2"/>
    <text x="${isTen ? '5' : '11'}" y="28" font-family="Segoe UI, Arial, sans-serif" font-size="${isTen ? '26' : '30'}" font-weight="800" letter-spacing="${isTen ? '-2.2' : '0'}" fill="${color}">${label}</text>
    ${pip(suit, color, isTen ? 18.5 : 19.5, 40, 12.5)}
    ${pip(suit, color, 78, 19.5, 25)}
    ${centerArt}
  </svg>`;

  FACE_CACHE.set(key, svg);
  return svg;
}

export function getCardBackSvg(styleId = 'msc-blue') {
  const cached = BACK_CACHE.get(styleId);
  if (cached) return cached;

  let svg;
  if (styleId === 'crimson') {
    svg = `<svg viewBox="0 0 100 140" xmlns="http://www.w3.org/2000/svg">
      <rect x="1" y="1" width="98" height="138" rx="8" fill="#ffffff" stroke="#d5dce2" stroke-width="1.5"/>
      <rect x="7" y="7" width="86" height="126" rx="5" fill="#9c1f2e"/>
      <rect x="11" y="11" width="78" height="118" rx="3" fill="none" stroke="#f7d57e" stroke-width="1.5"/>
      <path d="M50 18 L82 70 L50 122 L18 70 Z" fill="none" stroke="#f7d57e" stroke-width="1.6"/>
      <path d="M50 32 L72 70 L50 108 L28 70 Z" fill="#b72a3a" stroke="#fff3c9" stroke-width="1"/>
      <circle cx="50" cy="70" r="10" fill="#f7d57e" opacity="0.9"/>
      <path d="M50 61 L56 70 L50 79 L44 70 Z" fill="#9c1f2e"/>
    </svg>`;
  } else if (styleId === 'castle') {
    svg = `<svg viewBox="0 0 100 140" xmlns="http://www.w3.org/2000/svg">
      <rect x="1" y="1" width="98" height="138" rx="8" fill="#ffffff" stroke="#d5dce2" stroke-width="1.5"/>
      <rect x="7" y="7" width="86" height="126" rx="5" fill="#1b4372"/>
      <rect x="7" y="42" width="86" height="58" fill="#3a6ea5" opacity="0.72"/>
      <rect x="7" y="70" width="86" height="30" fill="#76a8c7" opacity="0.55"/>
      <circle cx="72" cy="30" r="11" fill="#fff4c4" opacity="0.92"/>
      <path d="M7 98 Q35 84 93 96 L93 133 L7 133 Z" fill="#1f5437"/>
      <rect x="26" y="64" width="48" height="42" fill="#e6e9ef"/>
      <rect x="22" y="50" width="14" height="56" fill="#d4dae4"/>
      <rect x="64" y="50" width="14" height="56" fill="#d4dae4"/>
      <rect x="42" y="42" width="16" height="64" fill="#eef1f6"/>
      <polygon points="20,50 29,30 38,50" fill="#a82c3a"/>
      <polygon points="62,50 71,30 80,50" fill="#a82c3a"/>
      <polygon points="39,42 50,18 61,42" fill="#8f2230"/>
      <path d="M44 106 L44 90 Q50 82 56 90 L56 106 Z" fill="#2b2623"/>
      <rect x="7" y="7" width="86" height="126" rx="5" fill="none" stroke="#f5dfa0" stroke-width="1.4" opacity="0.6"/>
    </svg>`;
  } else if (styleId === 'beach') {
    svg = `<svg viewBox="0 0 100 140" xmlns="http://www.w3.org/2000/svg">
      <rect x="1" y="1" width="98" height="138" rx="8" fill="#ffffff" stroke="#d5dce2" stroke-width="1.5"/>
      <rect x="7" y="7" width="86" height="126" rx="5" fill="#1e88c7"/>
      <rect x="7" y="40" width="86" height="36" fill="#6cc0e3" opacity="0.65"/>
      <circle cx="70" cy="34" r="14" fill="#ffd166"/>
      <rect x="7" y="74" width="86" height="26" fill="#0077b6"/>
      <path d="M7 96 Q50 84 93 102 L93 133 L7 133 Z" fill="#f4d58d"/>
      <path d="M26 112 Q32 76 42 52" fill="none" stroke="#6f4518" stroke-width="6" stroke-linecap="round"/>
      <path d="M42 52 Q24 44 14 58 M42 52 Q36 32 20 34 M42 52 Q58 34 72 42 M42 52 Q62 54 68 68" fill="none" stroke="#2d8a4e" stroke-width="5" stroke-linecap="round"/>
      <rect x="7" y="7" width="86" height="126" rx="5" fill="none" stroke="#ffffff" stroke-width="1.2" opacity="0.5"/>
    </svg>`;
  } else if (styleId === 'botanical') {
    svg = `<svg viewBox="0 0 100 140" xmlns="http://www.w3.org/2000/svg">
      <rect x="1" y="1" width="98" height="138" rx="8" fill="#ffffff" stroke="#d5dce2" stroke-width="1.5"/>
      <rect x="7" y="7" width="86" height="126" rx="5" fill="#175941"/>
      <rect x="12" y="12" width="76" height="116" rx="3" fill="none" stroke="#a6e3be" stroke-width="1.2" opacity="0.7"/>
      <path d="M50 116 Q48 66 50 24" fill="none" stroke="#bfead1" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M50 96 Q24 88 26 66 Q44 74 50 96 Z" fill="#3fa370"/>
      <path d="M50 96 Q76 88 74 66 Q56 74 50 96 Z" fill="#3fa370"/>
      <path d="M50 68 Q26 60 30 38 Q46 48 50 68 Z" fill="#63c291"/>
      <path d="M50 68 Q74 60 70 38 Q54 48 50 68 Z" fill="#63c291"/>
      <circle cx="50" cy="24" r="5" fill="#f3d67a"/>
    </svg>`;
  } else if (styleId === 'midnight') {
    svg = `<svg viewBox="0 0 100 140" xmlns="http://www.w3.org/2000/svg">
      <rect x="1" y="1" width="98" height="138" rx="8" fill="#ffffff" stroke="#d5dce2" stroke-width="1.5"/>
      <rect x="7" y="7" width="86" height="126" rx="5" fill="#10253c"/>
      <polygon points="7,7 93,7 7,133" fill="#0b1a2b" opacity="0.5"/>
      <rect x="12" y="12" width="76" height="116" rx="3" fill="none" stroke="#e4bc5b" stroke-width="1.4"/>
      <circle cx="50" cy="70" r="24" fill="none" stroke="#e4bc5b" stroke-width="1.4"/>
      <circle cx="50" cy="70" r="16" fill="none" stroke="#e4bc5b" stroke-width="0.9" stroke-dasharray="3 3"/>
      <polygon points="50,48 55,63 70,63 58,72 62,87 50,78 38,87 42,72 30,63 45,63" fill="#e4bc5b"/>
      <circle cx="25" cy="28" r="2" fill="#fff0ba"/>
      <circle cx="76" cy="32" r="1.7" fill="#fff0ba"/>
      <circle cx="26" cy="112" r="1.7" fill="#fff0ba"/>
      <circle cx="74" cy="108" r="2" fill="#fff0ba"/>
    </svg>`;
  } else {
    // Default: Windows 10/11 Microsoft Solitaire Collection Blue
    svg = `<svg viewBox="0 0 100 140" xmlns="http://www.w3.org/2000/svg">
      <rect x="1" y="1" width="98" height="138" rx="8" fill="#ffffff" stroke="#d5dce2" stroke-width="1.5"/>
      <rect x="6.5" y="6.5" width="87" height="127" rx="5" fill="#1352a4"/>
      <polygon points="6.5,6.5 93.5,6.5 6.5,133.5" fill="#1a67cf" opacity="0.55"/>
      <polygon points="93.5,6.5 93.5,133.5 6.5,133.5" fill="#0b3268" opacity="0.45"/>
      <rect x="11" y="11" width="78" height="118" rx="3" fill="none" stroke="rgba(255,255,255,0.52)" stroke-width="1.2"/>
      <path d="M50 22 L78 70 L50 118 L22 70 Z" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.48)" stroke-width="1.3"/>
      <path d="M50 38 L67 70 L50 102 L33 70 Z" fill="none" stroke="#8fd3ff" stroke-width="1.3"/>
      <circle cx="50" cy="70" r="11" fill="rgba(255,255,255,0.16)" stroke="#ffffff" stroke-width="1.2"/>
      <path d="M50 61 L56 70 L50 79 L44 70 Z" fill="#ffffff"/>
    </svg>`;
  }

  BACK_CACHE.set(styleId, svg);
  return svg;
}
