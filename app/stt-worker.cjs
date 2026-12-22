// Qwen3-ASR을 메모리에 올려 두고 한 줄에 하나씩 받아 적는다(app/stt.mjs가 켜고 끈다). 서버와 따로 돌아 여기서 멈춰도 허브는 그대로다.
const path = require('path'), fs = require('fs');
const dir = process.argv[2], q = path.join(dir, 'qwen');
const native = path.join(dir, 'node_modules', `sherpa-onnx-${process.platform === 'win32' ? 'win' : 'darwin'}-${process.arch}`);
if (process.platform === 'win32') process.env.PATH = `${native};${process.env.PATH}`;
const s = require(path.join(dir, 'node_modules', 'sherpa-onnx-node'));
const threads = Math.max(2, Math.min(4, Math.floor(require('os').cpus().length / 2)));
const rec = new s.OfflineRecognizer({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { qwen3Asr: { convFrontend: path.join(q, 'conv_frontend.onnx'), encoder: path.join(q, 'encoder.int8.onnx'), decoder: path.join(q, 'decoder.int8.onnx'), tokenizer: path.join(q, 'tokenizer'), maxTotalLen: 1024, maxNewTokens: 256, temperature: 1e-6, topP: 0.8, seed: 42, hotwords: '' }, tokens: '', numThreads: threads, provider: 'cpu', debug: 0 } });
const RATE = 16000;
// 긴 말은 가장 조용한 곳에서 잘라 20초 안쪽으로 나눈다
function cut(x) {
  const out = []; let at = 0;
  while (x.length - at > 20 * RATE) {
    let best = at + 20 * RATE, low = Infinity; const w = RATE / 5;
    for (let i = at + 10 * RATE; i + w <= at + 20 * RATE; i += w / 2) { let e = 0; for (let k = i; k < i + w; k++) e += x[k] * x[k]; if (e < low) { low = e; best = i + w / 2; } }
    out.push(x.slice(at, best)); at = best;
  }
  out.push(x.slice(at)); return out;
}
function run(file) {
  const b = fs.readFileSync(file), n = (b.length - 44) >> 1, x = new Float32Array(n); let peak = 0;
  for (let i = 0; i < n; i++) { x[i] = b.readInt16LE(44 + i * 2) / 32768; peak = Math.max(peak, Math.abs(x[i])); }
  return cut(x).filter((c) => c.length > RATE * 0.3 && c.some((v) => Math.abs(v) > peak * 0.05)).map((samples) => { const st = rec.createStream(); st.acceptWaveform({ sampleRate: RATE, samples }); rec.decode(st); return rec.getResult(st).text.trim(); }).join(' ');
}
let buf = ''; process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); let m; try { m = JSON.parse(l); } catch { continue; } let r; try { r = { id: m.id, text: run(m.file) }; } catch (e) { r = { id: m.id, err: String(e.message || e) }; } process.stdout.write(JSON.stringify(r) + '\n'); } });
process.stdin.on('end', () => process.exit(0));
