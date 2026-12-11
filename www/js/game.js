/* Botcha · Hunter OS — game client (talks to Supabase; answers never reach the browser before you pick) */
(() => {
'use strict';

// ---------- config ----------
const CFG = window.BOTCHA_CONFIG || {};
const SITE = CFG.site || location.host;
const ROUNDS_PER_MISSION = 5;
const ROUND_SECS = 20;
const RANKS = [[0,'ROOKIE'],[500,'AGENT I'],[1500,'AGENT II'],[3000,'AGENT III'],[6000,'GHOST']];
const sb = window.supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: true, autoRefreshToken: true } });

// ---------- helpers ----------
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rankFor = xp => { let r = RANKS[0]; for (const k of RANKS) if (xp >= k[0]) r = k; return r; };
const nextRank = xp => RANKS.find(k => k[0] > xp);
const fmt = n => Number(n || 0).toLocaleString('en-IN');
async function rpc(fn, args){
  const { data, error } = await sb.rpc(fn, args || {});
  if (error) throw new Error(error.message || 'Network error');
  return data;
}

// ---------- local settings (device only) ----------
const KEY = 'botcha_local_v2';
let L = { introSeen:false, muted:false };
try { Object.assign(L, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch(e){}
const saveL = () => { try { localStorage.setItem(KEY, JSON.stringify(L)); } catch(e){} };

// ---------- server state ----------
let ME = null; // { day, profile, today, answered_today, history }

// ---------- sound ----------
let ac = null;
function beep(freqs, dur = .09, type = 'square', gain = .05){
  if (L.muted) return;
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
const screens = ['load','intro','home','round','results','fool','how','lb','account','leagues','league'];
function show(name){
  screens.forEach(s => { const el = $('s-' + s); if (el) el.hidden = s !== name; });
  window.scrollTo(0, 0);
  if (name === 'home') renderHome();
  if (name === 'fool') renderFool();
  if (name === 'lb') loadLb();
  if (name === 'account') renderAccount();
  if (name === 'leagues') renderLeagues();
}
document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => show('home')));
function toastMsg(text){
  const to = $('toast'); to.className = 'toast lose'; to.innerHTML = `${esc(text)}`;
  void to.offsetWidth; to.classList.add('go');
}

// ---------- boot / connection ----------
let USER = null, pwMode = null; // pwMode: 'set' | 'reset' | 'change'
const isGuest = () => !USER || USER.is_anonymous;
const BASE = location.origin + location.pathname.replace(/[^/]*$/, '');
const RETURN_URL = BASE + 'play.html?acct=1';
// Google sign-in needs a real web address to come back to; it doesn't work inside the Android app shell.
const GOOGLE_OK = CFG.google === true && /^https?:$/.test(location.protocol) && location.hostname !== 'localhost';
const GKEY = 'botcha_google';
const viaGoogle = () => !!(USER && ((USER.app_metadata && (USER.app_metadata.providers || []).includes('google')) || (USER.identities || []).some(i => i.provider === 'google')));
sb.auth.onAuthStateChange((ev, session) => {
  USER = session ? session.user : null;
  if (ev === 'PASSWORD_RECOVERY') { pwMode = 'reset'; if (ME) show('account'); }
});
async function loadUser(){ const { data: { session } } = await sb.auth.getSession(); USER = session ? session.user : null; }
const JOIN_KEY = 'botcha_join';
(() => { const m = location.search.match(/[?&]join=([A-Za-z0-9]{4,8})/); if (m) { try { sessionStorage.setItem(JOIN_KEY, m[1].toUpperCase()); } catch(e){} history.replaceState(null, '', location.pathname); } })();
const pendingJoin = () => { try { return sessionStorage.getItem(JOIN_KEY); } catch(e){ return null; } };
async function connect(){
  $('retryBtn').hidden = true; $('loadMsg').textContent = 'Connecting to HQ…'; show('load');
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) {
      const { error } = await sb.auth.signInAnonymously();
      if (error) throw new Error(error.message);
    }
    await loadUser();
    ME = await rpc('get_me');
    const fromLink = /[?&]acct=1/.test(location.search) || /error_code=/.test(location.hash + location.search);
    const hp = new URLSearchParams(location.hash.slice(1));
    const qp = new URLSearchParams(location.search);
    const ecode = hp.get('error_code') || qp.get('error_code');
    const edesc = hp.get('error_description') || qp.get('error_description');
    const linkErr = ecode ? (ecode === 'otp_expired'
      ? 'That link has expired or was already used. Send a new one below and open only the newest email.'
      : ecode === 'identity_already_exists'
      ? 'That Google account already has a Botcha account. Tap LOG IN, then Log in with Google.'
      : (edesc || 'That did not work. Try again.')) : '';
    const gFlow = (() => { try { const v = localStorage.getItem(GKEY); localStorage.removeItem(GKEY); return v; } catch(e){ return null; } })();
    if (fromLink) history.replaceState(null, '', location.pathname);
    if (linkErr) { pwMode = null; L.introSeen = true; saveL(); show('account'); $('ckMsg').textContent = linkErr; $('suMsg').textContent = linkErr; $('liMsg').textContent = linkErr; return; }
    if (gFlow && !isGuest() && viaGoogle()) { L.introSeen = true; saveL(); pwMode = null; show('home'); toastMsg(gFlow === 'link' ? 'ACCOUNT READY · PROGRESS SAVED' : 'WELCOME BACK'); sfx.win(); return; }
    if (!isGuest() && USER.email && !viaGoogle() && !(USER.user_metadata && USER.user_metadata.has_password) && !pwMode) pwMode = 'set';
    if (pwMode || fromLink) { L.introSeen = true; saveL(); show('account'); return; }
    if (pendingJoin()) { L.introSeen = true; saveL(); show('leagues'); return; }
    show(L.introSeen ? 'home' : 'intro');
  } catch (e) {
    $('loadMsg').textContent = navigator.onLine === false
      ? "You're offline. Botcha needs an internet connection."
      : "Couldn't reach HQ. Check your connection and try again.";
    $('retryBtn').hidden = false;
    console.error(e);
  }
}
$('retryBtn').addEventListener('click', connect);
async function refreshMe(){ try { ME = await rpc('get_me'); } catch(e){} }

// ---------- intro ----------
const slides = $('introSlides');
let slideI = 0;
const lastSlide = () => slides.children.length - 1;
function markSlide(i){ slideI = i; [...$('introDots').children].forEach((d, k) => d.classList.toggle('on', k === i)); $('introNext').textContent = i === lastSlide() ? "LET'S HUNT" : 'NEXT'; }
slides.addEventListener('scroll', () => { const i = Math.round(slides.scrollLeft / slides.clientWidth); if (i !== slideI) markSlide(i); }, { passive:true });
$('introNext').addEventListener('click', () => {
  if (slideI < lastSlide()) { slides.children[slideI + 1].scrollIntoView({ behavior:'smooth', inline:'center', block:'nearest' }); markSlide(slideI + 1); }
  else { L.introSeen = true; saveL(); show('home'); }
});

// ---------- home ----------
function fmtLeft(){
  // next mission at midnight India time
  const now = new Date(), ist = new Date(now.getTime() + (330 + now.getTimezoneOffset()) * 60000);
  const mins = (24 * 60) - (ist.getHours() * 60 + ist.getMinutes());
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}
function renderHome(){
  if (!ME) return;
  const P = ME.profile, r = rankFor(P.xp), n = nextRank(P.xp);
  $('hName').textContent = P.name + (P.guest ? ' · guest' : '');
  $('guestBar').hidden = !P.guest;
  $('hRank').textContent = r[1];
  $('hXp').textContent = fmt(P.xp);
  $('hXpBar').style.width = n ? Math.round((P.xp - r[0]) / (n[0] - r[0]) * 100) + '%' : '100%';
  $('hXpNext').textContent = n ? `${fmt(n[0] - P.xp)} XP to ${n[1]}` : 'Top rank reached. Legend.';
  $('hStreak').textContent = P.streak;
  $('hAcc').textContent = P.total ? Math.round(P.correct / P.total * 100) + '%' : '–';
  $('hPlayed').textContent = P.played;
  $('hDay').textContent = 'DAY ' + ME.day;
  if (ME.today) {
    $('hMissionTitle').textContent = `Mission complete: ${ME.today.caught}/5 bots caught.`;
    $('hMissionSub').textContent = `Next mission in ${fmtLeft()}. Keep your streak alive.`;
    $('startBtn').textContent = "VIEW TODAY'S RESULT";
  } else if (ME.answered_today > 0) {
    $('hMissionTitle').textContent = `Mission in progress: round ${Math.min(ME.answered_today + 1, 5)} of 5.`;
    $('hMissionSub').textContent = 'Your answers are saved. The clock keeps running on an open round.';
    $('startBtn').textContent = 'RESUME MISSION';
  } else {
    $('hMissionTitle').textContent = '5 rounds. 5 bots hiding in plain sight.';
    $('hMissionSub').textContent = 'Same rounds for every player today.';
    $('startBtn').textContent = 'START MISSION';
  }
  // last 7 days (desktop panel)
  const names = ['SUN','MON','TUE','WED','THU','FRI','SAT'], hist = ME.history || {};
  $('hWeek').innerHTML = [...Array(7)].map((_, i) => {
    const d = ME.day - 6 + i, c = hist[d], dt = new Date(Date.now() - (6 - i) * 864e5);
    const h = c != null ? Math.max(6, c / 5 * 100) : 0;
    return `<div class="wb${i === 6 ? ' now' : ''}"><span class="v">${c != null ? c : ''}</span><div class="col"><i style="height:${h}%"></i></div><small>${i === 6 ? 'TODAY' : names[dt.getDay()]}</small></div>`;
  }).join('');
  const D = P.decoy || {};
  $('hDecoy').hidden = !(D.live || P.pending);
  $('hDecoy').textContent = D.live ? `✍ Your messages fooled ${fmt(D.fooled)} hunter${D.fooled === 1 ? '' : 's'} · ${fmt(D.pts)} fool pts` : P.pending ? `✍ ${P.pending} message${P.pending === 1 ? '' : 's'} waiting for review` : '';
  $('hBest').textContent = 'BEST: ' + (P.best ? fmt(P.best) + ' PTS' : '–');
  $('hTwist').hidden = !ME.weekend;
  $('hLevel').innerHTML = (P.played || 0) >= 2
    ? '<b>HARD MODE</b> The bots blend in now: no emojis, no fancy dashes. Look for the tiny habits.'
    : `<b>TRAINING · MISSION ${(P.played || 0) + 1} OF 2</b> Easier bots while you learn. Hard mode starts on your 3rd mission.`;
  renderBadges(P.badges || []);
  loadYesterday();
  $('muteBtn').innerHTML = L.muted
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4zM17 9l4 6M21 9l-4 6"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4zM17 8a5 5 0 0 1 0 8M19.5 5.5a9 9 0 0 1 0 13"/></svg>';
}
$('muteBtn').addEventListener('click', () => { L.muted = !L.muted; saveL(); renderHome(); if (!L.muted) sfx.lock(); });
$('startBtn').addEventListener('click', async () => {
  if (ME && ME.today) { await finishMission(true); return; }
  startMission('daily');
});
$('practiceBtn').addEventListener('click', () => startMission('practice'));
$('foolBtn').addEventListener('click', () => show('fool'));
$('resFoolBtn').addEventListener('click', () => show('fool'));
$('foolDlgNo').addEventListener('click', () => $('foolDlg').hidden = true);
$('foolDlgYes').addEventListener('click', () => { $('foolDlg').hidden = true; show('fool'); });
$('howBtn').addEventListener('click', () => show('how'));
$('lbBtn').addEventListener('click', () => show('lb'));

$('leaguesBtn').addEventListener('click', () => show('leagues'));

// badges
const BADGES = {
  eagle_eye: ['EAGLE EYE', 'Catch all 5 bots in a mission', '<circle cx="12" cy="12" r="3.2"/><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/>'],
  speed_demon: ['SPEED DEMON', 'All 5 answers under 5 seconds, at least 4 caught', '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'],
  untouchable: ['UNTOUCHABLE', 'A Fool mode message that fools half its hunters (20+ players)', '<path d="M12 2l8 3v6c0 5-3.4 9-8 11-4.6-2-8-6-8-11V5z"/><path d="M9 12l2 2 4-4"/>']
};
function renderBadges(list){
  const have = new Set(list.map(b => b.badge));
  $('hBadgeCount').textContent = `${have.size}/3`;
  $('hBadges').innerHTML = Object.entries(BADGES).map(([k, b]) => `
    <div class="bd${have.has(k) ? ' on' : ''}" title="${esc(b[1])}">
      <svg viewBox="0 0 24 24" aria-hidden="true">${b[2]}</svg>
      <b>${b[0]}</b><small>${have.has(k) ? 'Earned' : esc(b[1])}</small>
    </div>`).join('');
}

// yesterday's results
let Y = null, yDay = null;
async function loadYesterday(){
  if (!ME) return;
  if (yDay !== ME.day) { yDay = ME.day; try { Y = await rpc('yesterday_stats'); } catch(e){ Y = null; } }
  const vis = !!(Y && Y.players > 0 && Y.hardest);
  $('yCard').hidden = !vis; if (!vis) return;
  const H = Y.hardest, n = (H.bots || []).length;
  $('yDay').textContent = 'DAY ' + Y.day;
  $('yPlayers').textContent = `${fmt(Y.players)} PLAYED · AVG ${Y.avg_caught}/5`;
  $('yBig').innerHTML = n === 0
    ? `Only <b>${H.pct}%</b> spotted that there was no bot in “${esc(H.topic)}”.`
    : `Only <b>${H.pct}%</b> caught ${n === 2 ? 'both bots' : 'this bot'} in “${esc(H.topic)}”.`;
  $('yBot').textContent = n ? H.bots.map(b => '“' + b + '”').join('  ') : '';
  $('yBot').hidden = !n;
  $('yTell').textContent = H.tell ? 'How to spot it: ' + H.tell : '';
  $('yBars').innerHTML = (Y.rounds || []).map(r => `<div><b class="yb"><i style="height:${Math.max(4, r.pct || 0)}%"></i></b><span>${r.pct != null ? r.pct + '%' : '–'}</span><small>${esc(r.topic)}</small></div>`).join('');
}
function wrapLines(x, text, maxW){
  const words = String(text).split(' '), out = []; let cur = '';
  words.forEach(w => { const t = cur ? cur + ' ' + w : w; if (x.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t; });
  if (cur) out.push(cur); return out;
}
function drawYesterday(){
  const cv = $('yCanvas'), x = cv.getContext('2d'), W = 1080, H = 1350, F = "'Chakra Petch', sans-serif", h = Y.hardest, n = (h.bots || []).length;
  x.fillStyle = '#05080f'; x.fillRect(0, 0, W, H);
  const g = x.createRadialGradient(W / 2, 0, 50, W / 2, 0, 900); g.addColorStop(0, 'rgba(42,11,29,.9)'); g.addColorStop(1, 'rgba(5,8,15,0)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#ff2e88'; x.lineWidth = 8; x.lineCap = 'square';
  [[60,140,60,60,140,60],[W-140,60,W-60,60,W-60,140],[W-60,H-140,W-60,H-60,W-140,H-60],[140,H-60,60,H-60,60,H-140]].forEach(p => { x.beginPath(); x.moveTo(p[0],p[1]); x.lineTo(p[2],p[3]); x.lineTo(p[4],p[5]); x.stroke(); });
  drawMark(x, 110, 110, 110);
  x.font = `700 40px ${F}`; x.fillStyle = '#ffc24d'; x.fillText(`YESTERDAY · DAY ${Y.day}`, 250, 160);
  x.font = `600 30px ${F}`; x.fillStyle = '#8aa3ae'; x.fillText(`${fmt(Y.players)} PLAYERS · TOPIC: ${h.topic.toUpperCase()}`, 250, 205);
  x.font = `700 230px ${F}`; x.fillStyle = '#ff2e88'; x.shadowColor = 'rgba(255,46,136,.5)'; x.shadowBlur = 40;
  x.fillText(`${h.pct}%`, 110, 500); x.shadowBlur = 0;
  x.font = `700 52px ${F}`; x.fillStyle = '#e6fbff';
  x.fillText(n === 0 ? 'spotted there was no bot.' : n === 2 ? 'caught both bots.' : 'caught this bot:', 110, 580);
  let y = 680;
  x.font = `600 44px 'Manrope', sans-serif`; x.fillStyle = '#ffd6e8';
  (h.bots || []).forEach(b => { wrapLines(x, '“' + b + '”', W - 220).slice(0, 4).forEach(l => { x.fillText(l, 110, y); y += 60; }); y += 20; });
  if (h.tell) { x.font = `500 34px 'Manrope', sans-serif`; x.fillStyle = '#c3dbe2'; wrapLines(x, 'How to spot it: ' + h.tell, W - 220).slice(0, 4).forEach(l => { x.fillText(l, 110, y + 10); y += 48; }); }
  x.textAlign = 'center';
  x.font = `600 38px ${F}`; x.fillStyle = '#e6fbff'; x.fillText('Can you spot the bot today?', W / 2, 1200);
  x.font = `700 40px ${F}`; x.fillStyle = '#3df5ff'; x.fillText(SITE.toUpperCase(), W / 2, 1256);
  x.textAlign = 'start';
}
$('yShare').addEventListener('click', async () => {
  if (!Y || !Y.hardest) return;
  drawYesterday();
  const text = `Only ${Y.hardest.pct}% of Botcha players caught yesterday's bot. Can you spot today's? ${SITE}`;
  try {
    const blob = await new Promise(r => $('yCanvas').toBlob(r, 'image/png'));
    const file = blob && new File([blob], 'botcha-yesterday.png', { type: 'image/png' });
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text }); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'botcha-yesterday.png'; a.click();
  } catch(e) {}
});

// name
$('nameBtn').addEventListener('click', () => {
  if (ME.profile.guest) { show('account'); return; }
  $('nameIn').value = ME.profile.name; $('nameMsg').textContent = ''; $('nameDlg').hidden = false; $('nameIn').focus();
});
$('acctBtn').addEventListener('click', () => show('account'));
['guestSave','resSave','lbSave','foolSave'].forEach(id => $(id).addEventListener('click', () => show('account')));
$('nameNo').addEventListener('click', () => $('nameDlg').hidden = true);
$('nameForm').addEventListener('submit', async e => {
  e.preventDefault();
  try { ME.profile = await rpc('set_name', { p_name: $('nameIn').value }); $('nameDlg').hidden = true; renderHome(); sfx.lock(); }
  catch (err) { $('nameMsg').textContent = err.message.replace(/^.*?: /, ''); }
});

// ---------- mission ----------
let M = null, R = null, timer = null, tStart = 0, picked = -1, revealed = false, busy = false, sel = [], noBot = false;
async function startMission(mode){
  M = { mode, i: mode === 'daily' ? Math.min(ME.answered_today || 0, 4) : 0, score: 0, combo: 0, picks: [], scanUsed: false, xp: 0 };
  if (mode === 'daily' && (ME.answered_today || 0) >= 5) { await finishMission(false); return; }
  if (mode === 'daily') { try { M.scanUsed = await rpc('scan_used_today'); } catch(e){} }
  $('rMode').innerHTML = mode === 'daily' ? '<i></i>DAY ' + ME.day : '<i></i>PRACTICE';
  // rounds already answered earlier today show as pips
  if (mode === 'daily') for (let k = 0; k < M.i; k++) M.picks.push({ ok: null });
  show('round'); startRound();
}
async function startRound(){
  picked = -1; sel = []; noBot = false; revealed = false; busy = true;
  $('tellBox').hidden = true; $('nobotBtn').hidden = true;
  $('sigs').innerHTML = '<p class="muted center" style="grid-column:1/-1">Intercepting signals…</p>';
  $('fireBtn').disabled = true; $('fireBtn').classList.remove('next'); $('fireLbl').textContent = 'STAND BY';
  $('hintBtn').disabled = true;
  $('authorsBar').hidden = true; $('authorsBar').textContent = '';
  renderPips();
  try {
    if (M.mode === 'daily') {
      R = await rpc('start_round', { p_idx: M.i });
      tStart = performance.now() - (R.elapsed || 0) * 1000;
    } else {
      R = await rpc('practice_round');
      tStart = performance.now();
    }
  } catch (e) {
    busy = false;
    $('sigs').innerHTML = `<div class="panel chamf" style="grid-column:1/-1"><p class="lead">${esc(e.message.replace(/^.*?: /, ''))}</p><button class="btn ghost" id="backHome" style="margin-top:12px">BACK TO BASE</button></div>`;
    $('backHome').onclick = () => { refreshMe().then(() => show('home')); };
    return;
  }
  busy = false;
  $('rTopic').textContent = R.topic;
  const wk = M.mode === 'daily' && R.weekend;
  $('rSigs').textContent = wk ? 'TWIST WEEKEND · 0, 1 OR 2 BOTS' : '4 SIGNALS · 1 SYNTHETIC';
  $('nobotBtn').hidden = !wk; $('nobotBtn').classList.remove('on');
  $('rRound').textContent = `${M.i + 1}/${ROUNDS_PER_MISSION}`;
  $('rScore').textContent = fmt(M.score);
  $('rCombo').textContent = '×' + mult();
  $('sigs').innerHTML = R.msgs.map((m, k) => `
    <button class="sig" data-k="${k}" data-id="${m.id}">
      <span class="id">SIG-0${k + 1}<span class="wave">${[...Array(7)].map((_, j) => `<i style="animation-delay:${-((j * 137 + k * 71) % 900)}ms"></i>`).join('')}</span></span>
      <span><p>${esc(m.body)}</p><span class="tag" hidden></span></span>
      <span class="ret"><i></i><i></i><i></i><i></i></span>
    </button>`).join('');
  $('fireLbl').textContent = 'SELECT A TARGET';
  const scanLeft = M.mode === 'practice' ? 1 : (M.scanUsed ? 0 : 1);
  $('hintBtn').disabled = !scanLeft; $('hintLbl').textContent = scanLeft ? 'SCAN ×1' : 'SCAN';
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
const mult = () => +(1 + Math.min(M.combo, 4) * .25).toFixed(2);
function renderPips(){
  $('rPips').innerHTML = [...Array(ROUNDS_PER_MISSION)].map((_, k) => {
    const p = M.picks[k];
    return `<i class="${p ? (p.ok === null ? 'w' : p.ok ? 'w' : 'l') : k === M.i ? 'on' : ''}"></i>`;
  }).join('');
}
const multi = () => M && M.mode === 'daily' && R && R.weekend;
function syncSel(){
  document.querySelectorAll('.sig').forEach(x => x.classList.toggle('sel', sel.includes(+x.dataset.k)));
  $('nobotBtn').classList.toggle('on', noBot);
  picked = sel.length ? sel[sel.length - 1] : -1;
  const any = sel.length || noBot;
  $('fireBtn').disabled = !any;
  $('fireLbl').textContent = noBot ? 'CONFIRM: NO BOT HERE' : sel.length ? 'NEUTRALISE ' + sel.map(k => 'SIG-0' + (k + 1)).join(' + ') : 'SELECT A TARGET';
}
$('sigs').addEventListener('click', e => {
  const b = e.target.closest('.sig'); if (!b || revealed || busy || b.disabled) return;
  const k = +b.dataset.k;
  if (multi()) {
    noBot = false;
    if (sel.includes(k)) sel = sel.filter(x => x !== k);
    else { sel.push(k); if (sel.length > 2) sel.shift(); }
  } else sel = [k];
  sfx.lock(); buzz(10); syncSel();
});
$('nobotBtn').addEventListener('click', () => {
  if (revealed || busy) return;
  noBot = !noBot; if (noBot) sel = [];
  sfx.lock(); buzz(10); syncSel();
});
$('hintBtn').addEventListener('click', async () => {
  if (revealed || busy || $('hintBtn').disabled) return;
  $('hintBtn').disabled = true;
  try {
    const r = M.mode === 'daily' ? await rpc('scan_round', { p_idx: M.i }) : await rpc('scan_practice', { p_id: R.id });
    if (M.mode === 'daily') M.scanUsed = true;
    const el = [...$('sigs').children].find(x => +x.dataset.id === r.human_id);
    if (el) {
      if (sel.includes(+el.dataset.k)) { sel = sel.filter(x => x !== +el.dataset.k); syncSel(); }
      el.disabled = true; el.classList.add('scanned');
      const tag = el.querySelector('.tag'); tag.hidden = false; tag.textContent = 'SCANNED · HUMAN';
    }
    $('hintLbl').textContent = 'SCAN'; sfx.scan();
  } catch (e) { toastMsg('SCAN UNAVAILABLE'); }
});
$('fireBtn').addEventListener('click', () => {
  if (busy) return;
  if (!revealed) { if (sel.length || noBot) reveal(false); return; }
  if (M.i < ROUNDS_PER_MISSION - 1) { M.i++; startRound(); }
  else if (M.mode === 'daily') finishMission(false);
  else showPracticeResults();
});
async function reveal(timeout){
  if (revealed || busy) return; revealed = true; busy = true; clearInterval(timer);
  $('hintBtn').disabled = true;
  const els = [...$('sigs').children];
  const ids = timeout ? null : noBot ? [] : sel.map(k => +els[k].dataset.id);
  $('fireBtn').disabled = true; $('fireLbl').textContent = 'VERIFYING…';
  let res;
  try {
    res = M.mode === 'daily'
      ? await rpc('submit_picks', { p_idx: M.i, p_ids: ids })
      : await rpc('practice_pick', { p_id: R.id, p_message_id: ids && ids.length ? ids[0] : null });
  } catch (e) {
    busy = false; revealed = false; $('fireBtn').disabled = !(sel.length || noBot); $('fireLbl').textContent = 'RETRY';
    toastMsg('CONNECTION LOST · TAP TO RETRY');
    return;
  }
  busy = false;
  const ok = !!res.correct, pts = res.pts || 0;
  if (M.mode === 'daily') { M.combo = res.combo || 0; M.score = res.score; }
  else { M.combo = ok ? M.combo + 1 : 0; M.score += pts; M.xp += res.xp_gain || 0; }
  const aiIds = res.ai_ids || (res.ai_id ? [res.ai_id] : []);
  const botText = aiIds.length ? aiIds.map(id => (R.msgs.find(m => m.id === id) || {}).body || '').join('  ·  ') : '';
  const tells = res.tells || {};
  const tellText = tells.round || (tells.msgs || []).map(t => t.tell).filter(Boolean).join(' ');
  M.picks[M.i] = { ok, pts, topic: R.topic, bot: botText, nobot: aiIds.length === 0, timeout: !!res.timed_out, pct: res.caught_pct, tell: tellText };
  els.forEach((el, k) => {
    el.disabled = true; el.classList.remove('sel');
    const tag = el.querySelector('.tag'); tag.hidden = false;
    if (aiIds.includes(+el.dataset.id)) { el.classList.add('bot'); tag.textContent = 'SYNTHETIC · AI'; }
    else { el.classList.remove('scanned'); el.classList.add('human'); tag.textContent = 'HUMAN'; if (sel.includes(k) && !timeout) { el.classList.add('wrong'); tag.textContent = 'HUMAN · YOU HIT THIS'; } }
  });
  $('nobotBtn').hidden = true;
  if (tellText) {
    $('tellBox').innerHTML = `<small>${aiIds.length === 0 ? 'TWIST · NO BOT THIS ROUND' : aiIds.length === 2 ? 'TWIST · TWO BOTS · HOW TO SPOT THEM' : 'HOW TO SPOT IT'}</small><p></p>`;
    $('tellBox').querySelector('p').textContent = tellText;
    $('tellBox').hidden = false;
  }
  renderAuthors(res.authors || [], els);
  const crowd = M.mode === 'daily' && res.caught_pct != null && res.players > 1 ? ` · ${res.caught_pct}% CAUGHT IT` : '';
  const to = $('toast');
  to.className = 'toast ' + (ok ? 'win' : 'lose');
  const twist = aiIds.length !== 1;
  to.innerHTML = ok ? `${aiIds.length === 0 ? 'NO BOT · CORRECT' : aiIds.length === 2 ? 'DOUBLE TAKEDOWN' : 'TARGET DOWN'}<small>+${pts}${M.mode === 'daily' ? ' · COMBO ×' + mult() : ''}${crowd}</small>`
    : res.timed_out ? `TIME'S UP<small>${twist ? (aiIds.length ? 'TWIST: THERE WERE 2 BOTS' : 'TWIST: THERE WAS NO BOT') : 'THE BOT SLIPPED AWAY'}${crowd}</small>`
    : twist ? `TWIST ROUND<small>${aiIds.length ? 'THERE WERE 2 BOTS' : 'THERE WAS NO BOT'}${crowd}</small>`
    : `WRONG TARGET<small>${sel.length ? 'YOU HIT A HUMAN' : 'THERE WAS A BOT'}${crowd}</small>`;
  void to.offsetWidth; to.classList.add('go');
  if (ok) { sfx.win(); buzz([20, 40, 20]); } else { sfx.lose(); buzz(80); }
  $('rScore').textContent = fmt(M.score);
  $('rCombo').textContent = '×' + mult();
  renderPips();
  $('fireBtn').disabled = false; $('fireBtn').classList.add('next');
  $('fireLbl').textContent = M.i < ROUNDS_PER_MISSION - 1 ? 'NEXT ROUND ▸' : 'SEE RESULTS ▸';
  $('fireBtn').focus({ preventScroll:true });
}

function renderAuthors(list, els){
  const bar = $('authorsBar'); bar.textContent = '';
  list.forEach(a => {
    const k = els.findIndex(el => +el.dataset.id === a.id); if (k < 0) return;
    const tag = els[k].querySelector('.tag'); tag.textContent += ' · BY ' + a.name.toUpperCase();
    const row = document.createElement('div'); row.className = 'au';
    const t = document.createElement('span'); t.innerHTML = `SIG-0${k + 1} written by <b></b><em></em>`; t.querySelector('b').textContent = a.name;
    t.querySelector('em').textContent = a.views >= 5 && a.fooled_pct != null ? ` · fooled ${a.fooled_pct}% of hunters` : ' · new message';
    row.appendChild(t);
    if (a.name !== ME.profile.name) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = 'REPORT: CLEARLY AI';
      b.onclick = async () => {
        b.disabled = true;
        try { const r = await rpc('report_message', { p_message_id: a.id }); b.textContent = r.removed ? 'REMOVED · THANKS' : 'REPORTED · THANKS'; }
        catch (e) { b.textContent = errText(e).toUpperCase(); }
      };
      row.appendChild(b);
    }
    bar.appendChild(row);
  });
  bar.hidden = !bar.children.length;
}

// quit
$('quitBtn').addEventListener('click', () => {
  $('quitTxt').textContent = M.mode === 'daily' ? 'Your answers so far are saved. If a round is open, its clock keeps running.' : 'Practice progress will be lost.';
  $('quitDlg').hidden = false;
});
$('quitNo').addEventListener('click', () => $('quitDlg').hidden = true);
$('quitYes').addEventListener('click', async () => { clearInterval(timer); $('quitDlg').hidden = true; M = null; await refreshMe(); show('home'); });

// ---------- results ----------
let lastRes = null;
async function finishMission(fromHome){
  let r;
  try { r = await rpc('finish_mission'); } catch (e) { toastMsg('COULD NOT LOAD RESULTS'); return; }
  const before = ME ? rankFor(ME.profile.xp)[1] : 'ROOKIE';
  ME.profile = r.profile; ME.today = { caught: r.caught, score: r.score }; ME.answered_today = 5;
  ME.history = Object.assign({}, ME.history, { [r.day]: r.caught });
  const res = {
    mode: 'daily', day: r.day, caught: r.caught, score: r.score, xp: r.xp_gain, rank: r.rank, players: r.players,
    picks: (r.rounds || []).map(x => ({ ok: !!x.correct, pts: x.pts, topic: x.topic, bot: x.bot, nobot: x.kind === 'nobot', timeout: !!x.timed_out, pct: x.caught_pct, tell: x.tell })),
    newBadges: r.new_badges || [],
    hardUnlock: !!(r.fresh && r.profile && r.profile.played === 2),
    rankUp: r.fresh && rankFor(r.profile.xp)[1] !== before ? rankFor(r.profile.xp)[1] : null
  };
  showResults(res);
}
function showPracticeResults(){
  const caught = M.picks.filter(p => p && p.ok).length;
  ME.profile.xp += M.xp;
  showResults({ mode: 'practice', caught, score: M.score, xp: M.xp, picks: M.picks, rank: null });
}
function showResults(res){
  lastRes = res;
  show('results');
  $('resKicker').textContent = res.mode === 'daily' ? 'MISSION COMPLETE · DAY ' + res.day : 'PRACTICE COMPLETE';
  $('resCaught').textContent = res.caught;
  $('resLine').textContent = ['bots caught. They got you today.','bot caught. Tomorrow, revenge.','bots caught. Not bad, rookie.','bots caught. Sharp eyes.','bots caught. Nearly flawless.','bots caught. Perfect hunt.'][res.caught];
  $('resScore').textContent = fmt(res.score);
  $('resXp').textContent = '+' + fmt(res.xp);
  $('resRank').textContent = rankFor(ME.profile.xp)[1];
  $('rankUp').hidden = !res.rankUp; if (res.rankUp) { $('rankUp').textContent = 'RANK UP · ' + res.rankUp; sfx.win(); }
  $('resRankLine').textContent = res.rank ? `#${fmt(res.rank)} of ${fmt(res.players)} agents today` : 'Practice XP counts at half.';
  $('recap').innerHTML = res.picks.map(p => `<div class="rc"><span class="mk ${p.ok ? 'w' : 'l'}">${p.ok ? '✓' : '✗'}</span><div><b>${esc(p.topic)} · ${p.ok ? '+' + p.pts : p.timeout ? 'timed out' : 'missed'}${p.pct != null ? ' · ' + p.pct + '% caught it' : ''}</b><p>${p.nobot ? 'Twist: no bot this round.' : (p.bot || '').includes('  ·  ') ? 'The bots: “' + esc(p.bot).replace('  ·  ', '” and “') + '”' : 'The bot: “' + esc(p.bot || '') + '”'}</p>${p.tell ? `<p class="tl">${esc(p.tell)}</p>` : ''}</div></div>`).join('');
  const nb = res.newBadges || [], notes = [];
  if (nb.length) notes.push('NEW BADGE · ' + nb.map(b => (BADGES[b] || [b])[0]).join(' · '));
  if (res.hardUnlock) notes.push('HARD MODE UNLOCKED · From tomorrow the bots stop using emojis and dashes');
  $('newBadges').hidden = !notes.length;
  if (notes.length) { $('newBadges').innerHTML = notes.map(n => `<div>${esc(n)}</div>`).join(''); if (nb.length) sfx.win(); }
  $('nextIn').textContent = res.mode === 'daily' ? `Next mission in ${fmtLeft()}.` : '';
  $('resGuest').hidden = !ME.profile.guest;
  const D = ME.profile.decoy || {};
  $('resFoolTxt').textContent = D.live
    ? `Your messages have fooled ${fmt(D.fooled)} hunter${D.fooled === 1 ? '' : 's'} so far (${fmt(D.pts)} fool points). Write another and climb the Decoys board.`
    : 'Think you sound human? Write a message. Every hunter who mistakes it for the bot earns you points.';
  if (res.mode === 'daily' && !L.foolPrompt) { L.foolPrompt = true; saveL(); setTimeout(() => { if (!$('s-results').hidden) $('foolDlg').hidden = false; }, 1400); }
  $('shareNote').textContent = '';
  drawShare(res);
}
$('homeBtn').addEventListener('click', () => show('home'));
function shareText(res){
  const grid = res.picks.map(p => p.ok ? '🟦' : '🟥').join('');
  return `Botcha ${res.mode === 'daily' ? '#' + res.day : 'practice'} 🎯 ${res.caught}/5 bots caught\n${grid}\n${fmt(res.score)} pts${res.rank ? ' · #' + res.rank + ' today' : ''}\nCan you spot the bot? ${SITE}`;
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
const P2 = s => new Path2D(s);
function drawMark(x, s, ox, oy){
  x.save(); x.translate(ox, oy); x.scale(s / 200, s / 200);
  x.strokeStyle = '#3df5ff'; x.lineWidth = 10; x.lineCap = 'square';
  ['M18 58V18H58','M142 18H182V58','M182 142V182H142','M58 182H18V142'].forEach(d => x.stroke(P2(d)));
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
    drawMark(x, 150, W / 2 - 75, 120);
    x.font = `700 110px ${F}`; x.fillStyle = '#e6fbff'; x.textBaseline = 'alphabetic';
    const wB = x.measureText('B').width, wT = x.measureText('TCHA').width, ret = 86, gap = 6;
    const total = wB + gap + ret + gap + wT, sx = (W - total) / 2, by = 400;
    x.fillText('B', sx, by); drawReticle(x, ret, sx + wB + gap, by - 82); x.fillText('TCHA', sx + wB + gap + ret + gap, by);
    x.textAlign = 'center';
    x.font = `600 30px ${F}`; x.fillStyle = '#ffc24d';
    x.fillText(res.mode === 'daily' ? `DAY ${res.day} · DAILY MISSION` : 'PRACTICE RUN', W / 2, 480);
    x.font = `700 260px ${F}`; x.fillStyle = '#3df5ff'; x.shadowColor = 'rgba(61,245,255,.55)'; x.shadowBlur = 40;
    x.fillText(`${res.caught}/5`, W / 2, 740); x.shadowBlur = 0;
    x.font = `600 40px ${F}`; x.fillStyle = '#e6fbff'; x.fillText('BOTS CAUGHT', W / 2, 810);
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
    x.fillText(`${fmt(res.score)} PTS${res.rank ? '  ·  #' + fmt(res.rank) + ' TODAY' : '  ·  ' + rankFor(ME.profile.xp)[1]}`, W / 2, 1110);
    x.font = `500 34px 'Manrope', sans-serif`; x.fillStyle = '#8aa3ae';
    x.fillText('Can you spot the bot?', W / 2, 1200);
    x.font = `700 38px ${F}`; x.fillStyle = '#ff2e88'; x.fillText(SITE.toUpperCase(), W / 2, 1252);
    x.textAlign = 'start';
  };
  paint();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(paint);
}

// ---------- leaderboard ----------
let lbKind = 'hunt', lbIdx = 0;
const LB = { hunt: [['today','TODAY'],['all','ALL TIME']], decoy: [['decoy_week','THIS WEEK'],['decoy_all','ALL TIME']] };
const lbScope = () => LB[lbKind][lbIdx][0];
document.querySelectorAll('#lbKind .kind').forEach(t => t.addEventListener('click', () => {
  lbKind = t.dataset.kind; lbIdx = 0;
  document.querySelectorAll('#lbKind .kind').forEach(x => { x.classList.toggle('on', x === t); x.setAttribute('aria-selected', x === t); });
  loadLb();
}));
document.querySelectorAll('#lbTabs .tab').forEach(t => t.addEventListener('click', () => { lbIdx = +t.dataset.i; loadLb(); }));
async function loadLb(){
  const scope = lbScope();
  document.querySelectorAll('#lbTabs .tab').forEach((x, i) => { x.textContent = LB[lbKind][i][1]; x.classList.toggle('on', i === lbIdx); x.setAttribute('aria-selected', i === lbIdx); });
  const list = $('lbList'); list.innerHTML = '<li class="muted">Loading…</li>'; $('lbMe').hidden = true; $('lbNote').textContent = '';
  let d;
  try { d = await rpc('leaderboard', { p_scope: scope }); } catch (e) { list.innerHTML = '<li class="muted">Could not load the leaderboard.</li>'; return; }
  if (scope !== lbScope()) return;
  const decoy = lbKind === 'decoy';
  $('lbNote').textContent = scope === 'today' ? `Day ${d.day} · ${fmt(d.players)} agents finished today's mission`
    : scope === 'all' ? `${fmt(d.players)} agents ranked by total XP`
    : scope === 'decoy_week' ? 'Fool points from the last 7 days. +10 for every hunter who picked your message as the bot.'
    : 'Ranked by fool rate: the share of hunters fooled, counting messages seen by 20+ players. Then by points.';
  list.textContent = '';
  if (!d.top.length) {
    const li = document.createElement('li'); li.className = 'muted';
    li.textContent = scope === 'today' ? 'No one has finished today yet. Be the first.' : decoy ? 'No decoys yet. Write a message in Fool mode and be the first.' : 'No agents yet.';
    list.appendChild(li);
  }
  d.top.forEach((row, i) => {
    const li = document.createElement('li'); li.className = 'lbr' + (row.me ? ' me' : '') + (i < 3 ? ' top' + (i + 1) : '');
    const n = document.createElement('span'); n.className = 'pos'; n.textContent = i + 1;
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = row.name + (row.me ? ' (you)' : '');
    if (row.guest) { const g = document.createElement('em'); g.className = 'gtag'; g.textContent = 'GUEST'; nm.appendChild(g); }
    const v = document.createElement('span'); v.className = 'val';
    if (scope === 'today') v.textContent = `${row.caught}/5 · ${fmt(row.score)}`;
    else if (scope === 'all') v.textContent = `${fmt(row.xp)} XP`;
    else {
      v.textContent = scope === 'decoy_all' && row.rate != null ? `${row.rate}% fooled` : `${fmt(row.pts)} pts`;
      const sm = document.createElement('small');
      sm.textContent = scope === 'decoy_all' && row.rate != null ? `${fmt(row.pts)} pts · ${fmt(row.fooled)} hunters` : `${fmt(row.fooled)} hunters fooled`;
      v.appendChild(sm);
    }
    li.append(n, nm, v); list.appendChild(li);
  });
  $('lbGuest').hidden = !ME.profile.guest || decoy;
  if (d.me) {
    $('lbMe').hidden = false;
    $('lbMe').textContent = scope === 'today' ? `You: #${fmt(d.me.rank)} with ${fmt(d.me.score)} points`
      : scope === 'all' ? `You: #${fmt(d.me.rank)} with ${fmt(d.me.xp)} XP`
      : `You: #${fmt(d.me.rank)} with ${fmt(d.me.pts)} fool points` + (d.me.rate != null && scope === 'decoy_all' ? ` · ${d.me.rate}% fooled` : '');
  } else if (scope === 'today') { $('lbMe').hidden = false; $('lbMe').textContent = "Finish today's mission to get on the board."; }
  else if (decoy) { $('lbMe').hidden = false; $('lbMe').textContent = 'Get a message approved in Fool mode to join this board.'; }
}

// ---------- account ----------
const errText = e => String((e && e.message) || e || 'Something went wrong').replace(/^.*?: /, '');
let acTab = 'signup';
function renderAccount(){
  ['acGuest','acCheck','acPass','acMember'].forEach(id => $(id).hidden = true);
  if (pwMode) {
    $('pwTitle').textContent = pwMode === 'set' ? 'Email confirmed. Choose a password.' : pwMode === 'reset' ? 'Set a new password' : 'Change your password';
    $('pwNew').value = ''; $('pwMsg').textContent = ''; $('acPass').hidden = false; return;
  }
  if (isGuest() && USER && USER.new_email) { $('ckEmail').textContent = USER.new_email; $('ckMsg').textContent = ''; $('acCheck').hidden = false; return; }
  if (isGuest()) {
    $('acGuest').hidden = false;
    $('signupForm').hidden = acTab !== 'signup'; $('loginForm').hidden = acTab !== 'login';
    $('liWarn').hidden = !(ME && ME.profile.xp > 0);
    return;
  }
  $('amEmail').textContent = USER.email || ((USER.identities || []).map(i => i.identity_data && i.identity_data.email).find(Boolean)) || '';
  $('amPass').hidden = viaGoogle() && !(USER.user_metadata && USER.user_metadata.has_password);
  $('amName').value = ME ? ME.profile.name : ''; $('amNameMsg').textContent = '';
  $('acMember').hidden = false;
}
document.querySelectorAll('[data-ac]').forEach(t => t.addEventListener('click', () => {
  acTab = t.dataset.ac;
  document.querySelectorAll('[data-ac]').forEach(x => { x.classList.toggle('on', x === t); x.setAttribute('aria-selected', x === t); });
  renderAccount();
}));
let nameT = null;
$('suName').addEventListener('input', () => {
  clearTimeout(nameT); const v = $('suName').value.trim();
  if (v.length < 3) { $('suNameHint').textContent = '3–20 letters, numbers, spaces, . - _'; $('suNameHint').className = 'hint'; return; }
  nameT = setTimeout(async () => {
    try { const ok = await rpc('name_available', { p_name: v }); $('suNameHint').textContent = ok ? 'Available' : 'Taken or not allowed'; $('suNameHint').className = 'hint ' + (ok ? 'good' : 'warn'); } catch(e){}
  }, 350);
});
$('signupForm').addEventListener('submit', async e => {
  e.preventDefault();
  const name = $('suName').value.trim(), email = $('suEmail').value.trim(), msg = $('suMsg');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { msg.textContent = 'Enter a valid email.'; return; }
  if (!$('suAgree').checked) { msg.textContent = 'Please accept the Terms and Privacy Policy.'; return; }
  msg.textContent = 'Sending…';
  try {
    if (!(await rpc('name_available', { p_name: name }))) { msg.textContent = 'That name is taken or not allowed. Try another.'; return; }
    ME.profile = await rpc('set_name', { p_name: name });
    const { error } = await sb.auth.updateUser({ email }, { emailRedirectTo: RETURN_URL });
    if (error) throw error;
    await loadUser();
    msg.textContent = '';
    if (!isGuest()) pwMode = 'set';   // email confirmation turned off: go straight to the password step
    renderAccount();
  } catch (err) {
    const t = errText(err);
    msg.textContent = /already|registered|exists/i.test(t) ? 'That email already has an account. Use Log in instead.' : t;
  }
});
$('ckResend').addEventListener('click', async () => {
  try { const { error } = await sb.auth.resend({ type: 'email_change', email: USER.new_email }); if (error) throw error; $('ckMsg').textContent = 'Sent again.'; }
  catch (err) { $('ckMsg').textContent = errText(err); }
});
document.querySelectorAll('[data-google]').forEach(el => el.hidden = !GOOGLE_OK);
$('suGoogle').addEventListener('click', async () => {
  const msg = $('suMsg'), name = $('suName').value.trim();
  if (!$('suAgree').checked) { msg.textContent = 'Please accept the Terms and Privacy Policy.'; return; }
  msg.textContent = 'Opening Google…';
  try {
    if (name.length >= 3) {
      if (!(await rpc('name_available', { p_name: name }))) { msg.textContent = 'That name is taken or not allowed. Try another, or clear it to keep your current name.'; return; }
      ME.profile = await rpc('set_name', { p_name: name });
    }
    try { localStorage.setItem(GKEY, 'link'); } catch(e){}
    // Attach Google to this guest account so the guest progress carries over.
    const { error } = await sb.auth.linkIdentity({ provider: 'google', options: { redirectTo: RETURN_URL } });
    if (error) throw error;
  } catch (err) { try { localStorage.removeItem(GKEY); } catch(e){} msg.textContent = errText(err); }
});
$('liGoogle').addEventListener('click', async () => {
  const msg = $('liMsg'); msg.textContent = 'Opening Google…';
  try {
    try { localStorage.setItem(GKEY, 'login'); } catch(e){}
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: RETURN_URL } });
    if (error) throw error;
  } catch (err) { try { localStorage.removeItem(GKEY); } catch(e){} msg.textContent = errText(err); }
});
$('ckChange').addEventListener('click', () => { USER = Object.assign({}, USER, { new_email: null }); acTab = 'signup'; renderAccount(); });
$('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const msg = $('liMsg'); msg.textContent = 'Logging in…';
  try {
    const { error } = await sb.auth.signInWithPassword({ email: $('liEmail').value.trim(), password: $('liPass').value });
    if (error) throw error;
    await loadUser(); ME = await rpc('get_me'); $('liPass').value = ''; msg.textContent = '';
    show('home'); sfx.win();
  } catch (err) { msg.textContent = /invalid/i.test(errText(err)) ? 'Wrong email or password.' : errText(err); }
});
$('forgotBtn').addEventListener('click', async () => {
  const email = $('liEmail').value.trim(), msg = $('liMsg');
  if (!email) { msg.textContent = 'Type your email above first.'; return; }
  try { const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: RETURN_URL }); if (error) throw error; msg.textContent = 'If that email has an account, a reset link is on its way.'; }
  catch (err) { msg.textContent = errText(err); }
});
$('acPass').addEventListener('submit', async e => {
  e.preventDefault();
  const pw = $('pwNew').value, msg = $('pwMsg');
  if (pw.length < 8) { msg.textContent = 'Use at least 8 characters.'; return; }
  msg.textContent = 'Saving…';
  try {
    const { error } = await sb.auth.updateUser({ password: pw, data: { has_password: true } });
    if (error) throw error;
    const was = pwMode; pwMode = null; await loadUser(); ME = await rpc('get_me');
    msg.textContent = '';
    if (was === 'set') { show('home'); toastMsg('ACCOUNT READY · PROGRESS SAVED'); sfx.win(); } else { renderAccount(); toastMsg('PASSWORD SAVED'); }
  } catch (err) { msg.textContent = errText(err); }
});
$('amNameForm').addEventListener('submit', async e => {
  e.preventDefault();
  try { ME.profile = await rpc('set_name', { p_name: $('amName').value }); $('amNameMsg').textContent = 'Saved.'; sfx.lock(); }
  catch (err) { $('amNameMsg').textContent = errText(err); }
});
$('amPass').addEventListener('click', () => { pwMode = 'change'; renderAccount(); });
$('amLogout').addEventListener('click', async () => { await sb.auth.signOut(); USER = null; ME = null; connect(); });
$('amDelete').addEventListener('click', () => { $('delIn').value = ''; $('delMsg').textContent = ''; $('delDlg').hidden = false; $('delIn').focus(); });
$('delNo').addEventListener('click', () => $('delDlg').hidden = true);
$('delForm').addEventListener('submit', async e => {
  e.preventDefault();
  if ($('delIn').value.trim() !== 'DELETE') { $('delMsg').textContent = 'Type DELETE in capitals.'; return; }
  try { await rpc('delete_my_account'); await sb.auth.signOut(); $('delDlg').hidden = true; USER = null; ME = null; connect(); }
  catch (err) { $('delMsg').textContent = errText(err); }
});

// ---------- fool mode ----------
let topicsLoaded = false;
// typing-only: track how the message was written so pasted text can be spotted
const T = { start: 0, keys: 0, back: 0, pastes: 0 };
const resetT = () => { T.start = 0; T.keys = 0; T.back = 0; T.pastes = 0; };
const ft = $('foolText');
ft.addEventListener('beforeinput', e => {
  const it = e.inputType || '';
  if (it.startsWith('insertFromPaste') || it.startsWith('insertFromDrop') || it === 'insertReplacementText' && (e.data || '').length > 12) {
    e.preventDefault(); T.pastes++; $('foolMsg').textContent = 'Pasting is off. Type your message yourself.'; return;
  }
  if (!T.start) T.start = performance.now();
  if (it.startsWith('delete')) T.back++; else { const n = (e.data || '').length; T.keys += n > 15 ? 1 : Math.max(1, n); }  // swipe words count, big inserts don't
});
['paste','drop'].forEach(ev => ft.addEventListener(ev, e => { e.preventDefault(); T.pastes++; $('foolMsg').textContent = 'Pasting is off. Type your message yourself.'; }));
ft.addEventListener('input', e => { $('foolCount').textContent = e.target.value.length; if (!e.target.value) resetT(); });
$('foolForm').addEventListener('submit', async e => {
  e.preventDefault();
  const text = ft.value.trim();
  if (text.length < 15) { $('foolMsg').textContent = 'Write a bit more, at least 15 characters.'; return; }
  if (!$('foolOk').checked) { $('foolMsg').textContent = 'Please confirm you wrote it yourself and agree to it being shown.'; return; }
  const meta = { ms: T.start ? Math.round(performance.now() - T.start) : 0, keys: T.keys, backspaces: T.back, pastes: T.pastes };
  try {
    await rpc('submit_fool', { p_topic: $('foolTopic').value, p_body: text, p_meta: meta });
    ft.value = ''; $('foolCount').textContent = '0'; $('foolOk').checked = false; resetT();
    $('foolMsg').textContent = 'Sent. It goes to review before other players see it.';
    sfx.lock(); refreshMe(); renderFool();
  } catch (err) { $('foolMsg').textContent = errText(err); }
});
async function renderFool(){
  const P = ME ? ME.profile : {}, banned = (P.strikes || 0) >= 3;
  $('foolGuest').hidden = !P.guest;
  $('foolBanned').hidden = !banned || P.guest;
  $('foolForm').hidden = !!P.guest || banned;
  if (!topicsLoaded) {
    try {
      const t = await rpc('round_topics');
      const sel = $('foolTopic'); sel.textContent = '';
      t.forEach(x => { const o = document.createElement('option'); o.textContent = x; sel.appendChild(o); });
      topicsLoaded = true;
    } catch(e){}
  }
  const list = $('foolList'); list.textContent = '';
  let subs = [];
  if (!P.guest) { try { subs = await rpc('my_submissions'); } catch(e){} }
  if (!subs.length) { const p = document.createElement('p'); p.className = 'muted'; p.textContent = P.guest ? 'Create an account, then your messages show up here.' : 'Nothing yet. Your first message could fool thousands.'; list.appendChild(p); return; }
  const label = { pending: 'waiting for review', queued: 'approved · waiting for a free slot', rejected: 'not approved', removed: 'removed after reports' };
  subs.forEach(f => {
    const d = document.createElement('div'); d.className = 'rc';
    const mk = document.createElement('span'); mk.className = 'mk ' + (['rejected','removed'].includes(f.status) ? 'l' : 'w');
    mk.textContent = f.status === 'live' ? '✓' : ['rejected','removed'].includes(f.status) ? '✗' : '•';
    const body = document.createElement('div'), b = document.createElement('b'), p = document.createElement('p');
    b.textContent = f.topic + ' · ' + (f.status === 'live'
      ? `live · fooled ${fmt(f.fooled || 0)} of ${fmt(f.views || 0)} · +${fmt(f.pts || 0)} pts`
      : (label[f.status] || f.status));
    p.textContent = f.body;
    body.append(b, p); d.append(mk, body); list.appendChild(d);
  });
}

// ---------- leagues ----------
let LG = null, lgScope = 'week';
const lgLink = code => 'https://' + SITE + '/play.html?join=' + code;
async function renderLeagues(){
  const guest = !ME || ME.profile.guest;
  $('lgGuest').hidden = !guest; $('lgMember').hidden = guest;
  $('lgMsg').textContent = '';
  const pj = pendingJoin();
  if (guest) { if (pj) $('lgGuest').querySelector('span').innerHTML = `<b>You've been invited to a league (code ${esc(pj)}).</b> Create a free account to join it.`; return; }
  if (pj) {
    try { sessionStorage.removeItem(JOIN_KEY); } catch(e){}
    try { const r = await rpc('join_league', { p_code: pj }); await refreshMe(); openLeague(r.id); return; }
    catch (e) { $('lgMsg').textContent = errText(e); }
  }
  const list = $('lgList'); list.innerHTML = '<p class="muted">Loading…</p>';
  let ls = [];
  try { ls = await rpc('my_leagues'); } catch (e) { list.innerHTML = '<p class="muted">Could not load your leagues.</p>'; return; }
  list.textContent = '';
  if (!ls.length) { const p = document.createElement('p'); p.className = 'muted'; p.textContent = "You're not in any league yet. Start one for your group and share the code."; list.appendChild(p); return; }
  ls.forEach(l => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'lg-item chamf';
    b.innerHTML = `<span><b></b><small>${l.members} member${l.members === 1 ? '' : 's'} · code ${esc(l.code)}</small></span><em>#${l.rank}<small>this week</small></em>`;
    b.querySelector('b').textContent = l.name;
    b.onclick = () => openLeague(l.id);
    list.appendChild(b);
  });
}
$('lgSave').addEventListener('click', () => show('account'));
$('lgJoinForm').addEventListener('submit', async e => {
  e.preventDefault();
  const code = $('lgCodeIn').value.trim().toUpperCase();
  if (code.length < 4) { $('lgMsg').textContent = 'Enter the 6-character code your friend shared.'; return; }
  try { const r = await rpc('join_league', { p_code: code }); $('lgCodeIn').value = ''; sfx.lock(); openLeague(r.id); }
  catch (err) { $('lgMsg').textContent = errText(err); }
});
$('lgCreateForm').addEventListener('submit', async e => {
  e.preventDefault();
  try { const r = await rpc('create_league', { p_name: $('lgNameIn').value }); $('lgNameIn').value = ''; sfx.lock(); openLeague(r.id); }
  catch (err) { $('lgMsg').textContent = errText(err); }
});
async function openLeague(id){
  show('league'); lgScope = 'week';
  LG = { id };
  await loadLeague();
}
async function loadLeague(){
  document.querySelectorAll('#lgTabs .tab').forEach(t => { const on = t.dataset.s === lgScope; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); });
  const list = $('lgBoard'); list.innerHTML = '<li class="muted">Loading…</li>';
  let d;
  try { d = await rpc('league_board', { p_id: LG.id, p_scope: lgScope }); } catch (e) { list.innerHTML = `<li class="muted">${esc(errText(e))}</li>`; return; }
  LG = d;
  $('lgTitle').textContent = d.name.toUpperCase();
  $('lgCode').textContent = d.code;
  const fmtD = s => new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  $('lgNote').textContent = lgScope === 'week'
    ? `${fmtD(d.week_from)} – ${fmtD(d.week_to)} · ${d.members} member${d.members === 1 ? '' : 's'} · resets every Monday`
    : `Today's mission · ${d.members} member${d.members === 1 ? '' : 's'}`;
  $('lgWinner').hidden = !d.last_winner;
  if (d.last_winner) $('lgWinner').innerHTML = `LAST WEEK'S WINNER · <b></b> · ${fmt(d.last_winner.score)} PTS`, $('lgWinner').querySelector('b').textContent = d.last_winner.name;
  list.textContent = '';
  d.top.forEach((row, i) => {
    const li = document.createElement('li'); li.className = 'lbr' + (row.me ? ' me' : '') + (i < 3 && row.score > 0 ? ' top' + (i + 1) : '');
    const n = document.createElement('span'); n.className = 'pos'; n.textContent = i + 1;
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = row.name + (row.me ? ' (you)' : '');
    const v = document.createElement('span'); v.className = 'val';
    v.textContent = row.days ? `${fmt(row.score)}` : '–';
    const sm = document.createElement('small'); sm.textContent = row.days ? (lgScope === 'week' ? `${row.caught} caught · ${row.days} day${row.days === 1 ? '' : 's'}` : `${row.caught}/5 caught`) : 'not played';
    v.appendChild(sm);
    li.append(n, nm, v); list.appendChild(li);
  });
  if (d.members < 2) { const li = document.createElement('li'); li.className = 'muted'; li.textContent = 'Just you so far. Invite your group with the button above.'; list.appendChild(li); }
}
document.querySelectorAll('#lgTabs .tab').forEach(t => t.addEventListener('click', () => { lgScope = t.dataset.s; loadLeague(); }));
$('lgBack').addEventListener('click', () => show('leagues'));
const inviteText = () => `Join my Botcha league "${LG.name}" and let's see who spots the AI fastest. Code: ${LG.code}\n${lgLink(LG.code)}`;
$('lgWa').addEventListener('click', () => { window.open('https://wa.me/?text=' + encodeURIComponent(inviteText()), '_blank', 'noopener'); });
$('lgShare').addEventListener('click', async () => {
  try { if (navigator.share) { await navigator.share({ text: inviteText() }); return; } await navigator.clipboard.writeText(inviteText()); toastLg('Invite copied. Paste it in your group.'); }
  catch (e) { if (!(e && e.name === 'AbortError')) toastLg('Copy blocked here. Share the code: ' + LG.code); }
});
function toastLg(t){ $('lgNote').textContent = t; }
$('lgLeave').addEventListener('click', async () => {
  if (!LG || !confirmLeave()) return;
  try { await rpc('leave_league', { p_id: LG.id }); await refreshMe(); show('leagues'); } catch (e) { toastLg(errText(e)); }
});
function confirmLeave(){ return window.confirm('Leave this league? You can rejoin later with the code.'); }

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
      const els = [...$('sigs').children];
      blips.forEach(([r, an], i) => {
        const px = c + Math.cos(an) * r * 52, py = c + Math.sin(an) * r * 52, isA = els[i] && els[i].classList.contains('bot');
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
  if (['1','2','3','4'].includes(e.key) && !revealed) { const b = $('sigs').children[+e.key - 1]; if (b && !b.disabled && b.classList.contains('sig')) b.click(); }
  if (e.key === 'Enter' && document.activeElement === document.body && !$('fireBtn').disabled) $('fireBtn').click();
});

// ---------- PWA ----------
if ('serviceWorker' in navigator && location.protocol === 'https:') { try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch(e){} }

connect();
})();
