const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const html=fs.readFileSync('landlord.html','utf8');
const snippet=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const js=fs.readFileSync('smoking-policy.js','utf8').replaceAll('export ','')+
  '\n'+snippet('const $ = id =>','function notify(')+snippet('function value(id)','\n');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
 try{
  for(const width of [375,1280]){
   const page=await browser.newPage({viewport:{width,height:850}});
   page.setDefaultTimeout(3000);
   await page.setContent('<!doctype html><style>'+fs.readFileSync('styles.css','utf8')+'</style>'+snippet('<style>','</style>')+'</style><main><section class="card"><form>'+snippet('<fieldset id="propertyAmenities"','<div class="property-upload-form">')+'</form></section></main>');
   await page.addScriptTag({content:js});
   await page.evaluate(()=>{
    $('propertyAmenities').disabled=false;
    window.previous={bedrooms:0,bathrooms:1.5,backyard:true,heating_type:'Gas',rb_amenities:{unknown:'keep',jacuzzi:true,smoking_policy:'outside'}};
    populateAmenities(previous);
   });
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.equal(await page.inputValue('#amenity_bedrooms'),'0');
   assert.equal(await page.inputValue('#amenity_bathrooms'),'1.5');
   for(const id of ['amenity_jacuzzi','amenity_backyard','smokingOutside'])assert.ok(await page.isChecked('#'+id));
   for(const id of ['bedrooms','rooms','bathrooms']){
    const field=page.locator('#amenity_'+id);
    const original=await field.inputValue();
    await field.fill(id==='bathrooms'?'-1':'1.5');
    assert.equal(await field.evaluate(n=>n.checkValidity()),false);
    await field.fill(original);
   }
   await page.fill('#amenity_rooms','3');
   const keys='tv refrigerator microwave crib dedicated_workspace iron hair_dryer ev_charger jacuzzi king_bed queen_bed single_bed gym bbq_grill breakfast indoor_fireplace backyard beach_view beachfront waterfront smoke_alarm carbon_monoxide_alarm instant_book pets_allowed self_check_in cctv'.split(' ');
   for(const key of keys)await page.check('#amenity_'+key);
   const saved=await page.evaluate(()=>collectAmenities(previous));
   assert.equal(saved.rb_amenities.unknown,'keep');
   assert.equal(saved.rb_amenities.smoking_policy,'outside');
   assert.equal(saved.rb_amenities.rooms,3);
   assert.equal(saved.bedrooms,0);
   assert.equal(saved.bathrooms,1.5);
   assert.equal(saved.heating_type,'Gas');
   for(const k of keys)assert.equal((['refrigerator','microwave','backyard','pets_allowed'].includes(k)?saved:saved.rb_amenities)[k],true,k);
   await page.evaluate(p=>{document.querySelector('form').reset();populateAmenities(p)},saved);
   for(const k of keys)assert.ok(await page.isChecked('#amenity_'+k));
   assert.match(await page.evaluate(p=>propertyFeatures(p),saved),/0 bedrooms · 1.5 bathrooms · 3 rooms total/);
   await page.fill('#amenity_rooms','');
   await page.uncheck('#amenity_tv');
   await page.check('#smokingNone');
   const edited=await page.evaluate(p=>collectAmenities(p),saved);
   assert.equal(edited.rb_amenities.rooms,undefined);
   assert.equal(edited.rb_amenities.tv,false);
   assert.equal(edited.rb_amenities.smoking_policy,'none');
   await page.evaluate(()=>document.querySelector('form').reset());
   assert.equal(await page.locator('input:checked').count(),0);
   console.log('Passed',width);
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
