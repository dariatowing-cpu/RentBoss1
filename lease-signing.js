// RentBoss1 unsigned lease editor helpers. Never call these on signed agreements.
const clean = value => String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
const present = value => clean(value) && !/^(?:not entered|not provided|property unavailable)$/i.test(clean(value));

export function fillLeasePlaceholders(text, values) {
  return String(text ?? '').replace(/\[Complete:\s*([^\]\n]*)\]/gi, (token, label) => {
    const key = label.trim().toLowerCase() || 'unspecified required field';
    const value = Object.hasOwn(values, key) ? values[key] : '';
    return present(value) ? clean(value) : token;
  });
}

export function leaseNoticeContact({email, phone, address} = {}) {
  const contact = [present(email) && 'Email: ' + clean(email),
    present(phone) && 'Phone: ' + clean(phone)].filter(Boolean);
  return [...(contact.length ? contact : ['[Complete: landlord email or phone]']),
    'Mailing address: ' + (present(address) ? clean(address) : '[Complete: landlord mailing address]')].join('; ');
}

export function missingLeaseFields(...texts) {
  return [...new Set(texts.flatMap(text =>
    [...String(text ?? '').matchAll(/\[Complete:\s*([^\]\n]*)\]/gi)].map(match => match[1].trim() || 'unspecified required field')
  ))];
}

// Display real unresolved placeholders and empty required controls, without
// changing agreement text until the landlord explicitly supplies the answer.
export function mountLeaseChecklist(host, {texts, required = [], active = () => true}) {
  const box = document.createElement('section');
  box.className = 'notice';
  box.setAttribute('aria-label', 'Lease completion checklist');
  host.before(box);
  const heading = document.createElement('strong');
  const rows = document.createElement('div');
  box.append(heading, rows);
  const update = () => {
    rows.replaceChildren();
    box.hidden = !active();
    for (const field of texts) field.removeAttribute('aria-invalid');
    for (const {field} of required) field.removeAttribute('aria-invalid');
    if (box.hidden) return;
    let count = 0;
    const mark = field => field.setAttribute('aria-invalid', 'true');
    for (const {field, label, needed = () => true, valid = () => !!field.value.trim()} of required) {
      if (!needed() || valid()) continue;
      count++;
      mark(field);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'secondary';
      btn.textContent = 'Enter ' + label;
      btn.onclick = () => field.focus();
      rows.append(btn);
    }
    for (const field of texts) {
      for (const label of missingLeaseFields(field.value)) {
        count++;
        mark(field);
        const row = document.createElement('div');
        const disclosure = /disclosures|list what applies/i.test(label);
        const shortStay = /^\s*SHORT-STAY AGREEMENT/i.test(field.value);
        const title = document.createElement('strong');
        title.textContent = disclosure ? 'Required lease disclosures and additional documents' :
          label.charAt(0).toUpperCase() + label.slice(1);
        row.append(title);
        const input = document.createElement(disclosure ? 'textarea' : 'input');
        input.placeholder = 'Enter the agreed information';
        input.maxLength = 2000;
        input.setAttribute('aria-label', title.textContent);
        if (disclosure) {
          const help = document.createElement('p');
          help.style.fontWeight = 'normal';
          help.textContent = 'Enter the actual names of the notices, attachments and any additional agreed terms. Complete the applicable notices and give the tenant copies before signing. Do not enter just “None” or leave this blank.';
          row.append(help);
          const examples = document.createElement('ul');
          examples.style.fontWeight = 'normal';
          const items = shortStay ?
            ['Applicable safety or legally required notices, house rules and any agreed addendum.'] :
            ['Flood history and risk notice — required for New York residential leases; check the actual property’s FEMA flood status and known flood history.',
             'Sprinkler system notice — required for New York residential leases; state whether a working, maintained system exists and, if so, its last maintenance and inspection date.',
             'Good Cause Eviction Law notice — review whether the property is covered or exempt and complete the required notice.',
             'Lead-based paint disclosure — required for most pre-1978 housing, subject to exemptions.',
             'Any other required local notices, lease riders or agreed addendums.'];
          for (const item of items) {
            const li = document.createElement('li');
            li.textContent = item;
            examples.append(li);
          }
          row.append(examples);
          const note = document.createElement('p');
          note.style.fontWeight = 'normal';
          note.textContent = (shortStay ? 'Example (only if true): House rules and applicable safety notices provided.' : 'Example (only if true): Completed flood risk notice, sprinkler notice and Good Cause Eviction Law notice included; applicable lead disclosure supplied; parking addendum attached.') + ' Listing a document here does not attach it, deliver it or replace its required wording.';
          row.append(note);
          input.rows = 4;
          input.placeholder = 'List the documents and any additional terms that actually apply…';
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Apply to lease';
        button.onclick = () => {
          const answer = input.value.trim();
          if (!answer || missingLeaseFields(answer).length ||
              (disclosure && /^(?:none|n\/?a|not applicable|no|nothing)[.!\s]*$/i.test(answer))) {
            input.setCustomValidity(disclosure ?
              'List the actual documents, or explain after review why no additional documents apply. Required notices must still be provided.' :
              'Enter the actual agreed information.');
            input.reportValidity();
            return;
          }
          const next = fillLeasePlaceholders(field.value, {[label.toLowerCase()]:answer});
          field.value = next;
          field.dispatchEvent(new Event('input', {bubbles:true}));
          update();
        };
        input.oninput = () => input.setCustomValidity('');
        input.onkeydown = event => {
          if (event.key === 'Enter' && !disclosure) { event.preventDefault(); button.click(); }
        };
        row.append(input, button);
        rows.append(row);
      }
    }
    heading.textContent = count ? 'Complete these fields before signing (' + count + ')' :
      'No marked fields are missing. Review the full agreement and consent before signing.';
    box.style.background = count ? '#fff4ce' : '#eaf5f3';
  };
  for (const field of [...new Set([...texts, ...required.map(item => item.field)])]) {
    field.addEventListener('input', update);
    field.addEventListener('change', update);
  }
  update();
  return update;
}
