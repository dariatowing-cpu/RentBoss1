// RentBoss1: prefill an unsigned lease only. Never use on a signed agreement.
const clean = value => String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
const known = value => !!clean(value) && !/^(?:landlord|not entered|not provided|property unavailable)$/i.test(clean(value)) && !/\[Complete:/i.test(clean(value));
const field = (value, label) => known(value) ? clean(value) : '[Complete: ' + label + ']';

export function prefillUnsignedLease(text, {
  landlord, tenant, property, start, rent, email, phone, landlordEmail
} = {}) {
  const original = String(text ?? '').replace(/\r\n/g, '\n');
  const lines = original.split('\n');
  const hasHeader = lines[0] === 'RENTAL AGREEMENT DETAILS';
  const termsIndex = hasHeader ? lines.indexOf('LEASE TERMS') : -1;
  // Avoid treating arbitrary custom clauses as editable header fields.
  const header = termsIndex > 0 ? lines.slice(1, termsIndex) : [];
  const body = termsIndex > 0 ? lines.slice(termsIndex + 1).join('\n') : original;
  const type = header.find(line => line.startsWith('Lease type: '));
  const short = type === 'Lease type: Short stay (Airbnb-style)';
  const updates = {
    'Landlord': field(landlord, 'landlord legal name'),
    'Tenant': field(tenant, 'tenant legal name'),
    'Property': field(property, 'property address'),
    'Move-in date': field(start, 'move-in date'),
    ...(short ? {} : {'Monthly rent': field(rent, 'monthly rent')})
  };
  if (known(email)) updates['Tenant email'] = clean(email);
  if (known(phone)) updates['Tenant phone'] = clean(phone);
  if (known(landlordEmail)) updates['Landlord email'] = clean(landlordEmail);
  const seen = new Set();
  const result = [];
  for (const line of header) {
    if (!line.trim()) continue;
    const key = line.slice(0, line.indexOf(':'));
    if (Object.hasOwn(updates, key)) {
      if (!seen.has(key)) result.push(key + ': ' + updates[key]);
      seen.add(key);
    } else result.push(line);
  }
  if (!type) result.unshift('Lease type: [Complete: lease type]');
  for (const [key, value] of Object.entries(updates)) {
    if (!seen.has(key)) result.push(key + ': ' + value);
  }
  return ['RENTAL AGREEMENT DETAILS', ...result, '', 'LEASE TERMS', body].join('\n');
}
