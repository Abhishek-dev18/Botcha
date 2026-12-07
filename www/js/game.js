/* Botcha · Hunter OS — game logic (no build step, no dependencies) */
(() => {
'use strict';

// ---------- config ----------
const SITE = 'botcha-iota.vercel.app'; // change when you add your own domain
const LAUNCH = new Date(2026, 11, 1); // Day 1 = 1 Dec 2026 (local time)
const ROUNDS_PER_MISSION = 5;
const ROUND_SECS = 20;
const RANKS = [[0,'ROOKIE'],[500,'AGENT I'],[1500,'AGENT II'],[3000,'AGENT III'],[6000,'GHOST']];
const ROUNDS = window.BOTCHA_ROUNDS || [];

// ---------- helpers ----------
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
const dayNo = () => Math.floor((today() - LAUNCH) / 864e5) + 1;
function rng(seed){ return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function shuffle(a, r){ a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const rankFor = xp => { let r = RANKS[0]; for (const k of RANKS) if (xp >= k[0]) r = k; return r; };
const nextRank = xp => RANKS.find(k => k[0] > xp);

// ---------- storage (safe if unavailable) ----------
const KEY = 'botcha_v1';
const blank = { introSeen:false, xp:0, played:0, correct:0, total:0, streak:0, lastDay:0, best:0, results:{}, fool:[], muted:false };
let S = load();
function load(){ try { return Object.assign({}, blank, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch(e){ return Object.assign({}, blank); } }
function save(){ try { localStorage.setItem(KEY, JSON.stringify(S)); } catch(e){} }

// ---------- sound ----------
let ac = null;
function beep(freqs, dur = .09, type = 'square', gain = .05){
  if (S.muted) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = ac.currentTime;
    freqs.forEach((f, i) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(gain, t0 + i * dur); g.gain.exponentialRampToValueAtTime(.0001, t0 + (i + 1) * dur);
      o.connect(g).connect(ac.destination); o.start(t0 + i * dur); o.stop(t0 + (i + 1) * dur + .02);
    });
  } catch(e){}
}
const sfx = {
  tick: () => beep([880], .04, 'square', .025),
  lock: () => beep([520, 780], .06),
  win:  () => beep([660, 880, 1320], .08, 'triangle', .07),
  lose: () => beep([220, 140], .16, 'sawtooth', .05),
  scan: () => beep([1200, 1500, 1800], .05, 'sine', .04)
};
const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch(e){} };

// ---------- logo ----------
const MARK = `<svg class="mark" viewBox="0 0 200 200" aria-hidden="true"><g fill="none" stroke="#3df5ff" stroke-width="10" stroke-linecap="square"><path d="M18 58V18H58"/><path d="M142 18H182V58"/><path d="M182 142V182H142"/><path d="M58 182H18V142"/></g><line x1="100" y1="62" x2="100" y2="44" stroke="#3df5ff" stroke-width="6" stroke-linecap="round"/><circle cx="100" cy="38" r="8" fill="#ff2e88"/><rect x="52" y="62" width="96" height="84" rx="24" fill="#0f2633" stroke="#3df5ff" stroke-width="6"/><g stroke="#ff2e88" stroke-width="7" stroke-linecap="round"><line x1="70" y1="88" x2="88" y2="106"/><line x1="88" y1="88" x2="70" y2="106"/><line x1="112" y1="88" x2="130" y2="106"/><line x1="130" y1="88" x2="112" y2="106"/></g><rect x="84" y="122" width="32" height="7" rx="3.5" fill="#3df5ff" opacity=".7"/></svg>`;
const RET = `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="35" fill="none" stroke="#e6fbff" stroke-width="13"/><g stroke="#3df5ff" stroke-width="6"><line x1="50" y1="0" x2="50" y2="16"/><line x1="50" y1="84" x2="50" y2="100"/><line x1="0" y1="50" x2="16" y2="50"/><line x1="84" y1="50" x2="100" y2="50"/></g><circle cx="50" cy="50" r="10" fill="#ff2e88"/></svg>`;
const WORD = `<span class="wordmark" aria-label="Botcha"><span aria-hidden="true">B</span>${RET}<span aria-hidden="true">TCHA</span></span>`;
document.querySelectorAll('[data-logo]').forEach(e => e.innerHTML = MARK + WORD);
document.querySelectorAll('[data-logo-row]').forEach(e => e.innerHTML = MARK + WORD);

// ---------- screens ----------
const screens = ['intro','home','round','results','fool','how'];
function show(name){
  screens.forEach(s => $('s-' + s).hidden = s !== name);
  window.scrollTo(0, 0);
  if (name === 'home') renderHome();
  if (name === 'fool') renderFool();
}
document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => show('home')));

// ---------- intro ----------
const slides = $('introSlides');
let slideI = 0;
function setSlide(i){
  slideI = i;
  slides.children[i].scrollIntoView({ behavior:'smooth', inline:'center', block:'nearest' });
  [...$('introDots').children].forEach((d, k) => d.classList.toggle('on', k === i));
  $('introNext').textContent = i === slides.children.length - 1 ? "LET'S HUNT" : 'NEXT';
}
slides.addEventListener('scroll', () => {
  const i = Math.round(slides.scrollLeft / slides.clientWidth);
  if (i !== slideI) { slideI = i; [...$('introDots').children].forEach((d, k) => d.classList.toggle('on', k === i)); $('introNext').textContent = i === slides.children.length - 1 ? "LET'S HUNT" : 'NEXT'; }
}, { passive:true });
$('introNext').addEventListener('click', () => {
  if (slideI < slides.children.length - 1) setSlide(slideI + 1);
  else { S.introSeen = true; save(); show('home'); }
});

// ---------- home ----------
function fmtLeft(){
  const now = new Date(), t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const m = Math.max(0, Math.round((t - now) / 60000));
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}
function renderHome(){
  const r = rankFor(S.xp), n = nextRank(S.xp);
  $('hRank').textContent = r[1];
  $('hXp').textContent = S.xp.toLocaleString('en-IN');
  $('hXpBar').style.width = n ? Math.round((S.xp - r[0]) / (n[0] - r[0]) * 100) + '%' : '100%';
  $('hXpNext').textContent = n ? `${(n[0] - S.xp).toLocaleString('en-IN')} XP to ${n[1]}` : 'Top rank reached. Legend.';
  const live = S.lastDay === dayNo() || S.lastDay === dayNo() - 1;
  $('hStreak').textContent = live ? S.streak : 0;
  $('hAcc').textContent = S.total ? Math.round(S.correct / S.total * 100) + '%' : '–';
  $('hPlayed').textContent = S.played;
  $('hDay').textContent = 'DAY ' + dayNo();
  const done = S.results[dayNo()];
  if (done) {
    $('hMissionTitle').textContent = `Mission complete: ${done.caught}/5 bots caught.`;
    $('hMissionSub').textContent = `Next mission in ${fmtLeft()}. Keep your streak alive.`;
    $('startBtn').textContent = "VIEW TODAY'S RESULT";
  } else {
    $('hMissionTitle').textContent = '5 rounds. 5 bots hiding in plain sight.';
    $('hMissionSub').textContent = 'Same rounds for every player today.';
    $('startBtn').textContent = 'START MISSION';
  }
  const d0 = dayNo(), names = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  $('hWeek').innerHTML = [...Array(7)].map((_, i) => {
    const d = d0 - 6 + i, r = S.results[d], dt = new Date(today().getTime() - (6 - i) * 864e5);
    const h = r ? Math.max(6, r.caught / 5 * 100) : 0;
    return `<div class="wb${d === d0 ? ' now' : ''}"><span class="v">${r ? r.caught : ''}</span><div class="col"><i style="height:${h}%"></i></div><small>${d === d0 ? 'TODAY' : names[dt.getDay()].toUpperCase()}</small></div>`;
  }).join('');
  $('hBest').textContent = 'BEST: ' + (S.best ? S.best.toLocaleString('en-IN') + ' PTS' : '–');
  $('muteBtn').innerHTML = S.muted
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4zM17 9l4 6M21 9l-4 6"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4zM17 8a5 5 0 0 1 0 8M19.5 5.5a9 9 0 0 1 0 13"/></svg>';
}
$('muteBtn').addEventListener('click', () => { S.muted = !S.muted; save(); renderHome(); if (!S.muted) sfx.lock(); });
$('startBtn').addEventListener('click', () => {
  const done = S.results[dayNo()];
  if (done) showResults(done, true); else startMission('daily');
});
$('practiceBtn').addEventListener('click', () => startMission('practice'));
$('foolBtn').addEventListener('click', () => show('fool'));
$('howBtn').addEventListener('click', () => show('how'));

// ---------- mission ----------
let M = null; // current mission
function buildRounds(mode){
  const N = ROUNDS.length, d = dayNo();
  let idx;
  if (mode === 'daily') idx = [...Array(ROUNDS_PER_MISSION)].map((_, i) => ((d - 1) * ROUNDS_PER_MISSION + i) % N);
  else idx = shuffle([...Array(N).keys()], rng(Date.now())).slice(0, ROUNDS_PER_MISSION);
  return idx.map((ri, k) => {
    const R = ROUNDS[ri], r = rng(mode === 'daily' ? d * 1000 + k : Date.now() + k);
    return { topic: R.t, msgs: shuffle([...R.h.map(t => ({ t, c:'h' })), { t: R.a, c:'a' }], r) };
  });
}
function startMission(mode){
  M = { mode, rounds: buildRounds(mode), i: 0, score: 0, combo: 0, picks: [], hintLeft: mode === 'daily' ? 1 : 0 };
  $('rMode').innerHTML = mode === 'daily' ? '<i></i>DAY ' + dayNo() : '<i></i>PRACTICE';
  show('round'); startRound();
}
let timer = null, tStart = 0, picked = -1, revealed = false;
function startRound(){
  const R = M.rounds[M.i];
  picked = -1; revealed = false;
  if (M.mode === 'practice') M.hintLeft = 1;
  $('rTopic').textContent = R.topic;
  $('rRound').textContent = `${M.i + 1}/${ROUNDS_PER_MISSION}`;
  $('rScore').textContent = M.score.toLocaleString('en-IN');
  $('rCombo').textContent = '×' + +mult().toFixed(2);
  $('sigs').innerHTML = R.msgs.map((m, k) => `
    <button class="sig" data-k="${k}">
      <span class="id">SIG-0${k + 1}<span class="wave">${[...Array(7)].map((_, j) => `<i style="animation-delay:${-((j * 137 + k * 71) % 900)}ms"></i>`).join('')}</span></span>
      <span><p>${esc(m.t)}</p><span class="tag" hidden></span></span>
      <span class="ret"><i></i><i></i><i></i><i></i></span>
    </button>`).join('');
  $('fireBtn').disabled = true; $('fireBtn').classList.remove('next'); $('fireLbl').textContent = 'SELECT A TARGET';
  $('hintBtn').disabled = M.hintLeft < 1; $('hintLbl').textContent = M.hintLeft ? 'SCAN ×' + M.hintLeft : 'SCAN';
  renderPips();
  tStart = performance.now();
  clearInterval(timer);
  let lastSec = ROUND_SECS;
  timer = setInterval(() => {
    const left = Math.max(0, ROUND_SECS - (performance.now() - tStart) / 1000);
    const s = Math.ceil(left);
    $('rTime').textContent = s;
    $('rTime').parentElement.classList.toggle('low', s <= 5);
    if (s !== lastSec) { lastSec = s; if (s <= 5 && s > 0) sfx.tick(); }
    if (left <= 0) reveal(true);
  }, 100);
}
const mult = () => 1 + Math.min(M.combo, 4) * .25;
function renderPips(){
  $('rPips').innerHTML = M.rounds.map((_, k) => `<i class="${k < M.picks.length ? (M.picks[k].ok ? 'w' : 'l') : k === M.i ? 'on' : ''}"></i>`).join('');
}
$('sigs').addEventListener('click', e => {
  const b = e.target.closest('.sig'); if (!b || revealed || b.disabled) return;
  document.querySelectorAll('.sig').forEach(x => x.classList.remove('sel'));
  b.classList.add('sel'); picked = +b.dataset.k; sfx.lock(); buzz(10);
  $('fireBtn').disabled = false; $('fireLbl').textContent = 'NEUTRALISE SIG-0' + (picked + 1);
});
$('hintBtn').addEventListener('click', () => {
  if (revealed || M.hintLeft < 1) return;
  const R = M.rounds[M.i];
  const opts = R.msgs.map((m, k) => k).filter(k => R.msgs[k].c === 'h' && k !== picked && !$('sigs').children[k].disabled);
  if (!opts.length) return;
  const k = opts[Math.floor(Math.random() * opts.length)], el = $('sigs').children[k];
  el.disabled = true; el.classList.add('scanned');
  const tag = el.querySelector('.tag'); tag.hidden = false; tag.textContent = 'SCANNED · HUMAN';
  M.hintLeft--; $('hintBtn').disabled = true; $('hintLbl').textContent = 'SCAN'; sfx.scan();
});
$('fireBtn').addEventListener('click', () => {
  if (!revealed) { if (picked >= 0) reveal(false); return; }
  if (M.i < ROUNDS_PER_MISSION - 1) { M.i++; startRound(); } else endMission();
});
function reveal(timeout){
  if (revealed) return; revealed = true; clearInterval(timer);
  const R = M.rounds[M.i];
  const left = Math.max(0, ROUND_SECS - (performance.now() - tStart) / 1000);
  const ok = !timeout && picked >= 0 && R.msgs[picked].c === 'a';
  let pts = 0;
  if (ok) { pts = Math.round((100 + Math.round(left * 5)) * mult()); M.combo++; } else M.combo = 0;
  M.score += pts;
  M.picks.push({ ok, pts, topic: R.topic, bot: R.msgs.find(m => m.c === 'a').t, timeout });
  [...$('sigs').children].forEach((el, k) => {
    el.disabled = true; el.classList.remove('sel');
    const tag = el.querySelector('.tag'); tag.hidden = false;
    if (R.msgs[k].c === 'a') { el.classList.add('bot'); tag.textContent = 'SYNTHETIC · AI'; }
    else { el.classList.remove('scanned'); el.classList.add('human'); tag.textContent = 'HUMAN'; if (k === picked) { el.classList.add('wrong'); tag.textContent = 'HUMAN · YOU HIT THIS'; } }
  });
  const to = $('toast');
  to.className = 'toast ' + (ok ? 'win' : 'lose');
  to.innerHTML = ok ? `TARGET DOWN<small>+${pts} · COMBO ×${+mult().toFixed(2)}</small>` : timeout ? `TIME'S UP<small>THE BOT SLIPPED AWAY</small>` : `WRONG TARGET<small>YOU HIT A HUMAN · COMBO LOST</small>`;
  void to.offsetWidth; to.classList.add('go');
  if (ok) { sfx.win(); buzz([20, 40, 20]); } else { sfx.lose(); buzz(80); }
  $('rScore').textContent = M.score.toLocaleString('en-IN');
  $('rCombo').textContent = '×' + +mult().toFixed(2);
  renderPips();
  $('fireBtn').disabled = false; $('fireBtn').classList.add('next');
  $('fireLbl').textContent = M.i < ROUNDS_PER_MISSION - 1 ? 'NEXT ROUND ▸' : 'SEE RESULTS ▸';
  $('fireBtn').focus({ preventScroll:true });
}

// quit
$('quitBtn').addEventListener('click', () => { $('quitTxt').textContent = M.mode === 'daily' ? "You can restart today's mission, but this run's progress is lost." : 'Practice progress will be lost.'; $('quitDlg').hidden = false; });
$('quitNo').addEventListener('click', () => $('quitDlg').hidden = true);
$('quitYes').addEventListener('click', () => { clearInterval(timer); $('quitDlg').hidden = true; M = null; show('home'); });

// ---------- results ----------
function endMission(){
  const caught = M.picks.filter(p => p.ok).length;
  const before = rankFor(S.xp)[1];
  const xp = M.mode === 'daily' ? M.score : Math.round(M.score / 2);
  S.xp += xp; S.correct += caught; S.total += ROUNDS_PER_MISSION;
  const d = dayNo();
  if (M.mode === 'daily') {
    S.played++;
    if (S.lastDay !== d) { S.streak = S.lastDay === d - 1 ? S.streak + 1 : 1; S.lastDay = d; }
    S.best = Math.max(S.best, M.score);
  }
  const res = { day: d, mode: M.mode, caught, score: M.score, xp, picks: M.picks, rankBefore: before, rankAfter: rankFor(S.xp)[1] };
  if (M.mode === 'daily') S.results[d] = res;
  save();
  showResults(res, false);
}
let lastRes = null;
function showResults(res, replay){
  lastRes = res;
  show('results');
  $('resKicker').textContent = (res.mode === 'daily' ? 'MISSION COMPLETE · DAY ' + res.day : 'PRACTICE COMPLETE');
  $('resCaught').textContent = res.caught;
  $('resLine').textContent = ['bots caught. They got you today.','bot caught. Tomorrow, revenge.','bots caught. Not bad, rookie.','bots caught. Sharp eyes.','bots caught. Nearly flawless.','bots caught. Perfect hunt.'][res.caught];
  $('resScore').textContent = res.score.toLocaleString('en-IN');
  $('resXp').textContent = '+' + res.xp.toLocaleString('en-IN');
  $('resRank').textContent = rankFor(S.xp)[1];
  const up = !replay && res.rankAfter !== res.rankBefore;
  $('rankUp').hidden = !up; if (up) { $('rankUp').textContent = 'RANK UP · ' + res.rankAfter; sfx.win(); }
  $('recap').innerHTML = res.picks.map(p => `<div class="rc"><span class="mk ${p.ok ? 'w' : 'l'}">${p.ok ? '✓' : '✗'}</span><div><b>${esc(p.topic)} · ${p.ok ? '+' + p.pts : p.timeout ? 'timed out' : 'missed'}</b><p>The bot: “${esc(p.bot)}”</p></div></div>`).join('');
  $('nextIn').textContent = res.mode === 'daily' ? `Next mission in ${fmtLeft()}.` : '';
  $('shareNote').textContent = '';
  drawShare(res);
}
$('homeBtn').addEventListener('click', () => show('home'));
function shareText(res){
  const grid = res.picks.map(p => p.ok ? '🟦' : '🟥').join('');
  return `Botcha ${res.mode === 'daily' ? '#' + res.day : 'practice'} 🎯 ${res.caught}/5 bots caught\n${grid}\n${res.score.toLocaleString('en-IN')} pts · ${rankFor(S.xp)[1]}\nCan you spot the bot? ${SITE}`;
}
$('copyBtn').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(shareText(lastRes)); $('shareNote').textContent = 'Copied. Paste it in your group chat.'; }
  catch(e){ $('shareNote').textContent = 'Copy is blocked here. Long-press the card image to save it.'; }
});
$('shareBtn').addEventListener('click', async () => {
  const text = shareText(lastRes), cv = $('shareCanvas');
  try {
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    const file = blob && new File([blob], 'botcha-result.png', { type:'image/png' });
    if (file && navigator.canShare && navigator.canShare({ files:[file] })) { await navigator.share({ files:[file], text }); return; }
    if (navigator.share) { await navigator.share({ text }); return; }
    await navigator.clipboard.writeText(text);
    $('shareNote').textContent = 'Result copied. Long-press the card to save the image.';
  } catch(e) {
    if (e && e.name === 'AbortError') return;
    $('shareNote').textContent = 'Sharing is blocked here. Use Copy text, or long-press the card.';
  }
});

// share card (1080 × 1350)
const P = s => new Path2D(s);
function drawMark(x, s, ox, oy){
  x.save(); x.translate(ox, oy); x.scale(s / 200, s / 200);
  x.strokeStyle = '#3df5ff'; x.lineWidth = 10; x.lineCap = 'square';
  ['M18 58V18H58','M142 18H182V58','M182 142V182H142','M58 182H18V142'].forEach(d => x.stroke(P(d)));
  x.lineCap = 'round'; x.lineWidth = 6; x.beginPath(); x.moveTo(100, 62); x.lineTo(100, 44); x.stroke();
  x.fillStyle = '#ff2e88'; x.beginPath(); x.arc(100, 38, 8, 0, 7); x.fill();
  x.fillStyle = '#0f2633'; x.beginPath(); x.roundRect(52, 62, 96, 84, 24); x.fill(); x.stroke();
  x.strokeStyle = '#ff2e88'; x.lineWidth = 7;
  [[70,88,88,106],[88,88,70,106],[112,88,130,106],[130,88,112,106]].forEach(([a,b,c,d]) => { x.beginPath(); x.moveTo(a,b); x.lineTo(c,d); x.stroke(); });
  x.fillStyle = 'rgba(61,245,255,.7)'; x.beginPath(); x.roundRect(84, 122, 32, 7, 3.5); x.fill();
  x.restore();
}
function drawReticle(x, s, ox, oy){
  x.save(); x.translate(ox, oy); x.scale(s / 100, s / 100);
  x.strokeStyle = '#e6fbff'; x.lineWidth = 13; x.beginPath(); x.arc(50, 50, 35, 0, 7); x.stroke();
  x.strokeStyle = '#3df5ff'; x.lineWidth = 6;
  [[50,0,50,16],[50,84,50,100],[0,50,16,50],[84,50,100,50]].forEach(([a,b,c,d]) => { x.beginPath(); x.moveTo(a,b); x.lineTo(c,d); x.stroke(); });
  x.fillStyle = '#ff2e88'; x.beginPath(); x.arc(50, 50, 10, 0, 7); x.fill();
  x.restore();
}
function drawShare(res){
  const cv = $('shareCanvas'), x = cv.getContext('2d'), W = 1080, H = 1350, F = "'Chakra Petch', sans-serif";
  const paint = () => {
    x.clearRect(0, 0, W, H);
    x.fillStyle = '#05080f'; x.fillRect(0, 0, W, H);
    const g = x.createRadialGradient(W / 2, 0, 50, W / 2, 0, 900); g.addColorStop(0, 'rgba(11,42,58,.95)'); g.addColorStop(1, 'rgba(5,8,15,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.strokeStyle = 'rgba(61,245,255,.06)'; x.lineWidth = 1;
    for (let i = 0; i < H; i += 6) { x.beginPath(); x.moveTo(0, i); x.lineTo(W, i); x.stroke(); }
    x.strokeStyle = '#3df5ff'; x.lineWidth = 8; x.lineCap = 'square';
    [[60,140,60,60,140,60],[W-140,60,W-60,60,W-60,140],[W-60,H-140,W-60,H-60,W-140,H-60],[140,H-60,60,H-60,60,H-140]].forEach(p => { x.beginPath(); x.moveTo(p[0],p[1]); x.lineTo(p[2],p[3]); x.lineTo(p[4],p[5]); x.stroke(); });
    // logo
    drawMark(x, 150, W / 2 - 75, 120);
    x.font = `700 110px ${F}`; x.fillStyle = '#e6fbff'; x.textBaseline = 'alphabetic';
    const wB = x.measureText('B').width, wT = x.measureText('TCHA').width, ret = 86, gap = 6;
    const total = wB + gap + ret + gap + wT, sx = (W - total) / 2, by = 400;
    x.fillText('B', sx, by); drawReticle(x, ret, sx + wB + gap, by - 82); x.fillText('TCHA', sx + wB + gap + ret + gap, by);
    // headline
    x.textAlign = 'center';
    x.font = `600 30px ${F}`; x.fillStyle = '#ffc24d';
    x.fillText(res.mode === 'daily' ? `DAY ${res.day} · DAILY MISSION` : 'PRACTICE RUN', W / 2, 480);
    x.font = `700 260px ${F}`; x.fillStyle = '#3df5ff'; x.shadowColor = 'rgba(61,245,255,.55)'; x.shadowBlur = 40;
    x.fillText(`${res.caught}/5`, W / 2, 740); x.shadowBlur = 0;
    x.font = `600 40px ${F}`; x.fillStyle = '#e6fbff'; x.fillText('BOTS CAUGHT', W / 2, 810);
    // blocks
    const bw = 140, bg = 24, bx = (W - (5 * bw + 4 * bg)) / 2, byy = 870;
    res.picks.forEach((p, i) => {
      const X = bx + i * (bw + bg);
      x.fillStyle = p.ok ? '#3df5ff' : '#ff2e88'; x.fillRect(X, byy, bw, bw);
      x.strokeStyle = '#05080f'; x.lineWidth = 14; x.lineCap = 'round'; x.beginPath();
      if (p.ok) { x.moveTo(X + 38, byy + 74); x.lineTo(X + 62, byy + 98); x.lineTo(X + 104, byy + 46); }
      else { x.moveTo(X + 44, byy + 44); x.lineTo(X + 96, byy + 96); x.moveTo(X + 96, byy + 44); x.lineTo(X + 44, byy + 96); }
      x.stroke();
    });
    x.font = `600 40px ${F}`; x.fillStyle = '#e6fbff';
    x.fillText(`${res.score.toLocaleString('en-IN')} PTS  ·  ${rankFor(S.xp)[1]}`, W / 2, 1110);
    x.font = `500 34px 'Manrope', sans-serif`; x.fillStyle = '#8aa3ae';
    x.fillText('Can you spot the bot?', W / 2, 1200);
    x.font = `700 38px ${F}`; x.fillStyle = '#ff2e88'; x.fillText(SITE.toUpperCase(), W / 2, 1252);
    x.textAlign = 'start';
  };
  paint();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(paint);
}

// ---------- fool mode ----------
$('foolTopic').innerHTML = ROUNDS.map(r => `<option>${esc(r.t)}</option>`).join('') + '<option>Anything else</option>';
$('foolText').addEventListener('input', e => $('foolCount').textContent = e.target.value.length);
$('foolForm').addEventListener('submit', e => {
  e.preventDefault();
  const text = $('foolText').value.trim();
  if (text.length < 15) { $('foolMsg').textContent = 'Write a bit more, at least 15 characters.'; return; }
  if (!$('foolOk').checked) { $('foolMsg').textContent = 'Please confirm you wrote it and agree to it being shown.'; return; }
  S.fool.unshift({ t: $('foolTopic').value, text, at: Date.now() }); save();
  $('foolText').value = ''; $('foolCount').textContent = '0'; $('foolOk').checked = false;
  $('foolMsg').textContent = 'Saved. It goes to review before other players see it.';
  sfx.lock(); renderFool();
});
function renderFool(){
  const list = $('foolList'); list.textContent = '';
  if (!S.fool.length) { const p = document.createElement('p'); p.className = 'muted'; p.textContent = 'Nothing yet. Your first message could fool thousands.'; list.appendChild(p); return; }
  S.fool.forEach(f => {
    const d = document.createElement('div'); d.className = 'rc';
    const mk = document.createElement('span'); mk.className = 'mk w'; mk.textContent = '•';
    const body = document.createElement('div'), b = document.createElement('b'), p = document.createElement('p');
    b.textContent = f.t + ' · waiting for review'; p.textContent = f.text;
    body.append(b, p); d.append(mk, body); list.appendChild(d);
  });
}

// ---------- radar ----------
(() => {
  const cv = $('radar'), d = window.devicePixelRatio || 1, x = cv.getContext('2d');
  let size = 0;
  const fit = () => { const w = cv.clientWidth || 118; if (w !== size) { size = w; cv.width = w * d; cv.height = w * d; } x.setTransform(d * w / 118, 0, 0, d * w / 118, 0, 0); };
  const blips = [[.55,.9],[.7,2.4],[.4,3.7],[.62,5.1]];
  const loop = t => {
    if (!$('s-round').hidden) {
      fit(); x.clearRect(0, 0, 118, 118); const c = 59;
      x.strokeStyle = 'rgba(61,245,255,.2)'; x.lineWidth = 1;
      [18, 34, 50].forEach(r => { x.beginPath(); x.arc(c, c, r, 0, 7); x.stroke(); });
      x.beginPath(); x.moveTo(c - 54, c); x.lineTo(c + 54, c); x.moveTo(c, c - 54); x.lineTo(c, c + 54); x.stroke();
      const a = (t / 1400) % (Math.PI * 2);
      if (x.createConicGradient) { const g = x.createConicGradient(a - .9, c, c); g.addColorStop(0, 'rgba(61,245,255,0)'); g.addColorStop(.14, 'rgba(61,245,255,.33)'); g.addColorStop(.1401, 'rgba(61,245,255,0)'); x.fillStyle = g; x.beginPath(); x.arc(c, c, 52, 0, 7); x.fill(); }
      x.strokeStyle = '#3df5ff'; x.beginPath(); x.moveTo(c, c); x.lineTo(c + Math.cos(a) * 52, c + Math.sin(a) * 52); x.stroke();
      const R = M && M.rounds[M.i];
      blips.forEach(([r, an], i) => {
        const px = c + Math.cos(an) * r * 52, py = c + Math.sin(an) * r * 52, isA = R && R.msgs[i] && R.msgs[i].c === 'a';
        const col = revealed ? (isA ? '#ff2e88' : '#3df5ff') : (i === picked ? '#ff2e88' : '#a5fbff');
        const pulse = 1 + .35 * Math.sin(t / 220 + i);
        x.fillStyle = col; x.shadowColor = col; x.shadowBlur = 8; x.beginPath(); x.arc(px, py, (i === picked || (revealed && isA) ? 3.6 : 2.6) * pulse, 0, 7); x.fill(); x.shadowBlur = 0;
        x.fillStyle = '#7fdbe6'; x.font = "600 8px 'Chakra Petch', sans-serif"; x.fillText('0' + (i + 1), px + 5, py - 4);
      });
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
})();

// ---------- keyboard (desktop) ----------
document.addEventListener('keydown', e => {
  if ($('s-round').hidden || !$('quitDlg').hidden) return;
  if (['1','2','3','4'].includes(e.key) && !revealed) { const b = $('sigs').children[+e.key - 1]; if (b && !b.disabled) b.click(); }
  if (e.key === 'Enter' && document.activeElement === document.body && !$('fireBtn').disabled) $('fireBtn').click();
});

// ---------- PWA ----------
if ('serviceWorker' in navigator && location.protocol === 'https:') { try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch(e){} }

// ---------- boot ----------
show(S.introSeen ? 'home' : 'intro');
})();
