const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const html = require('node:fs').readFileSync(require.resolve('../admin.html'), 'utf8');
const editor = html.slice(html.indexOf('function editButton('), html.indexOf('dialog.oncancel'));

async function save(response, kind = 'tenant') {
  const nodes = {}, inputs = [], calls = [];
  const el = id => nodes[id] ??= {};
  el('inputs').append = label => inputs.push(label.input);
  const ctx = vm.createContext({
    el, fields: {full_name:'Full name', phone:'Phone'}, details: {},
    document: {createElement: () => ({append(input) { this.input = input; }})},
    dialog: {showModal() {}, close() { calls.push('closed'); }},
    checkAdmin: async () => true,
    supabase: {rpc(name, args) {
      calls.push([name, JSON.parse(JSON.stringify(args))]);
      return Promise.resolve(response);
    }},
    refresh: async () => calls.push('refreshed'), message: text => calls.push(text)
  });
  vm.runInContext(editor, ctx);
  ctx.editButton(kind, {id:'abc', full_name:null, phone:'555'}, false).onclick();
  inputs[0].value = '  Test Name  ';
  await el('profile').onsubmit({preventDefault() {}});
  assert.equal(el('save').disabled, false);
  return {calls, feedback:el('feedback').textContent};
}

for (const kind of ['tenant','landlord']) {
  test(kind + ' name saves and refreshes the directory', async () => {
    const {calls} = await save({data:[{id:'abc',full_name:'Test Name'}]}, kind);
    const args = {target:'abc',changes:{full_name:'Test Name'}};
    if (kind === 'landlord') args.kind = kind;
    assert.deepEqual(calls, [
      [kind === 'tenant' ? 'rb_admin_tenant_accounts' : 'rb_admin_profiles',args],
      'closed','refreshed','Profile saved.'
    ]);
  });
}
test('unconfirmed saves leave the form open', async () => {
  for (const response of [{data:[]},{data:[{id:'other'}]},{data:[{id:'abc'},{id:'abc'}]},
                          {error:{code:'42501'},data:null}]) {
    const {calls,feedback} = await save(response);
    assert.equal(calls.length,1);
    assert.match(feedback,/access|confirm/i);
  }
});
