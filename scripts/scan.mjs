// Scans automatiques : ouvre l'appli dans un navigateur sans écran, lance les scans, puis enregistre l'état dans data/scan-state.json
import { chromium } from 'playwright';
import fs from 'fs';
const KEY = process.env.GROQ_API_KEY;
if (!KEY) throw new Error('Secret GROQ_API_KEY manquant');
const SK = 'sio_sisr_rennes_state', GK = 'sio_sisr_rennes_groq_key', FILE = 'data/scan-state.json';
const old = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};
const prev = old.state || null, AK = 'sio_scan_ent_angle';   // AK : rotation des recherches d’entreprises, gardée d’un jour à l’autre
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch({ args: ['--disable-web-security'] });   // lecture des pages d'entreprises sans blocage CORS
const page = await browser.newPage();
page.on('pageerror', e => console.log('pageerror:', e.message));
page.on('response', async r => { if (r.url().includes('api.groq.com') && r.status() >= 400) { let t = ''; try { t = (await r.text()).slice(0, 300); } catch {} console.log('Groq', r.status(), t); } });   // détail des erreurs Groq (400, 429…) dans le journal
await page.addInitScript(([gk, rec, sk, st, ak, a]) => { try { localStorage.setItem(gk, rec); localStorage.setItem(gk + '_mirror', rec); if (st && !localStorage.getItem(sk)) localStorage.setItem(sk, st); if (!localStorage.getItem(ak)) localStorage.setItem(ak, a); } catch (e) {} },
  [GK, JSON.stringify({ k: KEY, at: Date.now() }), SK, prev ? JSON.stringify(prev) : null, AK, String(old.angle || 0)]);
await page.goto('file://' + process.cwd() + '/index.html');
await sleep(8000);
const status = () => page.evaluate(() => (document.getElementById('scanStatus') || {}).textContent || '');
async function run(id, maxMin = 25) {   // clique le bouton puis attend la fin (compte à rebours de quota et reprises automatiques compris)
  // limite Groq en cours : attendre (5 min au plus) avant de cliquer, sinon le scan est sauté
  for (let n = 0; n < 60 && await page.evaluate(i => document.getElementById(i).disabled || document.getElementById('verifyBtn').disabled, id); n++) await sleep(5000);
  await page.evaluate(i => document.getElementById(i).click(), id);
  const t0 = Date.now(); let calm = 0;
  while (Date.now() - t0 < maxMin * 60000) {
    await sleep(5000);
    const idle = (await page.evaluate(i => !document.getElementById(i).disabled, id)) && !/compte à rebours|reprendra|reprise automatique/i.test(await status());
    calm = idle ? calm + 1 : 0; if (calm >= 3) break;
  }
  console.log('•', id, '→', (await status()).replace(/\s+/g, ' ').slice(0, 400));
}
async function save() {   // enregistre l'état après chaque scan : rien n'est perdu si la suite est interrompue (durée dépassée, quota…)
  await sleep(4000);
  const st = await page.evaluate(sk => localStorage.getItem(sk), SK);
  if (!st) return false;
  const angle = +(await page.evaluate(k => localStorage.getItem(k), AK)) || 0;
  fs.mkdirSync('data', { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify({ savedAt: Date.now(), angle, state: JSON.parse(st) }));   // la clé Groq n'est jamais écrite
  return true;
}
let saved = false;
for (const [id, minutes] of [['scanNowBtn', 20], ['scanWideBtn', 20], ['scanEmployersBtn', 20], ['verifyBtn', 10]]) {
  try { await run(id, minutes); } catch (e) { console.log(id, 'erreur :', e.message); }
  saved = (await save()) || saved;
}
if (!saved) throw new Error('État introuvable : rien à enregistrer');
await browser.close();
