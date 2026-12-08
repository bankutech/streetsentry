import { chromium } from 'playwright';

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

async function testInteractions() {
  const browser = await chromium.launch({
    executablePath: EDGE_PATH,
    headless: true,
  });

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  
  const consoleLogs = [];
  page.on('console', msg => {
    const text = msg.text();
    consoleLogs.push({ type: msg.type(), text });
    if (msg.type() === 'error') console.error('[BROWSER ERROR]', text);
  });

  page.on('pageerror', err => console.error('[PAGE ERROR]', err.message));

  console.log('1. Loading SRM KTR 3D Digital Twin...');
  await page.goto('http://localhost:3000/?tab=corridor3d&twin=srm_ktr', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('canvas', { timeout: 20000 });
  await page.waitForTimeout(3000);

  // Take screenshot of default view
  await page.screenshot({ path: 'test_overview.png' });

  // Test clicking all view presets
  const presets = ['Top-Down GIS', 'Main Gate & UB', 'UB Roundabout', 'Tech Park & TPGA', 'Java & Hostels', 'SRM Hospital', 'Main Block / Potheri'];
  for (const preset of presets) {
    console.log(`Clicking preset: ${preset}...`);
    const btn = await page.$(`button:has-text("${preset}")`);
    if (btn) {
      await btn.click();
      await page.waitForTimeout(1200);
      const filename = `test_${preset.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase()}.png`;
      await page.screenshot({ path: filename });
      console.log(`Saved ${filename}`);
    } else {
      console.warn(`Button not found: ${preset}`);
    }
  }

  // Test top mode tabs: Live CCTV, Traffic, Infrastructure, Simulation, Comparison
  const modes = ['Live CCTV', 'Traffic', 'Infrastructure', 'Simulation', 'Comparison'];
  for (const m of modes) {
    console.log(`Testing mode tab: ${m}...`);
    const tabBtn = await page.$(`button:has-text("${m}")`);
    if (tabBtn) {
      await tabBtn.click();
      await page.waitForTimeout(1000);
      const filename = `test_mode_${m.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase()}.png`;
      await page.screenshot({ path: filename });
      console.log(`Saved ${filename}`);
    }
  }

  // Click on canvas to test raycasting
  console.log('Clicking center of canvas...');
  await page.mouse.click(720, 450);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'test_clicked_canvas.png' });

  await browser.close();
  console.log('Interactions test complete.');
}

testInteractions().catch(console.error);
