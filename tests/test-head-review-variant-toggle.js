/**
 * Automated Test Suite:
 * Business Head Review — Add & Remove Variants inside Quote Review Flow
 */
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function request(port, method, reqPath, body, extraHeaders) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const headers = Object.assign({ Connection: 'close' }, extraHeaders || {});
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = http.request({ host: '127.0.0.1', port, path: reqPath, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        const raw = buf.toString('utf8');
        let json = null;
        try { json = JSON.parse(raw); } catch (_) {}
        resolve({ status: res.statusCode, headers: res.headers, buf, raw, json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function extractCookie(setCookieHdr) {
  if (!setCookieHdr) return '';
  const arr = Array.isArray(setCookieHdr) ? setCookieHdr : [setCookieHdr];
  return arr.map((c) => c.split(';')[0]).filter(Boolean).join('; ');
}

function makeVariantPayload(tierKey, tierTitle, woodwork, itemRate) {
  return {
    tierKey,
    tierTitle,
    roomScopeLabel: 'All Rooms (Entire Home)',
    currencySymbol: '₹',
    grandTotal: woodwork,
    roomsSummary: [
      { id: 'r_kitchen', name: 'Kitchen', variant: tierKey, variantLabel: tierTitle, itemCount: 1, roomSubtotal: woodwork, percentShare: 100 }
    ],
    commercial: {
      woodworkSubtotal: woodwork,
      surabhiWoodworkSubtotal: 420000,
      freightEnabled: true,
      freightPercent: 2.5,
      discountPercent: 0,
      gstEnabled: true,
      gstPercent: 18,
      accessoriesEnabled: false,
      additionalAccessories: 0,
      appliancesEnabled: false,
      appliances: 0
    },
    items: [
      {
        refCode: 'C13',
        room: 'Kitchen',
        name: 'Base Unit 600',
        dimensions: '600 x 550 x 720',
        finish: tierTitle,
        qtyText: '12.0 sft',
        rate: itemRate,
        amount: woodwork,
        iconKey: ''
      }
    ],
    notes: 'Test remarks'
  };
}

async function runTests() {
  console.log('=== TEST SUITE: HEAD REVIEW ADD/REMOVE VARIANTS ===\n');

  // 1. Static & Syntax Verification of quote-review.html inline script and orbix-client-quote.js
  const reviewHtml = fs.readFileSync(path.join(ROOT, 'quote-review.html'), 'utf8');
  const scriptMatches = reviewHtml.match(/<script>([\s\S]*?)<\/script>/g) || [];
  assert(scriptMatches.length >= 1, 'quote-review.html must contain main script');
  scriptMatches.forEach((tag, i) => {
    const code = tag.replace(/^<script>|<\/script>$/g, '');
    new vm.Script(code, { filename: `quote-review-inline-${i}.js` });
  });
  assert(reviewHtml.includes('addVariantByKey'), 'quote-review.html must define addVariantByKey');
  assert(reviewHtml.includes('removeVariantByKey'), 'quote-review.html must define removeVariantByKey');
  assert(reviewHtml.includes('data-add-var'), 'quote-review.html must render + Add buttons');
  assert(reviewHtml.includes('data-remove-var'), 'quote-review.html must render Remove buttons');
  assert(reviewHtml.includes('replaceVariants: true'), 'quote-review.html must send replaceVariants: true on approve');

  const clientQuoteJs = fs.readFileSync(path.join(ROOT, 'orbix-client-quote.js'), 'utf8');
  new vm.Script(clientQuoteJs, { filename: 'orbix-client-quote.js' });
  assert(clientQuoteJs.includes('availableVariantQuotes: availableVariantQuotes'), 'orbix-client-quote.js must include availableVariantQuotes in snapshot');
  console.log('✓ [1] quote-review.html & orbix-client-quote.js syntax and variant toggle hooks verified');

  process.env.USE_JSON_STORE = 'true';
  process.env.PORT = '0';

  const srvMod = require(path.join(ROOT, 'server', 'server.js'));
  const srv = srvMod.server;
  await new Promise((r) => (srv.listening ? r() : srv.once('listening', r)));
  const port = srv.address().port;

  let cookie = '';
  let createdProjectId = null;
  let createdQuoteId = null;

  try {
    let login = await request(port, 'POST', '/api/login', { identifier: 'admin', password: 'studio@2026' });
    if (login.status !== 200) {
      login = await request(port, 'POST', '/api/login', { identifier: 'elakkiya', password: 'password123' });
    }
    assert.strictEqual(login.status, 200, 'Login should succeed');
    cookie = extractCookie(login.headers['set-cookie']);

    const projCreate = await request(port, 'POST', '/api/projects', {
      title: 'BH Variant Toggle Villa',
      client: 'Mr. Aravind Toggle',
      type: 'Kitchen',
      data: { plan: { walls: [], rooms: [], furniture: [] } }
    }, { Cookie: cookie });
    assert.strictEqual(projCreate.status, 201);
    createdProjectId = projCreate.json.project.id;

    // 2. Create Stage 1 Review Quote with 1 selected variant (CC MATTE) + 3 candidate variants in availableVariantQuotes
    const vCcMatte = makeVariantPayload('CC MATTE', 'CAPRICOAST MATTE', 300000, 1800);
    const vSurabhi = makeVariantPayload('SURABHI', 'ELEGANT SURABHI', 420000, 2300);
    const vMrPlus = makeVariantPayload('MR+', '4X TUFF GLOSS', 480000, 2600);

    const revRes = await request(port, 'POST', '/api/client-quotes/review', {
      projectId: createdProjectId,
      clientName: 'Mr. Aravind Toggle',
      quoteCode: 'ORB-TEST-VT',
      quoteSnapshot: {
        meta: { title: 'BH Variant Toggle Villa', clientName: 'Mr. Aravind Toggle' },
        variantQuotes: [vCcMatte],
        availableVariantQuotes: [vCcMatte, vSurabhi, vMrPlus],
        allVariantsPricing: [
          { tierKey: 'CC MATTE', tierTitle: 'CAPRICOAST MATTE', unitCount: 1, grandTotal: 300000, selected: true },
          { tierKey: 'SURABHI', tierTitle: 'ELEGANT SURABHI', unitCount: 1, grandTotal: 420000, selected: false },
          { tierKey: 'MR+', tierTitle: '4X TUFF GLOSS', unitCount: 1, grandTotal: 480000, selected: false }
        ]
      }
    }, { Cookie: cookie });

    assert.strictEqual(revRes.status, 201);
    createdQuoteId = revRes.json.quote.id;
    const reviewToken = revRes.json.quote.reviewToken;
    assert(reviewToken, 'Review token should be generated');

    // 3. GET /api/quote-review/:reviewToken must return active variants (1) AND all availableVariants (3)
    const getRev = await request(port, 'GET', `/api/quote-review/${reviewToken}`);
    assert.strictEqual(getRev.status, 200);
    assert.strictEqual(getRev.json.review.variants.length, 1);
    assert.strictEqual(getRev.json.review.variants[0].tierKey, 'CC MATTE');
    assert.strictEqual(getRev.json.review.availableVariants.length, 3);
    assert(getRev.json.review.allVariantsPricing.every((v) => v.canToggle === true));
    console.log('✓ [2] Stage 1 bundles active variants + full availableVariants pool for Business Head');

    // 4. Reject approval with 0 variants selected
    const emptyApprove = await request(port, 'POST', `/api/quote-review/${reviewToken}/approve`, {
      approvedBy: 'Sangathamizh BH',
      replaceVariants: true,
      selectedVariantKeys: [],
      variantDiscounts: []
    });
    assert.strictEqual(emptyApprove.status, 400);
    console.log('✓ [3] Rejecting 0 selected variants returns HTTP 400');

    // 5. BH removes CC MATTE and adds ELEGANT SURABHI + 4X TUFF GLOSS (with 5% & 10% discounts) -> Approve
    const appRes = await request(port, 'POST', `/api/quote-review/${reviewToken}/approve`, {
      approvedBy: 'Sangathamizh BH',
      approvalRemarks: 'Switched to Surabhi & 4X Tuff Gloss',
      replaceVariants: true,
      selectedVariantKeys: ['MR+', 'SURABHI'], // intentionally reverse order to verify canonical ordering
      variantDiscounts: [
        { tierKey: 'MR+', discountPercent: 10, freightEnabled: true, gstEnabled: true },
        { tierKey: 'SURABHI', discountPercent: 5, freightEnabled: true, gstEnabled: true }
      ]
    });
    assert.strictEqual(appRes.status, 200);
    const approvedRev = appRes.json.review;
    assert.strictEqual(approvedRev.approvalStatus, 'approved');
    assert.strictEqual(approvedRev.variants.length, 2);
    assert.strictEqual(approvedRev.variants[0].tierKey, 'SURABHI', 'Master canonical order places SURABHI before MR+');
    assert.strictEqual(approvedRev.variants[1].tierKey, 'MR+');
    assert.strictEqual(approvedRev.variants[0].commercial.discountPercent, 5);
    assert.strictEqual(approvedRev.variants[1].commercial.discountPercent, 10);
    assert.strictEqual(approvedRev.availableVariants.length, 3, 'Removed variant remains in available pool for future re-approval');

    const refCc = approvedRev.allVariantsPricing.find((x) => x.tierKey === 'CC MATTE');
    const refSur = approvedRev.allVariantsPricing.find((x) => x.tierKey === 'SURABHI');
    const refMr = approvedRev.allVariantsPricing.find((x) => x.tierKey === 'MR+');
    assert.strictEqual(refCc.selected, false);
    assert.strictEqual(refSur.selected, true);
    assert.strictEqual(refMr.selected, true);
    assert.strictEqual(refMr.grandTotal, approvedRev.variants[1].grandTotal);
    console.log('✓ [4] BH added SURABHI + MR+, removed CC MATTE, applied discounts & canonical order persisted');

    // 6. Verify Designer Quote list & Export payload & Client Portal Deck reflect ONLY the BH-approved variants
    const listRes = await request(port, 'GET', `/api/client-quotes/project/${createdProjectId}`, null, { Cookie: cookie });
    assert.strictEqual(listRes.status, 200);
    const mgrQuote = listRes.json.quotes.find((q) => q.id === createdQuoteId);
    assert.deepStrictEqual(mgrQuote.selectedTiers, ['ELEGANT SURABHI', '4X TUFF GLOSS']);
    assert.strictEqual(mgrQuote.variantSummaries.length, 2);
    assert.strictEqual(mgrQuote.variantSummaries[1].discountPercent, 10);

    // Activate client link & inspect Portal Deck payload
    const actRes = await request(port, 'POST', `/api/client-quotes/${createdQuoteId}/activate-client-link`, {
      clientUsername: 'aravind.toggle',
      clientPassword: 'Pass@2026',
      expiryDays: 15
    }, { Cookie: cookie });
    assert.strictEqual(actRes.status, 200);
    const shareToken = actRes.json.quote.shareToken;

    const clientLogin = await request(port, 'POST', `/api/client-portal/${shareToken}/login`, {
      username: 'aravind.toggle',
      password: 'Pass@2026'
    });
    assert.strictEqual(clientLogin.status, 200);
    const clientCookie = extractCookie(clientLogin.headers['set-cookie']);

    const deckRes = await request(port, 'GET', `/api/client-portal/${shareToken}/payload`, null, { Cookie: clientCookie });
    assert.strictEqual(deckRes.status, 200);
    const slides = deckRes.json.deck.slides;
    const varSections = Array.from(new Set(
      slides.filter((s) => s.section && s.section.startsWith('Option ')).map((s) => s.section)
    ));
    assert.deepStrictEqual(varSections, ['Option 1: ELEGANT SURABHI', 'Option 2: 4X TUFF GLOSS']);
    console.log('✓ [5] Stage 3 Client Portal deck builds strictly the BH-updated variants (Surabhi + 4X Tuff Gloss)');

    // 7. Also verify BH can re-add previously removed CC MATTE on re-approval without losing it
    const reApprove = await request(port, 'POST', `/api/quote-review/${reviewToken}/approve`, {
      approvedBy: 'Sangathamizh BH',
      replaceVariants: true,
      selectedVariantKeys: ['CC MATTE', 'MR+'],
      variantDiscounts: [
        { tierKey: 'CC MATTE', discountPercent: 8 },
        { tierKey: 'MR+', discountPercent: 10 }
      ]
    });
    assert.strictEqual(reApprove.status, 200);
    assert.strictEqual(reApprove.json.review.variants.length, 2);
    assert.strictEqual(reApprove.json.review.variants[0].tierKey, 'CC MATTE');
    assert.strictEqual(reApprove.json.review.variants[0].commercial.discountPercent, 8);
    assert.strictEqual(reApprove.json.review.variants[1].tierKey, 'MR+');
    console.log('✓ [6] Re-adding removed variant on re-approval works with saved full details');

    console.log('\n🎉 ALL HEAD REVIEW ADD/REMOVE VARIANT TESTS PASSED!');
  } finally {
    if (createdQuoteId && cookie) {
      await request(port, 'DELETE', `/api/client-quotes/${createdQuoteId}`, null, { Cookie: cookie }).catch(() => {});
    }
    if (createdProjectId && cookie) {
      await request(port, 'DELETE', `/api/projects/${createdProjectId}`, null, { Cookie: cookie }).catch(() => {});
    }
    srv.close();
  }
  process.exit(0);
}

runTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
