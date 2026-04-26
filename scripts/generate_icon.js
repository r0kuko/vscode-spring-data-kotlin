/**
 * Generate the extension icon (images/icon.png).
 *
 * Layout:
 *   - black circular tile (full canvas),
 *   - JetBrains SpringApiIcons "springData_dark" glyph centred at ~58% of the canvas,
 *   - small Kotlin "K" badge in the bottom-right corner.
 *
 * Both source SVGs are downloaded once and cached under scripts/.cache/.
 *
 * Usage:
 *   node scripts/generate_icon.js
 */

const fs = require('fs');
const path = require('path');
const https = require('https');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'images');
const OUT_FILE = path.join(OUT_DIR, 'icon.png');
const CACHE_DIR = path.join(__dirname, '.cache');

const SPRING_DATA_URL =
    'https://intellij-icons.jetbrains.design/icons/SpringApiIcons/icons/expui/springData_dark.svg';
const KOTLIN_LOGO_URL = 'https://kotlinlang.org/assets/images/favicon.svg?v2';

const SIZE = 256;
const SPRING_RATIO = 0.58;       // diameter of the centred Spring Data glyph
const KOTLIN_RATIO = 0.30;       // size of the corner Kotlin badge
const KOTLIN_PAD = 16;           // px from the bottom/right edges

async function main() {
    let sharp;
    try {
        sharp = require('sharp');
    } catch {
        console.error("Missing dependency 'sharp'. Install it first:\n  bun install\n");
        process.exit(1);
    }

    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.mkdirSync(CACHE_DIR, { recursive: true });

    const springSvgPath = path.join(CACHE_DIR, 'springData_dark.svg');
    const kotlinSvgPath = path.join(CACHE_DIR, 'kotlin.svg');

    if (!fs.existsSync(springSvgPath)) {
        console.log('→ Downloading SpringApiIcons springData_dark…');
        await download(SPRING_DATA_URL, springSvgPath);
    }
    if (!fs.existsSync(kotlinSvgPath)) {
        console.log('→ Downloading Kotlin logo…');
        await download(KOTLIN_LOGO_URL, kotlinSvgPath);
    }

    // Black circular tile.
    const tileSvg = `
<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">
  <circle cx="${SIZE / 2}" cy="${SIZE / 2}" r="${SIZE / 2}" fill="#1B1B1F"/>
</svg>`;
    const tile = await sharp(Buffer.from(tileSvg)).png().toBuffer();

    // Spring Data glyph, centred.
    const springSize = Math.round(SIZE * SPRING_RATIO);
    const springTrimmed = await sharp(springSvgPath, { density: 1024 })
        .trim()
        .png()
        .toBuffer();
    const spring = await sharp(springTrimmed)
        .resize(springSize, springSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer();
    const springLeft = Math.round((SIZE - springSize) / 2);
    const springTop = Math.round((SIZE - springSize) / 2);

    // Kotlin badge, bottom-right.
    const kotlinSize = Math.round(SIZE * KOTLIN_RATIO);
    const kotlinTrimmed = await sharp(kotlinSvgPath, { density: 512 })
        .trim()
        .png()
        .toBuffer();
    const kotlin = await sharp(kotlinTrimmed)
        .resize(kotlinSize, kotlinSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer();
    const kotlinLeft = SIZE - kotlinSize - KOTLIN_PAD;
    const kotlinTop = SIZE - kotlinSize - KOTLIN_PAD;

    await sharp(tile)
        .composite([
            { input: spring, left: springLeft, top: springTop },
            { input: kotlin, left: kotlinLeft, top: kotlinTop },
        ])
        .png({ compressionLevel: 9 })
        .toFile(OUT_FILE);

    console.log(`✓ Wrote ${path.relative(process.cwd(), OUT_FILE)} (${SIZE}x${SIZE})`);
}

function download(url, destPath, redirects = 5) {
    return new Promise((resolve, reject) => {
        https.get(
            url,
            { headers: { 'User-Agent': 'vscode-spring-data-kotlin/icon-generator', Accept: '*/*' } },
            res => {
                if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                    if (redirects <= 0) return reject(new Error(`Too many redirects for ${url}`));
                    const next = new URL(res.headers.location, url).toString();
                    res.resume();
                    return resolve(download(next, destPath, redirects - 1));
                }
                if (res.statusCode !== 200) {
                    return reject(new Error(`GET ${url} failed: HTTP ${res.statusCode}`));
                }
                const file = fs.createWriteStream(destPath);
                res.pipe(file);
                file.on('finish', () => file.close(() => resolve(undefined)));
                file.on('error', reject);
            },
        ).on('error', reject);
    });
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
