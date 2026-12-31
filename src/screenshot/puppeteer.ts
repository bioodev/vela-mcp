import type { Browser } from 'puppeteer';
import { LIGHTWEIGHT_CHARTS_CDN } from '../renderer/html-renderer.js';

interface ScreenshotOptions {
  width: number;
  height: number;
  format: 'png' | 'jpg';
  jpgQuality?: number;
  timeoutMs?: number;
}

let browser: Browser | null = null;
let idleTimer: NodeJS.Timeout | undefined;
const IDLE_TIMEOUT_MS = 5 * 60 * 1000;

async function getBrowser(): Promise<Browser> {
  if (!browser) {
    const puppeteer = await import('puppeteer');
    const execPath = process.env.PUPPETEER_EXECUTABLE_PATH;
    browser = await puppeteer.default.launch({
      headless: true,
      // El sandbox de Chrome queda activo salvo que se pida lo contrario (necesario como root/Docker).
      args: process.env.PUPPETEER_NO_SANDBOX === 'true' ? ['--no-sandbox', '--disable-setuid-sandbox'] : [],
      ...(execPath ? { executablePath: execPath } : {}),
    });
  }
  resetIdleTimer();
  return browser;
}

function resetIdleTimer(): void {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(async () => {
    await browser?.close();
    browser = null;
  }, IDLE_TIMEOUT_MS);
}

// Máximo de capturas simultáneas (cada una abre una página de Chrome).
const MAX_CONCURRENT = parseInt(process.env.PUPPETEER_MAX_CONCURRENT ?? '2', 10);
let active = 0;

export async function captureScreenshot(html: string, opts: ScreenshotOptions): Promise<Buffer> {
  const timeout = opts.timeoutMs ?? parseInt(process.env.PUPPETEER_TIMEOUT ?? '30000', 10);
  if (active >= MAX_CONCURRENT) throw new Error('Too many concurrent screenshots, retry later');
  active++;
  try {
    return await withTimeout(doCapture(html, opts, timeout), timeout * 2);
  } finally {
    active--;
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: NodeJS.Timeout;
  const timer = new Promise<never>((_, rej) => { t = setTimeout(() => rej(new Error('Screenshot timed out')), ms); });
  return Promise.race([p, timer]).finally(() => clearTimeout(t));
}

// SSRF: la página solo puede cargar la librería de gráficos (CDN fijado) y data:/about:.
// Cualquier otra petición (file://, red interna, metadata 169.254.169.254…) se aborta.
function isAllowedRequest(url: string): boolean {
  return url === LIGHTWEIGHT_CHARTS_CDN || url.startsWith('data:') || url.startsWith('blob:') || url === 'about:blank';
}

async function doCapture(html: string, opts: ScreenshotOptions, timeout: number): Promise<Buffer> {
  const b = await getBrowser();
  const page = await b.newPage();

  try {
    await page.setRequestInterception(true);
    page.on('request', req => {
      if (isAllowedRequest(req.url())) void req.continue();
      else void req.abort('blockedbyclient');
    });

    await page.setViewport({ width: opts.width, height: opts.height });
    await page.setContent(html, { waitUntil: 'domcontentloaded', timeout });

    // Esperar a que Lightweight Charts esté listo
    await page.waitForFunction(
      () => typeof (globalThis as Record<string, unknown>)['LightweightCharts'] !== 'undefined',
      { timeout },
    );
    // Dar tiempo al canvas para renderizar
    await new Promise(r => setTimeout(r, 500));

    const buffer = await page.screenshot({
      type: opts.format === 'jpg' ? 'jpeg' : 'png',
      ...(opts.format === 'jpg' ? { quality: opts.jpgQuality ?? 90 } : {}),
    });

    return Buffer.from(buffer);
  } finally {
    await page.close();
  }
}

export async function closeBrowser(): Promise<void> {
  clearTimeout(idleTimer);
  await browser?.close();
  browser = null;
}
