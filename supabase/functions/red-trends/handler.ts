import { createClient } from 'npm:@supabase/supabase-js@2.95.0';
import { Invalid } from './rules.js';
import { location, order, trends } from './provider.js';

const env = (name: string) => Deno.env.get(name)?.trim() || '';
const url = env('SUPABASE_URL');
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const admin = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'), options);
const orders = () => admin.from('rb_red_trends_orders');
const origins = ['https://rentboss1.com', 'https://www.rentboss1.com'];
const token = env('RED_TRENDS_PRODUCTION_TOKEN'), packageId = Number(env('RED_TRENDS_PACKAGE_ID'));
const disclosure = env('RED_TRENDS_DISCLOSURE'), version = env('RED_TRENDS_DISCLOSURE_VERSION');
const stripeKey = env('STRIPE_SECRET_KEY'), price = env('RED_TRENDS_STRIPE_PRICE');
const terms = [version, packageId, price].join('/');
const ready = env('RED_TRENDS_CERTIFIED') === 'true' && token && Number.isSafeInteger(packageId) &&
  packageId > 0 &&
  disclosure && version && env('RED_TRENDS_APPLICANT_HOST') && stripeKey.startsWith('sk_live_') &&
  /^price_\w+$/.test(price);
const returnUrl = 'https://rentboss1.com/landlord.html#screeningSection';
async function stripe(path: string, params?: Record<string, string>, key = '') {
  const res = await fetch('https://api.stripe.com/v1/' + path, {
    method: params ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + stripeKey, ...(key ? { 'Idempotency-Key': key } : {}) },
    body: params ? new URLSearchParams(params) : undefined,
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw Error();
  return await res.json();
}

export async function handle(req: Request) {
  const origin = req.headers.get('origin') || '';
  const headers = {
    'Cache-Control': 'no-store, private',
    'Pragma': 'no-cache',
    'Vary': 'Origin',
    'Access-Control-Allow-Origin': origins.includes(origin) ? origin : origins[0],
    'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'X-Content-Type-Options': 'nosniff',
  };
  const out = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const fail = (error: string, status = 403) => out({ error }, status);
  if (origin && !origins.includes(origin)) return fail('Origin denied.');
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return fail('POST only.', 405);
  if (!ready) return fail('Screening is awaiting provider certification.', 503);
  try {
    const raw = await req.text();
    if (raw.length > 8192) return fail('Request too large.', 413);
    const b = JSON.parse(raw);
    if (!['landlord', 'tenant'].includes(b.role)) return fail('Select a portal.');
    const owner = b.role === 'landlord', column = owner ? 'landlord_id' : 'tenant_id';
    const authorization = req.headers.get('authorization') || '';
    if (!authorization.startsWith('Bearer ')) return fail('Sign in.', 401);
    const client = createClient(url, env('SUPABASE_ANON_KEY'), {
      ...options,
      global: { headers: { Authorization: authorization } },
    });
    const { data: { user }, error } = await client.auth.getUser(authorization.slice(7));
    if (error || !user?.email_confirmed_at || !user.email) return fail('Verify your account.', 401);
    if (!owner) {
      const tenant = await client.rpc('rb_tenant_status');
      if (tenant.error || tenant.data !== 'approved') return fail('Tenant approval required.');
    }
    const list = b.action === 'list';
    let query = client.from('applications').select(
      'id,landlord_id,tenant_id,property_id,status,applicant_name',
    )
      .eq(column, user.id).not('tenant_id', 'is', null).in('status', ['pending', 'approved']);
    if (!list) {
      if (typeof b.ref !== 'string' || !/^[-a-f0-9]{36}$/i.test(b.ref)) return fail('Invalid application.');
      query = query.eq('id', b.ref);
    }
    const apps = await query;
    if (apps.error) throw Error();
    const entries = [];
    for (const app of apps.data) {
      if (app.tenant_id === app.landlord_id || app[column] !== user.id) continue;
      const [profile, unit, record] = await Promise.all([
        admin.from('landlords').select('full_name,company_name').eq('id', app.landlord_id).eq(
          'status',
          'approved',
        ).maybeSingle(),
        admin.from('properties').select('address,city,state,property_name,status').eq('id', app.property_id)
          .eq('landlord_id', app.landlord_id).maybeSingle(),
        orders().select('*').eq('application_id', app.id).maybeSingle(),
      ]);
      if (profile.error || unit.error || record.error) throw Error();
      const row = record.data, property = unit.data, landlord = profile.data;
      if (!landlord || !property || (!row && (!owner || property.status !== 'available'))) continue;
      if (
        row &&
        (row.landlord_id !== app.landlord_id || row.tenant_id !== app.tenant_id ||
          row.property_id !== app.property_id)
      ) continue;
      if (list) {
        entries.push({
          ref: app.id,
          revision: row?.revision || 0,
          terms,
          property: property.property_name || property.address,
          person: owner
            ? (app.applicant_name || 'Application ' + app.id.slice(0, 8))
            : landlord.company_name || landlord.full_name,
          phase: row && row.terms !== terms ? 'review' : row?.phase || 'new',
          payer: 'landlord',
          allowTenant: false,
          paid: !!row?.paid_at,
          checkoutOwner: owner,
          canVerify: owner && !!row?.checkout_id,
        });
        continue;
      }
      const conflict = () => fail('Refresh before continuing. Do not pay or submit twice.', 409);
      if (b.terms !== terms || b.revision !== (row?.revision || 0) || (row && row.terms !== terms)) {
        return conflict();
      }
      if (!row && owner && b.action === 'invite' && b.certified === true && b.payer === 'landlord') {
        location(property, b.phone, b.zip);
        if (!(landlord.company_name?.trim() || landlord.full_name?.trim())) {
          return fail('Complete your landlord profile.');
        }
        const saved = await orders().insert({
          application_id: app.id,
          landlord_id: app.landlord_id,
          tenant_id: app.tenant_id,
          property_id: app.property_id,
          terms,
          phase: 'invited',
          zip: b.zip,
          phone: b.phone,
        });
        return saved.error ? conflict() : out({});
      }
      if (!row) return fail('Request unavailable.');
      async function save(patch: Record<string, unknown>) {
        const saved = await orders().update({ ...patch, revision: row.revision + 1 }).eq(
          'application_id',
          app.id,
        )
          .eq('phase', row.phase).eq('revision', row.revision).select('revision').maybeSingle();
        if (saved.error || saved.data?.revision !== row.revision + 1) return false;
        Object.assign(row, patch, saved.data);
        return true;
      }
      const now = new Date().toISOString();
      if (!owner && row.phase === 'invited') {
        if (b.action === 'decline') return await save({ phase: 'declined' }) ? out({}) : conflict();
        if (b.action === 'consent' && b.consented === true) {
          return await save({ phase: 'accepted', consented_at: now }) ? out({}) : conflict();
        }
      }
      if (!row.consented_at) return fail('Consent required.');
      if (owner && b.action === 'checkout' && ['accepted', 'checkout'].includes(row.phase)) {
        const item = await stripe('prices/' + price);
        if (
          item.unit_amount !== 2500 || item.currency !== 'usd' || item.type !== 'one_time' ||
          item.tax_behavior !== 'exclusive' || !item.active
        ) {
          return fail('Check the screening price before payment.', 409);
        }
        const session = row.checkout_id
          ? await stripe('checkout/sessions/' + row.checkout_id)
          : await stripe('checkout/sessions', {
            mode: 'payment',
            client_reference_id: app.id,
            'line_items[0][price]': price,
            'line_items[0][quantity]': '1',
            'automatic_tax[enabled]': 'true',
            success_url: returnUrl,
            cancel_url: returnUrl,
          }, 'rb-screening-' + app.id + '-' + row.revision);
        if (session.status !== 'open' || session.client_reference_id !== app.id || !session.url) {
          return conflict();
        }
        if (!row.checkout_id && !await save({ phase: 'checkout', checkout_id: session.id })) {
          return conflict();
        }
        return out({ checkout: session.url });
      }
      if (owner && b.action === 'verify' && row.phase === 'checkout' && row.checkout_id) {
        const session = await stripe('checkout/sessions/' + row.checkout_id + '?expand[]=line_items');
        if (
          session.id !== row.checkout_id || session.client_reference_id !== app.id ||
          session.payment_status !== 'paid' ||
          session.amount_subtotal !== 2500 || session.currency !== 'usd' ||
          session.line_items?.data?.[0]?.price?.id !== price
        ) {
          return fail('Payment not confirmed. Check your session before trying again.', 409);
        }
        return await save({ phase: 'paid', paid_at: now }) ? out({}) : conflict();
      }
      if (!row.paid_at) return fail('Verified payment required.');
      const api = trends(token);
      if (!owner && row.phase === 'paid' && b.action === 'submit' && b.authorized === true) {
        const payload = order({ packageId }, landlord, property, row, b.applicant, user.email);
        if (!await save({ phase: 'submitting', authorized_at: now })) return conflict();
        // The API has no idempotency key. Never repeat POST on timeout or failed persistence.
        try {
          const provider_id = await api.submit(payload);
          if (!await save({ phase: 'processing', provider_id })) return conflict();
          return out({ notice: 'Order received. Check provider status for any required steps.' });
        } catch {
          await save({ phase: 'review' });
          return fail('Order requires reconciliation. Do not submit or pay again.', 502);
        }
      }
      if (!row.provider_id) return conflict();
      if (b.action === 'refresh' && ['pending', 'processing', 'report_error'].includes(row.phase)) {
        if (Date.now() - Date.parse(row.polled_at) < 30000) {
          return fail('Wait 30 seconds before refreshing.', 429);
        }
        if (!await save({ polled_at: now })) return conflict();
        const status = await api.status(row.provider_id, !owner, env('RED_TRENDS_APPLICANT_HOST'));
        return await save({ phase: status.phase }) ? out({ link: status.link }) : conflict();
      }
      if (owner && row.phase === 'completed' && b.action === 'report') {
        return out({ report: await api.report(row.provider_id, b.position) });
      }
      return conflict();
    }
    return list
      ? out({
        entries,
        terms,
        disclosure,
        fields: ['v4'],
        mode: 'production',
        label: 'Red Trends tenant screening',
      })
      : fail('Application unavailable.');
  } catch (e) {
    if (e instanceof Invalid) return fail(e.message, 422);
    return fail('Screening unavailable. Refresh before proceeding.', 503);
  }
}
