// Property attributes, not applicant eligibility criteria.
export const accessibilityGroups = [
  ['Bedroom', [
    ['accessibility_step_free_bedroom', 'Step-free bedroom access'],
    ['accessibility_wide_bedroom_entrance', 'Bedroom entrance wider than 32 inches']
  ]],
  ['Bathroom', [
    ['accessibility_step_free_bathroom', 'Step-free bathroom access'],
    ['accessibility_wide_bathroom_entrance', 'Bathroom entrance wider than 32 inches'],
    ['accessibility_toilet_grab_bar', 'Toilet grab bar'],
    ['accessibility_shower_grab_bar', 'Shower grab bar'],
    ['accessibility_step_free_shower', 'Step-free shower'],
    ['accessibility_shower_bath_chair', 'Shower or bath chair']
  ]],
  ['Adaptive equipment', [
    ['accessibility_hoist', 'Ceiling or mobile hoist']
  ]]
];
export const accessibilityOptions = accessibilityGroups.flatMap(([, options]) => options);
export function listedAccessibility(amenities) {
  return accessibilityOptions.filter(([key]) => amenities?.[key] === true);
}
export function updateAccessibilityAmenities(previous, selected) {
  const next = {...(previous || {})};
  for (const [key] of accessibilityOptions) {
    if (selected.includes(key)) next[key] = true;
    else delete next[key];
  }
  return next;
}
const element = (tag, text) => {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  return el;
};
// Application checkboxes are for a renter's own review. They are never named
// form controls or shared application answers. Portal drafts may save them
// in the already-private personal payload, not the landlord-visible answers.
export function mountAccessibility(root, {mode = 'application', initial = {}, offered = null, privateDraft = false} = {}) {
  const owner = mode === 'property';
  const fieldset = element('fieldset');
  fieldset.className = 'rb-accessibility';
  fieldset.append(element('legend', 'Accessibility Features'));
  const intro = owner
    ? 'Select features you have verified are available at this property. Unchecked features will not be advertised.'
    : privateDraft
      ? 'Optional personal checklist. Saved only in your private draft; not shared with the landlord or used in application decisions.'
      : 'Optional personal checklist for reviewing this property. Your choices are not saved or submitted with your application.';
  fieldset.append(element('p', intro));
  const controls = new Map();
  const status = new Map();
  for (const [name, options] of accessibilityGroups) {
    const group = element('fieldset');
    group.className = 'rb-accessibility-group';
    group.append(element('legend', name));
    for (const [key, label] of options) {
      const wrap = element('label');
      wrap.className = 'rb-accessibility-choice';
      const input = element('input');
      input.type = 'checkbox';
      input.checked = initial?.[key] === true;
      if (!owner && privateDraft) {
        input.dataset.answer = key;
        input.dataset.private = 'yes';
      }
      const copy = element('span', label);
      wrap.append(input, copy);
      if (!owner) {
        const availability = element('small');
        availability.className = 'rb-accessibility-availability';
        copy.append(availability);
        status.set(key, availability);
      }
      controls.set(key, input);
      group.append(wrap);
    }
    fieldset.append(group);
  }
  function setOffered(amenities) {
    for (const [key, el] of status) {
      el.textContent = amenities === null ? '' : amenities?.[key] === true ? 'Listed by landlord' : 'Not specified — confirm with landlord';
    }
  }
  setOffered(offered);
  root.replaceChildren(fieldset);
  return {
    getSelected: () => [...controls].filter(([, input]) => input.checked).map(([key]) => key),
    setSelected: (values = {}) => { for (const [key, input] of controls) input.checked = values?.[key] === true; },
    setOffered,
    clear: () => { for (const input of controls.values()) input.checked = false; }
  };
}
