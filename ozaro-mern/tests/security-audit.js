import http from 'http';

const BASE = 'http://localhost:8000';

function req(path, opts = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE);
    const options = {
      method: opts.method || 'GET',
      headers: opts.headers || {},
    };
    const r = http.request(url, options, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch {}
        resolve({ status: res.statusCode, headers: res.headers, body: json || data });
      });
    });
    r.on('error', reject);
    if (opts.body) {
      if (typeof opts.body === 'object') {
        r.setHeader('Content-Type', 'application/json');
        r.write(JSON.stringify(opts.body));
      } else {
        r.write(opts.body);
      }
    }
    r.end();
  });
}

async function runSecurityAudit() {
  const results = [];
  console.log('--- Starting API & Security Audit ---');

  // Test 1: Healthcheck
  try {
    const res = await req('/api/health');
    results.push({ name: 'API Healthcheck', pass: res.status === 200 && res.body.ok === true, detail: `Status ${res.status}` });
  } catch (e) {
    results.push({ name: 'API Healthcheck', pass: false, detail: e.message });
  }

  // Test 2: Security Headers check
  try {
    const res = await req('/api/meta');
    const h = res.headers;
    const hasNosniff = h['x-content-type-options'] === 'nosniff';
    const hasFrame = h['x-frame-options'] === 'SAMEORIGIN';
    const hasXss = h['x-xss-protection']?.includes('1');
    const pass = hasNosniff && hasFrame && hasXss;
    results.push({ name: 'HTTP Security Headers (nosniff, frame-options, xss)', pass, detail: JSON.stringify({ nosniff: hasNosniff, frame: hasFrame, xss: hasXss }) });
  } catch (e) {
    results.push({ name: 'HTTP Security Headers', pass: false, detail: e.message });
  }

  // Test 3: Unauthorized Admin access rejection (IDOR / Auth Bypass prevention)
  try {
    const res = await req('/api/enquiries');
    results.push({ name: 'Admin Route Auth Guard (/api/enquiries)', pass: res.status === 401, detail: `Status ${res.status} (Expected 401)` });
  } catch (e) {
    results.push({ name: 'Admin Route Auth Guard', pass: false, detail: e.message });
  }

  // Test 4: Rate Limiting & Brute Force Protection on Login
  try {
    const attempts = [];
    for (let i = 0; i < 6; i++) {
      attempts.push(await req('/api/auth/login', {
        method: 'POST',
        body: { email: 'fake_attack@test.com', password: 'wrongpassword' }
      }));
    }
    const last = attempts[attempts.length - 1];
    const rateLimited = last.status === 429;
    results.push({ name: 'Login Brute Force Protection (Rate Limit 429)', pass: rateLimited, detail: `Attempt 6 status: ${last.status} (Expected 429)` });
  } catch (e) {
    results.push({ name: 'Login Brute Force Protection', pass: false, detail: e.message });
  }

  // Test 5: NoSQL Injection Resistance
  try {
    const res = await req('/api/products?q=' + encodeURIComponent('{"$gt": ""}'));
    results.push({ name: 'NoSQL Injection Prevention on Product Search', pass: res.status === 200 && Array.isArray(res.body), detail: `Handled safely as literal query string (Items: ${res.body?.length})` });
  } catch (e) {
    results.push({ name: 'NoSQL Injection Prevention', pass: false, detail: e.message });
  }

  // Test 6: Strict Input Validation in Pharmacy Enquiries (Letters only & Numbers only)
  try {
    const badReq = await req('/api/pharmacy-enquiries', {
      method: 'POST',
      headers: { 'idempotency-key': '01234567890123456789' },
      body: {
        pharmacyName: '12345InvalidName',
        contactPerson: '9876BadPerson',
        phone: '1234567890',
        items: [{ productId: 'fake', quantity: 1 }],
      }
    });
    const pass = badReq.status === 400 && String(badReq.body.error).includes('letters only');
    results.push({ name: 'Pharmacy Input Validation (Letters Only Strictness)', pass, detail: `Status ${badReq.status}, Error: "${badReq.body?.error}"` });
  } catch (e) {
    results.push({ name: 'Pharmacy Input Validation', pass: false, detail: e.message });
  }

  // Test 7: Public Content API Integrity & Cache-Control
  try {
    const res = await req('/api/content');
    const hasCache = !!res.headers['cache-control'];
    const hasKeys = !!res.body?.home && !!res.body?.settings;
    results.push({ name: 'Public Content API (/api/content) & Caching', pass: res.status === 200 && hasKeys && hasCache, detail: `Cache-Control: ${res.headers['cache-control']}` });
  } catch (e) {
    results.push({ name: 'Public Content API', pass: false, detail: e.message });
  }

  console.log('\n=== AUDIT RESULTS SUMMARY ===');
  console.table(results);
}

runSecurityAudit();
