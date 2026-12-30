// DTD: Derp Theft Dorpu's public art: a Florida sunset over a lake, with
// palms, the skyline, a wheel and I-4. Drawn in SVG, so the title screen,
// Coming Soon and the Derp Land card share it without any picture files.

import { html, svg, type SVGTemplateResult, type TemplateResult } from "lit";

/** The title's art: a Florida sunset over a lake, palms, a wheel, I-4. */
export function sunset(): TemplateResult {
  return html`<div class="dp-art" aria-hidden="true">
    <svg viewBox="0 0 1200 700" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="dp-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#1b1030" />
          <stop offset="0.38" stop-color="#5a1f5c" />
          <stop offset="0.62" stop-color="#e2547a" />
          <stop offset="0.8" stop-color="#ff9a5a" />
          <stop offset="1" stop-color="#ffd27a" />
        </linearGradient>
        <linearGradient id="dp-lake" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#ff8d6a" />
          <stop offset="1" stop-color="#3a1840" />
        </linearGradient>
      </defs>
      <rect width="1200" height="700" fill="url(#dp-sky)" />
      <circle cx="760" cy="455" r="120" fill="#ffd98a" opacity="0.95" />
      ${[0, 1, 2, 3, 4].map(
        (i) =>
          svg`<rect x="600" y=${432 + i * 16} width="320" height=${4 + i} fill="#e2547a" opacity="0.85" />`,
      )}
      <g fill="#24102e">
        <rect x="120" y="330" width="38" height="190" />
        <rect x="168" y="290" width="54" height="230" />
        <rect x="232" y="360" width="30" height="160" />
        <rect x="272" y="250" width="46" height="270" />
        <polygon points="272,250 295,214 318,250" />
        <rect x="330" y="310" width="40" height="210" />
        <rect x="380" y="380" width="60" height="140" />
        <circle
          cx="1010"
          cy="380"
          r="110"
          fill="none"
          stroke="#24102e"
          stroke-width="7"
        />
        ${Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2;
          return svg`<line x1="1010" y1="380" x2=${1010 + Math.cos(a) * 110} y2=${380 + Math.sin(a) * 110} stroke="#24102e" stroke-width="3" />
            <rect x=${1002 + Math.cos(a) * 110} y=${374 + Math.sin(a) * 110} width="16" height="13" rx="3" />`;
        })}
        <polygon points="990,520 1010,380 1030,520" />
        <rect x="0" y="505" width="1200" height="16" />
        ${[40, 160, 320, 480, 640, 800, 960, 1120].map(
          (x) => svg`<rect x=${x} y="521" width="14" height="40" />`,
        )}
      </g>
      <rect y="561" width="1200" height="139" fill="url(#dp-lake)" />
      ${palm(70, 700, 1.15)} ${palm(520, 700, 0.9)} ${palm(1150, 700, 1.3)}
      ${palm(860, 700, 0.7)}
    </svg>
  </div>`;
}

function palm(x: number, y: number, s: number): SVGTemplateResult {
  const top = y - 330 * s;
  const fronds = [-2.6, -2.1, -1.5, -0.9, -0.4, 0.15];
  return svg`<g fill="#160a1c" stroke="#160a1c">
    <path d="M${x} ${y} Q ${x + 30 * s} ${y - 170 * s} ${x + 12 * s} ${top}" fill="none" stroke-width=${14 * s} stroke-linecap="round" />
    ${fronds.map((a) => {
      const ex = x + 12 * s + Math.cos(a) * 130 * s;
      const ey = top + Math.sin(a) * 60 * s + 40 * s;
      return svg`<path d="M${x + 12 * s} ${top} Q ${(x + 12 * s + ex) / 2} ${top - 40 * s} ${ex} ${ey}" fill="none" stroke-width=${9 * s} stroke-linecap="round" />`;
    })}
  </g>`;
}
