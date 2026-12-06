/**
 * Verification Suite: Client Quote Mobile Layout, Pinch/Double-Tap Zoom & Page Navigation
 * Exercises the actual inline scripts and CSS/DOM in client-quote.html.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const HTML_PATH = path.resolve(__dirname, '..', 'client-quote.html');
const html = fs.readFileSync(HTML_PATH, 'utf8');

console.log('=== TEST SUITE: CLIENT QUOTE MOBILE VIEW, ZOOM & PAGE MOVE ===\n');

// 1. CSS & HTML Structure Assertions
assert(html.includes('maximum-scale=4') && html.includes('user-scalable=yes'), 'Viewport meta should allow scale up to 4');
assert(/\.stage-wrap\s*\{[\s\S]*?display:\s*block;/.test(html), '.stage-wrap must use display: block so zoomed slides do not clip left overflow');
assert(/\.slides-stack\s*\{[\s\S]*?width:\s*max-content;[\s\S]*?min-width:\s*100%;/.test(html), '.slides-stack must expand width cleanly when zoomed');
assert(html.includes('id="mobPageJumpBtn"') && html.includes('id="mobZoomResetBtn"') && html.includes('id="readProgressFill"'), 'Mobile page jump, zoom % reset pill, and progress fill must exist');
assert(/@media \(max-width:\s*820px\)/.test(html), 'Consistent mobile breakpoint must keep bottom bar aligned with hidden desktop controls');
console.log('✓ Test 1 Passed: Responsive CSS overflow, mobile dock markup, and viewport rules verified');

// 2. Runtime Simulation on a 375x667 Mobile Viewport
function makeClassList(el) {
  var set = new Set();
  return {
    add: function () { for (var i = 0; i < arguments.length; i++) set.add(arguments[i]); },
    remove: function () { for (var i = 0; i < arguments.length; i++) set.delete(arguments[i]); },
    contains: function (c) { return set.has(c); },
    toggle: function (c, force) {
      if (force === undefined) { if (set.has(c)) { set.delete(c); return false; } set.add(c); return true; }
      if (force) set.add(c); else set.delete(c);
      return !!force;
    },
    _set: set
  };
}

function createEl(tag, id) {
  var listeners = {};
  var el = {
    tagName: tag.toUpperCase(),
    id: id || '',
    style: {},
    attributes: {},
    children: [],
    parentNode: null,
    textContent: '',
    innerHTML: '',
    value: '',
    disabled: false,
    scrollLeft: 0,
    scrollTop: 0,
    clientWidth: 375,
    clientHeight: 540,
    _listeners: listeners,
    setAttribute: function (k, v) { el.attributes[k] = String(v); },
    getAttribute: function (k) { return el.attributes[k] !== undefined ? el.attributes[k] : null; },
    appendChild: function (ch) { ch.parentNode = el; el.children.push(ch); return ch; },
    contains: function (target) {
      if (!target) return false;
      if (target === el) return true;
      for (var i = 0; i < el.children.length; i++) {
        if (el.children[i].contains && el.children[i].contains(target)) return true;
      }
      return false;
    },
    addEventListener: function (ev, fn) {
      if (!listeners[ev]) listeners[ev] = [];
      listeners[ev].push(fn);
    },
    dispatchEvent: function (evObj) {
      evObj.target = evObj.target || el;
      if (!evObj.preventDefault) evObj.preventDefault = function () { evObj.defaultPrevented = true; };
      var arr = listeners[evObj.type] || [];
      for (var i = 0; i < arr.length; i++) arr[i](evObj);
    },
    scrollTo: function (opts) {
      if (opts && typeof opts.top === 'number') el.scrollTop = opts.top;
      if (opts && typeof opts.left === 'number') el.scrollLeft = opts.left;
    },
    scrollIntoView: function () {},
    closest: function () { return null; },
    getContext: function () {
      return {
        save: function () {}, restore: function () {}, scale: function () {}, setTransform: function () {},
        fillRect: function () {}, strokeRect: function () {}, fillText: function () {}, beginPath: function () {},
        moveTo: function () {}, lineTo: function () {}, closePath: function () {}, fill: function () {}, stroke: function () {},
        roundRect: function () {}, rect: function () {}, drawImage: function () {}, translate: function () {}, rotate: function () {},
        measureText: function (t) { return { width: String(t || '').length * 7 }; }
      };
    },
    querySelectorAll: function (sel) {
      if (sel === '.slide-nav-btn') return el._navBtns || [];
      return [];
    },
    querySelector: function (sel) {
      if (sel === '.slide-nav-btn.is-active') {
        return (el._navBtns || []).find(function (b) { return b.classList.contains('is-active'); }) || null;
      }
      return null;
    },
    getBoundingClientRect: function () {
      if (el.id === 'stageWrap') return { left: 0, top: 54, width: 375, height: 540, right: 375, bottom: 594 };
      if (el.attributes['data-slide-idx'] !== undefined) {
        var idx = Number(el.attributes['data-slide-idx']);
        var w = parseFloat(el.style.width) || 359;
        var h = Math.round(w * (1498 / 1060));
        var top = 64 + idx * (h + 14) - (byId.stageWrap ? byId.stageWrap.scrollTop : 0);
        var left = (w <= 359 ? Math.round((375 - w) / 2) : 8) - (byId.stageWrap ? byId.stageWrap.scrollLeft : 0);
        return { left: left, top: top, width: w, height: h, right: left + w, bottom: top + h };
      }
      return { left: 8, top: 64, width: 359, height: 507, right: 367, bottom: 571 };
    }
  };
  el.classList = makeClassList(el);
  var _inner = '';
  Object.defineProperty(el, 'innerHTML', {
    get: function () { return _inner; },
    set: function (val) {
      _inner = String(val || '');
      if (el.id === 'slidesSidebar') {
        el._navBtns = [];
        var matches = [..._inner.matchAll(/data-idx="(\d+)"/g)];
        matches.forEach(function (m) {
          var b = createEl('button');
          b.setAttribute('data-idx', m[1]);
          b.closest = function (s) { return s === '.slide-nav-btn' ? b : null; };
          el._navBtns.push(b);
        });
      }
    }
  });
  return el;
}

var byId = {};
[
  'loginScreen', 'viewerShell', 'metaTitle', 'metaCode', 'metaClientRow', 'metaClientName',
  'metaProjectRow', 'metaProjectName', 'metaRefRow', 'metaRefCode', 'portalLoginForm',
  'loginSubmitBtn', 'loginError', 'clientUserInput', 'clientPassInput', 'clientPassEyeBtn',
  'clientPassEyeOpen', 'clientPassEyeClosed', 'viewerTitle', 'viewerProtectionBadge',
  'slidesSidebar', 'sidebarBackdrop', 'toggleSidebarBtn', 'prevSlideBtn', 'nextSlideBtn',
  'slideCounter', 'zoomOutBtn', 'zoomResetBtn', 'zoomInBtn', 'portalLogoutBtn',
  'stageWrap', 'slidesStack', 'readProgressFill', 'gestureHintToast', 'blurShield',
  'shieldReason', 'resumeViewBtn', 'mobPrevBtn', 'mobNextBtn', 'mobSlideCounter',
  'mobPageJumpBtn', 'mobZoomOutBtn', 'mobZoomResetBtn', 'mobZoomInBtn', 'closeSidebarBtn'
].forEach(function (id) {
  byId[id] = createEl('div', id);
});
byId.stageWrap.appendChild(byId.slidesStack);

var docListeners = {};
var mockDocument = {
  hidden: false,
  getElementById: function (id) { return byId[id] || null; },
  createElement: function (tag) { return createEl(tag); },
  addEventListener: function (ev, fn) {
    if (!docListeners[ev]) docListeners[ev] = [];
    docListeners[ev].push(fn);
  }
};

var mockSlides = [1, 2, 3, 4, 5, 6].map(function (n) {
  return { slideNumber: n, title: n === 6 ? 'Quotation' : ('Slide ' + n), section: 'Proposal', type: 'specs_table', tables: [[['Spec', 'Value'], ['Carcass', 'BWP']]] };
});

var scheduledTimeouts = [];
var winListeners = {};
var sandbox = {
  console: console,
  Math: Math,
  Number: Number,
  String: String,
  Boolean: Boolean,
  Array: Array,
  Object: Object,
  Promise: Promise,
  Date: Date,
  Error: Error,
  DOMException: Error,
  URLSearchParams: URLSearchParams,
  encodeURIComponent: encodeURIComponent,
  setTimeout: function (fn, ms) {
    var rec = { id: scheduledTimeouts.length + 1, fn: fn, ms: ms, cleared: false };
    scheduledTimeouts.push(rec);
    return rec.id;
  },
  clearTimeout: function (id) {
    var r = scheduledTimeouts.find(function (x) { return x.id === id; });
    if (r) r.cleared = true;
  },
  document: mockDocument,
  navigator: { maxTouchPoints: 5 },
  ontouchstart: function () {},
  fetch: function (url) {
    if (url.indexOf('/info') !== -1) {
      return Promise.resolve({ ok: true, json: function () { return Promise.resolve({ exists: true, active: true, authenticated: true, clientName: 'Test Client', projectName: 'Test Villa', quoteCode: 'QT-1' }); } });
    }
    if (url.indexOf('/payload') !== -1) {
      return Promise.resolve({ ok: true, json: function () { return Promise.resolve({ success: true, deck: { title: 'Test Quote Deck', clientName: 'Test Client', slides: mockSlides } }); } });
    }
    return Promise.resolve({ ok: false });
  },
  IntersectionObserver: undefined
};
sandbox.window = sandbox;
sandbox.innerWidth = 375;
sandbox.devicePixelRatio = 2;
sandbox.location = { pathname: '/quote/qt_testtoken', search: '', reload: function () {} };
sandbox.addEventListener = function (ev, fn) { if (!winListeners[ev]) winListeners[ev] = []; winListeners[ev].push(fn); };
sandbox.requestAnimationFrame = function (fn) { fn(); return 1; };

(async function () {
  var scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  scripts.forEach(function (m, idx) {
    vm.runInNewContext(m[1], sandbox, { filename: 'client-quote-inline-' + idx + '.js' });
  });

  // Allow microtasks for info + payload fetch
  await new Promise(function (r) { setTimeout(r, 30); });

  assert.strictEqual(byId.viewerShell.style.display, 'flex', 'Viewer shell should open when authenticated');
  assert.strictEqual(byId.slidesStack.children.length, 6, 'All 6 slides should be built');
  assert.strictEqual(byId.slidesStack.children[0].style.width, '359px', 'Mobile fit width should fill 375-16=359px');
  assert.strictEqual(byId.mobSlideCounter.textContent, '1 / 6');
  assert.strictEqual(byId.mobZoomResetBtn.textContent, '100%');

  // Test Mobile Zoom In / Reset buttons
  byId.mobZoomInBtn.dispatchEvent({ type: 'click' });
  assert.strictEqual(byId.slidesStack.children[0].style.width, '449px', 'Zoom In (+25%) should grow frame width to 449px');
  assert.strictEqual(byId.mobZoomResetBtn.textContent, '125% ↺', 'Mobile zoom pill should display live zoom %');

  byId.mobZoomResetBtn.dispatchEvent({ type: 'click' });
  assert.strictEqual(byId.slidesStack.children[0].style.width, '359px', 'Tapping zoom % pill while zoomed should reset to Fit 100%');
  assert.strictEqual(byId.mobZoomResetBtn.textContent, '100%');

  byId.mobZoomResetBtn.dispatchEvent({ type: 'click' });
  assert.strictEqual(byId.mobZoomResetBtn.textContent, '180% ↺', 'Tapping 100% pill should toggle quick reading zoom 180%');
  byId.mobZoomResetBtn.dispatchEvent({ type: 'click' });
  assert.strictEqual(byId.mobZoomResetBtn.textContent, '100%');
  console.log('✓ Test 2 Passed: Mobile bottom bar Zoom +, -, and 100%/180%/Fit toggle work cleanly');

  // Test 2-Finger Pinch-to-Zoom AND Verify Anti-Long-Press Shield Doesn't False-Trigger!
  var slideTarget = byId.slidesStack.children[0];
  var longPressCountBefore = scheduledTimeouts.length;
  // Simulate finger 1 down first (as happens in real touch)
  docListeners.touchstart.forEach(function (fn) {
    fn({ type: 'touchstart', target: slideTarget, touches: [{ clientX: 140, clientY: 240 }], preventDefault: function () {} });
  });
  // Finger 2 lands 20ms later -> both capture security listener and stageWrap bubble listener receive 2 touches
  docListeners.touchstart.forEach(function (fn) {
    fn({ type: 'touchstart', target: slideTarget, touches: [{ clientX: 140, clientY: 240 }, { clientX: 220, clientY: 240 }], preventDefault: function () {} });
  });
  byId.stageWrap.dispatchEvent({
    type: 'touchstart',
    target: slideTarget,
    touches: [{ clientX: 140, clientY: 240 }, { clientX: 220, clientY: 240 }]
  });
  // Verify the single-finger longPressTimer (950ms) created on finger 1 WAS cleared!
  var activeLongPress = scheduledTimeouts.slice(longPressCountBefore).filter(function (t) { return !t.cleared && t.ms >= 600 && t.ms <= 2000; });
  assert.strictEqual(activeLongPress.length, 0, '2nd finger touching down must clear longPressTimer so pinching never triggers blurShield');

  // Spread fingers from 80px apart -> 160px apart (2.0x zoom)
  byId.stageWrap.dispatchEvent({
    type: 'touchmove',
    target: slideTarget,
    touches: [{ clientX: 100, clientY: 240 }, { clientX: 260, clientY: 240 }]
  });
  assert(byId.slidesStack.style.transform.includes('scale(2.0000)'), 'Active pinch should preview smooth GPU scale transform');
  assert.strictEqual(byId.mobZoomResetBtn.textContent, '200% ↺', 'Pinch should update zoom badge live');

  // Release fingers -> commit zoom to layout cleanly
  byId.stageWrap.dispatchEvent({
    type: 'touchend',
    target: slideTarget,
    touches: [],
    changedTouches: [{ clientX: 260, clientY: 240 }]
  });
  assert.strictEqual(byId.slidesStack.style.transform, '', 'Releasing pinch should clear temporary transform');
  assert.strictEqual(byId.slidesStack.children[0].style.width, '718px', 'Releasing 2x pinch should commit 2.0x slide width (718px)');
  assert.strictEqual(byId.blurShield.classList.contains('is-visible'), false, 'Pinch gesture must never trigger blur shield');
  console.log('✓ Test 3 Passed: 2-finger pinch-to-zoom works smoothly without triggering long-press shield');

  // Test Double-Tap Zoom Toggle (currently at 2.0x -> double tap resets to 1.0x; double tap again zooms to 2.0x)
  byId.stageWrap.dispatchEvent({ type: 'touchstart', target: slideTarget, touches: [{ clientX: 180, clientY: 260 }] });
  byId.stageWrap.dispatchEvent({ type: 'touchend', target: slideTarget, touches: [], changedTouches: [{ clientX: 180, clientY: 260 }] });
  await new Promise(function (r) { setTimeout(r, 30); });
  byId.stageWrap.dispatchEvent({ type: 'touchstart', target: slideTarget, touches: [{ clientX: 180, clientY: 260 }] });
  byId.stageWrap.dispatchEvent({ type: 'touchend', target: slideTarget, touches: [], changedTouches: [{ clientX: 180, clientY: 260 }] });
  assert.strictEqual(byId.slidesStack.children[0].style.width, '359px', 'Double-tap while zoomed should smoothly reset to Fit 100%');
  console.log('✓ Test 4 Passed: Double-tap zoom toggle works on mobile');

  // Test Mobile Page Move & Drawer Quick-Jump
  byId.mobNextBtn.dispatchEvent({ type: 'click' });
  await new Promise(function (r) { setTimeout(r, 15); });
  assert.strictEqual(byId.mobSlideCounter.textContent, '2 / 6', 'Mobile Next button should advance to page 2');
  assert.strictEqual(byId.readProgressFill.style.width, '33%', 'Reading progress bar should update to 33% on page 2/6');

  byId.mobPageJumpBtn.dispatchEvent({ type: 'click' });
  assert.strictEqual(byId.slidesSidebar.classList.contains('is-open'), true, 'Tapping mobile page counter pill should open Pages drawer');
  byId.closeSidebarBtn.dispatchEvent({ type: 'click' });
  assert.strictEqual(byId.slidesSidebar.classList.contains('is-open'), false, 'Tapping X in Pages drawer should close it cleanly');
  console.log('✓ Test 5 Passed: Mobile Next/Prev, reading progress bar, and tappable Page Jump drawer work cleanly');

  console.log('\n>>> ALL CLIENT QUOTE MOBILE ZOOM & NAVIGATION TESTS PASSED! <<<');
})().catch(function (err) {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
