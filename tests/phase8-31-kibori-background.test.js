import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT_DIR = path.resolve('.');

test('Phase 8.31 - Test 1: Kibori canonical HTML and ThreeUI shaders exist in local project', () => {
  const canonicalHtmlPath = path.join(ROOT_DIR, 'public/landing-pages/kibori.html');
  const componentPath = path.join(ROOT_DIR, 'src/shaders/kibori-landing-page/KiboriLandingPage.tsx');
  const stylePath = path.join(ROOT_DIR, 'src/shaders/threeui.css');
  const bgComponentPath = path.join(ROOT_DIR, 'src/components/shared/ESPLImmersiveBackground.tsx');

  assert.ok(fs.existsSync(canonicalHtmlPath), 'Canonical HTML must exist in public/landing-pages/kibori.html');
  assert.ok(fs.existsSync(componentPath), 'Component must exist in src/shaders/kibori-landing-page/KiboriLandingPage.tsx');
  assert.ok(fs.existsSync(stylePath), 'ThreeUI style must exist in src/shaders/threeui.css');
  assert.ok(fs.existsSync(bgComponentPath), 'ESPL background wrapper must exist');

  const htmlStat = fs.statSync(canonicalHtmlPath);
  assert.ok(htmlStat.size > 1000000, 'Canonical kibori.html should be complete scene bundle (>1MB)');
});

test('Phase 8.31 - Test 2: All 17 registered binary assets exist and match SHA256 specifications', () => {
  const assetsDir = path.join(ROOT_DIR, 'public/landing-pages/kibori-assets');
  assert.ok(fs.existsSync(assetsDir), 'Asset directory public/landing-pages/kibori-assets must exist');

  const expectedAssets = [
    { name: '290e6267dd833bf5.woff2', hash: '290e6267dd833bf5f899eba4c29ad0a9b09dbe53f6075b18af38057159e1ff20' },
    { name: '3fdae1011669e390.woff2', hash: '3fdae1011669e390ea55e782040804de1778292af1471d6fabc72533bdfbfe2b' },
    { name: '547ad9fdaeb0ae43.woff2', hash: '547ad9fdaeb0ae43487f4b8a02e47c36553c0c0cb73c8aa98f93b7b615f6b55d' },
    { name: '5a51946dfffa8297.woff2', hash: '5a51946dfffa82972bc98745359c46761515641fda557c25116459a9f83da4a7' },
    { name: '5eb09b5ac0e28b67.woff2', hash: '5eb09b5ac0e28b67c2f041c8ba6d244604ca0c0980d65912ab2d47fed84ddc31' },
    { name: '6744a7f509ebc6ab.woff2', hash: '6744a7f509ebc6ab220a6cd4ea77e898adf014f03d88dcda5d45d8a9feefb4e9' },
    { name: '8909904ab6c872eb.woff2', hash: '8909904ab6c872eb994093482a88a28eca2cd95912d7b6fecd72103b0dc07edc' },
    { name: 'art-0.svg', hash: '9b391d7968fc2a17e563ba2e58507299d47f4c890b9c4de686a3e8fe8b2dfd84' },
    { name: 'art-1.svg', hash: '59a3146ba987dac112122ed92595ebea408547ce40972c7d05985e589bae878d' },
    { name: 'art-2.svg', hash: 'ca98f43d601fb0f2f63da9ce5a0bf62a9a41273ea806a3f047783620c8b33ceb' },
    { name: 'c15ddd00a9927b56.woff2', hash: 'c15ddd00a9927b56f5c655a41f976f79bd848a20cce91fc14227751872a1cc27' },
    { name: 'd0014821252a8a77.woff2', hash: 'd0014821252a8a770bf7551641572f239a8ede83d75652d84fef0c3627751baf' },
    { name: 'eadedd9e13c25824.woff2', hash: 'eadedd9e13c2582430a9fb1519eb86152fdabb483a6f66d90f8d8a52e977a1b7' },
    { name: 'ef572f9187a8be01.woff2', hash: 'ef572f9187a8be018d9d9c2c6b77c1f6cb2af4199f02fc16c292ea10ab25a2cc' },
    { name: 'f0bb586459ce8f09.woff2', hash: 'f0bb586459ce8f09b238285040f17e3e9e9538b2c5a7aae0775194e33c36c3c3' },
    { name: 'kibori-atelier-seal-v2.webp', hash: '9632d913de9cae7ff0868e7a483fbd4cd919a539c840e5f8541a74935fb5136c' },
    { name: 'kibori-workshop-print-v2.webp', hash: 'dc88d8a5843d37abb762101b03b054bb92e81629b258b6749062173836f3e8b5' }
  ];

  for (const asset of expectedAssets) {
    const filePath = path.join(assetsDir, asset.name);
    assert.ok(fs.existsSync(filePath), `Asset ${asset.name} must exist on disk`);
    const buf = fs.readFileSync(filePath);
    const hash = crypto.createHash('sha256').update(buf).digest('hex');
    assert.equal(hash, asset.hash, `SHA256 for ${asset.name} must match specification`);
  }
});

test('Phase 8.31 - Test 3: Unrelated Kyoto/woodshop page content is strictly hidden via adapter CSS', () => {
  const htmlContent = fs.readFileSync(path.join(ROOT_DIR, 'public/landing-pages/kibori.html'), 'utf8');

  assert.ok(
    htmlContent.includes('ESPL IMMERSIVE BACKGROUND INTEGRATION LAYER'),
    'HTML must include ESPL integration layer adapter styles'
  );
  assert.ok(
    htmlContent.includes('.chrome') && htmlContent.includes('#bar') && htmlContent.includes('.chapter') && htmlContent.includes('#foot'),
    'Adapter must target chrome, bar, chapter, and foot elements'
  );
  assert.ok(
    htmlContent.includes('visibility: hidden !important;') && htmlContent.includes('clip-path: inset(100%) !important;'),
    'Adapter must hide elements completely while retaining DOM nodes for 3D physics engine'
  );
});

test('Phase 8.31 - Test 4: ESPLImmersiveBackground encapsulates scene with pointer-events-none & a11y', () => {
  const bgContent = fs.readFileSync(path.join(ROOT_DIR, 'src/components/shared/ESPLImmersiveBackground.tsx'), 'utf8');

  assert.ok(bgContent.includes('pointer-events-none'), 'Background container must have pointer-events-none');
  assert.ok(bgContent.includes('prefers-reduced-motion'), 'Must respect prefers-reduced-motion accessibility');
  assert.ok(bgContent.includes('isWebGLSupported'), 'Must check WebGL support and provide graceful fallback');
  assert.ok(bgContent.includes('aria-hidden="true"'), 'Background must have aria-hidden for screen reader accessibility');
});

test('Phase 8.31 - Test 5: HeroSection integrates ESPLImmersiveBackground with foreground content at relative z-10', () => {
  const heroContent = fs.readFileSync(path.join(ROOT_DIR, 'src/features/home/HeroSection.tsx'), 'utf8');

  assert.ok(heroContent.includes('ESPLImmersiveBackground'), 'HeroSection must import and render ESPLImmersiveBackground');
  assert.ok(heroContent.includes('relative z-10'), 'Hero foreground content must be elevated above background layer');
});
