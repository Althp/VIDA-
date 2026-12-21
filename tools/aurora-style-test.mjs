import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const css=fs.readFileSync(new URL('../www/styles.css',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../www/index.html',import.meta.url),'utf8');
const policy=JSON.parse(fs.readFileSync(new URL('../release-policy.json',import.meta.url),'utf8'));
const block=(s)=>Object.fromEntries([...s.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})(?:;)/gi)].map(m=>[m[1],m[2]]));
const light=block(css.match(/:root\s*\{([^}]+)\}/)[1]);
const dark=block(css.match(/:root\[data-theme="dark"\]\s*\{([^}]+)\}/)[1]);
const foundation=block(css.split('/* VIDA+ Glass')[1].match(/:root\s*\{([^}]+)\}/)[1]);
const lum=hex=>{const rgb=hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722};
const contrast=(a,b)=>{const v=[lum(a),lum(b)].sort((x,y)=>y-x);return (v[0]+.05)/(v[1]+.05)};
test('Aurora primary, semantic and muted tokens meet 4.5:1 against base surfaces',()=>{
  for(const [theme,t] of [['light',light],['dark',dark]])for(const key of ['text','text-2','muted','accent','green','red','orange','blue'])for(const surface of ['bg','card','card-2','sheet-bg'])assert.ok(contrast(t[key],t[surface])>=4.5,theme+' '+key+' / '+surface+' '+contrast(t[key],t[surface]));
});
test('white foreground on solid controls and the three hero gradient stops meets 4.5:1',()=>{
  for(const value of [foundation['aurora-primary'],foundation['aurora-primary-end'],foundation['aurora-green-solid'],foundation['aurora-red-solid'],'#4d48b6','#6448b8','#7954ae'])assert.ok(contrast('#ffffff',value)>=4.5,value+' '+contrast('#ffffff',value));
});
test('auto dark follows explicit dark palette, explicit light is not overridden',()=>{
  const auto=block(css.match(/:root:not\(\[data-theme="light"\]\)\s*\{([^}]+)\}/)[1]);
  for(const k of ['bg','card','text','muted','accent','green','red','blue','orange'])assert.equal(auto[k],dark[k]);
});
test('opaque fallback, focus, reduced-motion and zoom remain available',()=>{
  assert.match(css,/@supports not \(\(backdrop-filter: blur\(12px\)\)/);
  assert.match(css,/\.tabbar, \.chat-inputbar \{ background: var\(--bar-bg\); \}/);
  assert.match(css,/:focus-visible\s*\{\s*outline: 3px solid var\(--aurora-focus\)/);
  assert.match(css,/prefers-reduced-motion: reduce/);
  assert.doesNotMatch(html,/user-scalable\s*=\s*no|maximum-scale\s*=\s*1/);
});
test('foundation does not activate V5 or compromise V4 release policy',()=>{
  assert.equal(policy.activeSchema,4);assert.equal(policy.activationEnabled,false);assert.equal(policy.physicalChecksConfirmed,false);assert.equal(policy.version,'1.9.8');assert.equal(policy.status,'approved-v4-pending-physical');assert.equal(policy.distributionAuthorized,true);assert.equal(policy.physicalExceptionVersion,policy.version);assert.equal(policy.physicalExceptionAccepted,true);
  assert.match(html,/href="styles.css"/);
  assert.doesNotMatch(css,/@import\s+url\s*\(/i);
});

test('Aurora tablet uses adaptive rail and two columns without reordering or hiding safety controls',()=>{
  const tablet=css.split('/* VIDA+ Glass Aurora — P10.3:')[1];
  assert.match(tablet,/@media \(min-width: 768px\)/);
  assert.match(tablet,/\.tabbar\s*\{[^}]*flex-direction: column/);
  assert.match(tablet,/\.mobile-drive-tab \{ display: flex/);
  assert.match(tablet,/#view-assistant\.active \{ left: var\(--aurora-rail-offset\)/);
  assert.match(tablet,/@media \(min-width: 1024px\)/);
  assert.match(tablet,/#view-home\.active, #view-agenda\.active \{[^}]*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.doesNotMatch(tablet,/grid-auto-flow:\s*dense|\border:\s*[-\d]/);
});

test('Aurora desktop scopes header, panel grids and hover to available width and preserves responsive fallback',()=>{
  const desktop=css.split('/* VIDA+ Glass Aurora — P10.4:')[1];
  assert.match(desktop,/\.aurora-desktop-header \{ display: none; \}/);
  assert.match(desktop,/@media \(min-width: 1200px\)/);
  assert.match(desktop,/#app\.aurora-desktop-ready \.aurora-desktop-header \{/);
  assert.match(desktop,/#app\.aurora-desktop-ready #txn-list:has/);
  assert.match(desktop,/@media \(min-width: 1560px\)/);
  assert.match(desktop,/repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(desktop,/\(hover: hover\) and \(pointer: fine\)/);
  assert.doesNotMatch(desktop,/grid-auto-flow:\s*dense|zoom:\s|user-select:\s*none/);
});

test('Aurora respects reduced transparency and system high contrast',()=>{
  assert.match(css,/prefers-reduced-transparency: reduce/);
  assert.match(css,/forced-colors: active/);
  assert.match(css,/outline: 3px solid Highlight/);
  assert.match(css,/\.sheet-head h2, \.sheet-lead/);
});
