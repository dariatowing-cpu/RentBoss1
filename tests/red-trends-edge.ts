// deno test --allow-env tests/red-trends-edge.ts (no network permission)
import assert from 'node:assert/strict';
const id = '00000000-0000-4000-8000-000000000001';
const app = { id, tenant_id: 'tenant', landlord_id: 'landlord', property_id: 'unit', status: 'pending' };
const conf = {
  SUPABASE_URL: 'https://mock.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'mock',
  SUPABASE_ANON_KEY: 'anonymous',
  RED_TRENDS_PRODUCTION_TOKEN: 'mock',
  RED_TRENDS_PACKAGE_ID: '52',
  RED_TRENDS_APPLICANT_HOST: 'verify.example.org',
  RED_TRENDS_DISCLOSURE: 'Sample',
  RED_TRENDS_DISCLOSURE_VERSION: '1',
  STRIPE_SECRET_KEY: 'sk_live_mock',
  RED_TRENDS_STRIPE_PRICE: 'price_mock',
  RED_TRENDS_CERTIFIED: 'false',
};
for (const [key, value] of Object.entries(conf)) Deno.env.set(key, value);
const disabled = await import('../supabase/functions/red-trends/handler.ts?disabled');
Deno.env.set('RED_TRENDS_CERTIFIED', 'true');
const enabled = await import('../supabase/functions/red-trends/handler.ts?mock');

Deno.test('screening gate, payment, consent, one submission, report isolation and reconciliation', async () => {
  const original = globalThis.fetch;
  let row: Record<string, unknown> | null = null, posted = 0, timeout = false;
  const response = (v: unknown) => Response.json(v);
  const writes: string[] = [];
  globalThis.fetch = async (input, init) => {
    const req = new Request(input, init), url = new URL(req.url), path = url.pathname;
    const auth = req.headers.get('authorization')?.split(' ')[1];
    if (path === '/auth/v1/user') {
      return response({ id: auth, email: 'alex@example.org', email_confirmed_at: '2026-01-01' });
    }
    if (path.endsWith('rb_tenant_status')) return response('approved');
    if (path.endsWith('/applications') && url.hostname === 'mock.supabase.co') return response([app]);
    if (path.endsWith('/landlords')) return response([{ company_name: 'Example' }]);
    if (path.endsWith('/properties')) {
      return response([{ status: 'available', address: '100 Sample', city: 'Example', state: 'NY' }]);
    }
    if (path.endsWith('/rb_red_trends_orders')) {
      if (req.method === 'GET') return response(row ? [row] : []);
      const patch = await req.json();
      writes.push(JSON.stringify(patch));
      if (req.method === 'POST') {
        row = { revision: 1, ...patch };
        return response(null);
      }
      if (url.searchParams.get('revision') !== 'eq.' + row?.revision) return response(null);
      row = { ...row, ...patch };
      return response({ revision: patch.revision });
    }
    if (path.includes('/prices/')) {
      return response({
        unit_amount: 2500,
        currency: 'usd',
        type: 'one_time',
        tax_behavior: 'exclusive',
        active: true,
      });
    }
    if (path.includes('/checkout/sessions')) {
      return response({
        id: 'cs_mock',
        status: 'open',
        url: 'https://checkout.stripe.com/mock',
        client_reference_id: id,
        payment_status: 'paid',
        amount_subtotal: 2500,
        currency: 'usd',
        line_items: { data: [{ price: { id: 'price_mock' } }] },
      });
    }
    if (path === '/v4/applications') {
      posted++;
      if (timeout) throw Error('mock timeout');
      return response({ id: '42', reports: [{ html: 'secret-report' }] });
    }
    if (path === '/v4/applications/42') {
      return response({ id: 42, status: 'Completed', reports: [{ id: 7 }] });
    }
    if (path === '/v4/reports/7') {
      return response({ id: 7, needAgreeDisclaimer: false, status: 'Completed', html: 'secret-report' });
    }
    throw Error('Unexpected test URL');
  };
  try {
    async function call(role: string, action: string, extra = {}, handler = enabled.handle) {
      const res = await handler(
        new Request('https://mock.invalid', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + role },
          body: JSON.stringify({
            role,
            action,
            ref: id,
            terms: '1/52/price_mock',
            revision: row?.revision || 0,
            ...extra,
          }),
        }),
      );
      assert.match(res.headers.get('cache-control') || '', /no-store/);
      return { code: res.status, data: await res.json() };
    }
    const tenant = (a: string, v = {}) => call('tenant', a, v),
      owner = (a: string, v = {}) => call('landlord', a, v);
    assert.equal((await call('tenant', 'list', {}, disabled.handle)).code, 503);
    assert.equal((await owner('list')).data.entries.length, 1);
    assert.equal(
      (await owner('invite', { phone: '5555550012', zip: '10001', certified: true, payer: 'landlord' })).code,
      200,
    );
    assert.notEqual((await owner('checkout')).code, 200);
    assert.equal((await tenant('consent', { consented: true })).code, 200);
    assert.equal((await owner('checkout')).code, 200);
    assert.notEqual((await tenant('verify')).code, 200);
    assert.equal((await owner('verify')).code, 200);
    const valid = {
      authorized: true,
      applicant: {
        firstname: 'Alex',
        lastname: 'Test',
        phone: '5555550011',
        ssn: '999999990',
        dob: '2000-12-25',
        streetNumber: '1',
        streetName: 'Sample',
        streetType: 'St',
        city: 'Spokane',
        state: 'WA',
        zip: '99208',
      },
    };
    assert.equal((await tenant('submit', { authorized: true, applicant: {} })).code, 422);
    assert.notEqual((await owner('submit', valid)).code, 200);
    const paid = structuredClone(row);
    const pair = await Promise.all([tenant('submit', valid), tenant('submit', valid)]);
    assert.equal(pair.filter((r) => r.code === 200).length, 1);
    assert.equal(posted, 1);
    assert.equal((await owner('refresh')).code, 200);
    assert.notEqual((await tenant('report', { position: 0 })).code, 200);
    assert.equal((await owner('report', { position: 0 })).data.report.text, 'secret-report');
    row = paid;
    timeout = true;
    assert.equal((await tenant('submit', valid)).code, 502);
    assert.notEqual((await tenant('submit', valid)).code, 200);
    assert.equal(posted, 2);
    assert.doesNotMatch(writes.join(''), /999999990|secret-report|2000-12-25|example.org|Alex/);
  } finally {
    globalThis.fetch = original;
  }
});
