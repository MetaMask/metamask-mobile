#!/usr/bin/env node
/**
 * Generates the MetaMask Internal app icons: the developer fox on black, plus a
 * diagonal ribbon with the build environment (see builds-internal-app.test.ts).
 *
 * Writes:
 *   ios/MetaMask/Images.xcassets/AppIcon-Internal[-<environment>].appiconset
 *   android/app/src/internal/icons/<default|environment>/res/mipmap-*
 *
 * Usage:
 *   node scripts/internal-app-icon/generate.js
 */

const { Buffer } = require('buffer');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '../..');
const BG = '#0A0A0A';
const FONT = 'Helvetica Neue, Helvetica, Arial, sans-serif';
const FOX_W = 417;
const FOX_H = 400;
const FOX_SVG = fs.readFileSync(path.join(__dirname, 'fox.svg'), 'utf8');

// Ribbon colors come from the fox's own strokes.
const ENVIRONMENTS = {
  rc: { label: 'RC', color: '#89B0FF' },
  exp: { label: 'EXP', color: '#D075FF' },
  beta: { label: 'BETA', color: '#BAF24A' },
  dev: { label: 'DEV', color: '#FF5C16' },
};

// Ribbon geometry as fractions of the icon. The label must stay readable at
// TestFlight list size (about 60pt), so it is sized for that, not for the home screen.
const RIBBON = {
  angle: -35,
  centerX: 0.58,
  centerY: 0.72,
  thickness: 0.32,
  fontSize: 0.235,
};

async function fox(width) {
  const height = Math.round((width * FOX_H) / FOX_W);
  const buf = await sharp(Buffer.from(FOX_SVG), {
    density: 72 * (width / FOX_W) * 2,
  })
    .resize(width, height)
    .png()
    .toBuffer();
  return { buf, width, height };
}

// Ribbon inside the square viewport (x, y, s) of a canvas of `size`.
function ribbon(size, env, x = 0, y = 0, s = size) {
  const cx = x + s * RIBBON.centerX;
  const cy = y + s * RIBBON.centerY;
  const thickness = s * RIBBON.thickness;
  return Buffer.from(`<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
  <g transform="rotate(${RIBBON.angle} ${cx} ${cy})">
    <rect x="${cx - s}" y="${cy - thickness / 2}" width="${s * 2}" height="${thickness}" fill="${env.color}"/>
    <text x="${cx}" y="${cy}" fill="${BG}" font-family="${FONT}" font-weight="900"
      font-size="${s * RIBBON.fontSize}" text-anchor="middle" dominant-baseline="central">${env.label}</text>
  </g>
</svg>`);
}

async function square(size, foxRatio, env, { round = false } = {}) {
  const f = await fox(Math.round(size * foxRatio));
  const layers = [];
  if (round) {
    const r = size / 2;
    layers.push({
      input: Buffer.from(
        `<svg width="${size}" height="${size}"><circle cx="${r}" cy="${r}" r="${r}" fill="${BG}"/></svg>`,
      ),
    });
  }
  layers.push({
    input: f.buf,
    left: Math.round((size - f.width) / 2),
    top: Math.round((size - f.height) / 2),
  });
  if (env) layers.push({ input: ribbon(size, env) });
  let img = sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: round ? '#00000000' : BG,
    },
  }).composite(layers);
  if (round) {
    const r = size / 2;
    const mask = Buffer.from(
      `<svg width="${size}" height="${size}"><circle cx="${r}" cy="${r}" r="${r}" fill="#fff"/></svg>`,
    );
    img = sharp(await img.png().toBuffer()).composite([
      { input: mask, blend: 'dest-in' },
    ]);
  }
  return img.png();
}

async function writeIos(name, env) {
  const dir = path.join(ROOT, `ios/MetaMask/Images.xcassets/${name}.appiconset`);
  fs.mkdirSync(dir, { recursive: true });
  await (await square(1024, 0.66, env))
    .flatten({ background: BG })
    .removeAlpha()
    .toFile(path.join(dir, '1024.png'));
  fs.writeFileSync(
    path.join(dir, 'Contents.json'),
    `${JSON.stringify(
      {
        images: [
          {
            filename: '1024.png',
            idiom: 'universal',
            platform: 'ios',
            size: '1024x1024',
          },
        ],
        info: { author: 'xcode', version: 1 },
      },
      null,
      2,
    )}\n`,
  );
}

async function writeAndroid(resDir, env) {
  const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [name, scale] of Object.entries(densities)) {
    const dir = path.join(resDir, `mipmap-${name}`);
    fs.mkdirSync(dir, { recursive: true });
    const layer = Math.round(108 * scale);
    const legacy = Math.round(48 * scale);
    await sharp({
      create: { width: layer, height: layer, channels: 3, background: BG },
    })
      .png()
      .toFile(path.join(dir, 'ic_launcher_background.png'));
    // Adaptive layers: 108dp canvas, launchers show the central 72dp and keep the 66dp circle.
    const fg = await fox(Math.round(layer * 0.42));
    const layers = [
      {
        input: fg.buf,
        left: Math.round((layer - fg.width) / 2),
        top: Math.round((layer - fg.height) / 2),
      },
    ];
    if (env) {
      layers.push({
        input: ribbon(layer, env, layer / 6, layer / 6, (layer * 2) / 3),
      });
    }
    await sharp({
      create: { width: layer, height: layer, channels: 4, background: '#00000000' },
    })
      .composite(layers)
      .png()
      .toFile(path.join(dir, 'ic_launcher_foreground.png'));
    await (await square(legacy, 0.66, env)).toFile(path.join(dir, 'ic_launcher.png'));
    await (await square(legacy, 0.6, env, { round: true })).toFile(
      path.join(dir, 'ic_launcher_round.png'),
    );
  }
}

async function main() {
  const androidRoot = path.join(ROOT, 'android/app/src/internal/icons');
  // Plain icon: fallback when METAMASK_ENVIRONMENT has no ribbon.
  await writeIos('AppIcon-Internal', null);
  await writeAndroid(path.join(androidRoot, 'default/res'), null);
  for (const [key, env] of Object.entries(ENVIRONMENTS)) {
    await writeIos(`AppIcon-Internal-${key}`, env);
    await writeAndroid(path.join(androidRoot, `${key}/res`), env);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
