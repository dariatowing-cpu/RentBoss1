import assert from 'node:assert/strict';
import {createRentalMacro} from '../marketing-assistant.js';
import vm from 'node:vm';
const values=['12 Test St','A','Testville','NY','11795','Studio','1750','0','','','','Test','Test " ${bad} '+String.fromCharCode(39)+' & café'];
const macro=createRentalMacro(values,'example');
assert.deepEqual(macro.Commands.map(c=>c.Command),['executeScript','echo']);
const src='(function(){'+macro.Commands[0].Target+'})()';
assert(!src.includes('${bad}'));
class Input{
 constructor(name,value=''){Object.assign(this,{name,value,type:'text',isConnected:true})}
 set value(v){this.v=v}get value(){return this.v}
 getClientRects(){return [1]}closest(){return null}getAttribute(){return null}dispatchEvent(){}
}
let fields=['streetAddress','unit','monthlyRent','beds','bathrooms','description','phone','city','city'].map(s=>new Input(s));
const ctx={window:{},location:{protocol:'https:',hostname:'rental.turbotenant.com'},document:{querySelector:()=>null,querySelectorAll:()=>fields,body:{innerText:'Listing editor'}},HTMLInputElement:Input,Event};
const run=()=>vm.runInNewContext(src,ctx);
ctx.location.hostname='wrong.example';assert.throws(run,/approved/);
for(const host of ['rental.turbotenant.com','www.zillow.com','www.zumper.com','www.rentler.com','rentberry.com']){
 ctx.location.hostname=host;fields.forEach(x=>x.value='');fields[1].value='B';assert.throws(run,/differs/);
 fields[1].value='A';fields[2].value='1900';assert.match(run(),/Filled/);
 assert.deepEqual(fields.map(x=>x.value),['12 Test St','A','1900','0','',values[12],'','','']);
 assert.match(run(),/No unique/);
}
ctx.document.querySelector=()=>true;assert.throws(run,/payment/);
console.log('Macro tests passed');