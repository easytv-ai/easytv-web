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
  console.log('Errors', errors);
  assert.deepEqual(errors, [], 'Navigation caused a browser error');
} finally {
  await send('Page.close').catch(() => {});
  ws.close();
}
