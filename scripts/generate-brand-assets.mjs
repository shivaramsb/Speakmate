// Generates every app icon / splash image from one design. Run after changing the design:
//   npm run brand
// Design: two overlapping speech bubbles (white = you, coral = your partner) on deep teal.
import { mkdirSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

export const BRAND = {
  teal: '#0E7C7B',
  coral: '#FF6F59',
  white: '#FFFFFF',
};

// Bubble shapes on a 1024 canvas, centred on (512, 512).
// White bubble (upper left, tail down-left) and coral bubble (lower right, tail down-right).
const WHITE_BUBBLE = `
  <rect x="222" y="244" width="410" height="300" rx="135"/>
  <path d="M300 500 L264 612 L410 536 Z" stroke-width="24" stroke-linejoin="round"/>`;
const CORAL_BUBBLE = `
  <rect x="402" y="452" width="400" height="290" rx="130"/>
  <path d="M724 700 L766 798 L632 735 Z" stroke-width="24" stroke-linejoin="round"/>`;

/** The two-bubble mark. `gap` is drawn around the coral bubble to separate it from the white one. */
function mark({ scale, gapColor, white = BRAND.white, coral = BRAND.coral }) {
  return `
  <g transform="translate(512 512) scale(${scale}) translate(-520 -527)">
    <g fill="${white}" stroke="${white}">${WHITE_BUBBLE}</g>
    <g fill="${gapColor}" stroke="${gapColor}" stroke-width="44" stroke-linejoin="round">${CORAL_BUBBLE}</g>
    <g fill="${coral}" stroke="${coral}">${CORAL_BUBBLE}</g>
  </g>`;
}

/** Single-colour version for Android themed icons: the gap is cut out with a mask. */
function monochromeMark(scale) {
  return `
  <defs>
    <mask id="gap">
      <rect width="1024" height="1024" fill="white"/>
      <g fill="black" stroke="black" stroke-width="44" stroke-linejoin="round">${CORAL_BUBBLE}</g>
    </mask>
  </defs>
  <g transform="translate(512 512) scale(${scale}) translate(-520 -527)">
    <g fill="white" stroke="white" mask="url(#gap)">${WHITE_BUBBLE}</g>
    <g fill="white" stroke="white">${CORAL_BUBBLE}</g>
  </g>`;
}

const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${body}</svg>`;
const background = (radius = 0) => `<rect width="1024" height="1024" rx="${radius}" fill="${BRAND.teal}"/>`;

function render(svgText, size, path) {
  const png = new Resvg(svgText, { fitTo: { mode: 'width', value: size } }).render().asPng();
  writeFileSync(path, png);
  console.log(`${path} (${size}x${size})`);
}

mkdirSync('assets/brand', { recursive: true });

// Full icon (stores round the corners themselves).
const fullIcon = svg(background() + mark({ scale: 0.9, gapColor: BRAND.teal }));
writeFileSync('assets/brand/icon.svg', fullIcon);
render(fullIcon, 1024, 'assets/images/icon.png');

// Android adaptive icon: the launcher masks it to a circle/squircle, so the mark is kept inside the
// central safe zone (about 61% of the canvas).
render(svg(background()), 512, 'assets/images/android-icon-background.png');
render(svg(mark({ scale: 0.64, gapColor: BRAND.teal })), 512, 'assets/images/android-icon-foreground.png');
render(svg(monochromeMark(0.64)), 432, 'assets/images/android-icon-monochrome.png');

// Splash: just the mark, shown on a teal background (set in app.json).
render(svg(mark({ scale: 1, gapColor: BRAND.teal })), 512, 'assets/images/splash-icon.png');

// Web favicon: rounded square.
render(svg(background(220) + mark({ scale: 0.92, gapColor: BRAND.teal })), 48, 'assets/images/favicon.png');

// Website (docs/) icon: rounded square.
render(svg(background(220) + mark({ scale: 0.92, gapColor: BRAND.teal })), 128, 'docs/icon.png');

// Android status-bar notification icon: all white on transparent (Android tints it).
render(svg(monochromeMark(1)), 96, 'assets/images/notification-icon.png');
