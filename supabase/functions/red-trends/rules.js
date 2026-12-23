// Shared by the tenant form and the Edge Function. Never echo input values.
export const directions = ['N', 'E', 'S', 'W', 'NE', 'NW', 'SE', 'SW'];
export const suffixes = ['Jr', 'Sr', 'I', 'II', 'III'];
export const streetTypes = 'Alley Ave Blvd Cir Ct Cres Dr Expy Hwy Ln Loop Pkwy Pl Plz Rd Sq St Ter Trl Way'
  .split(' ');
export const us =
  'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR GU VI AS MP'
    .split(' ');
const ca = 'AB BC MB NB NL NS NT NU ON PE QC SK YT'.split(' ');
export class Invalid extends Error {
  constructor(field, message) {
    super(message);
    this.field = field;
  }
}
export function applicant(input, today) {
  const { errors, value } = validateApplicant(input, today);
  const first = Object.entries(errors)[0];
  if (first) throw new Invalid(...first);
  return value;
}

export function validateApplicant(input, today = new Date().toISOString().slice(0, 10)) {
  const errors = {};
  const read = (key) => typeof input?.[key] === 'string' ? input[key].trim() : '';
  const out = { addressType: 'standard' };
  const check = (key, ok, message) => {
    if (!ok) errors[key] ??= message;
  };
  for (const key of ['firstname', 'middlename', 'lastname']) {
    const value = read(key);
    if (!value && key === 'middlename') continue;
    check(
      key,
      value.length <= 80 && /\p{L}/u.test(value) && /^[\p{L}. ’'-]+$/u.test(value),
      'Enter a name using letters, spaces, periods, apostrophes or hyphens.',
    );
    out[key] = value;
  }
  if (read('suffix')) {
    check('suffix', suffixes.includes(read('suffix')), 'Choose a supported suffix.');
    out.suffix = read('suffix');
  }
  const dob = read('dob'), date = new Date(dob + 'T00:00:00Z');
  check(
    'dob',
    /^\d{4}-\d\d-\d\d$/.test(dob) && Number.isFinite(date.getTime()) && date.toISOString().startsWith(dob),
    'Enter a valid birth date.',
  );
  const years = Number(today.slice(0, 4)) - date.getUTCFullYear();
  check(
    'dob',
    years - Number(today.slice(5) < dob.slice(5)) >= 18,
    'Applicant must be 18 or older, please check the year of birth entered',
  );
  check(
    'dob',
    years < 99,
    'Please check the year of birth entered. If it is correct, contact support for manual review.',
  );
  out.dob = dob;
  if (input?.noSSN === true) {
    check('ssn', input.ssn == null || input.ssn === '', 'Clear the SSN before choosing no SSN.');
    out.ssn = null;
  } else {
    const ssn = input?.ssn;
    check(
      'ssn',
      typeof ssn === 'string' && /^\d{9}$/.test(ssn) && !/^((\d)\2{8}|123456789|00000.*)$/.test(ssn),
      'The SSN entered is not valid',
    );
    out.ssn = ssn;
  }
  const number = read('streetNumber'), direction = read('streetDirection').toUpperCase();
  check('streetNumber', number, 'Please enter a street number');
  check(
    'streetNumber',
    /^\d+(?:-\d+)*$/.test(number) && number.length <= 16,
    'Street number can only be numbers and hyphens',
  );
  out.streetNumber = number;
  if (direction) {
    check('streetDirection', directions.includes(direction), 'Choose a street direction.');
    out.streetDirection = direction;
  }
  out.streetName = read('streetName');
  check(
    'streetName',
    /^[\p{L}\d ]{1,100}$/u.test(out.streetName),
    'Enter a street name using letters and numbers.',
  );
  out.streetType = read('streetType');
  check('streetType', streetTypes.includes(out.streetType), 'Choose a street type.');
  if (read('suite')) {
    check('suite', /^[\p{L}\d]{1,20}$/u.test(read('suite')), 'Use letters and numbers for the unit.');
    out.suite = read('suite');
  }
  out.city = read('city');
  check('city', /^[\p{L} ]{1,80}$/u.test(out.city), 'Enter a city using letters and spaces.');
  out.state = read('state').toUpperCase();
  const canada = ca.includes(out.state);
  check('state', canada || us.includes(out.state), 'Enter a two-letter state or province code.');
  out.zip = read('zip').toUpperCase();
  check(
    'zip',
    (canada ? /^[A-Z]\d[A-Z] \d[A-Z]\d$/ : /^\d{5}$/).test(out.zip),
    canada ? 'Use postal code format A1A 1A1.' : 'Enter a five-digit ZIP code.',
  );
  out.phone = read('phone');
  check('phone', /^\d{10}$/.test(out.phone), 'Enter a ten-digit phone number.');
  return { errors, value: Object.keys(errors).length ? null : out };
}
