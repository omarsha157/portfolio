// The self-managing write-up's mock-up (<!-- mock:flow --> in content/projects/self-managing.md):
// one made-up bug walked through the pipeline, the app on one side and the local AI server on the other.
// An illustration of the idea, not a real run.
import './page.css';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// app: what the app frame shows. log: lines the server adds. wire: a message on the line between them.
const STEPS = [
  { name: 'Waiting', app: 'ok', log: [['dim', 'Watching the app for errors…']] },
  { name: 'Error in', app: 'error', wire: 'error + context →',
    log: [['in', '← Error from the app'], ['err', "TypeError: Cannot read properties of undefined (reading 'price')"], ['dim', 'at cartTotal (cart.js:42) · checkout page · 3 users hit it'], ['dim', 'Saved: stack trace, request, cart contents']] },
  { name: 'Reproduce', app: 'error',
    log: [['', 'Writing a test that should fail…'], ['code', "test('checkout total skips a product that was removed')"], ['err', '✗ Fails: the bug is reproduced']] },
  { name: 'Fix on a branch', app: 'error',
    log: [['', 'Proposing a fix on branch fix/cart-removed-product'], ['del', '- return items.reduce((sum, i) => sum + i.product.price, 0);'], ['add', '+ return items.filter((i) => i.product)'], ['add', '+   .reduce((sum, i) => sum + i.product.price, 0);']] },
  { name: 'Tests', app: 'error',
    log: [['ok', '✓ New test passes'], ['ok', '✓ Existing tests pass (214 of 214)']] },
  { name: 'Trial run', app: 'trial', wire: '← trial copy',
    log: [['', 'Starting a separate copy of the app with the fix…'], ['', 'Replaying the request that failed'], ['ok', '✓ Checkout works, no new errors']] },
  { name: 'Live', app: 'live', wire: '← fix released',
    log: [['ok', '✓ Fix is live'], ['dim', 'Previous version kept, ready to roll back'], ['dim', 'Watching the error rate after the release…']] },
];
const ROLLBACK = { name: 'Rollback', app: 'rollback', wire: '← previous version',
  log: [['err', '! Errors went up after the release'], ['', 'Rolling back to the previous version…'], ['ok', '✓ Previous version is live again'], ['dim', 'Fix marked as wrong. A developer takes it from here.']] };

const APP = {
  ok: { badge: '', note: '' },
  error: { badge: '<span class="sm-badge bad">Error</span>', note: '<p class="sm-toast">Something went wrong. Please try again.</p>' },
  trial: { badge: '<span class="sm-badge">Trial copy</span>', note: '<p class="sm-toast good">Order placed</p>' },
  live: { badge: '<span class="sm-badge good">Live · fixed</span>', note: '<p class="sm-toast good">Order placed</p>' },
  rollback: { badge: '<span class="sm-badge">Live · rolled back</span>', note: '' },
};

function build(root) {
  root.innerHTML = `
  <p class="sm-label">Mock-up: one made-up bug, start to finish. An illustration of the idea, not a real run.</p>
  <div class="sm-stage">
    <section class="sm-pane" aria-label="The app">
      <p class="sm-pane-h">The app <span>hosted as normal</span></p>
      <div class="sm-phone">
        <div class="sm-phone-top"><span>Checkout</span><span class="sm-badges"></span></div>
        <ul class="sm-cart">
          <li><span>Desk lamp</span><span>$34.00</span></li>
          <li><span>Notebook ×2</span><span>$12.00</span></li>
          <li class="sm-gone"><span>Mug <em>no longer sold</em></span><span>—</span></li>
        </ul>
        <div class="sm-total"><span>Total</span><span class="sm-sum">$46.00</span></div>
        <button class="sm-pay" type="button" tabindex="-1" aria-hidden="true">Pay</button>
        <div class="sm-note"></div>
      </div>
    </section>
    <div class="sm-wire" aria-hidden="true"><span class="sm-packet"></span></div>
    <section class="sm-pane" aria-label="The local AI server">
      <p class="sm-pane-h">Local AI server <span>DeepSeek on my own GPUs</span></p>
      <div class="sm-server">
        <div class="sm-server-top"><span class="sm-led"></span><span>fixer · local</span></div>
        <ol class="sm-log" aria-live="polite"></ol>
      </div>
    </section>
  </div>
  <div class="sm-controls">
    <ol class="sm-steps">${STEPS.map((s, i) => `<li><button type="button" data-step="${i}">${i ? `<b>${i}</b> ` : ''}${esc(s.name)}</button></li>`).join('')}</ol>
    <div class="sm-actions">
      <button type="button" class="sm-btn" data-act="play">Play</button>
      <button type="button" class="sm-btn ghost" data-act="rollback">What if the fix is wrong?</button>
    </div>
  </div>`;
}

function init(root) {
  build(root);
  const $ = (s) => root.querySelector(s);
  const log = $('.sm-log'), packet = $('.sm-packet'), wire = $('.sm-wire');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let timer = 0, at = 0;

  const show = (step, i) => {
    const a = APP[step.app];
    root.dataset.app = step.app;
    $('.sm-badges').innerHTML = a.badge;
    $('.sm-note').innerHTML = a.note;
    $('.sm-sum').textContent = step.app === 'error' ? 'NaN' : '$46.00';
    log.innerHTML = step.log.map(([k, t]) => `<li class="${k}">${esc(t)}</li>`).join('');
    wire.dataset.label = step.wire || '';
    wire.classList.toggle('back', !!step.wire && step.wire.startsWith('←'));
    packet.classList.remove('go'); void packet.offsetWidth;
    if (step.wire && !still) packet.classList.add('go');
    root.querySelectorAll('[data-step]').forEach((b) => b.setAttribute('aria-current', String(+b.dataset.step === i)));
    $('[data-act="rollback"]').classList.toggle('on', step === ROLLBACK);
  };
  const go = (i) => { at = i; show(STEPS[i], i); };
  const stop = () => { clearInterval(timer); timer = 0; $('[data-act="play"]').textContent = 'Play'; };
  const play = () => {
    stop();
    if (at >= STEPS.length - 1) go(0);
    $('[data-act="play"]').textContent = 'Pause';
    timer = setInterval(() => { if (at >= STEPS.length - 1) return stop(); go(at + 1); }, 2600);
  };

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.step) { stop(); go(+b.dataset.step); }
    else if (b.dataset.act === 'play') timer ? stop() : play();
    else if (b.dataset.act === 'rollback') { stop(); at = STEPS.length - 1; show(ROLLBACK, -1); }
  });
  go(0);
  // Start once it's on screen, unless the reader prefers no motion.
  if (!still && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); play(); } }, { threshold: 0.4 });
    io.observe(root);
  }
}

document.querySelectorAll('.sm-mock').forEach(init);
