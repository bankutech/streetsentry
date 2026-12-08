import { chromium } from 'playwright';

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

async function checkAllErrors() {
  const browser = await chromium.launch({
    executablePath: EDGE_PATH,
    headless: true,
  });

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  
  const errors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') {
      console.error('[BROWSER CONSOLE ERROR]', msg.text());
      errors.push({ type: 'console.error', text: msg.text() });
    }
  });

  page.on('pageerror', err => {
    console.error('[UNCAUGHT PAGE ERROR]', err.message, err.stack);
    errors.push({ type: 'pageerror', text: err.message, stack: err.stack });
  });

  page.on('requestfailed', req => {
    console.error('[REQUEST FAILED]', req.url(), req.failure()?.errorText);
    errors.push({ type: 'requestfailed', url: req.url(), error: req.failure()?.errorText });
  });

  console.log('--- Step 1: Navigate to Root ---');
  await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1000);

  console.log('--- Step 2: Navigate to 3D Corridor (SRM KTR) ---');
  await page.goto('http://localhost:3000/?tab=corridor3d', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);

  // Click on weather presets
  const weatherBtns = ['Sunrise', 'Sunset', 'Night', 'Cloudy', 'Rain', 'Storm', 'Day'];
  for (const w of weatherBtns) {
    const btn = await page.$(`button:has-text("${w}")`);
    if (btn) {
      await btn.click();
      await page.waitForTimeout(300);
    }
  }

  // Click on camera presets
  const camPresets = ['Top-Down GIS', 'Main Gate & UB', 'UB Roundabout', 'Tech Park & TPGA', 'Java & Hostels', 'SRM Hospital', 'Main Block / Potheri', 'Campus Overview'];
  for (const c of camPresets) {
    const btn = await page.$(`button:has-text("${c}")`);
    if (btn) {
      await btn.click();
      await page.waitForTimeout(500);
    }
  }

  // Click on mode tabs
  const modes = ['Live CCTV', 'Traffic', 'Infrastructure', 'Simulation', 'Comparison', 'Overview'];
  for (const m of modes) {
    const btn = await page.$(`button:has-text("${m}")`);
    if (btn) {
      await btn.click();
      await page.waitForTimeout(500);
    }
  }

  // Toggle Minimap expand
  console.log('--- Step 3: Minimap interaction ---');
  const expandBtn = await page.$('button[title*="Expand"], button[title*="Collapse"], button:has-text("OSM GIS MAP")');
  if (expandBtn) {
    await expandBtn.click();
    await page.waitForTimeout(400);
  }

  // Switch to MG Road Corridor
  console.log('--- Step 4: Switch to MG Road Corridor ---');
  const mgBtn = await page.$('button:has-text("MG Road Corridor")');
  if (mgBtn) {
    await mgBtn.click();
    await page.waitForTimeout(1500);
  }

  // Switch back to SRM KTR
  console.log('--- Step 5: Switch back to SRM KTR ---');
  const srmBtn = await page.$('button:has-text("SRM KTR Campus Twin")');
  if (srmBtn) {
    await srmBtn.click();
    await page.waitForTimeout(1500);
  }

  console.log('--- Summary of Detected Errors ---');
  console.log('Total errors detected:', errors.length);
  if (errors.length > 0) {
    console.log(JSON.stringify(errors, null, 2));
  } else {
    console.log('ZERO ERRORS ENCOUNTERED!');
  }

  await browser.close();
}

checkAllErrors().catch(console.error);
