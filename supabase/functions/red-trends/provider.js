import { applicant, Invalid, us } from './rules.js';

export function location(property, phone, zip) {
  const state = property.state?.trim().toUpperCase();
  if (!us.includes(state) || !property.address?.trim() || !property.city?.trim()) {
    throw new Invalid('property', 'Update the rental address before requesting screening.');
  }
  if (typeof zip !== 'string' || !/^\d{5}$/.test(zip)) {
    throw new Invalid('zip', 'Enter the five-digit rental ZIP.');
  }
  if (typeof phone !== 'string' || !/^\d{10}$/.test(phone)) {
    throw new Invalid('phone', 'Enter the ten-digit property contact number.');
  }
  return { address: property.address, city: property.city, state, phone, zip };
}

export function order(config, landlord, property, row, input, email) {
  const name = landlord.company_name?.trim() || landlord.full_name?.trim();
  if (!name || !email || !Number.isSafeInteger(config.packageId) || config.packageId <= 0) throw Error();
  const person = applicant(input);
  // Attachment B uses null internally. The v4 transport requires omission.
  if (person.ssn === null) delete person.ssn;
  return {
    package: { id: config.packageId },
    extendedFields: { landlord: { name } },
    applicants: [{ ...person, email }],
    location: location(property, row.phone, row.zip),
  };
}

const id = (value) => /^[1-9]\d{0,29}$/.test(String(value)) ? String(value) : null;
export function trends(token, send = fetch) {
  async function call(path, payload) {
    const res = await send('https://api.redtrends.com/v4/' + path, {
      method: payload ? 'POST' : 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: payload ? JSON.stringify(payload) : undefined,
    });
    if (!res.ok) throw Error('Provider request unavailable');
    return await res.json();
  }
  async function existing(providerId) {
    if (!id(providerId)) throw Error();
    const data = await call('applications/' + providerId);
    if (id(data.id) !== providerId) throw Error();
    return data;
  }
  return {
    async submit(payload) {
      const data = await call('applications', payload);
      if (!id(data.id)) throw Error();
      return id(data.id);
    },
    async status(providerId, tenant, host) {
      const data = await existing(providerId);
      const phase = ({ Completed: 'completed', Processing: 'processing', Pending: 'pending' })[data.status] ||
        'report_error';
      const result = { phase, link: undefined };
      if (tenant && phase === 'pending' && host && data.applicants?.[0]?.agtLink) {
        const link = new URL(data.applicants[0].agtLink);
        if (link.origin === 'https://' + host && !link.username && !link.password) result.link = link.href;
      }
      return result;
    },
    async report(providerId, position) {
      const { reports } = await existing(providerId);
      if (!Number.isInteger(position) || !Array.isArray(reports) || !id(reports[position]?.id)) throw Error();
      const expected = id(reports[position].id);
      const data = await call('reports/' + expected);
      if (id(data.id) !== expected) throw Error();
      const disclaimer = data.needAgreeDisclaimer !== false || reports[position].needAgreeDisclaimer === true;
      const expires = String(data.expirationDate || '');
      const allowed = !disclaimer && data.status === 'Completed' &&
        (!expires || Date.parse(expires) > Date.now());
      // Never render vendor markup as active content. Return a transient text view only.
      const text = allowed
        ? (data.supportJsonResponse === true && data.response
          ? JSON.stringify(data.response, null, 2)
          : String(data.html || ''))
        : '';
      return {
        service: String(data.serviceName || 'Report'),
        status: String(data.status),
        expires,
        disclaimer,
        count: reports.length,
        text,
      };
    },
  };
}
