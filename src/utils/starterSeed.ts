function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

export const HERO_CAFE_IMAGE = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 420">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#241712"/>
      <stop offset="55%" stop-color="#3E281D"/>
      <stop offset="100%" stop-color="#1C5E3A"/>
    </linearGradient>
    <radialGradient id="glow" cx="72%" cy="35%" r="55%">
      <stop offset="0%" stop-color="#D9A441" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="#D9A441" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="800" height="420" fill="url(#bg)"/>
  <rect width="800" height="420" fill="url(#glow)"/>
  <g fill="none" stroke="#F4EFE6" stroke-opacity="0.16" stroke-width="2">
    <circle cx="620" cy="210" r="145"/>
    <circle cx="620" cy="210" r="110"/>
    <path d="M80 340 Q280 270 460 330 T780 300"/>
  </g>
  <g transform="translate(545,125)">
    <path d="M25 55 h110 v55 a55 55 0 0 1 -110 0 z" fill="#F4EFE6" fill-opacity="0.92"/>
    <path d="M135 70 h22 a22 22 0 0 1 0 44 h-22" fill="none" stroke="#F4EFE6" stroke-opacity="0.92" stroke-width="11" stroke-linecap="round"/>
    <ellipse cx="80" cy="55" rx="55" ry="12" fill="#4A2E1B"/>
    <ellipse cx="80" cy="55" rx="34" ry="7" fill="#D9A441" fill-opacity="0.7"/>
    <path d="M55 25 c-8 -12 8 -20 0 -32 M85 20 c-8 -12 8 -20 0 -32 M110 28 c-8 -12 8 -20 0 -32" fill="none" stroke="#F4EFE6" stroke-opacity="0.65" stroke-width="4" stroke-linecap="round"/>
  </g>
</svg>
`);

export const ICED_LATTE_IMAGE = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
  <rect width="320" height="240" fill="#F4EFE6"/>
  <circle cx="160" cy="120" r="90" fill="#E6D8C5"/>
  <path d="M115 65 h90 l-10 125 h-70 z" fill="#FFFDF8" stroke="#6F4E37" stroke-width="4"/>
  <path d="M119 105 h82 l-7 82 h-68 z" fill="#C69C6D"/>
  <path d="M117 85 h86 l-2 22 h-82 z" fill="#6F4E37"/>
  <rect x="135" y="78" width="18" height="18" rx="3" fill="#FFF" fill-opacity="0.7"/>
  <rect x="165" y="82" width="16" height="16" rx="3" fill="#FFF" fill-opacity="0.65"/>
  <path d="M175 35 l-15 110" stroke="#1C5E3A" stroke-width="6" stroke-linecap="round"/>
</svg>
`);

export const MATCHA_LATTE_IMAGE = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
  <rect width="320" height="240" fill="#EEF4EC"/>
  <circle cx="160" cy="120" r="90" fill="#D8E7D3"/>
  <path d="M115 65 h90 l-10 125 h-70 z" fill="#FFFDF8" stroke="#1C5E3A" stroke-width="4"/>
  <path d="M119 110 h82 l-7 77 h-68 z" fill="#F5EFE2"/>
  <path d="M117 82 h86 l-2 30 h-82 z" fill="#2E7D4F"/>
  <path d="M178 35 l-14 115" stroke="#241712" stroke-width="6" stroke-linecap="round"/>
</svg>
`);

export const CROISSANT_IMAGE = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
  <rect width="320" height="240" fill="#F9F2E7"/>
  <circle cx="160" cy="125" r="88" fill="#EFE2CE"/>
  <ellipse cx="160" cy="135" rx="82" ry="42" fill="#D99B4E" stroke="#8A5220" stroke-width="4"/>
  <path d="M110 105 q50 -25 100 0 M130 98 v68 M190 98 v68 M160 93 v78" fill="none" stroke="#8A5220" stroke-width="4" stroke-linecap="round"/>
</svg>
`);

export const BASIL_STIRFRY_IMAGE = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
  <rect width="320" height="240" fill="#F4EFE6"/>
  <circle cx="160" cy="125" r="90" fill="#FFFDF8" stroke="#C8BCA8" stroke-width="5"/>
  <circle cx="135" cy="130" r="38" fill="#FFF"/>
  <circle cx="182" cy="125" r="34" fill="#A0522D"/>
  <circle cx="170" cy="108" r="14" fill="#FFF"/>
  <circle cx="170" cy="108" r="7" fill="#F59E0B"/>
  <ellipse cx="195" cy="140" rx="10" ry="6" fill="#1C5E3A"/>
  <ellipse cx="176" cy="146" rx="9" ry="5" fill="#1C5E3A"/>
</svg>
`);
