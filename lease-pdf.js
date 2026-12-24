import {layout,utilityChoice} from './lease-fields.js?v=month10';

let library;
async function load() {
  if (!library) library=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js';
    script.integrity='sha384-weMABwrltA6jWR8DDe9Jp5blk+tZQh7ugpCsF3JwSA53WZM9/14PjS5LAJNHNjAI';
    script.crossOrigin='anonymous';
    script.onload=()=>resolve(window.PDFLib);
    script.onerror=()=>{library=null;reject(Error('Could not load PDF tools. Check the connection and retry.'));};
    document.head.append(script);
  });
  return library;
}

function sum(...amounts) {
  const values=amounts.filter(v=>v!==undefined && v!=='');
  if(!values.length||values.some(v=>!/^\d+(\.\d{1,2})?$/.test(v))) return '';
  return (values.reduce((n,v)=>n+Math.round(Number(v)*100),0)/100).toFixed(2);
}
function dollars(value) {
  if(!value || Number(value)>=1e12)return '';
  const low='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
  const tens='zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
  function words(n) {
    if(n<20)return low[n];
    if(n<100)return tens[Math.floor(n/10)]+(n%10?'-'+low[n%10]:'');
    for(const [base,name] of [[1e9,'billion'],[1e6,'million'],[1000,'thousand'],[100,'hundred']]){
      if(n>=base)return words(Math.floor(n/base))+' '+name+(n%base?' '+words(n%base):'');
    }
  }
  const [whole,cents]=value.split('.');
  return words(Number(whole)).toUpperCase()+' AND '+cents+'/100 DOLLARS';
}
export function complete(f,originalSummary=false) {
  const join=(...keys)=>keys.map(k=>f[k]).filter(Boolean).join(', ');
  const total=f[46]?sum(f[46],f[47]):'';
  return {...f,45:dollars(total),1:f[112]||f[28],2:join(18,21,24),3:join(32,33,34,35,36),
    4:f[17],5:f[37],6:f[38],7:total,8:originalSummary||Number(f[47])>0?f[46]:'',9:f[47],10:f[60],11:sum(f[56],f[57],f[58]),
    12:f[56],13:f[57],14:f[58],15:f[59],16:f[89],48:total,103:f[18],106:f[21],109:f[24]};
}

// Draw on a fresh copy. Oversize values get a numbered continuation instead of clipping.
export async function makeLease(fields,revision,legacy=false,editable=false) {
  const {PDFDocument,StandardFonts,rgb}=await load();
  const response=await fetch(legacy?'./ny-lease-legacy.pdf':'./ny-lease.pdf?v=month10');
  if(!response.ok)throw Error('Lease template unavailable.');
  const pdf=await PDFDocument.load(await response.arrayBuffer());
  const font=await pdf.embedFont(StandardFonts.Helvetica);
  if(editable){
    const {landlordDraft}=await import('./editable-lease.js');
    return landlordDraft(pdf,font,complete(fields),revision);
  }
  pdf.getForm().flatten({updateFieldAppearances:false});
  // pdf-lib leaves radio widget references after flattening this form-only page.
  pdf.getPage(4).node.delete(window.PDFLib.PDFName.of("Annots"));
  const pages=pdf.getPages(),more=[],ink=rgb(.06,.2,.27);
  const ctx=document.createElement('canvas').getContext('2d');
  function width(t,size){
    try{return font.widthOfTextAtSize(t,size);}
    catch{ctx.font=size+'px Arial';return ctx.measureText(t).width;}
  }
  async function put(page,t,x,y,size){
    try{font.encodeText(t);page.drawText(t,{font,size,x,y,color:ink});}
    catch{
      const cv=document.createElement('canvas');
      cv.width=Math.ceil(width(t,size)*3)+6;cv.height=size*5;
      const pen=cv.getContext('2d');pen.font=(size*3)+'px Arial';pen.fillStyle='#103340';pen.fillText(t,1,size*3.6);
      const img=await pdf.embedPng(cv.toDataURL());
      page.drawImage(img,{x,y:y-size*.46,width:cv.width/3,height:cv.height/3});
    }
  }
  function lines(t,w,size){
    const out=[];
    for(const para of t.split('\n')){
      let line='';
      for(const token of para.split(/(\s+)/)){
        if(line && width(line+token,size)>w){out.push(line.trimEnd());line='';}
        for(const ch of token){
          if(width(line+ch,size)>w){out.push(line);line='';}
          line+=ch;
        }
      }
      out.push(line);
    }
    return out;
  }
  // Rebuild page one as live form controls over the blank shaded backgrounds.
  const values=complete(fields), form=pdf.getForm();
  for(let k=1;k<=16;k++){
    const [label,,x,y,r,b]=layout[k];
    const input=form.createTextField(label);
    input.addToPage(pages[0],{x,y:792-b,width:r-x,height:b-y,font,
      borderWidth:0,backgroundColor:undefined,textColor:ink});
    let text=String(values[k]??'').replace(/[\r\n\t]+/g,' ');
    let size=10;
    while(size>7 && width(text,size)>r-x-6)size--;
    let overflow=width(text,size)>r-x-6;
    try{font.encodeText(text);}catch{overflow=true;}
    if(overflow){
      more.push([label,text,0]);
      text='['+more.length+']';
      size=10;
    }
    input.setFontSize(size);
    input.setText(text);
    input.updateAppearances(font);
  }
  for(const [k,value] of Object.entries(values)){
    if(+k<=16||(!legacy&&[38,39,40,41,42,81,82,83].includes(+k)))continue;
    if(!value||!layout[k])continue;
    const [label,index,x,y,r,b,check]=layout[k],page=pages[index];
    if(+k>=61&&+k<=71){
      const choice=utilityChoice(value), top=178+(k-61)*25;
      if(choice>=0)await put(page,'X',330+80*choice,792-top-10,10);
      else{
        more.push([label,String(value),index]);
        await put(page,'See ['+more.length+']',235,792-top-10,9);
      }
      continue;
    }
    const t=check?'X':String(value).replace(/\r/g,'').replace(/[\x00-\x09\x0b-\x1f]/g,' ');
    let size=check?10:10,rows;
    do { rows=lines(t,r-x-4,size); if(rows.length*(size+2)<=b-y)break; size--; }while(size>=8);
    if(size<8){
      more.push([label,t,index]);
      rows=['['+more.length+']'];size=8;
    }
    for(const [i,row] of rows.entries())await put(page,row,x+2,792-y-size-1-i*(size+2),size);
  }
  let page,top=0;
  function next(){
    page=pdf.addPage([612,792]);top=700;
    page.drawText('Additional lease terms and entries',{font,x:48,y:735,size:18,color:ink});
  }
  for(const [i,[label,t,index]] of more.entries()){
    if(top<120)next();
    await put(page,'['+(i+1)+'] '+label+'  /  '+(index?'Section page '+index:'Summary'),48,top,11);
    top-=21;
    for(const line of lines(t,510,11)){
      if(top<65)next();
      await put(page,line,48,top,11);top-=15;
    }
    top-=16;
  }
  for(const [i,p] of pdf.getPages().entries()){
    p.drawText('UNSIGNED DRAFT   /   '+revision+'   /   '+(i+1)+' of '+pdf.getPageCount(),{font,x:228,y:29,size:8,color:rgb(.55,.19,.08)});
  }
  form.flatten();
  pdf.setTitle('New York residential lease - unsigned draft');
  return new Blob([await pdf.save()],{type:'application/pdf'});
}
