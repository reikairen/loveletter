/**
 * Original enamel portraits for the ten letters, plus the card back.
 * These are drawings made of shapes. They are not Nintendo artwork.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dir = resolve(root, 'public', 'art');

const sheet = (title, inner) => `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 320" role="img">
  <title>${title}</title>
  <rect width="240" height="320" fill="#12383f"/>
  <ellipse cx="120" cy="156" rx="96" ry="112" fill="#0e2c31"/>
  <ellipse cx="120" cy="138" rx="72" ry="80" fill="none" stroke="#c6a15a" stroke-width="1.6" opacity="0.9"/>
  ${inner}
</svg>
`;

const portraits = {
  spy: sheet(
    'Sheik',
    `
    <path d="M58 118 C70 40 170 40 182 118 L168 250 L72 250 Z" fill="#1b2744"/>
    <path d="M78 86 C96 48 150 46 168 90 L150 78 L120 96 L92 76 Z" fill="#e6c36a"/>
    <ellipse cx="120" cy="128" rx="38" ry="42" fill="#e4c09a"/>
    <path d="M82 124 H158 L150 176 H90 Z" fill="#f4efe4"/>
    <path d="M96 112 H112" stroke="#1b2744" stroke-width="3"/>
    <path d="M128 112 H144" stroke="#1b2744" stroke-width="3"/>
    <polygon points="120,78 128,92 120,106 112,92" fill="#9d3140"/>
    <path d="M70 188 H170 L160 268 H80 Z" fill="#243456"/>
    <path d="M150 150 L188 168 L176 196 L142 176 Z" fill="#e4c09a"/>
    `,
  ),
  guard: sheet(
    'Link',
    `
    <polygon points="78,108 120,36 162,108" fill="#2f6b3a"/>
    <rect x="92" y="78" width="56" height="18" fill="#e6c36a"/>
    <ellipse cx="120" cy="132" rx="36" ry="40" fill="#e2b48a"/>
    <path d="M86 120 C90 150 100 156 108 140" fill="#e6c36a"/>
    <path d="M154 120 C150 150 140 156 132 140" fill="#e6c36a"/>
    <circle cx="106" cy="128" r="3" fill="#1c140c"/>
    <circle cx="134" cy="128" r="3" fill="#1c140c"/>
    <path d="M78 176 H162 L154 286 H86 Z" fill="#2f6b3a"/>
    <path d="M108 176 H132 L126 210 H114 Z" fill="#e2b48a"/>
    <rect x="90" y="214" width="60" height="10" fill="#6b3a22"/>
    <circle cx="62" cy="210" r="22" fill="#8a6a3a" stroke="#e6c27a" stroke-width="3"/>
    <circle cx="62" cy="210" r="8" fill="#c6a15a"/>
    <path d="M176 150 V250" stroke="#d7d2c8" stroke-width="4"/>
    <path d="M164 162 H188" stroke="#c6a15a" stroke-width="4"/>
    `,
  ),
  priest: sheet(
    'Impa',
    `
    <circle cx="120" cy="78" r="22" fill="#f4efe4"/>
    <path d="M78 100 C90 70 150 70 162 100 L170 150 L70 150 Z" fill="#f4efe4"/>
    <ellipse cx="120" cy="132" rx="34" ry="38" fill="#c9a27a"/>
    <path d="M96 124 H110" stroke="#1c140c" stroke-width="2"/>
    <path d="M130 124 H144" stroke="#1c140c" stroke-width="2"/>
    <path d="M108 152 H132" stroke="#1c140c" stroke-width="2"/>
    <polygon points="120,86 126,96 120,106 114,96" fill="#9d3140"/>
    <path d="M64 168 H176 L166 292 H74 Z" fill="#f4efe4"/>
    <path d="M108 168 H132 L138 292 H102 Z" fill="#9d3140"/>
    <path d="M70 190 H170" stroke="#9d3140" stroke-width="6"/>
    `,
  ),
  baron: sheet(
    'Ganondorf',
    `
    <path d="M52 150 C48 40 196 36 188 150 L176 96 L150 70 L120 92 L86 64 L62 110 Z" fill="#9d3140"/>
    <ellipse cx="120" cy="142" rx="46" ry="48" fill="#c4a06a"/>
    <path d="M78 128 Q120 108 162 128" fill="none" stroke="#1c140c" stroke-width="4"/>
    <circle cx="102" cy="140" r="3.5" fill="#1c140c"/>
    <circle cx="140" cy="140" r="3.5" fill="#1c140c"/>
    <path d="M100 168 H140" stroke="#6b3a22" stroke-width="3"/>
    <path d="M70 150 H170" stroke="#e6c27a" stroke-width="6"/>
    <path d="M48 196 H192 L176 300 H64 Z" fill="#1a1c22"/>
    <path d="M48 196 H192 L176 230 H64 Z" fill="#3a2a22"/>
    <rect x="108" y="214" width="24" height="28" fill="#c6a15a"/>
    `,
  ),
  handmaid: sheet(
    'Midna',
    `
    <path d="M28 168 C20 40 86 8 120 28 C150 4 230 36 214 150 C250 80 236 210 188 188 C170 40 70 48 52 160 Z" fill="#e07a2f"/>
    <path d="M70 150 C78 96 168 90 176 156 C160 120 90 118 70 150 Z" fill="#f2d2b0"/>
    <ellipse cx="128" cy="132" rx="16" ry="10" fill="#f7f1e6"/>
    <circle cx="132" cy="132" r="5" fill="#9d3140"/>
    <path d="M108 156 H146" stroke="#1c140c" stroke-width="2"/>
    <path d="M96 188 H150 L140 280 H104 Z" fill="#1a1c22"/>
    <polygon points="104,210 120,236 136,210" fill="#e07a2f"/>
    <polygon points="92,240 112,268 108,230" fill="#e07a2f"/>
    <polygon points="150,236 168,270 140,250" fill="#e07a2f"/>
    `,
  ),
  prince: sheet(
    'Sidon',
    `
    <polygon points="120,28 148,78 120,64 92,78" fill="#9d3140"/>
    <ellipse cx="120" cy="140" rx="58" ry="64" fill="#9ec4d4"/>
    <path d="M78 150 Q120 196 162 150 Q120 176 78 150 Z" fill="#d7eef2"/>
    <path d="M100 168 Q120 180 140 168" fill="none" stroke="#1c140c" stroke-width="2"/>
    <circle cx="100" cy="128" r="4" fill="#1c140c"/>
    <circle cx="142" cy="128" r="4" fill="#1c140c"/>
    <path d="M64 132 H86" stroke="#7aa0b0" stroke-width="3"/>
    <path d="M64 146 H86" stroke="#7aa0b0" stroke-width="3"/>
    <path d="M156 132 H178" stroke="#7aa0b0" stroke-width="3"/>
    <path d="M156 146 H178" stroke="#7aa0b0" stroke-width="3"/>
    <path d="M58 210 H182 L168 300 H72 Z" fill="#7eafc4"/>
    <path d="M78 214 H162" stroke="#e6c27a" stroke-width="8"/>
    <circle cx="120" cy="214" r="8" fill="#e6c27a"/>
    `,
  ),
  chancellor: sheet(
    'Purah',
    `
    <circle cx="168" cy="86" r="26" fill="#9d3140"/>
    <path d="M146 86 H196" stroke="#e6c27a" stroke-width="3"/>
    <ellipse cx="116" cy="140" rx="40" ry="42" fill="#f0c2a0"/>
    <path d="M78 120 C90 70 150 68 160 110 L150 96 L90 100 Z" fill="#9d3140"/>
    <circle cx="98" cy="136" r="16" fill="none" stroke="#9d3140" stroke-width="4"/>
    <circle cx="138" cy="136" r="16" fill="none" stroke="#9d3140" stroke-width="4"/>
    <path d="M114 136 H122" stroke="#9d3140" stroke-width="4"/>
    <circle cx="98" cy="136" r="3" fill="#1c140c"/>
    <circle cx="138" cy="136" r="3" fill="#1c140c"/>
    <path d="M104 162 Q116 170 132 160" fill="none" stroke="#9d3140" stroke-width="2"/>
    <path d="M70 186 H168 L160 300 H78 Z" fill="#f4efe4"/>
    <path d="M108 186 H132 L128 230 H112 Z" fill="#f0c2a0"/>
    <rect x="92" y="214" width="52" height="8" fill="#9d3140"/>
    `,
  ),
  king: sheet(
    'King Rhoam',
    `
    <path d="M72 92 H96 L104 64 L120 92 L136 64 L144 92 H168 L160 108 H80 Z" fill="#e6c27a"/>
    <ellipse cx="120" cy="128" rx="40" ry="36" fill="#d2b48a"/>
    <path d="M80 120 H160 L168 168 H72 Z" fill="#f4efe4"/>
    <path d="M86 168 Q120 230 154 168 Q120 250 86 168 Z" fill="#f4efe4"/>
    <circle cx="104" cy="124" r="3" fill="#1c140c"/>
    <circle cx="136" cy="124" r="3" fill="#1c140c"/>
    <path d="M78 150 H162" stroke="#c6a15a" stroke-width="4"/>
    <path d="M64 176 H176 L160 300 H80 Z" fill="#1d4e86"/>
    <circle cx="120" cy="210" r="10" fill="#e6c27a"/>
    `,
  ),
  countess: sheet(
    'Urbosa',
    `
    <path d="M150 40 C190 20 210 80 188 120 C176 70 150 78 140 96 C160 60 130 30 150 40 Z" fill="#9d3140"/>
    <path d="M86 108 C100 48 168 50 176 112 L160 96 L120 70 L92 100 Z" fill="#9d3140"/>
    <ellipse cx="118" cy="140" rx="38" ry="42" fill="#8a4b32"/>
    <circle cx="104" cy="136" r="3" fill="#1f6f4a"/>
    <circle cx="136" cy="136" r="3" fill="#1f6f4a"/>
    <path d="M100 162 Q118 172 136 160" fill="none" stroke="#1c140c" stroke-width="2"/>
    <path d="M86 108 H150" stroke="#e6c27a" stroke-width="6"/>
    <circle cx="168" cy="150" r="6" fill="#e6c27a"/>
    <path d="M168 144 L174 132 L170 146" fill="#e6c27a"/>
    <path d="M68 190 H176 L164 300 H80 Z" fill="#1f6f6a"/>
    <path d="M68 190 H176 L160 214 H84 Z" fill="#e6c27a"/>
    `,
  ),
  princess: sheet(
    'Zelda',
    `
    <path d="M70 120 C60 40 108 24 120 48 C132 24 184 40 172 130 L180 250 L62 250 Z" fill="#f0d78c"/>
    <ellipse cx="120" cy="132" rx="34" ry="38" fill="#f0c2a0"/>
    <path d="M86 126 L74 118 L90 140 Z" fill="#f0c2a0"/>
    <path d="M154 126 L166 118 L150 140 Z" fill="#f0c2a0"/>
    <path d="M92 104 Q120 92 148 104" fill="none" stroke="#e6c27a" stroke-width="4"/>
    <circle cx="120" cy="98" r="4" fill="#f4efe4"/>
    <circle cx="108" cy="128" r="3" fill="#1c140c"/>
    <circle cx="132" cy="128" r="3" fill="#1c140c"/>
    <path d="M78 176 H162 L154 292 H86 Z" fill="#f7f1e6"/>
    <path d="M78 210 H162" stroke="#e7b7c6" stroke-width="16"/>
    <path d="M108 214 H132 L128 236 H112 Z" fill="#f0c2a0"/>
    <rect x="104" y="228" width="32" height="20" fill="#f3e6c9" stroke="#c6a15a"/>
    <path d="M104 228 L120 238 L136 228" fill="none" stroke="#c6a15a"/>
    `,
  ),
};

const back = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 320" role="img">
  <title>Face down letter</title>
  <rect width="240" height="320" fill="#12383f"/>
  <rect x="36" y="48" width="168" height="224" fill="#f3e6c9"/>
  <path d="M36 48 L120 132 L204 48" fill="#e7d3a8"/>
  <path d="M36 48 L120 132 L204 48" fill="none" stroke="#c6a15a" stroke-width="3"/>
  <circle cx="120" cy="196" r="28" fill="#9d3140"/>
  <circle cx="120" cy="196" r="16" fill="none" stroke="#e6c27a" stroke-width="2"/>
  <path d="M132 214 C156 176 176 160 196 140" fill="none" stroke="#5c3b22" stroke-width="3" stroke-linecap="round"/>
  <path d="M188 132 L202 138 L194 150 Z" fill="#5c3b22"/>
</svg>
`;

await mkdir(dir, { recursive: true });
for (const [key, svg] of Object.entries(portraits)) {
  await writeFile(resolve(dir, `${key}.svg`), svg);
}
await writeFile(resolve(dir, 'back.svg'), back);
console.log(`wrote ${Object.keys(portraits).length + 1} portraits`);
