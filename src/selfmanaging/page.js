// The self-managing write-up's mock-up (<!-- mock:flow --> in content/projects/self-managing.md):
// one made-up problem told as a short story for non-technical readers. The app on one side,
// the AI in your own building on the other. An illustration of the concept, not a real run.
import './page.css';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// word: the big dotted headline. text: one plain sentence. app: what the phone shows.
// ai: what the AI is "thinking". gates: safety checks lit so far. wire: which way the signal travels.
const STEPS = [
  { word: 'All good', app: 'ok', ai: 'On standby. Nothing to do.', gates: 0,
    text: 'People are using the app as normal. The AI sits quietly on a computer in your own building.' },
  { word: 'Oops', app: 'fail', ai: 'On standby. Nothing to do.', gates: 0,
    text: 'A customer tries to pay and it fails. Normally they give up, and someone has to report it to a developer.' },
  { word: 'Noticed', app: 'fail', wire: 'in', ai: 'Someone couldn’t pay. Let me look.', gates: 0,
    text: 'The app tells the AI straight away, with everything it needs to understand what happened. Nobody has to report it.' },
  { word: 'Found it', app: 'fail', ai: 'Got it: an item that’s no longer sold breaks the total.', gates: 1,
    text: 'The AI makes the problem happen again on its own, so it knows exactly what went wrong.' },
  { word: 'Fixed', app: 'fail', ai: 'I’ve written a fix. The live app isn’t touched yet.', gates: 1,
    text: 'It writes a fix, but doesn’t touch the real app yet.' },
  { word: 'Tested', app: 'practice', ai: 'Trying it on a practice copy first…', gates: 3,
    text: 'It tries the fix on a practice copy of the app and runs every check the app already has. If anything fails, nothing changes.' },
  { word: 'Live', app: 'fixed', wire: 'out', ai: 'Works. Swapped in. Old version kept, just in case.', gates: 4,
    text: 'The fix goes live and customers can pay again, ideally before most of them ever noticed.' },
];
const UNDO = { word: 'Undone', app: 'undone', wire: 'out', ai: 'Things got worse, so I put the old version back.', gates: 4,
  text: 'And if a fix ever makes things worse? The AI puts the old version back by itself, and a person takes a look.' };
const GATES = ['Problem recreated', 'Practice copy', 'All checks pass', 'Undo ready'];

const PHONE = {
  ok: { tag: '', msg: '' },
  fail: { tag: '', msg: '<p class="sm-msg bad">Payment failed. Please try again.</p>' },
  practice: { tag: '<span class="sm-tag">Practice copy</span>', msg: '<p class="sm-msg good">Order placed ✓</p>' },
  fixed: { tag: '<span class="sm-tag good">Fixed</span>', msg: '<p class="sm-msg good">Order placed ✓</p>' },
  undone: { tag: '<span class="sm-tag">Old version</span>', msg: '' },
};

const arrow = '<svg class="arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function build(root) {
  root.innerHTML = `
  <div class="sm-head">
    <p class="kicker"><span class="dot-num">→</span> The idea, step by step</p>
    <p class="sm-note">A made-up example, to show the concept.</p>
  </div>
  <div class="sm-scene">
    <figure class="sm-side">
      <figcaption><b>Your app</b><span>Online, used as normal</span></figcaption>
      <div class="sm-phone">
        <div class="sm-phone-bar"><span class="sm-cam"></span></div>
        <div class="sm-phone-top"><b>Your basket</b><span class="sm-tags"></span></div>
        <ul class="sm-items">
          <li><i class="sm-thumb a"></i><span>Desk lamp</span><span>$34</span></li>
          <li><i class="sm-thumb b"></i><span>Notebooks</span><span>$12</span></li>
          <li class="sm-sold"><i class="sm-thumb c"></i><span>Mug<em>No longer sold</em></span><span>–</span></li>
        </ul>
        <div class="sm-pay">Pay $46</div>
        <div class="sm-msgs"></div>
      </div>
    </figure>
    <div class="sm-link" aria-hidden="true"><span class="sm-line"></span><span class="sm-dots"><i></i><i></i><i></i></span></div>
    <figure class="sm-side">
      <figcaption><b>Your own AI</b><span>In your building, not the cloud</span></figcaption>
      <div class="sm-building">
        <div class="sm-ai">
          <div class="sm-ai-top"><span class="sm-ai-mark">AI</span><span class="sm-ai-state"><i></i><span></span></span></div>
          <p class="sm-think" aria-live="polite"></p>
        </div>
        <ul class="sm-gates">${GATES.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>
        <p class="sm-private">Your code and data never leave the building.</p>
      </div>
    </figure>
  </div>
  <div class="sm-story" aria-live="polite">
    <p class="sm-word"></p>
    <p class="sm-text"></p>
  </div>
  <div class="sm-controls">
    <ol class="sm-rail">${STEPS.map((s, i) => `<li><button type="button" data-step="${i}" aria-label="${esc(s.word)}"><span>${esc(s.word)}</span></button></li>`).join('')}</ol>
    <div class="sm-actions">
      <button type="button" class="btn" data-act="play"><span class="btn-icon">${arrow}</span><span class="sm-play-label">Play</span></button>
      <button type="button" class="btn light" data-act="undo"><span class="btn-icon">↺</span>What if it gets it wrong?</button>
    </div>
  </div>`;
}

function init(root) {
  build(root);
  const $ = (s) => root.querySelector(s);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let timer = 0, at = 0;

  const show = (s, i) => {
    root.dataset.app = s.app;
    root.dataset.wire = s.wire || '';
    root.dataset.busy = String(s.word !== 'All good' && s.word !== 'Oops');
    $('.sm-tags').innerHTML = PHONE[s.app].tag;
    $('.sm-msgs').innerHTML = PHONE[s.app].msg;
    $('.sm-ai-state span').textContent = root.dataset.busy === 'true' ? 'Working' : 'Standby';
    $('.sm-think').textContent = s.ai;
    $('.sm-word').textContent = s.word;
    $('.sm-text').textContent = s.text;
    root.querySelectorAll('.sm-gates li').forEach((g, k) => g.classList.toggle('on', k < s.gates));
    const story = $('.sm-story'); story.classList.remove('in'); void story.offsetWidth; story.classList.add('in');
    root.querySelectorAll('[data-step]').forEach((b) => { const k = +b.dataset.step; b.setAttribute('aria-current', String(k === i)); b.classList.toggle('done', i < 0 || k < i); });
    $('[data-act="undo"]').classList.toggle('on', s === UNDO);
  };
  const go = (i) => { at = i; show(STEPS[i], i); };
  const label = (t) => { $('.sm-play-label').textContent = t; };
  const stop = () => { clearInterval(timer); timer = 0; label(at >= STEPS.length - 1 ? 'Replay' : 'Play'); };
  const play = () => {
    clearInterval(timer);
    if (at >= STEPS.length - 1) go(0);
    label('Pause');
    timer = setInterval(() => { go(at + 1); if (at >= STEPS.length - 1) stop(); }, 3400);
  };

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.step) { clearInterval(timer); timer = 0; go(+b.dataset.step); stop(); }
    else if (b.dataset.act === 'play') timer ? stop() : play();
    else if (b.dataset.act === 'undo') { clearInterval(timer); timer = 0; at = STEPS.length - 1; show(UNDO, -1); label('Replay'); }
  });
  go(0); stop();
  // Start once it's on screen, unless the reader prefers no motion.
  if (!still && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); if (at === 0) play(); } }, { threshold: 0.35 });
    io.observe(root);
  }
}

document.querySelectorAll('.sm-mock').forEach(init);
