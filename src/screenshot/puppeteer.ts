import type { Browser } from 'puppeteer';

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
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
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

export async function captureScreenshot(html: string, opts: ScreenshotOptions): Promise<Buffer> {
  const timeout = opts.timeoutMs ?? parseInt(process.env.PUPPETEER_TIMEOUT ?? '30000', 10);
  const b = await getBrowser();
  const page = await b.newPage();

  try {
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
