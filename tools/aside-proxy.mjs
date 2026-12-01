// 허브 Codex 안에서 부르는 aside 대신 실행기.
// 맥 Codex 보호 구역(seatbelt) 안에서는 키체인을 못 열어서 Aside 인증이 "No keychain is available"로 실패한다(12-01 학생 실사례, 재현함).
// 보호 구역 안이면(CODEX_SANDBOX 있음) 이 PC의 허브 서버(보호 구역 밖)에 대신 실행을 맡기고, 밖이면 진짜 aside를 그대로 실행한다.
// 사용: <허브 폴더>/bin/aside 껍데기가 node tools/aside-proxy.mjs "$@" 로 부른다.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { hubHome } from './lib.mjs';

const args = process.argv.slice(2);
const shimDir = path.join(hubHome(), 'bin');

function realAside() {
  const dirs = (process.env.PATH || '').split(path.delimiter).filter((d) => d && path.resolve(d) !== path.resolve(shimDir));
  const home = process.env.AIHUB_REAL_HOME || '';
  const cands = [...dirs.map((d) => path.join(d, 'aside')), home && path.join(home, '.local', 'bin', 'aside'), '/opt/homebrew/bin/aside', '/usr/local/bin/aside'].filter(Boolean);
  return cands.find((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } });
}

async function readStdin() {
  if (process.stdin.isTTY) return '';
  return await new Promise((r) => { let s = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', (d) => (s += d)); process.stdin.on('end', () => r(s)); process.stdin.on('error', () => r(s)); });
}

if (!process.env.CODEX_SANDBOX) {
  const bin = realAside();
  if (!bin) { console.error('Aside 프로그램을 찾지 못했어요'); process.exit(127); }
  const p = spawn(bin, args, { stdio: 'inherit' });
  p.on('error', (e) => { console.error(String(e.message || e)); process.exit(1); });
  p.on('close', (code) => process.exit(code ?? 1));
} else {
  let token = '';
  try { token = JSON.parse(fs.readFileSync(path.join(hubHome(), 'hub.json'), 'utf8').replace(/^﻿/, '')).token || ''; } catch {}
  const port = Number(process.env.AIHUB_PORT || 7710);
  const stdin = await readStdin();
  let res;
  try {
    res = await fetch(`http://127.0.0.1:${port}/api/aside`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-token': token }, body: JSON.stringify({ args, cwd: process.cwd(), stdin }) });
  } catch (e) {
    console.error('허브 서버에 연결하지 못했어요(AI 학교 허브가 켜져 있어야 해요): ' + String(e.cause?.code || e.message || e));
    process.exit(1);
  }
  if (!res.ok || !res.body) { let msg = ''; try { msg = (await res.json()).msg || ''; } catch {} console.error('허브가 Aside 실행을 거절했어요' + (msg ? ': ' + msg : '')); process.exit(1); }
  // 한 줄에 하나씩: {"o":"..."} 표준출력 · {"e":"..."} 오류출력 · {"code":0} 끝
  let buf = '', code = 1;
  const dec = new TextDecoder();
  for await (const chunk of res.body) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (!line) continue;
      let j; try { j = JSON.parse(line); } catch { continue; }
      if (j.o) process.stdout.write(j.o);
      if (j.e) process.stderr.write(j.e);
      if ('code' in j) code = j.code ?? 1;
    }
  }
  process.exitCode = code;
}
