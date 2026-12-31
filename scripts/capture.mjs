// Captura PNG de un HTML generado (Chrome headless vía Puppeteer).
// Uso: node scripts/capture.mjs <entrada.html> <salida.png> [ancho] [alto]
// Usa PUPPETEER_EXECUTABLE_PATH si está definido (p. ej. /usr/bin/google-chrome).
import { readFile, writeFile } from 'node:fs/promises';
import puppeteer from 'puppeteer';

export async function capture(browser, htmlPath, pngPath, width = 1280, height = 720) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  try {
    await page.setViewport({ width, height });
    await page.setContent(await readFile(htmlPath, 'utf8'), { waitUntil: 'networkidle0', timeout: 30000 });
    await page.waitForFunction(() => typeof globalThis.LightweightCharts !== 'undefined', { timeout: 30000 });
    await new Promise(r => setTimeout(r, 900));
    if (errors.length) throw new Error(`${htmlPath}: errores en el navegador: ${errors.join(' | ')}`);
    await writeFile(pngPath, await page.screenshot({ type: 'png' }));
  } finally {
    await page.close();
  }
}

export function launch() {
  const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH || (process.platform === 'linux' ? '/usr/bin/google-chrome' : undefined);
  return puppeteer.launch({ headless: true, ...(executablePath ? { executablePath } : {}), args: process.env.PUPPETEER_NO_SANDBOX === 'true' ? ['--no-sandbox'] : [] });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [, , inp, out, w, h] = process.argv;
  if (!inp || !out) { console.error('Uso: node scripts/capture.mjs <entrada.html> <salida.png> [ancho] [alto]'); process.exit(2); }
  const browser = await launch();
  try { await capture(browser, inp, out, +w || 1280, +h || 720); console.log(`✔ ${out}`); } finally { await browser.close(); }
}
