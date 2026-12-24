// Run from the repo root. PDF_LIB can point to a cached pdf-lib 1.17.1 browser bundle.
const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME});
 try{
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>d.accept());
  await page.route('**/*',r=>{
    const url=new URL(r.request().url());
    if(url.hostname==='cdn.jsdelivr.net')return process.env.PDF_LIB?
      r.fulfill({path:process.env.PDF_LIB,headers:{'Access-Control-Allow-Origin':'*'}}):r.continue();
    if(url.pathname==='/')return r.fulfill({contentType:'text/html',body:'<div id="sharedLeases"></div><select id="leaseApplication"><option>app</option></select><textarea id="editor">Test agreement</textarea>'});
    const file=url.pathname.slice(1);
    return /^[\w.-]+\.(js|pdf)$/.test(file)&&fs.existsSync(file)?r.fulfill({path:file}):r.abort();
  });
  await page.goto('https://example.invalid/');
  const result=await page.evaluate(async()=>{
    const {loadShared}=await import('/shared-leases.js');
    const {makeLease}=await import('/lease-pdf.js');
    const {attach,buildLeasePDF}=await import('/combined-lease-v1.js');
    const row={ref:'applications:app',fields:{18:'Tenant',35:'NY',46:'1500',56:'250',61:'Tenant'},revision:1,label:'Apartment'};
    const client={rpc:async(name,args)=>{
      if(name!=='rb_shared_leases')return {data:[]};
      if(args.new_fields){row.fields=args.new_fields;row.revision++;}
      return {data:[row]};
    }};
    await loadShared(client,'landlord',row.ref);
    const button=title=>Array.from(document.querySelectorAll('button')).find(b=>b.textContent===title);
    const field=title=>Array.from(document.querySelectorAll('label')).find(l=>l.textContent===title).querySelector('input');
    const methods=['Cash','Personal check','Cashier’s check','Money order','ACH / Direct deposit','Rent Payments by RentBoss1','Credit card','Venmo','Zelle'];
    field('Date of this Agreement').value='12/24/2026';
    methods.forEach(title=>field(title).click());
    await button('Save and share revision').onclick();
    if(!methods.every(title=>field(title).checked))throw Error('Checkbox revision lost');
    field('Venmo').click();
    await button('Save and share revision').onclick();
    if(field('Venmo').checked || !field('Zelle').checked)throw Error('Independent payment flags failed');
    const blobs=[];
    const create=URL.createObjectURL.bind(URL);
    URL.createObjectURL=b=>{blobs.push(b);return create(b);};
    await button('Download editable draft PDF').onclick();
    if(!blobs.length)throw Error(document.body.innerText);
    const load=async blob=>window.PDFLib.PDFDocument.load(await blob.arrayBuffer());
    const pdf=await load(blobs[0]),form=pdf.getForm();
    const ids=[49,50,51,52,53,54,55,125,126].map(k=>'option_'+String(k).padStart(3,'0'));
    const selected=f=>ids.map(id=>f.getCheckBox(id).isChecked());
    const before=selected(form);
    for(const id of ids){
      const box=form.getCheckBox(id);
      if(box.isReadOnly())throw Error('Locked box');
      if(box.isChecked())box.uncheck();else box.check();
    }
    form.getRadioGroup('utility_061').select('Landlord');
    form.getTextField('entry_018').setText('Updated');
    const reopened=(await PDFLib.PDFDocument.load(await pdf.save())).getForm();
    const editor=document.querySelector('#editor');
    await attach(client,'app',row.ref,editor);
    const combined=(await load(blobs.at(-1))).getForm();
    const draft={application_id:'app',status:'draft'};
    const previewCount=async(row,owner)=>(await load(await buildLeasePDF(row,editor.value,owner))).getForm().getFields().length;
    if(await previewCount(draft,true)<118 || await previewCount(draft,false)!==0 ||
       await previewCount({...draft,tenant_signature:'T'},true)!==0)throw Error('Draft permissions');
    const signed=await buildLeasePDF({id:'sample',application_id:'app',lease_content:editor.value,status:'completed',tenant_signed_at:'today',landlord_signed_at:'today',landlord_signature:'L',tenant_signature:'T'});
    const legacy=await load(await makeLease({40:true,82:true},'Preview',true,true));
    await loadShared(client,'tenant',row.ref);
    await button('Download lease PDF').onclick();
    const tenant=await load(blobs.at(-1));
    return {before,after:selected(reopened),date:reopened.getTextField('entry_017').getText(),
      name:reopened.getTextField('entry_018').getText(),utility:reopened.getRadioGroup('utility_061').getSelected(),
      editable:form.getFields().filter(f=>!f.isReadOnly()).length,
      legacy:legacy.getForm().getFields().length,combined:selected(combined),signed:(await load(signed)).getForm().getFields().length,
      tenant:tenant.getForm().getFields().length,bytes:await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(blobs[0]);})};
  });
  if(process.env.PDF_OUT)fs.writeFileSync(process.env.PDF_OUT,Buffer.from(result.bytes,'base64'));
  delete result.bytes;
  assert.deepEqual(errors,[]);
  assert.deepEqual(result.before,[true,true,true,true,true,true,true,false,true]);
  assert.deepEqual(result.after,result.before.map(v=>!v));
  assert.deepEqual(result.combined,result.before);
  assert.equal(result.editable,118);
  assert.equal(result.legacy,126);
  assert.equal(result.tenant,0);
  assert.equal(result.signed,0);
  assert.equal(result.utility,'Landlord');
  assert.equal(result.name,'Updated');
  assert.equal(result.date,'12/24/2026');
  console.log('PASS',result);
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
