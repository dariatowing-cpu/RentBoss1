import test from 'node:test';
import assert from 'node:assert/strict';
import { applicant, Invalid } from '../supabase/functions/red-trends/rules.js';
import { order, trends } from '../supabase/functions/red-trends/provider.js';

const sample = {
  firstname: 'Alex',
  lastname: "O'Neil",
  suffix: 'Jr',
  dob: '2000-01-01',
  ssn: '999999990',
  phone: '5555550011',
  streetNumber: '12-34',
  streetName: 'Example',
  streetDirection: 'N',
  streetType: 'Way',
  city: 'Sample City',
  state: 'wa',
  zip: '99208',
};
const validate = (changes = {}) => applicant({ ...sample, ...changes }, '2026-03-10');

test('Attachment B boundaries, v4 names and addresses', () => {
  for (
    const [field, value] of Object.entries({
      firstname: 'A1',
      middlename: 'J.',
      lastname: '; ',
      suffix: 'I',
      dob: '2008-03-11',
      streetNumber: '-45',
      streetDirection: 'NS',
      streetName: 'A;',
      streetType: 'abc',
      suite: 'A #',
      city: 'Area 9',
      state: 'ZZ',
      zip: '1234',
      phone: '555',
    })
  ) {
    assert.throws(() => validate({ [field]: value }), (e) => e instanceof Invalid && e.field === field);
  }
  assert.equal(validate({ dob: '2008-03-10' }).state, 'WA');
  for (const dob of ['2001-02-29', '1927-12-31', 'invalid']) assert.throws(() => validate({ dob }));
  assert.equal(validate({ state: 'on', zip: 'm5v 1a1' }).zip, 'M5V 1A1');
  assert.equal(validate().addressType, 'standard');
});
test('SSN rejects placeholders and omission requires explicit selection', () => {
  for (
    const ssn of ['123456789', '666666666', '111111111', '000001234', '000000000', '', null, '123-45-6789']
  ) {
    assert.throws(() => validate({ ssn }), /SSN/);
  }
  assert.throws(() => validate({ noSSN: true }));
  assert.ok(!('ssn' in validate({ noSSN: true, ssn: '' })));
});
test('v4 order takes requesting company, verified email and package from server', () => {
  const unit = { address: '123 Test', city: 'Example', state: 'WA' };
  const row = { phone: '5555550012', zip: '99208' };
  const make = (company_name) =>
    order({ packageId: 52 }, { company_name, full_name: 'Example Owner' }, unit, row, {
      ...sample,
      extendedFields: { options: { charge_applicant: 1 } },
      email: 'wrong',
    }, 'alex@example.org');
  assert.equal(make('Example LLC').extendedFields.landlord.name, 'Example LLC');
  assert.equal(make('').extendedFields.landlord.name, 'Example Owner');
  assert.deepEqual(make('').applicants, [{ ...validate(), email: 'alex@example.org' }]);
  assert.equal(make('').extendedFields.options, undefined);
});
test('report requests bind to a fresh application, block disclaimers and expired results', async () => {
  let count = 0, disclaimer = false, expirationDate = '2099-01-01';
  const api = trends('mock', async (url, opts) => {
    count++;
    assert.equal(opts.method, 'GET');
    if (url.endsWith('/applications/1')) return Response.json({ id: 1, reports: [{ id: 7 }] });
    assert.ok(url.endsWith('/reports/7'));
    return Response.json({
      id: 7,
      status: 'Completed',
      needAgreeDisclaimer: disclaimer,
      expirationDate,
      supportJsonResponse: true,
      response: { detail: 'Fictional' },
      privateField: 'never',
    });
  });
  await assert.rejects(api.report('1', 2));
  assert.equal(count, 1);
  const report = await api.report('1', 0);
  assert.match(report.text, /Fictional/);
  assert.doesNotMatch(JSON.stringify(report), /never/);
  disclaimer = true;
  assert.equal((await api.report('1', 0)).text, '');
  disclaimer = false;
  expirationDate = '2001-01-01';
  assert.equal((await api.report('1', 0)).text, '');
});
test('no report data in progress and only tenant sees trusted identity link', async () => {
  const api = trends(
    'mock',
    async () =>
      Response.json({
        id: 1,
        status: 'Pending',
        reports: [{ html: 'private' }],
        applicants: [{ agtLink: 'https://verify.example.org/unique' }],
      }),
  );
  assert.equal((await api.status('1', false, 'verify.example.org')).link, undefined);
  assert.equal((await api.status('1', true, 'other.example.org')).link, undefined);
  assert.equal((await api.status('1', true, 'verify.example.org')).link, 'https://verify.example.org/unique');
  assert.doesNotMatch(JSON.stringify(await api.status('1', false, '')), /private|unique/);
  await assert.rejects(api.status('2', true, 'verify.example.org'));
});
