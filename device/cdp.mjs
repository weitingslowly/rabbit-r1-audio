// Evaluate JS in the R1 app's WebView over adb-forwarded devtools.
// usage: node device/cdp.mjs '<expr>' [out.png]   (port 9333)
const [, , expr, png] = process.argv;
const list = await (await fetch('http://localhost:9333/json')).json();
const ws = new WebSocket(list[0].webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const call = (method, params) =>
  new Promise((res) => {
    const my = ++id;
    ws.addEventListener('message', function h(ev) {
      const m = JSON.parse(ev.data);
      if (m.id === my) { ws.removeEventListener('message', h); res(m.result); }
    });
    ws.send(JSON.stringify({ id: my, method, params }));
  });
const r = await call('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
console.log(JSON.stringify(r.result?.value ?? r.exceptionDetails ?? r, null, 1));
if (png) {
  const s = await call('Runtime.evaluate', { expression: "document.getElementById('screen').toDataURL('image/png')", returnByValue: true });
  const fs = await import('node:fs');
  fs.writeFileSync(png, Buffer.from(s.result.value.split(',')[1], 'base64'));
  console.log('saved', png);
}
ws.close();
