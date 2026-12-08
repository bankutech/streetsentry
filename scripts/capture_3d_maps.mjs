import { chromium } from 'playwright';

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

async function capture() {
  const browser = await chromium.launch({
    executablePath: EDGE_PATH,
    headless: true,
  });

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  
  page.on('console', msg => console.log(`[BROWSER ${msg.type()}]`, msg.text()));
  page.on('pageerror', err => console.error('[PAGE ERROR]', err));

  console.log('Navigating to SRM KTR twin...');
  await page.goto('http://localhost:3000/?tab=corridor3d&twin=srm_ktr', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);

  await page.screenshot({ path: 'srm_ktr_view.png', fullPage: false });
  console.log('Saved srm_ktr_view.png');

  // Let's also check if there is an error in the scene or minimap
  const srmInfo = await page.evaluate(() => {
    const textNodes = [];
    const walk = (node) => {
      if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) {
        textNodes.push(node.textContent.trim());
      } else {
        node.childNodes.forEach(walk);
      }
    };
    walk(document.body);
    return {
      title: document.title,
      sampleTexts: textNodes.slice(0, 30),
      hasCanvas: !!document.querySelector('canvas'),
    };
  });
  console.log('SRM Page Info:', JSON.stringify(srmInfo, null, 2));

  console.log('Navigating to MG Corridor twin...');
  await page.goto('http://localhost:3000/?tab=corridor3d&twin=mg_corridor', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: 'mg_corridor_view.png', fullPage: false });
  console.log('Saved mg_corridor_view.png');

  await browser.close();
}

capture().catch(console.error);
