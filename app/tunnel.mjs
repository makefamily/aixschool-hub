// 폰 연결 통로: 이 PC가 클라우드플레어로 먼저 나가서 붙고, 폰은 https 주소로 들어온다(공유기 설정 없음).
// 오가는 내용은 클라우드플레어를 거치며 한 번 풀린다. 누가 들어올 수 있는지는 허브(server.mjs phoneGate)가 정한다.
// 프로그램: cloudflared(Apache-2.0) https://github.com/cloudflare/cloudflared
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { hubHome } from '../tools/lib.mjs';

const REL = 'https://github.com/cloudflare/cloudflared/releases/download/2026.12.2';
const BIN = {
  'darwin-arm64': ['cloudflared-darwin-arm64.tgz', '9a01239dc2fbdb1af4b7ea7230db612069ae2e6a2ca4466ee70e18b04b7156e3'],
  'darwin-x64': ['cloudflared-darwin-amd64.tgz', 'f64432dc7b116f78f70853900cc2bb2fd8bc2d9b38acd704b23dcdce2cacfa97'],
  'win32-x64': ['cloudflared-windows-amd64.exe', '6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264'],
}[process.platform === 'win32' ? 'win32-x64' : `${process.platform}-${process.arch}`]; // 윈도우 ARM은 x64 것을 그대로 돌린다
const dir = () => path.join(hubHome(), 'phone');
const sleep = (n) => new Promise((r) => setTimeout(r, n));

// 이 PC 몫의 주소와 이용권: { host, token }. 이용권은 이 주소 하나만 열 수 있다
export function ticket() { try { const j = JSON.parse(fs.readFileSync(path.join(dir(), 'tunnel.json'), 'utf8')); return /^[a-z0-9.-]+$/.test(j.host || '') && j.token ? j : null; } catch { return null; } }

// 주소 나눠 주는 곳(aixschool-phone). 빈 값이면 주소를 이미 받은 PC에서만 폰 연결이 보인다
export const ISSUER = process.env.AIHUB_PHONE_ISSUER ?? 'https://aixschool-phone.makefamily.workers.dev';
// 처음 켤 때 수강생 코드와 이름을 보내 이 PC 몫의 주소를 받아 둔다. 코드는 저장하지 않는다. 같은 PC 표로 다시 물으면 같은 주소가 온다
async function issuer(p, b) {
  fs.mkdirSync(dir(), { recursive: true }); const f = path.join(dir(), 'pc-id'); let pc = '';
  try { pc = fs.readFileSync(f, 'utf8').trim(); } catch {}
  if (!/^[0-9a-f]{64}$/.test(pc)) { pc = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(f, pc, { mode: 0o600 }); }
  let r; try { r = await fetch(`${ISSUER}${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pc, code: String(b.code || '').slice(0, 40), name: String(b.name || '').slice(0, 40), reason: b.reason === undefined ? undefined : String(b.reason).slice(0, 200) }), signal: AbortSignal.timeout(20_000) }); }
  catch { return { ok: false, msg: '인터넷 연결을 확인하고 다시 눌러 주세요' }; }
  const j = await r.json().catch(() => ({})); return r.ok ? { ...j, ok: true } : { ok: false, code: j.code || '', msg: j.msg || '지금은 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요' };
}
export async function claim(b) {
  if (ticket()) return { ok: true };
  const j = await issuer('/ticket', b); if (!j.ok) return j;
  if (!j.host || !j.token) return { ok: false, msg: '폰 주소를 받지 못했어요' };
  fs.writeFileSync(path.join(dir(), 'tunnel.json'), JSON.stringify({ host: j.host, token: j.token }), { mode: 0o600 });
  return ticket() ? { ok: true } : { ok: false, msg: '폰 주소를 저장하지 못했어요' };
}
export const askMore = (b) => issuer('/ask', b);

// 허브가 강제로 꺼지면 연결 프로그램만 남는다. 다음에 켤 때 그 번호가 아직 cloudflared일 때만 끈다
const pidFile = () => path.join(dir(), 'cloudflared.pid');
function clearLeftover() {
  let pid = 0; try { pid = Number(fs.readFileSync(pidFile(), 'utf8')); } catch { return; }
  if (Number.isInteger(pid) && pid > 1) {
    const q = process.platform === 'win32' ? spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 10_000 }) : spawnSync('ps', ['-p', String(pid), '-o', 'comm='], { timeout: 10_000 });
    if (/cloudflared-[0-9a-f]/.test(String(q.stdout || ''))) { try { process.kill(pid); console.log('[폰 연결] 지난번에 남은 연결 프로그램을 정리함'); } catch {} }
  }
  try { fs.unlinkSync(pidFile()); } catch {}
}

export function createTunnel({ port, bootId, onChange }) {
  let want = false, child = null, gen = 0;
  const st = { state: 'off', host: '', msg: '' };
  const set = (o) => { Object.assign(st, o); onChange({ ...st }); };
  // 받은 파일의 해시를 확인한 뒤에만 풀어서 쓴다. 어느 판을 풀어 두었는지는 파일 이름에 남긴다
  async function binary() {
    if (!BIN) throw new Error('이 PC에서는 아직 폰 연결을 쓸 수 없어요');
    const win = process.platform === 'win32', f = path.join(dir(), `cloudflared-${BIN[1].slice(0, 12)}${win ? '.exe' : ''}`);
    if (fs.existsSync(f)) return f;
    set({ state: 'getting' }); fs.mkdirSync(dir(), { recursive: true });
    const r = await fetch(`${REL}/${BIN[0]}`, { signal: AbortSignal.timeout(300_000) });
    if (!r.ok) throw new Error(`연결 프로그램을 받지 못했어요(HTTP ${r.status})`);
    const b = Buffer.from(await r.arrayBuffer());
    if (crypto.createHash('sha256').update(b).digest('hex') !== BIN[1]) throw new Error('받은 파일이 온전하지 않아요. 다시 켜 주세요');
    const part = `${f}.part`;
    if (win) fs.writeFileSync(part, b);
    else {
      const u = spawnSync('tar', ['-xzOf', '-', 'cloudflared'], { input: b, maxBuffer: 200 << 20 });
      if (u.status !== 0 || !u.stdout.length) throw new Error('받은 파일을 풀지 못했어요');
      fs.writeFileSync(part, u.stdout, { mode: 0o755 });
    }
    fs.renameSync(part, f); return f;
  }
  // 바깥 주소로 한 바퀴 돌아 이 허브가 답하는지 본다. 막 붙은 뒤 몇 초는 열 번에 한 번쯤 502가 나서(측정), 여섯 번 이어서 닿아야 됐다고 본다
  async function reach(host, my, sec) {
    let good = 0;
    for (const end = Date.now() + sec * 1000; Date.now() < end && my === gen;) {
      try { const r = await fetch(`https://${host}/pair/ping`, { signal: AbortSignal.timeout(15_000) }); if (r.ok && (await r.text()) === bootId) { if (++good >= 6) return true; await sleep(700); continue; } } catch {}
      good = 0; await sleep(1500);
    }
    return false;
  }
  const stop = () => { const c = child; child = null; if (c) { try { c.kill(); } catch {} } };
  async function loop(my) {
    let fails = 0;
    while (want && my === gen) {
      try {
        const bin = await binary(); if (my !== gen) return;
        const t = ticket(); if (!t) throw new Error('이 PC의 폰 주소가 없어요');
        set({ state: 'starting', msg: '', host: t.host });
        const c = (child = spawn(bin, ['tunnel', '--no-autoupdate', '--loglevel', 'error', '--url', `http://127.0.0.1:${port}`, 'run'], { env: { ...process.env, TUNNEL_TOKEN: t.token }, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true }));
        if (c.pid) { try { fs.writeFileSync(pidFile(), String(c.pid)); } catch {} }
        let log = ''; c.stderr.setEncoding('utf8'); c.stderr.on('data', (d) => { log = (log + d).slice(-2000); });
        const gone = new Promise((r) => { c.on('error', r); c.on('close', r); });
        const up = await Promise.race([reach(t.host, my, 60), gone.then(() => null)]);
        if (my !== gen) return;
        if (!up) { stop(); if (log) console.error(`[폰 연결] ${log.split(t.token).join('(가림)').trim().split('\n').pop().slice(0, 300)}`); throw new Error(up === null ? '연결 프로그램이 멈췄어요' : '바깥에서 이 PC까지 닿지 않아요'); }
        fails = 0; set({ state: 'on', msg: '' });
        await gone; if (my !== gen) return;
        throw new Error('연결이 끊겨 다시 잇는 중이에요');
      } catch (e) {
        if (my !== gen) return;
        console.error(`[폰 연결] ${e.message}`);
        set({ state: 'retry', msg: /fetch failed|aborted|timeout/i.test(e.message) ? '인터넷 연결을 확인하는 중이에요' : e.message });
        await sleep(Math.min(60_000, 3000 * 2 ** fails++));
      }
    }
  }
  process.on('exit', stop);
  return {
    get: () => ({ ...st }),
    start() { if (want) return; want = true; clearLeftover(); loop(++gen); },
    stop() { want = false; gen++; stop(); set({ state: 'off', msg: '' }); },
  };
}
