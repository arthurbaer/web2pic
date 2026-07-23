const express = require('express');
const puppeteer = require('puppeteer');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const CACHE_TTL_MS = (parseInt(process.env.CACHE_TTL_MINUTES || '60', 10)) * 60 * 1000;
const MAX_CONCURRENT = parseInt(process.env.MAX_CONCURRENT || '2', 10);

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/screenshots', express.static(DATA_DIR));

// Sehr einfache Warteschlange, damit nicht zu viele Chromium-Instanzen gleichzeitig laufen
let running = 0;
const queue = [];
function runNext() {
  if (running >= MAX_CONCURRENT || queue.length === 0) return;
  running++;
  const { task, resolve, reject } = queue.shift();
  task().then(resolve, reject).finally(() => {
    running--;
    runNext();
  });
}
function enqueue(task) {
  return new Promise((resolve, reject) => {
    queue.push({ task, resolve, reject });
    runNext();
  });
}

function normalizeUrl(input) {
  let url = (input || '').trim();
  if (!url) throw new Error('Keine URL angegeben');
  if (!/^https?:\/\//i.test(url)) {
    url = 'https://' + url;
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch (e) {
    throw new Error('Ungueltige URL');
  }
  // Grundschutz gegen interne/lokale Ziele (SSRF-Vermeidung)
  const hostname = parsed.hostname.toLowerCase();
  const blocked = [
    'localhost', '127.0.0.1', '0.0.0.0', '::1'
  ];
  const isPrivateIp = /^10\.|^172\.(1[6-9]|2\d|3[0-1])\.|^192\.168\.|^169\.254\./.test(hostname);
  if (blocked.includes(hostname) || isPrivateIp || hostname.endsWith('.local')) {
    throw new Error('Interne/lokale Adressen sind nicht erlaubt');
  }
  return parsed.toString();
}

function cacheKey(url, opts) {
  const raw = JSON.stringify({ url, ...opts });
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32);
}

async function takeScreenshot(url, { width = 1366, height = 800, fullPage = true, mobile = false } = {}) {
  const browser = await puppeteer.launch({
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu'
    ]
  });
  try {
    const page = await browser.newPage();
    if (mobile) {
      await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
    } else {
      await page.setViewport({ width, height });
    }
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });
    const buffer = await page.screenshot({ fullPage, type: 'png' });
    return buffer;
  } finally {
    await browser.close();
  }
}

app.post('/api/screenshot', async (req, res) => {
  try {
    const url = normalizeUrl(req.body.url);
    const opts = {
      width: parseInt(req.body.width, 10) || 1366,
      height: parseInt(req.body.height, 10) || 800,
      fullPage: req.body.fullPage !== false,
      mobile: !!req.body.mobile
    };

    const key = cacheKey(url, opts);
    const filePath = path.join(DATA_DIR, `${key}.png`);

    if (fs.existsSync(filePath)) {
      const stat = fs.statSync(filePath);
      if (Date.now() - stat.mtimeMs < CACHE_TTL_MS) {
        return res.json({ ok: true, cached: true, imageUrl: `/screenshots/${key}.png`, url });
      }
    }

    const buffer = await enqueue(() => takeScreenshot(url, opts));
    fs.writeFileSync(filePath, buffer);

    res.json({ ok: true, cached: false, imageUrl: `/screenshots/${key}.png`, url });
  } catch (err) {
    console.error(err);
    res.status(400).json({ ok: false, error: err.message || 'Unbekannter Fehler' });
  }
});

app.get('/api/health', (req, res) => res.json({ ok: true }));

app.listen(PORT, () => {
  console.log(`Screenshot-Dienst laeuft auf Port ${PORT}`);
  console.log(`Cache-Verzeichnis: ${DATA_DIR}`);
});
