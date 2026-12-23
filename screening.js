import {validateApplicant, directions, suffixes, streetTypes} from './supabase/functions/red-trends/rules.js?v=b1';

// Both portals use the same workflow. The server resolves identity, price and permissions.
const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};

const phases = {
  new: 'New request',
  invited: 'Awaiting consent',
  declined: 'Declined',
  accepted: 'Ready for payment',
  checkout: 'Checkout started',
  paid: 'Ready for applicant',
  submitting: 'Confirming order',
  review: 'Review needed',
  pending: 'Applicant action pending',
  processing: 'Processing',
  completed: 'Screening complete',
  report_error: 'Report needs review',
};

function field(label, name, type = 'text', opts = {}) {
  const wrap = el('label', label);
  const input = el('input');
  Object.assign(input, { type, name, required: true, maxLength: 120, autocomplete: 'off' }, opts);
  if (type === 'checkbox' || type === 'radio') {
    wrap.className = 'rt-choice';
    wrap.prepend(input);
  } else wrap.append(input);
  return wrap;
}

function choice(label,name,options,required=false){
  const wrap=el('label',label);
  const select=el('select');
  select.name=name;
  select.required=required;
  select.add(new Option(required?'Select one':'None',''));
  for(const option of options)select.add(new Option(option,option));
  wrap.append(select);
  return wrap;
}

function identityFields(grid){
  const ssn=field('SSN · nine digits without dashes','ssn','password',{inputMode:'numeric'});
  const missing=field('I do not have a Social Security number','noSSN','checkbox',{required:false});
  missing.querySelector('input').onchange=e=>{
    const input=ssn.querySelector('input');
    input.value='';
    input.disabled=e.target.checked;
    input.required=!input.disabled;
  };
  grid.append(
    field('Middle name (optional)','middlename','text',{required:false,maxLength:80}),
    choice('Suffix (optional)','suffix',suffixes),
    field('Date of birth','dob','date'),
    field('Your phone · ten digits','phone','tel',{inputMode:'numeric'}),
    ssn,missing,
    field('Street number','streetNumber','text',{maxLength:16}),
    choice('Direction (optional)','streetDirection',directions),
    field('Street name','streetName','text',{maxLength:100}),
    choice('Street type','streetType',streetTypes,true),
    field('Suite or apartment (optional)','suite','text',{required:false,maxLength:20}),
    field('City','city','text',{maxLength:80}),
    field('State or province code','state','text'),
    field('ZIP or Canadian postal code','zip','text')
  );
}

// Use the same rules on blur and on submission. Keep errors next to each input.
function tenantValidation(form, grid) {
  const controls = [...grid.querySelectorAll('input,select')];
  const hints = new Map();
  const touched = new Set();
  for (const control of controls) {
    const hint = el('small');
    hint.id = 'rt-error-' + control.name;
    hint.hidden = true;
    hint.style.color = '#9e2020';
    hint.setAttribute('aria-live', 'polite');
    const label = control.closest('label');
    const wrapper = el('div');
    label.before(wrapper);
    wrapper.append(label, hint);
    hints.set(control, hint);
    control.setAttribute('aria-describedby', hint.id);
    control.addEventListener('blur', () => { touched.add(control); validate(false); });
  }
  function validate(all) {
    const values = Object.fromEntries(new FormData(form));
    values.noSSN = values.noSSN === 'on';
    const { errors } = validateApplicant(values);
    let first;
    for (const control of controls) {
      if (all) touched.add(control);
      if (!touched.has(control)) continue;
      const message = errors[control.name] || '';
      const hint = hints.get(control);
      if (hint.textContent !== message) hint.textContent = message;
      hint.hidden = !message;
      control.setAttribute('aria-invalid', String(!!message));
      if (message && !first) first = control;
    }
    if (all && first) first.focus();
    return !first;
  }
  grid.addEventListener('input', () => validate(false));
  grid.addEventListener('change', () => validate(false));
  return () => validate(true);
}

function renderEntry(root, data, row, role, act, result) {
  const { link, report, position } = result || {};
  const owner = role === 'landlord';
  const phase = row.phase;
  const form = el('form');
  form.autocomplete = 'off';
  form.onsubmit = (e) => e.preventDefault();
  let validateIdentity;
  const action = (title, name, read = () => ({}), secondary = false) => {
    const button = el('button', title, secondary ? 'secondary' : '');
    button.type = 'button';
    button.onclick = () => {
      if (name === 'submit' && validateIdentity && !validateIdentity()) return;
      if (secondary || form.reportValidity()) {
        const args = read(Object.fromEntries(new FormData(form)));
        if (args) void act(name, args);
      }
    };
    form.append(button);
  };
  const head = el('div', null, 'rt-row');
  head.append(
    el('strong', row.person || (owner ? 'Applicant' : 'Landlord')),
    el('span', phases[phase], 'rt-badge'),
  );
  root.append(
    head,
    el('p', row.property + (row.zip ? ' ' + row.zip : '')),
    el('p', data.label, 'rt-service'),
  );
  if (phase !== 'new') {
    const who = row.payer === role ? 'You' : row.payer === 'landlord' ? 'Landlord' : 'Tenant';
    root.append(
      el(
        'p',
        row.payer === 'landlord' && !owner
          ? 'Landlord pays · You owe $0'
          : who + ' · $25 plus applicable tax' + (row.paid ? ' · Payment verified' : ''),
      ),
    );
  }
  root.append(form);
  const note = (msg) => form.append(el('p', msg, 'rt-note'));
  if (phase === 'new') {
    const set = el('fieldset');
    set.append(
      el('legend', 'Who pays the $25 fee plus applicable tax?'),
      field('I’ll pay as the landlord', 'payer', 'radio', { value: 'landlord', checked: true }),
      field('Tenant pays', 'payer', 'radio', { value: 'tenant', disabled: !row.allowTenant }),
    );
    if (!row.allowTenant) {
      set.append(el(
        'small',
        row.state === 'NY'
          ? 'The $25 applicant fee exceeds New York’s usual $20 limit. Only the landlord can pay here.'
          : 'Tenant billing is unavailable for this property.',
      ));
    }
    const details = el('div', null, 'rt-grid');
    details.append(
      field('Rental ZIP', 'zip', 'text', { pattern: '[0-9]{5}', inputMode: 'numeric', maxLength: 5 }),
      field('Property contact phone · ten digits', 'phone', 'tel', { pattern:'[0-9]{10}', maxLength: 10 }),
    );
    form.append(
      set,
      details,
      field(
        'I have a permissible rental purpose and have checked the screening rules for this property. No one has paid for this check elsewhere.',
        'certified',
        'checkbox',
      ),
    );
    note('The tenant will see a request in their portal. No charge or screening starts now.');
    action(
      'Request tenant consent',
      'invite',
      (v) => ({ payer: v.payer, phone: v.phone, zip: v.zip, certified: v.certified === 'on' }),
    );
  } else if (phase === 'invited') {
    if (owner) return note('The tenant can accept or decline in Background Checks. No payment is due yet.');
    form.append(
      el('h4', 'Screening disclosure'),
      el('p', data.disclosure, 'rt-notice'),
      field('I have read this disclosure and consent to this rental screening.', 'consented', 'checkbox'),
    );
    note('After payment you will review your details and authorize submission to Red Trends Technologies.');
    action('Give consent', 'consent', (v) => ({ consented: v.consented === 'on' }));
    action(
      'Decline',
      'decline',
      () => confirm('Decline without ordering a check or making a payment?') ? {} : null,
      true,
    );
  } else if (phase === 'declined') {
    note('The tenant declined. No screening was ordered.');
  } else if (phase === 'accepted' || phase === 'checkout') {
    if (!row.checkoutOwner && row.canVerify) {
      note('Already paid by the selected payer? Verify the payment here.');
      action('Verify payment', 'verify');
      return;
    }
    if (!row.checkoutOwner) {
      return note('Waiting for the selected payer to complete Stripe checkout and confirm payment.');
    }
    note('After checkout, return here and verify payment. If you already paid, verify before continuing.');
    if (row.canVerify) action('Verify payment', 'verify');
    action(
      phase === 'checkout' ? 'Resume Stripe checkout' : 'Pay $25 + tax with Stripe',
      'checkout',
      () => ({}),
      phase === 'checkout',
    );
  } else if (phase === 'paid') {
    if (owner) return note('The tenant can now submit their details from their own account.');
    const grid = el('div', null, 'rt-grid');
    grid.append(
      field('Legal first name', 'firstname', 'text', { maxLength: 80 }),
      field('Legal last name', 'lastname', 'text', { maxLength: 80 }),
    );
    if (data.fields.includes('v4')) identityFields(grid);
    if (data.fields.includes('dob')) grid.append(field('Date of birth', 'dob', 'date'));
    if (data.fields.includes('address')) {
      grid.append(
        field('Current street address', 'address', 'text', { maxLength: 250 }),
        field('City', 'city'),
        field('State code', 'state', 'text', { maxLength: 2 }),
        field('Home ZIP', 'zip', 'text', { pattern: '[0-9]{5}', maxLength: 5 }),
      );
    }
    form.append(
      el('p', data.disclosure, 'rt-notice'),
      grid,
      field(
        'I authorize RentBoss1 to send these details, my verified email and the rental location to Red Trends Technologies to run this check.',
        'authorized',
        'checkbox',
      ),
    );
    if (data.fields.includes('v4')) validateIdentity = tenantValidation(form, grid);
    action(
      'Authorize and submit screening',
      'submit',
      ({ authorized, ...applicant }) => {
        if(data.fields.includes('v4')){
          applicant.noSSN=applicant.noSSN==='on';
          if (applicant.noSSN) applicant.ssn = null;
          form.reset();
        }
        return { applicant, authorized:authorized==='on' };
      },
    );
  } else if (['pending', 'processing', 'report_error'].includes(phase)) {
    if (phase === 'report_error') note('Contact RentBoss1 about the report. Do not start another check.');
    else note('Allow at least 30 seconds between updates. The tenant may need to complete another step.');
    if (!owner && link && /^https:\/\//.test(link)) {
      const a = el('a', 'Continue on ' + new URL(link).hostname, 'button');
      a.href = link;
      a.rel = 'noopener noreferrer';
      a.target = '_blank';
      form.append(a);
    }
    action('Check provider status', 'refresh');
  } else if (phase === 'completed') {
    note(
      'The provider finished the reports. This does not determine the rental decision. Only the requesting landlord can open available reports.',
    );
  } else note('Please contact RentBoss1 if this status persists. Do not order or pay again.');
  if (owner && phase==='completed') {
    if (report) {
      form.append(
        el(
          'strong',
          'Report ' + (position + 1) + ' of ' + report.count + ' · ' + report.service + ' · ' + report.status,
        ),
      );
      if (report.expires) note('Report expires ' + report.expires);
      if (report.disclaimer) note('The provider requires a disclaimer before releasing full results.');
      if(report.text&&!report.disclaimer){
        const view=el('pre',report.text);
        report.text='';
        view.style.whiteSpace='pre-wrap';
        view.style.overflowWrap='anywhere';
        const close=el('button','Close report','secondary');
        close.type='button';
        const clear=()=>{view.textContent='';view.remove();close.remove();};
        close.onclick=clear;
        form.append(close,view);
        setTimeout(clear,120000);
      }else if(!report.disclaimer)note('No report content is available.');
      if (position > 0) action('Previous report', 'report', () => ({ position: position - 1 }), true);
      if (position + 1 < report.count) {
        action('Next report', 'report', () => ({ position: position + 1 }), true);
      }
    } else action('View report', 'report', () => ({ position: 0 }), true);
  }
}

// The order service can be unavailable independently of the application database.
// This panel is read-only and never sends a tenant invitation or opens checkout.
function renderUnavailable(client, root, role, ref) {
  const owner = role === 'landlord';
  const card = el('article', null, 'rt-card rt-hold');
  const top = el('div', null, 'rt-row');
  top.append(el('strong', 'Tenant screening'), el('span', 'Orders unavailable', 'rt-badge rt-paused'));
  card.append(top);
  if (owner) {
    const cost = el('p', null, 'rt-rate');
    cost.append(el('strong', '$25'), ' per check plus applicable tax');
    card.append(cost, el('p', 'The landlord pays unless the property qualifies for tenant payment. For New York rentals, the landlord pays the full $25 fee.'));
  }
  card.append(el('p', owner
    ? 'Live Red Trends orders and payments are currently unavailable. You can review your linked applications or try a sample screening.'
    : 'You can explore the consent and payment steps with a sample application. No information will be sent and no payment is due here.', 'rt-note'));
  const actions = el('div', null, 'rt-links');
  const preview = el('a', 'Try a sample screening', 'button');
  preview.href = 'screening-preview.html';
  preview.target = '_blank';
  preview.rel = 'noopener noreferrer';
  const details = el('div');
  details.setAttribute('aria-live','polite');
  if (owner) {
    const review = el('button','Review linked applications');
    review.type = 'button';
    review.onclick = async () => {
      review.disabled = true;
      details.textContent = 'Looking up linked applications…';
      try {
        const {data, error} = await client.rpc('rb_rt_readiness');
        if (error || !Array.isArray(data)) throw Error();
        details.replaceChildren();
        if (!data.length) {
          details.append(el('p','No matching applications. Each application needs an approved tenant account and a property linked to your account.'));
          return;
        }
        const label = el('label','Linked rental application');
        const select = el('select');
        for (const row of data) select.add(new Option([row.applicant || 'Applicant', row.property].join(' · '),row.ref));
        if (ref) select.value = ref;
        const note = el('p',null,'rt-note');
        select.onchange = () => {
          const row = data.find(r => r.ref === select.value);
          if (!row) {
            note.textContent = 'This application is not available. You can choose another linked application.';
            return;
          }
          note.textContent = [row.property, row.state === 'NY' ? 'Landlord pays' : 'Payer options depend on the property’s location',
            'View only'].join(' · ');
        };
        select.onchange();
        label.append(select);
        details.append(label,note);
      } catch {
        details.textContent = 'The linked list is unavailable. You can still review applications in Tenant Applications.';
      } finally {
        review.disabled = false;
      }
    };
    actions.append(review);
    if (ref) review.click();
  }
  actions.append(preview);
  card.append(actions,details);
  root.replaceChildren(card);
}

export function mountScreening(client, root, role, initialRef = '') {
  let stopped = false, busy = false, selected = initialRef;
  const refresh = el('button', 'Refresh list', 'secondary');
  refresh.type = 'button';
  const header = el('div', null, 'rt-row');
  header.append(el('h3', 'Red Trends Technologies'), refresh);
  const message = el('p', '', 'rt-message');
  message.setAttribute('role', 'status');
  const body = el('div');
  root.replaceChildren(header, message, body);
  async function request(input) {
    const { data, error } = await client.functions.invoke('red-trends', { body: { ...input, role } });
    if (error) {
      let info;
      try {
        info = await error.context.json();
      } catch { /* no function installed or offline */ }
      throw new Error(info?.error || 'Online screening is unavailable. Check with RentBoss1 before paying.');
    }
    if (!data || data.error) throw new Error(data?.error || 'Screening is unavailable.');
    return data;
  }
  function render(data, result) {
    body.replaceChildren();
    if (data.mode === 'staging') {
      body.append(el('p', 'Test mode · Use only synthetic applicant and property details.', 'rt-test'));
    }
    if (!data.entries.length) {
      body.append(
        el(
          'p',
          role === 'tenant'
            ? 'No Red Trends requests yet.'
            : 'No eligible applications. A linked, approved tenant account and an eligible rental property are required.',
        ),
      );
      return;
    }
    const label = el('label', role === 'tenant' ? 'Screening request' : 'Rental application');
    const select = el('select');
    const card = el('article', null, 'rt-card');
    for (const r of data.entries) {
      select.add(new Option([r.person, r.property, phases[r.phase]].filter(Boolean).join(' · '), r.ref));
    }
    if (selected && !data.entries.some((r) => r.ref === selected)) {
      body.append(
        el(
          'p',
          'This application is unavailable for online screening. Refresh the list to see other requests.',
        ),
      );
      selected = '';
      return;
    }
    const priority = data.entries.find((r) => r.checkoutOwner && r.phase === 'checkout') ||
      data.entries.find((r) => r.phase !== 'new');
    select.value = selected || priority?.ref || data.entries[0].ref;
    const show = () => {
      selected = select.value;
      const row = data.entries.find((r) => r.ref === selected);
      card.replaceChildren();
      renderEntry(
        card,
        data,
        row,
        role,
        (action, fields) =>
          load({ action, ref: row.ref, terms: row.terms, revision: row.revision, ...fields }),
        result?.ref === selected ? result : null,
      );
    };
    select.onchange = () => {
      message.textContent = '';
      show();
    };
    label.append(select);
    body.append(label, card);
    show();
  }
  let generation=0;
  function clearPrivateView(){
    generation++;
    body.replaceChildren();
    message.textContent='Refresh the list to continue.';
  }
  function onVisibility(){
    if(document.hidden && body.querySelector('pre,input[name=ssn]'))clearPrivateView();
  }
  window.addEventListener('pagehide',clearPrivateView);
  document.addEventListener('visibilitychange',onVisibility);
  async function load(change) {
    const current=generation;
    if (busy || stopped) return;
    busy = true;
    refresh.disabled = true;
    body.inert = true;
    message.textContent = change ? 'Confirming…' : 'Loading screening requests…';
    try {
      const result = change ? await request(change) : {};
      if (stopped||current!==generation) return;
      if (result.checkout) {
        if (new URL(result.checkout).origin !== 'https://checkout.stripe.com') {
          throw Error('Check the payment URL.');
        }
        location.assign(result.checkout);
        return;
      }
      const list = await request({ action: 'list' });
      if (stopped||current!==generation) return;
      if(change?.action==='report'&&document.hidden)return clearPrivateView();
      render(list, { ...result, ref: change?.ref, position: change?.position });
      message.textContent = result.notice ||
        (change?.action === 'invite' ? 'Request posted in the tenant portal.' : '');
    } catch (e) {
      if (stopped||current!==generation) return;
      if (!change) {
        message.textContent = '';
        renderUnavailable(client, body, role, selected);
      } else {
        message.textContent = e.message || 'Please refresh before continuing.';
        if (change.action === 'submit') body.replaceChildren();
      }
    } finally {
      busy = false;
      refresh.disabled = false;
      body.inert = false;
    }
  }
  refresh.onclick = () => load();
  void load();
  return () => {
    window.removeEventListener('pagehide',clearPrivateView);
    document.removeEventListener('visibilitychange',onVisibility);
    stopped = true;
    root.replaceChildren();
  };
}
