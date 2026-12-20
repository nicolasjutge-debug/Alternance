// Scans automatiques : ouvre l'appli dans un navigateur sans écran, lance les scans, puis enregistre l'état dans data/scan-state.json
import { chromium } from 'playwright';
import fs from 'fs';
const KEY = process.env.GROQ_API_KEY;
if (!KEY) throw new Error('Secret GROQ_API_KEY manquant');
const SK = 'sio_sisr_rennes_state', GK = 'sio_sisr_rennes_groq_key', FILE = 'data/scan-state.json';
const prev = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')).state : null;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch({ args: ['--disable-web-security'] });   // lecture des pages d'entreprises sans blocage CORS
const page = await browser.newPage();
page.on('pageerror', e => console.log('pageerror:', e.message));
await page.addInitScript(([gk, rec, sk, st]) => { try { localStorage.setItem(gk, rec); localStorage.setItem(gk + '_mirror', rec); if (st && !localStorage.getItem(sk)) localStorage.setItem(sk, st); } catch (e) {} },
  [GK, JSON.stringify({ k: KEY, at: Date.now() }), SK, prev ? JSON.stringify(prev) : null]);
await page.goto('file://' + process.cwd() + '/index.html');
await sleep(8000);
const status = () => page.evaluate(() => (document.getElementById('scanStatus') || {}).textContent || '');
async function run(id, maxMin = 25) {   // clique le bouton puis attend la fin (compte à rebours de quota et reprises automatiques compris)
  await page.evaluate(i => document.getElementById(i).click(), id);
  const t0 = Date.now(); let calm = 0;
  while (Date.now() - t0 < maxMin * 60000) {
    await sleep(5000);
    const idle = (await page.evaluate(i => !document.getElementById(i).disabled, id)) && !/compte à rebours|reprendra|reprise automatique/i.test(await status());
    calm = idle ? calm + 1 : 0; if (calm >= 3) break;
  }
  console.log('•', id, '→', (await status()).replace(/\s+/g, ' ').slice(0, 400));
}
for (const id of ['scanNowBtn', 'scanWideBtn', 'scanEmployersBtn', 'verifyBtn']) { try { await run(id); } catch (e) { console.log(id, 'erreur :', e.message); } }
await sleep(5000);
const st = await page.evaluate(sk => localStorage.getItem(sk), SK);
if (!st) throw new Error('État introuvable : rien à enregistrer');
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync(FILE, JSON.stringify({ savedAt: Date.now(), state: JSON.parse(st) }));   // la clé Groq n'est jamais écrite
await browser.close();
