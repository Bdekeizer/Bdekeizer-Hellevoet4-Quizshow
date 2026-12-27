// Private, self-contained file:// fallback. Never put the output in the web build.
import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROUNDS, validateBank } from '../packages/game/engine.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const fileMode = { mode: 0o600, flag: 'wx' };

async function exists(path) {
  try { await lstat(path); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}

async function privateTarget(input) {
  if (process.argv.length !== 3 || !input || !isAbsolute(input)) return null;
  const path = resolve(input);
  const parent = await realpath(dirname(path));
  const project = await realpath(root);
  const target = join(parent, basename(path));
  if (target.split(/[\\/]/).some(part => /^(public|public_html|htdocs|www|wwwroot)$/i.test(part))) return null;
  for (let dir = parent; ; dir = dirname(dir)) {
    if (dir === project || await exists(join(dir, '.git')) || await exists(join(dir, 'package.json'))) return null;
    if (dir === dirname(dir)) break;
  }
  return await exists(target) ? null : target;
}

function readQuestions(bank) {
  validateBank(bank);
  return bank.questions.map(({ ordinal, round, fixture, prompt, options, correct, explanation, media }) => {
    const before = ordinal >= 41 ? ordinal + 'a.mp4' :
      ordinal >= 6 && ordinal <= 8 ? 'video' + (ordinal - 5) + '.mp4' : undefined;
    const after = ordinal >= 41 ? ordinal + 'b.mp4' : undefined;
    if ((media?.before ?? undefined) !== before || (media?.after ?? undefined) !== after) throw Error();
    return {
      ordinal, round, title: ROUNDS[round - 1], prompt, before, after, correct,
      options: options.map(({ id, label }) => ({ id, label })),
      fixture: typeof fixture === 'string' ? fixture : '',
      explanation: typeof explanation === 'string' ? explanation : ''
    };
  });
}

async function generate(target) {
  const { BANK } = await import('../apps/worker/src/private-bank.js');
  const { LOCAL } = await import('../apps/worker/src/private-manifest.js');
  const questions = readQuestions(BANK);
  const videos = ['intro.mp4', 'kamp.mp4', ...questions.flatMap(q => [q.before, q.after].filter(Boolean))];
  if (new Set(videos).size !== 25 || videos.some(name => !LOCAL[name]?.sha)) throw Error();
  await mkdir(target, { mode: 0o700 });
  const put = (name, data) => writeFile(join(target, name), data, fileMode);
  try {
    for (const name of videos) {
      const data = await readFile(join(root, 'private-content/release', name));
      const { size, sha } = LOCAL[name];
      if (data.length !== size || createHash('sha256').update(data).digest('hex') !== sha) throw Error();
      await put(name, data);
    }
    for (let i = 0; i < 15; i++) {
      const name = 'team' + i + '.webp';
      const path = join(root, 'private-content/online', name);
      if (!(await lstat(path)).isFile()) throw Error();
      const data = await readFile(path);
      if (data.toString('ascii', 0, 4) !== 'RIFF' || data.toString('ascii', 8, 12) !== 'WEBP') throw Error();
      await put(name, data);
    }
    await put('Antwoordblad.html', sheet(questions));
    const source = file => readFile(join(root, 'apps/web/src', file), 'utf8');
    const script = await source('framing.js') + '\n' + await source('video-controls.js');
    const style = await source('framing.css') + '\n' + await source('video-controls.css');
    await put('index.html', presentation(questions, script, style));
  } catch (error) {
    await rm(target, { recursive: true, force: true });
    throw error;
  }
}

function sheet(questions) {
  // This is the only file suitable for participants. Option letters only.
  const columns = [0, 25].map(start => '<table>' + questions.slice(start, start + 25).map(q =>
    '<tr><th>' + q.ordinal + '</th>' + q.options.map(o => '<td>' + o.id + '</td>').join('') +
    '<td class="check"></td></tr>').join('') + '</table>').join('');
  return `<!doctype html><html lang="nl"><meta charset="utf-8"><title>Hellevoet 4 · Antwoordblad</title>
<style>
@page{size:A4 portrait;margin:13mm}
*{box-sizing:border-box}
body{margin:0 auto;width:100%;max-width:180mm;font:11pt/1.35 Arial,sans-serif}
h1{font-size:20pt;letter-spacing:-.03em;border-bottom:1mm solid;padding-bottom:2mm;margin:0 0 4mm}
p{margin:3mm 0}
div{display:grid;grid-template-columns:1fr 1fr;gap:7mm}
table{width:100%;border-collapse:collapse;table-layout:fixed;text-align:center}
td,th{height:7.45mm;border-bottom:.2mm solid #aaa}
th{border-right:.5mm solid}
.check{border-left:.2mm dashed #555}
tr:nth-child(5n)>*{border-bottom:.4mm solid}
footer{padding-top:5mm;font-weight:bold}
@media screen{body{padding:1em}button{float:right}}
@media print{button{display:none}}
</style>
<button onclick="window.print()">Afdrukken</button><h1>Hellevoet 4 &nbsp; / &nbsp; Antwoordblad</h1>
<p>Jouw naam &nbsp; _______________________________________ &nbsp; Start bij vraag &nbsp; ______</p>
<p>Omcirkel per vraag één letter. Zet bij het nakijken een vinkje rechts voor elk goed antwoord.</p>
<div>${columns}</div>
<footer>Online beginstand ________ + ______ goede antwoorden × 1.000 = ________ punten</footer>
<p>Tel alleen vragen mee die je op papier speelde en die nog niet in je beginstand zitten.</p></html>`;
}

function presentation(questions, script, style) {
  const payload = JSON.stringify(questions).replaceAll('<', '\\u003c');
  return `<!doctype html>
<html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src file:; media-src file:; base-uri 'none'; form-action 'none'">
<title>Hellevoet 4 · Offline quizshow</title>
<style>
:root{color-scheme:dark;--red:#ff494f;--gold:#ffda82;--mint:#77edbc;--ink:#081326;--line:#ffffff2e}
*{box-sizing:border-box}
body{margin:0;background:#030916;color:#fffaf0;font:500 min(1.43vw,2.54vh)/1.26 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh}
#stage{background:radial-gradient(ellipse at 86% 13%,#1e426b,transparent 58%),var(--ink);width:min(100vw,177.778vh);aspect-ratio:16/9;padding:1.55em 2.1em 1.15em;display:grid;grid-template-rows:3.1em minmax(0,1fr) 3.1em;gap:1em;position:relative}
#stage::before{content:'';position:absolute;inset:0 auto auto 0;height:.28em;width:100%;background:#ffffff17}
#progress{position:absolute;left:0;top:0;background:var(--red);height:.28em}
header,footer,.line,form{display:flex;align-items:center;gap:.68em}
header,footer{font-weight:750}
header{letter-spacing:.055em;text-transform:uppercase}
#mark{display:inline-block;font-size:1.56em;background:#ec333f;color:white;letter-spacing:-.065em;font-weight:950;padding:.05em .37em;transform:skew(-9deg);border-right:.21em solid white}
#count{margin-left:auto;color:var(--gold);font-variant-numeric:tabular-nums}
#caption{color:#bed3ec;border-left:1px solid var(--line);padding-left:1em}
main{display:grid;gap:1.5em;grid-template-columns:minmax(0,1fr) 17.6em;min-height:0}
main.hero{grid-template-columns:minmax(0,1fr) 31em}
main.film{grid-template-columns:minmax(0,1fr) 15em;gap:1.15em}
main>section{min-height:0;display:flex;flex-direction:column;justify-content:center;gap:1em}
h1,h2,p{margin:0;overflow-wrap:anywhere}
h1{font-size:4.7em;font-weight:950;line-height:.98;letter-spacing:-.05em}
h2{font-size:2.08em;line-height:1.1;letter-spacing:-.025em}
p{font-size:1.3em;line-height:1.33;color:#dce7f7}
small{font-size:1em;font-weight:850;letter-spacing:.075em;color:var(--gold);text-transform:uppercase}
img,video{width:100%;height:100%;max-height:100%;min-height:0;min-width:0;object-fit:cover;border-radius:.9em;background:#030916;box-shadow:0 0 0 1px var(--line)}
video,.fit{object-fit:contain}
.hero img{height:23.5em;align-self:center;transform:rotate(1.5deg);border:.34em solid #fffaf0}
#options{display:grid;grid-template-columns:1fr 1fr;gap:.63em}
.answer{background:#ffffff0b;border:1px solid var(--line);border-radius:.6em;display:flex;padding:.75em;gap:.6em;align-items:center;min-height:4.65em;font-size:1.19em;font-weight:725;line-height:1.17;overflow-wrap:anywhere}
.answer b{display:grid;place-items:center;width:1.95em;height:1.95em;flex:none;border-radius:50%;background:#335586}
.correct{background:var(--mint);color:var(--ink)}
.correct b{color:var(--mint);background:var(--ink)}
#explain{font-size:1.17em;color:var(--mint);font-weight:700}
.film h2{font-size:1.52em}
.film p{font-size:1em}
footer{font-size:.92em}
button,input,a{border-radius:.52em;font:inherit;color:inherit;padding:.6em .84em;background:#112745;border:1px solid var(--line)}
button,a{cursor:pointer}
a{align-self:flex-start;text-decoration:none}
button:hover,a:hover{border-color:white}
input{width:4em;text-align:center;padding-inline:.1em}
:focus-visible{outline:.2em solid var(--gold);outline-offset:.15em}
#action{margin-left:auto;background:#ed3744;border:1px solid #ff8791;min-width:13.9em;font-weight:850;font-size:1.04em}
#action:disabled{background:#132a48;border-color:var(--line);color:#ccddf0;cursor:default}
#hint{color:#c3d6ec;font-size:.95em}
${style}
.film-screen{position:relative;min-height:0;min-width:0;overflow:hidden;background:#030711}
.film-screen>.clip-frame,.film-screen>video{position:absolute;inset:0;width:100%;height:100%;aspect-ratio:auto}
.film-controls{
  position:absolute;bottom:0;left:0;right:0;display:flex;align-items:center;justify-content:center;
  flex-wrap:wrap;gap:.6em;padding:1.75em .6em max(.7em,env(safe-area-inset-bottom));
  background:linear-gradient(transparent,#030711ec);font-weight:750
}
#stage.film-focus{width:100vw;height:100dvh;padding:0;display:block;background:#030711;font-size:clamp(14px,2vh,20px)}
#stage.film-focus::before,.film-focus :is(header,#progress,section,footer){display:none}
.film-focus main.film,.film-focus .film-screen{display:block;width:100%;height:100%}
.film-focus :is(video,.clip-frame){border-radius:0}
</style></head>
<body><div id="stage"><div id="progress"></div>
<header><span id="mark">H4</span> Hellevoet 4 <span id="caption"></span><span id="count"></span></header>
<main id="scene"></main>
<footer>
<form id="jump"><label for="number">Vraag</label><input id="number" type="number" min="1" max="50" required value="1"><button>Ga</button></form>
<button id="full" title="Volledig scherm (F)">Volledig scherm</button>
<button id="replay" hidden>Herhaal (R)</button><span id="hint">Spatie om verder te gaan</span>
<button id="action"></button></footer></div>
<script>${script}
;(${present.toString()})(${payload})</script></body></html>`;
}

// Serialized into the offline HTML. No fetching, storage or shared device state.
function present(questions) {
  const $ = id => document.getElementById(id);
  const scene = $('scene'), next = $('action'), number = $('number');
  const make = (tag, text, cls) => {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  };
  let index = 0, phase, continuation, shot, queued, controls;
  function focus(active) {
    $('stage').classList.toggle('film-focus',active);
    if ($('exitFilm')) $('exitFilm').textContent = active ? 'Terug' : 'Vergroot';
  }
  const photo = (n, fit = false) => {
    const img = make('img', '', fit ? 'fit' : '');
    img.alt = '';
    img.src = 'team' + n + '.webp';
    return img;
  };
  function action(label, fn) {
    next.textContent = label;
    next.disabled = !fn;
    continuation = fn;
  }
  function frame(name, layout, caption) {
    focus(false);
    controls?.dispose();
    controls = null;
    shot?.dispose();
    shot = null;
    scene.querySelector('video')?.pause();
    scene.replaceChildren();
    scene.className = layout;
    phase = name;
    $('caption').textContent = caption;
    $('count').textContent = name === 'welcome' || name === 'intro' ? 'Malmedy 2027' :
      'Vraag ' + (index + 1) + ' / ' + questions.length;
    $('progress').style.width = (index + (['reveal', 'break', 'finish'].includes(name) ? 1 : 0)) * 100 / questions.length + '%';
    number.value = String(index + 1);
    $('replay').hidden = true;
    action('Even geduld…');
    const info = make('section');
    scene.append(info);
    return info;
  }
  function welcome() {
    index = 0;
    const info = frame('welcome', 'hero', 'Op papier');
    const print = make('a', 'Antwoordblad afdrukken');
    print.href = 'Antwoordblad.html';
    print.target = '_blank';
    print.rel = 'noopener';
    info.append(make('small', 'De grote voetbalquiz'), make('h1', 'Hellevoet 4'),
      make('p', 'Speel mee op papier. Schrijf je naam, de eerste papieren vraag en je online beginstand op. Elk goed antwoord is 1.000 punten waard.'), print);
    scene.append(photo(0));
    action('Speel de intro', () => movie('intro'));
  }
  function start(i) {
    index = i;
    if (questions[i].before) movie('before');
    else question();
  }
  function advance() {
    if (index === questions.length - 1) finish();
    else if (index === 29) movie('break');
    else start(index + 1);
  }
  function movie(name) {
    const q = questions[index];
    const intro = name === 'intro', rest = name === 'break', outcome = name === 'after';
    const title = intro ? 'De aftrap' : rest ? 'Rust' : outcome ? 'VAR · Afloop' : q.after ? 'VAR · Aanloop' : 'Kijkvraag';
    const info = frame(name, 'film', title);
    const file = intro ? 'intro.mp4' : rest ? 'kamp.mp4' : q[name];
    const prepared = queued?.getAttribute('src') === file && !queued.error;
    const video = prepared ? queued : make('video');
    if (queued && !prepared) { queued.removeAttribute('src'); queued.load(); }
    queued = null;
    shot = framing.create(q?.[name], video);
    if (shot) video.className = 'video';
    const stage = make('div', '', 'film-screen'), bar = make('div');
    stage.tabIndex = -1;
    stage.setAttribute('role', 'group');
    stage.setAttribute('aria-label', title);
    const playButton = make('button'), replayButton = make('button', 'Opnieuw'), toggle = make('button');
    playButton.id = 'pauseFilm';
    toggle.id = 'exitFilm';
    toggle.onclick = () => focus(!$('stage').classList.contains('film-focus'));
    bar.append(playButton, replayButton, toggle);
    stage.append(shot?.frame || video, bar);
    scene.prepend(stage);
    controls = videoControls.attach({video, stage, bar, playButton, replayButton, play, replay});
    video.playsInline = true;
    video.muted = !intro;
    video.loop = rest;
    const prompt = intro ? 'Hellevoet 4' : rest ? 'Even pauze' : q.fixture || 'Kijk goed mee';
    info.append(make('small', title), make('h2', prompt), make('p',
      rest ? 'Tel de punten tot en met vraag 30. Straks verder met voetbalkennis.' :
      intro ? 'Houd je antwoordblad klaar.' : outcome ? 'Pennen neer. Wat gebeurde er daarna?' :
      q.after ? 'Wat gebeurt er na dit moment?' : 'Let op de details. De vraag volgt na het fragment.'));
    const active = () => scene.contains(video);
    if (rest) {
      action('Naar vraag 31', () => start(30));
      const resume = make('button', next.textContent);
      resume.onclick = continuation;
      bar.append(resume);
    } else {
      action('Fragment speelt…');
      video.onended = () => {
        if (!active()) return;
        focus(false);
        $('replay').hidden = false;
        if (intro) action('Naar vraag 1', () => start(0));
        else if (outcome) action('Toon antwoord', () => question(true));
        else question();
      };
      video.onplay = () => {
        if (!active()) return;
        $('replay').hidden = true;
        action('Fragment speelt…');
      };
      video.onpause = () => {
        if (!active() || video.ended || video.error) return;
        action('Speel verder', play);
      };
    }
    function play() {
      if (video.error) return replay();
      focus(true);
      video.play().catch(error => {
        if (!active() || error.name === 'AbortError' || video.error || video.ended) return;
        focus(false);
        controls.required(true);
        if (!rest) action('Speel fragment', play);
      });
    }
    video.onerror = () => {
      if (!active()) return;
      focus(false);
      info.append(make('p', 'Video niet beschikbaar. Probeer opnieuw met R.'));
      if (rest) return;
      if (intro) action('Sla intro over', () => start(0));
      else {
        const skip = make('button', 'Vraag laten vervallen');
        skip.onclick = advance;
        info.append(skip);
        action('Opnieuw proberen', () => movie(name));
      }
    };
    if (!prepared) video.src = file;
    play();
    stage.focus({ preventScroll: true });
  }
  function question(reveal = false) {
    const q = questions[index];
    const info = frame(reveal ? 'reveal' : 'ask', '', 'Ronde ' + q.round + ' · ' + q.title);
    const upcoming = questions[index + 1]?.before;
    if (reveal && /^(?:video[123]|4[1-9]a|50a)[.]mp4$/.test(upcoming)) {
      queued = make('video');
      queued.muted = true; queued.playsInline = true; queued.preload = 'auto'; queued.src = upcoming;
    }
    const options = make('div');
    options.id = 'options';
    for (const o of q.options) {
      const winner = reveal && o.id === q.correct;
      const option = make('div', '', winner ? 'answer correct' : 'answer');
      option.append(make('b', o.id), make('span', o.label));
      options.append(option);
    }
    info.append(make('small', reveal ? 'Goed antwoord · ' + q.correct + ' · +1.000 punten' :
      q.fixture || 'Omcirkel één letter'), make('h2', q.prompt), options);
    if (reveal && q.explanation) {
      const explanation = make('p', q.explanation);
      explanation.id = 'explain';
      info.append(explanation);
    }
    const n = reveal ? [1,2,9,3,4,0,5,6,8,7,13,10,11,12][index % 14] :
      q.after ? 12 : index === 0 ? 14 : [0,13,1,7,0,13,1,0][index % 8];
    scene.append(photo(n, [0,1,12,13].includes(n)));
    // Keep long prompts legible without clipping at different font metrics.
    for (let size = 98; info.scrollHeight > info.clientHeight + 1 && size >= 65; size -= 3) {
      info.style.fontSize = size + '%';
    }
    $('replay').hidden = reveal || !q.before;
    if (reveal) action(index === 49 ? 'Eindstand' : index === 29 ? 'Naar de rust' : 'Volgende vraag', advance);
    else if (q.after) action('Bekijk de afloop', () => movie('after'));
    else action('Toon antwoord', () => question(true));
  }
  function finish() {
    const info = frame('finish', 'hero', 'Eindsignaal');
    info.append(make('small', 'De eindstand'), make('h1', 'Wie wint?'),
      make('p', 'Tel de goede antwoorden op papier. Vermenigvuldig met 1.000 en tel je online beginstand erbij op. Geef je blad aan de quizmaster.'));
    scene.append(photo(1, true));
    action('Terug naar de start', welcome);
  }
  function replay() {
    if (controls || !$('replay').hidden) movie(phase === 'ask' ? 'before' : phase);
  }
  $('jump').onsubmit = event => {
    event.preventDefault();
    const n = number.valueAsNumber;
    if (Number.isInteger(n) && n >= 1 && n <= questions.length) {
      document.activeElement.blur();
      start(n - 1);
    }
  };
  $('full').onclick = () => {
    const toggle = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
    toggle?.catch(() => { $('hint').textContent = 'Gebruik F11 voor volledig scherm'; });
  };
  $('replay').onclick = replay;
  next.onclick = () => continuation?.();
  document.addEventListener('keydown', e => {
    if (e.target === number || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape') focus(false);
    else if (!e.repeat && e.key.toLowerCase() === 'p' && controls) {
      if (e.target.closest('.film-controls')) e.target.blur();
      $('pauseFilm').click();
    } else if (e.key === ' ' && e.target.closest('.film-controls')) return;
    else if (e.key === ' ' || e.key === 'ArrowRight') {
      e.preventDefault();
      if (!e.repeat) continuation?.();
    } else if (!e.repeat && e.key.toLowerCase() === 'r') replay();
    else if (!e.repeat && e.key.toLowerCase() === 'f') $('full').click();
  });
  if (location.protocol === 'file:') welcome();
  else document.body.textContent = 'Open dit privébestand lokaal, zonder webserver.';
}

try {
  const target = await privateTarget(process.argv[2]);
  if (!target) {
    console.error('Gebruik node scripts/offline.mjs /absoluut/nieuw-doel buiten Git en projectmappen. Kies een bestaande bovenliggende map.');
    process.exitCode = 1;
  } else {
    await generate(target);
    console.log('Privépakket gereed met 50 vragen, 25 video’s en 15 foto’s. Open index.html lokaal. Deel alleen Antwoordblad.html.');
  }
} catch {
  console.error('Genereren mislukt. Controleer het lokale doelpad, de privébuild en alle lokale mediabestanden.');
  process.exitCode = 1;
}
