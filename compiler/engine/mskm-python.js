/* MSKM Compile Pro — Python engine (CPython compiled to WebAssembly via Pyodide, MPL-2.0 / PSF). Developed by: Muhammad Shoaib Khan. */
(function () {
  'use strict';
  const MP = window.MSKMPython = {};
  const here = (document.currentScript && document.currentScript.src || location.href).replace(/[^\/]*$/, '');
  MP.supported = typeof WebAssembly === 'object' && typeof DecompressionStream === 'function' && typeof Worker === 'function';
  MP.ready = false;
  let loading = null, w = null, seq = 0; const waits = new Map();
  function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = () => { s.remove(); res(); }; s.onerror = () => rej(new Error('Engine file is missing: ' + src.split('/').pop() + ' (keep the "engine" folder next to the HTML file)')); document.head.appendChild(s); }); }
  function b64(s) { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  async function gunzip(parts) { return new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); }
  function call(msg) { return new Promise(res => { const id = ++seq; waits.set(id, res); w.postMessage(Object.assign({ id }, msg)); }); }
  MP.load = function (onProgress) {
    if (loading) return loading;
    onProgress = onProgress || (() => { });
    loading = (async () => {
      if (!MP.supported) throw new Error('This browser is too old for the Python engine. Please use a recent Chrome or Edge.');
      const D = window.MSKM_PY_DATA = [];
      const n = 4;
      for (let i = 0; i < n; i++) { onProgress({ stage: 'load', done: i, total: n }); await loadScript(here + 'py-data-' + String(i).padStart(2, '0') + '.js'); }
      onProgress({ stage: 'unpack' });
      const groups = {};
      for (const [name, idx, data] of D) (groups[name] || (groups[name] = []))[idx] = b64(data);
      window.MSKM_PY_DATA = null;
      const assets = {}, td = new TextDecoder();
      for (const name in groups) assets[name] = (await gunzip(groups[name])).buffer;
      const mainSrc = td.decode(assets['pyodide.mjs']), asmSrc = td.decode(assets['pyodide.asm.mjs']), lock = td.decode(assets['pyodide-lock.json']);
      onProgress({ stage: 'start' });
      w = new Worker(URL.createObjectURL(new Blob(["self.importScripts = function () { throw new Error(\"module-style worker\"); };\nlet py = null, assets = null, ns = 0;\nconst of = self.fetch;\nself.fetch = async (u, o) => { const k = String(u && u.url || u).split('/').pop().split('?')[0]; if (assets && assets[k]) return new Response(assets[k].slice(0), { headers: { 'Content-Type': /\\.wasm$/.test(k) ? 'application/wasm' : 'application/octet-stream' } }); return of(u, o); };\nself.onmessage = async e => {\n  const d = e.data, id = d.id;\n  if (d.cmd === 'init') {\n    try {\n      assets = d.assets;\n      const mainURL = URL.createObjectURL(new Blob([d.mainSrc], { type: 'text/javascript' }));\n      const asmURL = URL.createObjectURL(new Blob([d.asmSrc], { type: 'text/javascript' }));\n      const { loadPyodide } = await import(mainURL);\n      const asm = (await import(asmURL)).default;\n      py = await loadPyodide({ indexURL: 'mskm://py/', lockFileContents: d.lock, createPyodideModule: asm, stdLibURL: 'mskm://py/python_stdlib.zip' });\n      postMessage({ id, ok: true, version: py.version });\n    } catch (x) { postMessage({ id, ok: false, error: String(x && (x.stack || x.message) || x) }); }\n    return;\n  }\n  if (d.cmd === 'run') {\n    const enc = new TextDecoder();\n    let out = '', need = false, i = 0;\n    const lines = d.input ? d.input.split('\\n') : [];\n    if (lines.length && lines[lines.length - 1] === '') lines.pop();\n    py.setStdout({ write: b => { out += enc.decode(b, { stream: true }); return b.length; } });\n    py.setStderr({ write: b => { out += enc.decode(b, { stream: true }); return b.length; } });\n    py.setStdin({ stdin: () => { if (i < lines.length) return lines[i++] + '\\n'; need = true; return null; } });\n    const t0 = performance.now();\n    let error = null, line = 0;\n    try {\n      py.runPython('import random as _r\\n_r.seed(' + ((d.seed | 0) || 20251) + ')\\ndel _r\\n');\n      const g = py.globals.get('dict')();\n      g.set('__name__', '__main__');\n      py.runPython(d.source, { globals: g, filename: d.fileName || 'main.py' });\n      g.destroy();\n    } catch (x) {\n      let msg = String(x && x.message || x);\n      const tb = msg.split('\\n');\n      const k = tb.findIndex(l => /File \"(main\\.py|<exec>)\"/.test(l) || /^\\s*File \"[^\"]*\\.py\", line \\d+, in <module>/.test(l) && !/pyodide|_base/.test(l));\n      const keep = [];\n      let started = false;\n      for (const l of tb) {\n        if (/^Traceback/.test(l)) continue;\n        if (/File \"\\/lib\\/python|_pyodide|_base\\.py/.test(l)) { started = false; continue; }\n        if (/^\\s*File \"/.test(l)) started = true;\n        if (started || /^\\S/.test(l)) keep.push(l);\n      }\n      const name = d.fileName || 'main.py';\n      error = ('Traceback (most recent call last):\\n' + keep.join('\\n')).replace(/<exec>/g, name).trim();\n      if (/^\\s*File/.test(keep[0] || '') === false) error = keep.join('\\n').replace(/<exec>/g, name).trim();\n      const lm = [...error.matchAll(/File \"[^\"]*\", line (\\d+)/g)].pop();\n      if (lm) line = +lm[1];\n    }\n    postMessage({ id, stdout: out, error, line, need: need && !!error, runMs: performance.now() - t0 });\n  }\n};\n"], { type: 'text/javascript' })));
      w.onerror = e => { console.error('PYWORKER ' + (e.message || e)); for (const [k, r] of waits) { waits.delete(k); r({ ok: false, error: 'Python engine crashed: ' + (e.message || 'worker error') }); } };
      w.onmessage = e => { const r = waits.get(e.data.id); if (r) { waits.delete(e.data.id); r(e.data); } };
      const r = await call({ cmd: 'init', assets: { 'pyodide.asm.wasm': assets['pyodide.asm.wasm'], 'python_stdlib.zip': assets['python_stdlib.zip'] }, mainSrc, asmSrc, lock });
      if (!r.ok) throw new Error(r.error);
      MP.version = r.version; MP.ready = true;
    })();
    loading.catch(() => { loading = null; });
    return loading;
  };
  MP.run = async function (src, input, fileName, onProgress, seed) { await MP.load(onProgress); return await call({ cmd: 'run', source: src, input: input || '', fileName, seed: seed || 20251 }); };
  MP.reset = function () { if (w) { w.terminate(); w = null; } loading = null; MP.ready = false; };
})();
