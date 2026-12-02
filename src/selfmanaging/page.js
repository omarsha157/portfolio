// The self-managing write-up's mock-up (<!-- mock:flow --> in content/projects/self-managing.md):
// one made-up problem told as a short story for non-technical readers. The app on one side,
// the AI in your own building on the other. An illustration of the concept, not a real run.
import './page.css';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// word: the big dotted headline. text: one plain sentence. app: what the phone shows.
// ai: what the AI is "thinking". gates: safety checks lit so far. wire: which way the signal travels.
const STEPS = [
  { word: 'Running', app: 'ok', ai: 'Monitoring the app.', gates: 0,
    text: 'Customers use the app as normal. The AI runs on a computer in your own building, monitoring it.' },
  { word: 'Failure', app: 'fail', ai: 'Monitoring the app.', gates: 0,
    text: 'A customer’s payment fails. Normally they would leave, and the problem would wait until someone reported it to a developer.' },
  { word: 'Detected', app: 'fail', wire: 'in', ai: 'Payment failure received, with full details.', gates: 0,
    text: 'The app reports the failure to the AI immediately, with everything needed to understand it. No one has to report it.' },
  { word: 'Diagnosed', app: 'fail', ai: 'Cause found: a discontinued item breaks the basket total.', gates: 1,
    text: 'The AI reproduces the failure on its own, so the cause is confirmed rather than guessed.' },
  { word: 'Fix written', app: 'fail', ai: 'Fix prepared. The live app is unchanged.', gates: 1,
    text: 'It writes a fix, without touching the live app.' },
  { word: 'Verified', app: 'practice', ai: 'Testing the fix on a separate copy of the app.', gates: 3,
    text: 'The fix is tested on a separate copy of the app and must pass every existing check. If anything fails, nothing is released.' },
  { word: 'Deployed', app: 'fixed', wire: 'out', ai: 'Fix released. Previous version kept.', gates: 4,
    text: 'The fix goes live and payments work again, ideally before most customers notice anything.' },
];
const UNDO = { word: 'Rolled back', app: 'undone', wire: 'out', ai: 'Errors increased after release. Previous version restored.', gates: 4,
  text: 'If a fix ever makes things worse, the AI restores the previous version automatically and flags it for a person to review.' };
const GATES = ['Reproduced', 'Tested on a copy', 'All checks passed', 'Rollback ready'];

const PHONE = {
  ok: { tag: '', msg: '' },
  fail: { tag: '', msg: '<p class="sm-msg bad">Payment failed</p>' },
  practice: { tag: '<span class="sm-tag">Test copy</span>', msg: '<p class="sm-msg good">Payment successful</p>' },
  fixed: { tag: '<span class="sm-tag good">Fixed</span>', msg: '<p class="sm-msg good">Payment successful</p>' },
  undone: { tag: '<span class="sm-tag">Previous version</span>', msg: '' },
};

const ICON = {
  Play: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>',
  Pause: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/></svg>',
};

function build(root) {
  root.innerHTML = `
  <div class="sm-head">
    <p class="kicker"><span class="dot-num">→</span> Walkthrough</p>
    <p class="sm-note">Illustrative example</p>
  </div>
  <div class="sm-scene">
    <figure class="sm-side">
      <figcaption><b>Your app</b><span>Hosted online as usual</span></figcaption>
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
      <figcaption><b>Your AI</b><span>On your own hardware, not the cloud</span></figcaption>
      <div class="sm-building">
        <div class="sm-ai">
          <div class="sm-ai-top"><span class="sm-ai-mark">AI</span><span class="sm-ai-state"><i></i><span></span></span></div>
          <p class="sm-think" aria-live="polite"></p>
        </div>
        <ul class="sm-gates">${GATES.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>
        <p class="sm-private">Code and data stay on your premises.</p>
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
      <button type="button" class="btn" data-act="play"><span class="btn-icon sm-play-icon">${ICON.Play}</span><span class="sm-play-label">Play</span></button>
      <button type="button" class="btn light" data-act="undo"><span class="btn-icon">↺</span>If a fix fails</button>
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
    root.dataset.busy = String(s.word !== 'Running' && s.word !== 'Failure');
    $('.sm-tags').innerHTML = PHONE[s.app].tag;
    $('.sm-msgs').innerHTML = PHONE[s.app].msg;
    $('.sm-ai-state span').textContent = root.dataset.busy === 'true' ? 'Working' : 'Monitoring';
    $('.sm-think').textContent = s.ai;
    $('.sm-word').textContent = s.word;
    $('.sm-text').textContent = s.text;
    root.querySelectorAll('.sm-gates li').forEach((g, k) => g.classList.toggle('on', k < s.gates));
    const story = $('.sm-story'); story.classList.remove('in'); void story.offsetWidth; story.classList.add('in');
    root.querySelectorAll('[data-step]').forEach((b) => { const k = +b.dataset.step; b.setAttribute('aria-current', String(k === i)); b.classList.toggle('done', i < 0 || k < i); });
    $('[data-act="undo"]').classList.toggle('on', s === UNDO);
  };
  const go = (i) => { at = i; show(STEPS[i], i); };
  const label = (t) => { $('.sm-play-label').textContent = t; $('.sm-play-icon').innerHTML = ICON[t]; };
  const stop = () => { clearInterval(timer); timer = 0; label('Play'); };
  const play = () => { clearInterval(timer); label('Pause'); timer = setInterval(() => go((at + 1) % STEPS.length), 3400); };

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.step) { go(+b.dataset.step); if (timer) play(); }
    else if (b.dataset.act === 'play') timer ? stop() : play();
    else if (b.dataset.act === 'undo') { stop(); at = STEPS.length - 1; show(UNDO, -1); }
  });
  go(0); stop();
  // Start once it's on screen, unless the reader prefers no motion.
  if (!still && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); play(); } }, { threshold: 0.35 });
    io.observe(root);
  }
}

document.querySelectorAll('.sm-mock').forEach(init);
