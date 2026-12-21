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
        const row = document.createElement('label');
        row.textContent = label.charAt(0).toUpperCase() + label.slice(1);
        const input = document.createElement('input');
        input.placeholder = 'Enter the agreed information';
        input.maxLength = 2000;
        if (/disclosures|list what applies/i.test(label)) {
          input.placeholder = 'List applicable documents or explain if none apply after review';
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Apply to lease';
        button.onclick = () => {
          const answer = input.value.trim();
          if (!answer || missingLeaseFields(answer).length) {
            input.setCustomValidity('Enter the actual agreed information.');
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
          if (event.key === 'Enter') { event.preventDefault(); button.click(); }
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
