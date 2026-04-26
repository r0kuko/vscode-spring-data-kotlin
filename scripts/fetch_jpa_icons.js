/**
 * Download the JpaIcons set referenced by TASK.md into images/jpa/.
 *
 * Usage:
 *   node scripts/fetch_jpa_icons.js
 */

const fs = require('fs');
const path = require('path');
const https = require('https');

const BASE = 'https://intellij-icons.jetbrains.design/icons/JpaIcons/icons/newui/spring_data';
const NAMES = [
    'count', 'delete', 'update',
    'customRepositoryMethod', 'findCollection', 'findInstance',
    'modifyingRepositoryMethod', 'projection', 'queryMethod',
    'repository', 'save', 'transientEntityAttribute',
];

const OUT_DIR = path.resolve(__dirname, '..', 'images', 'jpa');

async function main() {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    let ok = 0;
    let fail = 0;
    for (const name of NAMES) {
        for (const variant of ['', '_dark']) {
            const file = `${name}${variant}.svg`;
            const url = `${BASE}/${file}`;
            const out = path.join(OUT_DIR, file);
            try {
                await download(url, out);
                ok++;
                process.stdout.write(`  ✓ ${file}\n`);
            } catch (err) {
                fail++;
                process.stderr.write(`  ✗ ${file} — ${err.message}\n`);
            }
        }
    }
    console.log(`\nDownloaded ${ok} icons (${fail} failures) into ${path.relative(process.cwd(), OUT_DIR)}.`);
    if (fail > 0) process.exit(1);
}

function download(url, destPath, redirects = 5) {
    return new Promise((resolve, reject) => {
        https.get(
            url,
            { headers: { 'User-Agent': 'vscode-spring-data-kotlin/icon-fetch', Accept: '*/*' } },
            res => {
                if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                    if (redirects <= 0) return reject(new Error(`Too many redirects for ${url}`));
                    const next = new URL(res.headers.location, url).toString();
                    res.resume();
                    return resolve(download(next, destPath, redirects - 1));
                }
                if (res.statusCode !== 200) {
                    return reject(new Error(`HTTP ${res.statusCode}`));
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
