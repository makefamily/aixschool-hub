// AI 학교 허브 공용 도구 함수 (맥·윈도우 공통, 외부 패키지 없음)
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PLATFORM = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'mac' : 'linux';

// 허브가 쓰는 PC별 폴더. 사용자 개인 Codex·Claude 설정과 섞이지 않게 따로 둔다.
// 기본: 코드가 <허브 폴더>/hub 에 있으면 그 위 폴더가 허브 폴더다(맥 ~/AISchoolHub, 윈도우 C:\\AISchoolHub).
export function hubHome() {
  if (process.env.AIHUB_HOME) return process.env.AIHUB_HOME;
  if (path.basename(REPO) === 'hub') return path.dirname(REPO);
  return PLATFORM === 'windows' ? 'C:\\AISchoolHub' : path.join(os.homedir(), 'AISchoolHub');
}
export const codexHome = () => path.join(hubHome(), 'codex-home');
export const workRoot = () => path.join(hubHome(), 'work');
// 내 규칙 파일: AI가 대화 중에 직접 한 줄씩 보탤 수 있게 이 폴더만 쓰기 허용(Codex writable_roots, Claude --add-dir)
export const myDir = () => path.join(hubHome(), 'my');
// 내 스킬: 특정 일을 할 때 쓰는 작업 순서. 규칙(rules.md 한 줄)과 따로, 스킬마다 폴더 하나로 둔다. 개인 스킬을 PC에서 찾아 넣은 것은 personal-skills 에 있다.
export const mySkillsDir = () => path.join(myDir(), 'skills');
export function mySkills() {
  const out = [];
  for (const dir of [mySkillsDir(), path.join(hubHome(), 'personal-skills')]) {
    let names = []; try { names = fs.readdirSync(dir); } catch { continue; }
    for (const n of names) {
      const f = path.join(dir, n, 'SKILL.md'); let t, at; try { t = fs.readFileSync(f, 'utf8'); at = fs.statSync(f).mtimeMs; } catch { continue; }
      const fm = (t.match(/^\uFEFF?---\s*\n([\s\S]*?)\n---/) || [])[1] || '';
      const get = (k) => { const v = ((fm.match(new RegExp(`^${k}:\\s*(.+)$`, 'm')) || [])[1] || '').trim(); if (v.startsWith('"')) { try { return JSON.parse(v); } catch {} } return v.replace(/^["']|["']$/g, ''); };
      if (!out.some((x) => x.skill === n)) out.push({ skill: n, title: get('title') || get('name') || n, desc: get('description'), dir: path.join(dir, n), at });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}
export function myRulesFile() {
  const f = path.join(myDir(), 'rules.md');
  try {
    fs.mkdirSync(myDir(), { recursive: true });
    const old = path.join(hubHome(), 'personal-rules.md');
    if (!fs.existsSync(f) && fs.existsSync(old)) fs.renameSync(old, f);
    if (!fs.existsSync(f)) fs.writeFileSync(f, '# 내 규칙\n\n## 내 규칙\n\n');
  } catch {}
  return f;
}
// 내 자료: 비어 있는 틀로 전달하고 학생이 채운다. 채울수록 결과가 내 것처럼 나온다.
const MARK = '<!-- 아래에 적어 주세요 -->';
const TPL = {
  'about.md': `# 나와 내 일\n\nAI가 글·기획·디자인을 할 때 가장 먼저 읽는 파일이에요. 짧게라도 적어 두면 결과가 훨씬 내 일에 맞게 나와요.\nAI에게 "내 자료 같이 채우자"라고 하면 질문하면서 대신 적어 줘요.\n\n- 내가 하는 일(업종·상품·서비스):\n- 내 고객은 누구인가:\n- 고객이 나를 찾는 이유:\n- 지금 가장 걸리는 문제:\n- 자주 쓰는 말·피하는 말:\n- 브랜드 색·글꼴(있으면):\n\n${MARK}\n`,
  'thinking.md': `# 내 생각·원칙\n\n내가 일할 때 지키는 기준, 좋아하는 방식, 절대 하지 않는 것을 적어요. 글의 관점과 판단이 내 것처럼 나와요.\n\n- 일할 때 지키는 기준:\n- 고객에게 꼭 전하고 싶은 것:\n- 하지 않는 것:\n\n${MARK}\n`,
  'writing/README.md': `# 내가 쓴 글\n\n이 폴더에 내가 직접 쓴 글을 3~10편 넣어 주세요(블로그·스레드·인스타·톡 공지 아무거나, 텍스트나 .md 파일).\nAI가 문장 길이·말투·자주 쓰는 표현을 보고 내 글처럼 써요.\n`,
  'refs/README.md': `# 닮고 싶은 레퍼런스\n\n좋아하는 글·디자인·영상의 캡처나 링크를 이 폴더에 넣어 주세요. AI가 구조와 느낌을 참고해요(그대로 베끼지는 않아요).\n`,
};
export function ensureMy() {
  for (const [rel, body] of Object.entries(TPL)) { const f = path.join(myDir(), rel); if (!fs.existsSync(f)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); } }
  myRulesFile();
}
// 채운 정도: 틀 밖에 내용이 있거나, 폴더에 파일이 있으면 채움
export function myStatus() {
  ensureMy();
  const filled = (rel) => { const t = fs.readFileSync(path.join(myDir(), rel), 'utf8'); const after = t.includes(MARK) ? t.split(MARK)[1] : ''; const lines = t.split('\n').filter((l) => /^- [^:]+:\s*\S/.test(l)).length; return after.replace(/\s/g, '').length >= 20 || lines >= 2; };
  const count = (dir) => { try { return fs.readdirSync(path.join(myDir(), dir)).filter((f) => !f.startsWith('.') && f !== 'README.md').length; } catch { return 0; } };
  const items = [
    { key: 'about', name: '나와 내 일', done: filled('about.md') },
    { key: 'thinking', name: '내 생각·원칙', done: filled('thinking.md') },
    { key: 'writing', name: `내가 쓴 글 ${count('writing')}편`, done: count('writing') >= 3 },
    { key: 'refs', name: `레퍼런스 ${count('refs')}개`, done: count('refs') >= 1 },
  ];
  return { dir: myDir(), items, done: items.filter((x) => x.done).length, total: items.length };
}

// 허브 Codex 실행 환경: 사용자 홈의 개인 스킬(~/.agents/skills 등)이 섞이지 않게 홈을 허브 안 빈 폴더로 돌린다.
// (대화 기록에 개인 규칙·스킬이 남으면 넘길 때 팀 저장소로 같이 올라가기 때문)
export function codexEnv(home = codexHome()) {
  const shim = path.join(hubHome(), 'home-shim');
  fs.mkdirSync(shim, { recursive: true });
  try { fs.mkdirSync(home, { recursive: true }); } catch {} // Codex는 이 폴더가 없으면 오류를 낸다
  const env = { ...process.env, CODEX_HOME: home, HOME: shim, USERPROFILE: shim };
  // 맥·윈도우 모두 Codex 보호 구역 안에서는 Aside 인증(맥 키체인 · 윈도우 설치 키)이 막혀 Aside가 못 돈다(12-01 재현)
  // → aside 를 허브 서버가 대신 돌리게 껍데기를 PATH 맨 앞에 둔다(tools/aside-proxy.mjs)
  const proxy = path.join(REPO, 'tools', 'aside-proxy.mjs');
  if ((PLATFORM === 'mac' || PLATFORM === 'windows') && fs.existsSync(proxy)) {
    try {
      const bin = path.join(hubHome(), 'bin');
      const f = path.join(bin, PLATFORM === 'windows' ? 'aside.cmd' : 'aside');
      const body = PLATFORM === 'windows'
        ? `@echo off\r\n"${process.execPath}" "${proxy}" %*\r\n`
        : `#!/bin/sh\nexec "${process.execPath}" "${proxy}" "$@"\n`;
      fs.mkdirSync(bin, { recursive: true });
      if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== body) { fs.writeFileSync(f, body); if (PLATFORM === 'mac') fs.chmodSync(f, 0o755); }
      const pk = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') || 'PATH'; // 윈도우는 'Path'
      env[pk] = [bin, ...(env[pk] || '').split(path.delimiter).filter((d) => d && d !== bin)].join(path.delimiter);
      env.AIHUB_HOME = hubHome(); env.AIHUB_REAL_HOME = os.homedir();
    } catch {}
  }
  return env;
}

export function has(cmd) {
  const r = spawnSync(PLATFORM === 'windows' ? 'where' : 'which', [cmd], { stdio: 'ignore', windowsHide: true });
  return r.status === 0;
}

// 링크는 실제 내용으로 복사한다(윈도우에서 링크가 안 되는 경우 대비)
export function copyDir(src, dst) {
  fs.cpSync(src, dst, { recursive: true, dereference: true, force: true });
}

// 키·토큰 모양 글자를 가린다. 넘김 꾸러미·대본 저장 전에 반드시 거친다.
const SECRET_PATTERNS = [
  /sk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/g,
  /gh[pousr]_[A-Za-z0-9]{30,}/g,
  /github_pat_[A-Za-z0-9_]{30,}/g,
  /xox[abpr]-[A-Za-z0-9-]{10,}/g,
  /AKIA[0-9A-Z]{16}/g,
  /AIza[0-9A-Za-z_-]{30,}/g,
  /\b\d{8,10}:[A-Za-z0-9_-]{30,}\b/g, // 텔레그램 봇 토큰
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, // JWT
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /((?:password|passwd|api[_-]?key|secret|token)\s*[:=]\s*["']?)[^\s"',]{8,}/gi,
];
export function redact(text) {
  let n = 0;
  let out = text;
  for (const re of SECRET_PATTERNS) {
    out = out.replace(re, (m, pre) => { n++; return (typeof pre === 'string' && m.startsWith(pre) ? pre : '') + '[가림]'; });
  }
  return { text: out, count: n };
}

export function findRollout(threadId, home = codexHome()) {
  const root = path.join(home, 'sessions');
  if (!fs.existsSync(root)) return null;
  const stack = [root];
  while (stack.length) {
    const d = stack.pop();
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (e.name.endsWith('.jsonl') && e.name.includes(threadId)) return p;
    }
  }
  return null;
}

export function args(argv = process.argv.slice(2)) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) { const k = a.slice(2); const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true; o[k] = v; }
    else o._.push(a);
  }
  return o;
}

// 윈도우는 codex.cmd를 셸 없이 못 띄우므로 npm 전역의 codex.js를 node로 직접 실행한다.
// 설치 스크립트가 허브 폴더 안(cli/)에 깐 Codex를 먼저 쓴다(관리자 권한·PATH 필요 없음).
// 맥: 앱을 Finder로 열면 PATH가 짧고 순서도 달라서, 이름만 있고 실행은 안 되는 옛 설치본이 먼저 잡히기도 한다(실측).
// 그래서 후보를 차례로 실제 실행해 보고(--version) 되는 것만 쓴다. 못 찾은 결과는 기억하지 않는다(나중에 설치하면 바로 잡히게).
let codexCmd;
const runs = (bin, pre = []) => { try { return spawnSync(bin, [...pre, '--version'], { stdio: 'ignore', timeout: 10000, windowsHide: true }).status === 0; } catch { return false; } };
const pathHits = (name) => (spawnSync(PLATFORM === 'windows' ? 'where' : 'which', PLATFORM === 'windows' ? [name] : ['-a', name], { encoding: 'utf8', windowsHide: true }).stdout || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
// nvm처럼 버전 폴더 아래에 깔린 프로그램(최신 버전 먼저)
function nvmBins(home, name) {
  try { const d = path.join(home, '.nvm', 'versions', 'node'); return fs.readdirSync(d).sort().reverse().map((v) => path.join(d, v, 'bin', name)); } catch { return []; }
}
export function codexCommand() {
  if (codexCmd) return codexCmd;
  const local = path.join(hubHome(), 'cli', 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
  if (PLATFORM !== 'windows') {
    if (fs.existsSync(local) && runs(process.execPath, [local])) return (codexCmd = [process.execPath, [local]]);
    const home = os.homedir();
    const cands = [...pathHits('codex'), ...['/opt/homebrew/bin', '/usr/local/bin', path.join(home, '.local', 'bin'), path.join(home, '.npm-global', 'bin'), path.join(home, '.volta', 'bin'), path.join(home, '.bun', 'bin')].map((d) => path.join(d, 'codex')), ...nvmBins(home, 'codex'), '/Applications/Codex.app/Contents/Resources/codex', '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex'];
    for (const c of [...new Set(cands)]) if (fs.existsSync(c) && runs(c)) return (codexCmd = [c, []]);
    return fs.existsSync(local) ? [process.execPath, [local]] : ['codex', []];
  }
  if (fs.existsSync(local)) return (codexCmd = [process.execPath, [local]]);
  const dirs = [...pathHits('codex').map((p) => path.dirname(p)), path.join(process.env.APPDATA || '', 'npm')];
  for (const d of [...new Set(dirs)]) {
    const js = path.join(d, 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    if (fs.existsSync(js)) return (codexCmd = [process.execPath, [js]]);
  }
  throw new Error('Codex 프로그램이 이 PC에 없어요. Claude만으로도 허브는 돌아가요.');
}

// Claude CLI 위치: PATH에 없어도 흔한 설치 자리를 찾아본다(공식 설치 파일·npm·brew·winget·volta·bun·nvm).
// 못 찾은 결과는 기억하지 않는다 — 허브가 켜진 뒤에 설치해도 '다시 확인'으로 바로 잡힌다.
let claudeCmd;
export function claudeCommand() {
  if (claudeCmd) return claudeCmd;
  if (process.env.AIHUB_CLAUDE_BIN) return (claudeCmd = PLATFORM === 'windows' ? resolveWinCmd(process.env.AIHUB_CLAUDE_BIN) : process.env.AIHUB_CLAUDE_BIN);
  const home = os.homedir(), E = process.env;
  const cands = PLATFORM === 'windows'
    ? [path.join(home, '.local', 'bin', 'claude.exe'), path.join(E.APPDATA || '', 'npm', 'claude.cmd'), path.join(E.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', 'claude.exe'), path.join(home, '.claude', 'local', 'claude.exe'), path.join(home, '.claude', 'bin', 'claude.exe'), path.join(home, '.bun', 'bin', 'claude.exe'), path.join(E.LOCALAPPDATA || '', 'Volta', 'bin', 'claude.exe'), path.join(home, 'scoop', 'shims', 'claude.exe')]
    : [path.join(home, '.local', 'bin', 'claude'), path.join(home, '.claude', 'local', 'claude'), path.join(home, '.claude', 'bin', 'claude'), '/opt/homebrew/bin/claude', '/usr/local/bin/claude', path.join(home, '.npm-global', 'bin', 'claude'), path.join(home, '.volta', 'bin', 'claude'), path.join(home, '.bun', 'bin', 'claude'), ...nvmBins(home, 'claude')];
  // 윈도우의 where는 확장자 없는 셸 스크립트(npm\claude)를 먼저 주는데 그건 실행이 안 된다 → .exe/.cmd만 쓴다
  const found = pathHits('claude');
  const onPath = PLATFORM === 'windows' ? found.find((f) => /\.exe$/i.test(f)) || found.find((f) => /\.cmd$/i.test(f)) : found[0];
  const picked = onPath || cands.find((c) => fs.existsSync(c));
  if (!picked) return 'claude';
  return (claudeCmd = PLATFORM === 'windows' ? resolveWinCmd(picked) : picked);
}

// codex 실행. 질문은 stdin(UTF-8)으로 넘긴다 — 윈도우에서 한글이 깨지지 않게.
export function runCodex(codexArgs, prompt, { cwd, home = codexHome() } = {}) {
  const [bin, pre] = codexCommand();
  const r = spawnSync(bin, [...pre, ...codexArgs], {
    cwd, input: prompt, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true,
    env: codexEnv(home),
  });
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

// 모델은 학생 구독의 Codex 기본값을 쓴다. 정해야 할 때만 AIHUB_MODEL 로 고정.
export const MODEL = process.env.AIHUB_MODEL || '';
export const modelArgs = () => (MODEL ? ['-m', MODEL] : []);

// Antigravity CLI(agy) 위치: PATH → 공식 설치 자리(윈도우 %LOCALAPPDATA%\agy\bin, 맥 ~/.local/bin). 설치 뒤 다시 찾도록 못 찾은 결과는 기억하지 않는다.
let agyCmd;
export function agyCommand() {
  if (agyCmd && fs.existsSync(agyCmd)) return agyCmd;
  const home = os.homedir();
  const found = pathHits('agy');
  const onPath = PLATFORM === 'windows' ? found.find((f) => /\.exe$/i.test(f)) : found[0];
  const cands = PLATFORM === 'windows' ? [path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'agy', 'bin', 'agy.exe')] : [path.join(home, '.local', 'bin', 'agy'), '/opt/homebrew/bin/agy', '/usr/local/bin/agy'];
  const picked = onPath || cands.find((c) => fs.existsSync(c)) || null;
  if (picked) agyCmd = picked;
  return picked;
}

// Aside CLI 위치: PATH → ~/.local/bin (윈도우는 aside.exe/aside.cmd)
let asideCmd;
export function asideCommand() {
  if (asideCmd !== undefined) return asideCmd;
  const home = os.homedir();
  const r = spawnSync(PLATFORM === 'windows' ? 'where' : 'which', ['aside'], { encoding: 'utf8', windowsHide: true });
  const found = (r.stdout || '').split(/\r?\n/).filter(Boolean);
  const onPath = PLATFORM === 'windows' ? found.find((f) => /\.(exe|cmd)$/i.test(f)) : found[0];
  const cands = PLATFORM === 'windows' ? [path.join(home, '.local', 'bin', 'aside.exe'), path.join(process.env.LOCALAPPDATA || '', 'Aside', 'CLI', 'current', 'aside.exe'), path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Aside', 'aside.exe')] : [path.join(home, '.local', 'bin', 'aside'), '/opt/homebrew/bin/aside', '/usr/local/bin/aside'];
  return (asideCmd = onPath || cands.find((c) => fs.existsSync(c)) || null);
}

// 윈도우 .cmd 껍데기는 cmd.exe를 거쳐야 해서 사용자 이름에 띄어쓰기·한글이 있으면 깨질 수 있다.
// npm 껍데기(claude.cmd)가 부르는 진짜 실행 파일(claude.exe)을 찾아 그걸 직접 실행한다.
export function resolveWinCmd(p) {
  if (!/\.cmd$/i.test(p || '')) return p;
  const dir = path.dirname(p), name = path.basename(p, path.extname(p));
  const exe = [path.join(dir, 'node_modules', '@anthropic-ai', 'claude-code', 'bin', `${name}.exe`), path.join(dir, `${name}.exe`)].find((f) => fs.existsSync(f));
  if (exe) return exe;
  try { // 껍데기 안에 적힌 .exe 경로를 읽는다
    const m = fs.readFileSync(p, 'utf8').match(/"%dp0%\\([^"]+\.exe)"/i);
    if (m) { const f = path.join(dir, m[1]); if (fs.existsSync(f)) return f; }
  } catch {}
  return p;
}
// 실행 방법: .exe 등은 직접(셸 없이), 어쩔 수 없이 .cmd면 따옴표로 감싸 cmd를 거친다
const q = (x) => (x === '' || /[\s&()^%!"<>|]/.test(x) ? `"${String(x).replace(/"/g, '""')}"` : x);
export function cliSpawnArgs(bin, args) {
  if (PLATFORM === 'windows' && /\.cmd$/i.test(bin || '')) return { cmd: q(bin), args: args.map(q), shell: true };
  return { cmd: bin, args, shell: false };
}
// 이 PC 점검: 사용자 폴더 이름과 AI 실행 방법
export function pcCheck() {
  const home = os.homedir();
  const how = (b) => (!b || (b === 'claude' || b === 'codex') && !fs.existsSync(b) ? 'none' : /\.cmd$/i.test(b) ? 'cmd' : 'direct');
  const cl = claudeCommand(); let ax = null; try { ax = asideCommand(); } catch {}
  let cx = null; try { const [b, pre] = codexCommand(); cx = pre[0] || b; } catch {}
  return { platform: PLATFORM, home, oddHome: /\s|[^\x00-\x7F]/.test(home), claude: { path: cl, how: how(cl) }, codex: { path: cx, how: cx ? how(cx) : 'none' }, aside: { path: ax, how: ax ? how(ax) : 'none' } };
}
