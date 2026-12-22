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
  assert.equal(policy.activeSchema,4);assert.equal(policy.activationEnabled,false);assert.equal(policy.physicalChecksConfirmed,false);if(policy.status==='approved-v4-pending-physical'){assert.ok(['1.10.5','1.10.7','1.10.8','1.10.9','1.10.10','1.10.11','1.10.12','1.10.13','1.10.14','1.10.15'].includes(policy.version));assert.equal(policy.distributionAuthorized,true);assert.equal(policy.physicalExceptionVersion,policy.version);assert.equal(policy.physicalExceptionAccepted,true);}else{assert.equal(policy.status,'prepared');assert.equal(policy.distributionAuthorized,false);assert.equal(policy.physicalExceptionVersion,undefined);assert.equal(policy.physicalExceptionAccepted,undefined);}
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


// Compare composited colors, not only opaque tokens. The gradients lie
// between these endpoints; the bars also test the extremes of scrolled content.
const rgba=(block,key)=>{const m=block.match(new RegExp('--'+key+':\\s*rgba\\(([^)]+)\\)'));assert.ok(m,key);return m[1].split(',').map(Number)};
const composite=(layer,background)=>'#'+layer.slice(0,3).map((v,i)=>Math.round(v*layer[3]+parseInt(background.slice(1+i*2,3+i*2),16)*(1-layer[3])).toString(16).padStart(2,'0')).join('');
test('VIDA+ transparent cards and bars retain readable contrast across both themes',()=>{
  const glass=css.split('/* VIDA+ Glass')[1];
  const l=glass.match(/:root\s*\{([^}]+)\}/)[1],d=glass.match(/:root\[data-theme="dark"\]\s*\{([^}]+)\}/)[1];
  const auto=glass.match(/:root:not\(\[data-theme="light"\]\)\s*\{([^}]+)\}/)[1];
  assert.deepEqual(rgba(d,'glass-surface'),rgba(auto,'glass-surface'));
  assert.deepEqual(rgba(d,'aurora-glass'),rgba(auto,'aurora-glass'));
  for(const [tokens,theme] of [[light,l],[dark,d]]){
    const surface=rgba(theme,'glass-surface'),bar=rgba(theme,'aurora-glass'),glows=block(theme);
    assert.ok(surface[3]>=.28&&surface[3]<=.35,'card translucency');
    assert.ok(bar[3]>=.83&&bar[3]<=.85,'bar translucency');
    for(const under of [tokens.bg,glows['aurora-glow-a'],glows['aurora-glow-b']]){
      const bg=composite(surface,under);
      for(const fg of ['text','text-2','muted','accent','green','red','orange','blue'])assert.ok(contrast(tokens[fg],bg)>=4.5,fg+' / '+bg);
    }
    for(const under of ['#000000','#ffffff']){
      const bg=composite(bar,under);
      for(const fg of ['text','text-2','muted','accent'])assert.ok(contrast(tokens[fg],bg)>=4.5,fg+' / '+bg);
    }
  }
});
test('VIDA+ glass is progressive, excludes sensitive surfaces and respects opaque system preferences',()=>{
  const style=css.split('/* VIDA+ 1.9.9 — vidro')[1].split('/* VIDA+ 1.10.0')[0];
  assert.match(style,/@supports[^{}]+\{[\s\S]+background: var\(--glass-surface\)/);
  assert.match(style,/\.card:where\(:not\(\.hero, \.projection-hero, \.finance-integrity, \.backup-nudge\)\)/);
  assert.match(style,/prefers-reduced-transparency: reduce[\s\S]+background: var\(--card\)/);
  assert.match(style,/forced-colors: active[\s\S]+background: Canvas/);
  assert.doesNotMatch(style,/\bopacity\s*:/);
  assert.doesNotMatch(style,/\.sheet\s*\{|\.input\s*\{/);
});


test('desktop refinement is V4, fine-pointer scoped, width-adaptive and preserves document order',()=>{
  const pc=css.split('/* VIDA+ 1.10.0 — workspace para PC.')[1].split('/* VIDA+ 1.10.1')[0];
  assert.ok(pc);
  assert.match(css,/@media \(min-width: 1200px\), \(min-width: 1024px\) and \(hover: hover\) and \(pointer: fine\)/);
  for(const media of pc.matchAll(/@media ([^{]+)\{/g))assert.match(media[1],/min-width: (1024|1280)px.*hover: hover.*pointer: fine/);
  assert.match(pc,/--aurora-rail-width: clamp\(148px, 14vw, 214px\)/);
  assert.match(pc,/#txn-list:has\(> \.txn-day\)\s*\{\s*grid-template-columns: minmax\(0,1fr\)/);
  assert.match(pc,/max-width: 1199px/);
  assert.match(pc,/max-height: 720px/);
  assert.doesNotMatch(pc,/grid-auto-flow:\s*dense|\border\s*:|\bzoom\s*:|display\s*:\s*none|visibility\s*:\s*hidden/);
});
test('desktop refinement exposes all controls and keeps accessible financial, calendar and task targets',()=>{
  const pc=css.split('/* VIDA+ 1.10.0 — workspace para PC.')[1].split('/* VIDA+ 1.10.1')[0];
  assert.match(pc,/#desktop-sync-last[^}]*overflow-wrap: anywhere/);
  assert.match(pc,/#fin-seg \.seg-btn[^}]*min-height: 44px/);
  assert.match(pc,/\.financial-review \.chips[^}]*flex-wrap: wrap/);
  assert.match(pc,/\.task-del[^}]*width: 44px; height: 44px/);
  assert.match(pc,/\.intel-recurring[^}]*grid-column: 1 \/ -1/);
  assert.match(pc,/\.cal-day[^}]*min-height: clamp\(56px, 5.3vw, 80px\)/);
  assert.match(pc,/#txn-list \.txn-main[^}]*grid-template-columns/);
});

test('lighter glass uses desktop-only workspace lighting and keeps system accessibility overrides',()=>{
  const style=css.split('/* VIDA+ 1.10.3')[1].split('/* VIDA+ 1.10.4')[0];
  assert.match(style,/@media \(min-width: 1024px\) and \(hover: hover\) and \(pointer: fine\)/);
  assert.match(style,/background-size: 100% max\(100vh, 1100px\)/);
  assert.match(style,/prefers-reduced-transparency: reduce[\s\S]+background-image: none/);
  assert.match(style,/forced-colors: active[\s\S]+backdrop-filter: none/);
  assert.doesNotMatch(style,/\bopacity\s*:|\.input\s*\{|\.sheet\s*\{/);
});

test('PC compact dashboard defaults to full width; only adjacent compatible panels pair',()=>{
  const layout=css.split('/* VIDA+ 1.10.4')[1].split('/* VIDA+ 1.10.5')[0];
  assert.ok(layout);
  for(const m of layout.matchAll(/@media ([^{]+)\{/g))assert.match(m[1],/min-width: (1024|1280)px.*hover: hover.*pointer: fine/);
  assert.match(layout,/#view-home\.active > \*,[\s\S]*?#fin-body:has\(> \.net-row\) > \*\s*\{\s*grid-column: 1 \/ -1/);
  assert.match(layout,/:has\(> \.card > :only-child\):has\(\+ :is/);
  assert.match(layout,/\[data-summary-panel="categories"\]:has\(\.donut-wrap\) \+ \[data-summary-panel="history"\]:has\(\.bars-svg\)/);
  assert.match(layout,/height: clamp\(150px, 12vw, 190px\)/);
  assert.match(layout,/\.empty\.compact > p[\s\S]*?max-width: none/);
  assert.match(layout,/\.txn-row[\s\S]*?flex: 1 1 380px/);
  assert.doesNotMatch(layout,/grid-auto-flow:\s*dense|\border\s*:|display\s*:\s*none|visibility\s*:\s*hidden/);
});
