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

// Google's official "G" for the "Continue with Google" button (from Google's sign-in branding guidelines).
const googleG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
</svg>`;
render(googleG, 60, 'assets/images/google-g.png');

// "Friends" tab icon (template image: the tab bar recolours it), at 1x/2x/3x like the other tab icons.
for (const [suffix, size] of [['', 24], ['@2x', 48], ['@3x', 72]]) {
  render(svg(monochromeMark(1.1)), size, `assets/images/tabIcons/friends${suffix}.png`);
}
