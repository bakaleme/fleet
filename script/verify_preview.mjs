// Reusable headless-Chrome verification for Fleet preview and static Pages.
// Usage: node script/verify_preview.mjs [baseUrl] [pages]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const BASE = process.argv[2] || 'http://127.0.0.1:8080';
const IS_PAGES = process.argv[3] === 'pages';
const PORT = Number(process.env.CDP_PORT || 19370);
const PROFILE = `/tmp/opencode/chrome-verify-prof-${PORT}`;
fs.rmSync(PROFILE, { recursive: true, force: true });
const chrome = spawn('/usr/bin/google-chrome-stable', ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-sandbox', '--disable-gpu', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let wsUrl;
for (let i = 0; i < 50; i++) {
  try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); const p = l.find(t => t.type === 'page'); if (p) { wsUrl = p.webSocketDebuggerUrl; break; } } catch {}
  await sleep(150);
}
const ws = new WebSocket(wsUrl);
await new Promise(r => { ws.onopen = r; });
let id = 0; const pend = new Map(); const errors = []; const iconFails = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.text || 'exception');
  if (m.method === 'Network.responseReceived') {
    const u = m.params.response?.url || '';
    if (u.includes('/static/icons/') && m.params.response.status >= 400) iconFails.push(`${m.params.response.status} ${u}`);
  }
};
const send = (method, params = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  return r?.result?.value;
}
async function nav(url, width, height = 1000) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 1000 });
  await send('Page.navigate', { url });
  await sleep(650);
}
const failures = [];

try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  const prodUrl = IS_PAGES ? `${BASE}/` : `${BASE}/overview?data=demo`;

  // 1. Production Overview cards + Stacks + repeat block + sidebar across widths
  for (const width of [1440, 390, 320]) {
    await nav(prodUrl, width);
    const r = await evalJs(`(() => {
      const groups = [...document.querySelectorAll('.ib-stack-group')];
      const groupsOk = groups.length === 3 && groups.every(g => {
        const bar = g.querySelector('.ib-stack-bar');
        const segs = [...g.querySelectorAll('.ib-stack-seg, .ib-stack-rest')];
        const sumCls = segs.reduce((a, s) => a + +(s.className.match(/bw-p(\\d+)/)?.[1] || 0), 0);
        const bw = bar ? bar.getBoundingClientRect().width : 0;
        const widthsOk = segs.every(s => {
          const p = +(s.className.match(/bw-p(\\d+)/)?.[1] || 0);
          return Math.abs(s.getBoundingClientRect().width - bw * p / 100) < 5;
        });
        const chips = [...g.querySelectorAll('.ib-stack-chip')];
        const hasOk = chips.some(c => c.classList.contains('ok'));
        return sumCls === 100 && widthsOk && chips.length >= 3 && hasOk;
      });
      const gh = document.querySelector('details.ov-group-strip');
      const rep = document.querySelector('details.ov-repeats');
      const ghOpenDefault = gh ? gh.open : null;
      const repOpenDefault = rep ? rep.open : null;
      const repHead = rep?.querySelector('.panel-title')?.textContent.trim() || '';
      const repSub = rep?.querySelector('.panel-sub-inline')?.textContent.trim() || '';
      const repFoot = rep?.querySelector('.ib-rep-foot')?.textContent.trim() || '';
      const repRows = document.querySelectorAll('.ib-rep-row').length;
      const repList = document.querySelector('.ib-rep-list');
      const repCols = repList ? getComputedStyle(repList).gridTemplateColumns.split(' ').length : 0;
      const repTitleCount = rep ? rep.querySelectorAll('.panel-title').length : 0;
      const repInnerHead = !!rep?.querySelector('.ib-rep-head');
      const repOk = !!gh && !!rep && ghOpenDefault === false && repOpenDefault === false
        && repRows >= 1 && repRows <= 2 && repCols === 1 && repTitleCount === 1 && !repInnerHead
        && repHead === 'Top repeat issue servers'
        && repSub === 'Servers with the most issues in the last 7 days'
        && repFoot === 'Servers with no issue for 7 days drop out of this list.';
      if (gh) gh.open = true;
      const onAttrs = [...document.querySelectorAll('*')].reduce((n, el) =>
        n + [...el.attributes].filter(a => /^on/i.test(a.name)).length, 0);
      const alertsBox = document.querySelector('.mini-alerts');
      const alertBtnTexts = [...document.querySelectorAll('.alert-action a')].map(a => a.textContent.trim());
      const ghZero = document.querySelectorAll('.ghm-zero').length;
      const ghZeroSvg = document.querySelectorAll('.ghm-zero svg, .ghm-blk.is-zero svg').length;
      return {
        groupsOk, repOk, ghOpenDefault, repOpenDefault, repRows, repCols,
        ghZero, ghZeroSvg,
        alertScroll: !!alertsBox && getComputedStyle(alertsBox).overflowY === 'auto' && alertsBox.scrollHeight > alertsBox.clientHeight + 1,
        alertScrollable: !!alertsBox && alertsBox.scrollHeight > alertsBox.clientHeight + 1,
        alertFade: alertsBox ? getComputedStyle(alertsBox).maskImage : '',
        alertBtnTexts,
        ghmRows: document.querySelectorAll('.ghm-row').length,
        ghmTabs: document.querySelectorAll('.ghm-tabs label').length,
        ghVisibleRows: [...document.querySelectorAll('.ghm-pane')].find(p => getComputedStyle(p).display !== 'none')?.querySelectorAll('.ghm-row').length || 0,
        ghmClip: [...document.querySelectorAll('.ghm-blk')].filter(el => getComputedStyle(el).display !== 'none' && el.scrollWidth > el.clientWidth + 1).length,
        countSec: !!document.querySelector('.ib-count-sec') || !!document.querySelector('.ib-scale-axis'),
        hz: !!document.querySelector('.hz-card, .hz-dev-bar'),
        picker: !!document.querySelector('.proto-picker'),
        scripts: document.scripts.length,
        styleTags: document.querySelectorAll('style').length,
        inlineStyles: document.querySelectorAll('[style]').length,
        onAttrs,
        dataSwitch: !!document.querySelector('.data-switch'),
        ovX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    })()`);
    for (const k of ['groupsOk', 'repOk']) if (!r[k]) failures.push(`${width}px prod ${k} false`);
    if (r.ghmRows !== 12) failures.push(`${width}px prod ghmRows=${r.ghmRows}`);
    if (r.ghmTabs !== 2) failures.push(`${width}px prod ghmTabs=${r.ghmTabs}`);
    if (r.ghVisibleRows !== 4) failures.push(`${width}px prod ghVisibleRows=${r.ghVisibleRows}`);
    if (r.ghmClip !== 0) failures.push(`${width}px prod ghmClip=${r.ghmClip}`);
    if (r.ghZero < 1 || r.ghZeroSvg !== 0) failures.push(`${width}px prod group-health zero placeholders=${r.ghZero}/${r.ghZeroSvg}`);
    // Desktop and mobile: alerts capped with internal scroll + fade (all 10 remain accessible).
    if (!r.alertScrollable || !r.alertScroll) failures.push(`${width}px prod alert scroll behavior failed`);
    if (!r.alertFade.includes('linear-gradient')) failures.push(`${width}px prod alert fade missing`);
    for (const k of ['countSec', 'hz', 'picker', 'styleTags', 'inlineStyles', 'onAttrs']) if (r[k]) failures.push(`${width}px prod ${k}=${r[k]}`);
    if (r.scripts !== 0) failures.push(`${width}px prod scripts=${r.scripts}`);
    if (r.ovX) failures.push(`${width}px prod ovX true`);
    if (IS_PAGES && r.dataSwitch) failures.push(`${width}px Pages leaked dev data switch`);
    if (!IS_PAGES && !r.dataSwitch) failures.push(`${width}px local missing dev data switch`);
    console.log('PROD', JSON.stringify({ width, ...r }));
  }

  if (!IS_PAGES) {
    // 2. Sidebar Priority shows P1-P4 (incl. P4 Unknown) + open issue counts
    await nav(`${BASE}/servers?group=priority&data=demo`, 1440);
    const pri = await evalJs(`(() => {
      const sums = [...document.querySelectorAll('.sidebar .s-group summary')];
      const labels = sums.map(s => (s.querySelector('.s-group-name') || s).textContent.trim());
      const buckets = [...document.querySelectorAll('.sidebar .s-group')];
      const p4 = buckets.find(b => b.textContent.includes('P4 · Unknown'));
      return {
        labels,
        openCount: document.querySelectorAll('.sidebar .s-group-open').length,
        open6: !!document.querySelector('.s-group-open[title="6 open issues"]'),
        p4NoServers: !!p4 && p4.querySelector('.s-group-n')?.textContent.trim() === '0' && !p4.querySelector('.s-group-list'),
        sums: sums.map(s => s.textContent.replace(/\\s+/g, ' ').trim()),
      };
    })()`);
    const wantPri = ['P1 · Critical', 'P2 · Medium', 'P3 · Low', 'P4 · Unknown'];
    for (const l of wantPri) if (!pri.labels.some(x => x.startsWith(l))) failures.push(`priority sidebar missing ${l}`);
    if (pri.openCount !== 4) failures.push(`priority sidebar open badges=${pri.openCount}`);
    if (!pri.open6) failures.push('priority sidebar missing 6 open issues on P1');
    if (!pri.p4NoServers) failures.push('priority sidebar P4 should show 0 servers and no list');
    console.log('PRIORITY', JSON.stringify(pri));

    // 3. Sidebar Tags omits main group tags, keeps cross-cutting tags
    await nav(`${BASE}/servers?group=tag&data=demo`, 1440);
    const tag = await evalJs(`(() => {
      const labels = [...document.querySelectorAll('.sidebar .s-group summary')].map(s => s.textContent.replace(/\\s+/g, ' ').trim());
      return { labels };
    })()`);
    if (!tag.labels.some(x => x.includes('Production')) || !tag.labels.some(x => x.includes('Core'))) failures.push('tags sidebar missing Production/Core');
    for (const gt of ['Data', 'Web', 'Identity', 'Storage', 'Monitoring', 'Lab']) {
      if (tag.labels.some(x => new RegExp('^#' + gt + '\\\\b').test(x))) failures.push(`tags sidebar leaked group tag #${gt}`);
    }
    console.log('TAGS', JSON.stringify(tag));

    // 4. Skip-to-pagination only with pager; data=many 1000-row fixture bounded
    await nav(`${BASE}/servers?data=many`, 1440);
    const many = await evalJs(`(() => ({
      skip: !!document.querySelector('a.skip-pager[href="#pagination"]'),
      pager: !!document.getElementById('pagination'),
      rows: document.querySelectorAll('tbody tr.row-hover').length,
      pageInfo: document.querySelector('.pager-info')?.textContent.trim(),
      first: !!document.querySelector('a.pager-btn[rel="next"]'),
      ovX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }))()`);
    if (!many.skip || !many.pager || many.rows > 100 || !many.first || many.ovX) failures.push(`many pagination failed: ${JSON.stringify(many)}`);
    console.log('MANY', JSON.stringify(many));

    await nav(`${BASE}/servers?data=demo`, 1440);
    const one = await evalJs(`({ skip: !!document.querySelector('a.skip-pager'), pager: !!document.getElementById('pagination'), rows: document.querySelectorAll('tbody tr.row-hover').length })`);
    if (one.skip || one.pager) failures.push(`sample servers unexpectedly paged: ${JSON.stringify(one)}`);

    // 4a. Collapsed filter bar reclaims desktop width; opens to rail; chevron points right closed/down open
    const fltClosed = await evalJs(`(() => {
      const lay = document.querySelector('.browse-layout');
      const rail = document.querySelector('.filter-rail');
      const res = lay?.querySelector(':scope > :last-child');
      const chev = document.querySelector('.filter-toggle-chev');
      const R = e => e.getBoundingClientRect();
      return {
        open: document.querySelector('.filter-collapse')?.open,
        layW: Math.round(R(lay).width), railW: Math.round(R(rail).width),
        sameX: Math.abs(R(res).left - R(rail).left) < 1,
        chev: chev ? getComputedStyle(chev).transform : '',
      };
    })()`);
    await evalJs(`document.querySelector('.filter-collapse').open = true`);
    await sleep(280);
    const fltOpen = await evalJs(`(() => {
      const lay = document.querySelector('.browse-layout');
      const rail = document.querySelector('.filter-rail');
      const res = lay?.querySelector(':scope > :last-child');
      const chev = document.querySelector('.filter-toggle-chev');
      const R = e => e.getBoundingClientRect();
      return {
        open: document.querySelector('.filter-collapse')?.open,
        railW: Math.round(R(rail).width), resW: Math.round(R(res).width),
        rightOfRail: R(res).left > R(rail).right,
        chev: chev ? getComputedStyle(chev).transform : '',
      };
    })()`);
    const chevRight = /-1/.test(fltClosed.chev);
    const chevDown = !/-1/.test(fltOpen.chev);
    if (fltClosed.open !== false || !fltClosed.sameX || Math.abs(fltClosed.railW - fltClosed.layW) > 2 || !chevRight)
      failures.push(`filter collapsed layout failed: ${JSON.stringify(fltClosed)}`);
    if (fltOpen.open !== true || Math.abs(fltOpen.railW - 224) > 2 || !fltOpen.rightOfRail || !chevDown)
      failures.push(`filter open layout failed: ${JSON.stringify(fltOpen)}`);
    console.log('FILTER', JSON.stringify({ closed: fltClosed, open: fltOpen }));

    // 4a2. Alert actions name their target server
    await nav(`${BASE}/alerts?data=demo`, 1440);
    const alertBtns = await evalJs(`(() => {
      const links = [...document.querySelectorAll('.alert-action a')];
      return {
        labels: links.map(a => a.textContent.trim()),
        generic: links.some(a => a.textContent.trim() === 'Open server →'),
        titled: links.every(a => /^Open WIN-/.test(a.getAttribute('title') || '') && /^Open WIN-/.test(a.getAttribute('aria-label') || '')),
      };
    })()`);
    if (alertBtns.labels.length !== 10 || !alertBtns.generic || !alertBtns.titled)
      failures.push(`alert action labels failed: ${JSON.stringify(alertBtns)}`);
    console.log('ALERTBTNS', JSON.stringify(alertBtns));

    // 4b. /groups Cloudflare-style status page across widths
    for (const width of [1440, 390, 320]) {
      await nav(`${BASE}/groups?data=demo`, width);
      const g = await evalJs(`(() => ({
        stats: document.querySelectorAll('.gs-stat').length,
        cards: document.querySelectorAll('.panel.gs-card').length,
        metrics: document.querySelectorAll('.gs-metric').length,
        links: document.querySelectorAll('.gs-lg').length,
        scripts: document.scripts.length,
        ovX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      }))()`);
      if (g.stats !== 4 || g.cards !== 8 || g.metrics !== 16 || g.links < 10 || g.scripts !== 0 || g.ovX)
        failures.push(`${width}px groups failed: ${JSON.stringify(g)}`);
      console.log('GROUPS', JSON.stringify({ width, ...g }));
    }

    // 5. Repeat block rows after reset observation + empty dataset fallback
    await nav(`${BASE}/overview?data=empty`, 1440);
    const empty = await evalJs(`(() => ({
      emptyRep: document.querySelector('.ib-rep-empty')?.textContent.trim(),
      repRows: document.querySelectorAll('.ib-rep-row').length,
      rep: !!document.querySelector('.ib-rep'),
      repOpen: document.querySelector('details.ov-repeats')?.open,
      ghOpen: document.querySelector('details.ov-group-strip')?.open,
      kpiStale: document.querySelectorAll('.kpi-val.is-stale').length,
      denoms: document.querySelectorAll('.kpi-val .denom').length,
      emptyKpiText: document.querySelector('.kpi-rail')?.innerText.includes('0 GB of 0 GB') || false,
      scripts: document.scripts.length,
    }))()`);
    if (empty.repRows !== 0 || empty.scripts !== 0 || empty.repOpen !== false || empty.ghOpen !== false
      || empty.emptyRep !== 'No server issues in the last 7 days'
      || empty.kpiStale !== 7 || empty.denoms !== 0 || empty.emptyKpiText)
      failures.push(`empty overview failed: ${JSON.stringify(empty)}`);
    console.log('EMPTY', JSON.stringify(empty));
  }

  const nf = await fetch(`${BASE}/no-such-route`);
  const nfBody = await nf.text();
  const nfMeta = (nfBody.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/i) || [])[1] || '';
  const nfCsp = `${nf.headers.get('content-security-policy') || ''} ${nfMeta}`;
  if (nf.status !== 404 || !nfCsp.includes("script-src 'none'")) failures.push('404 headers wrong');
  if (errors.length) failures.push(`console errors: ${errors.length}`);
  if (iconFails.length) failures.push(`icon fetch fails: ${iconFails.length}`);
  console.log('VERIFY RESULT:', failures.length ? 'FAIL: ' + failures.join('; ') : 'ALL PASS');
  if (failures.length) process.exitCode = 1;
} finally {
  ws.close(); chrome.kill('SIGKILL'); await sleep(300);
  fs.rmSync(PROFILE, { recursive: true, force: true });
}
