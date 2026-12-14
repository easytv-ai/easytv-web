// Requires a running studio and Chrome with remote debugging enabled.
// Run: node scripts/check-locale-switch.mjs <Chrome debug port> [studio URL]
import assert from 'node:assert/strict';

const port = Number(process.argv[2]);
assert.ok(port, 'Pass the Chrome remote debugging port');
const baseUrl = process.argv[3] || 'http://localhost:3005';
const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = reject;
});
const pending = new Map();
const errors = [];
let id = 0;
ws.onmessage = ({ data }) => {
  const message = JSON.parse(data);
  if (pending.has(message.id)) {
    const job = pending.get(message.id);
    clearTimeout(job.timer);
    pending.delete(message.id);
    if (message.error) job.reject(Error(message.error.message));
    else job.resolve(message.result);
  }
  if (message.method === 'Runtime.exceptionThrown') {
    errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
  }
  if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
    errors.push(message.params.args.map(arg => arg.value || arg.description).join(' '));
  }
};
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const next = ++id;
    const timer = setTimeout(() => reject(Error(`CDP timeout ${method}`)), 90000);
    pending.set(next, { resolve, reject, timer });
    ws.send(JSON.stringify({ id: next, method, params }));
  });
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) {
    throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  }
  return result.result.value;
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function wait(expression) {
  const end = Date.now() + 120000;
  while (Date.now() < end) {
    if (await evaluate(expression)) return;
    await sleep(250);
  }
  throw Error(`Timeout ${expression}`);
}
try {
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: baseUrl + '/' });
  await wait("!!document.querySelector('#__nuxt')?.__vue_app__?.config.globalProperties.$nuxt && document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt.isHydrating === false");
  await evaluate("window.reviewApp = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$nuxt; true");
  for (const code of ['en', 'zh', 'fr', 'zh', 'en', 'zh']) {
    await evaluate(`window.reviewApp.$i18n.setLocale(${JSON.stringify(code)})`);
    await sleep(300);
    const page = await evaluate(`({
      path: location.pathname,
      locale: String(window.reviewApp.$i18n.locale.value || window.reviewApp.$i18n.locale),
      homepage: !!document.querySelector('.agent-page')
    })`);
    console.log('Switched language', code, page);
    assert.deepEqual(errors, [], 'Language switch caused a browser error');
    assert.equal(page.locale, code);
    assert.ok(page.homepage, 'Home page disappeared after language switch');
  }
  await evaluate("window.reviewHome = document.querySelector('.agent-page'); true");
  await evaluate("window.reviewApp.$router.push('/explore')");
  await evaluate("window.reviewApp.$router.push('/')");
  await sleep(300);
  const restored = await evaluate("document.querySelector('.agent-page') === window.reviewHome");
  assert.ok(restored, 'Ordinary navigation lost the cached home page');
  console.log('Same-language home cache restored', restored);
  async function selectLanguage(name) {
    await evaluate("document.querySelector('.studio-lang-pop__trigger').click()");
    await wait("!!document.querySelector('.studio-lang-pop__item')");
    await evaluate("[...document.querySelectorAll('.studio-lang-pop__item')].find(item => item.textContent.trim().startsWith(" + JSON.stringify(name) + ")).click()");
  }
  await evaluate(`window.removeLocaleDelay = window.reviewApp.hook('i18n:beforeLocaleSwitch', () =>
    new Promise(resolve => setTimeout(resolve, 700))); true`);
  await evaluate(`(() => {
    const spacer = document.createElement('div');
    spacer.style.height = '3000px';
    document.querySelector('.agent-page').appendChild(spacer);
    document.querySelector('.studio-content').scrollTop = 900;
  })()`);
  await selectLanguage('English');
  await sleep(100);
  const loading = await evaluate(`({
    busy: document.querySelector('.studio-content').getAttribute('aria-busy'),
    skeleton: getComputedStyle(document.querySelector('.space-switch-veil')).display,
    content: getComputedStyle(document.querySelector('.agent-page')).visibility,
    progressBar: getComputedStyle(document.querySelector('.nuxt-loading-indicator')).display,
    skeletonTop: document.querySelector('.space-switch-veil').getBoundingClientRect().top,
    contentTop: document.querySelector('.studio-content').getBoundingClientRect().top,
    skeletonPadding: getComputedStyle(document.querySelector('.space-switch-veil')).paddingLeft,
    contentPadding: getComputedStyle(document.querySelector('.studio-content')).paddingLeft
  })`);
  assert.equal(loading.busy, 'true');
  assert.equal(loading.skeleton, 'block');
  assert.equal(loading.content, 'hidden');
  assert.equal(loading.progressBar, 'none');
  assert.ok(Math.abs(loading.skeletonTop - loading.contentTop) < 1, 'Skeleton must cover the viewport even on a scrolled page');
  assert.equal(loading.skeletonPadding, loading.contentPadding);
  await wait("location.pathname === '/en' && document.querySelector('.studio-content').getAttribute('aria-busy') === 'false'");
  await evaluate('window.removeLocaleDelay(); true');
  console.log('Language skeleton appears immediately and settles after rendering');

  await evaluate(`window.removeLocaleGuard = window.reviewApp.$router.beforeEach(async to => {
    if (to.path === '/fr') {
      await new Promise(resolve => setTimeout(resolve, 500));
      return false;
    }
  }); true`);
  await selectLanguage('Français');
  await wait("document.querySelector('.studio-content').getAttribute('aria-busy') === 'false'");
  assert.equal(await evaluate('location.pathname'), '/en');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.agent-page')).visibility"), 'visible');
  await evaluate('window.removeLocaleGuard(); true');
  console.log('Cancelled language switch restores the previous content');
  console.log('Errors', errors);
  assert.deepEqual(errors, [], 'Navigation caused a browser error');
} finally {
  await send('Page.close').catch(() => {});
  ws.close();
}
