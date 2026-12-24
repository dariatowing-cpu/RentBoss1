import {layout,utilityChoice} from './lease-fields.js?v=month10';

// Keep the template's native AcroForm widgets and appearances. Drawing an X or
// prefilled text behind a widget would make clearing that field impossible.
export async function landlordDraft(pdf,font,values,revision,body=''){
  const form=pdf.getForm();
  const extras=[];
  const numbered=(prefix,k)=>prefix+'_'+String(k).padStart(3,'0');
  function fits(text,size,width){
    try{return font.widthOfTextAtSize(text,size)<=width;}
    catch{return false;}
  }
  function lineWidth(text){
    try{return font.widthOfTextAtSize(text,10);}
    catch{
      const ctx=document.createElement('canvas').getContext('2d');
      ctx.font='10px Arial';
      return ctx.measureText(text).width;
    }
  }
  function fill(input,text,size){
    input.disableReadOnly();
    input.setFontSize(size);
    input.setText(text);
    input.updateAppearances(font);
  }
  for(const [key,[label,page,x,y,r,b,check]] of Object.entries(layout)){
    const k=Number(key),value=values[k];
    if(k>=61 && k<=71){
      const group=form.getRadioGroup(numbered('utility',k));
      const choice=utilityChoice(value);
      group.disableReadOnly();
      if(choice>=0)group.select(['Landlord','Tenant','Not_applicable'][choice]);
      else if(value)extras.push([label,String(value)]);
      continue;
    }
    const name=page===0||k===119||k===120?label:numbered(check?'option':'entry',k);
    const field=form.getFieldMaybe(name);
    // The month-to-month edition omits fixed-term and smoking controls.
    if(!field)continue;
    if(check){
      field.disableReadOnly();
      field.disableRequired();
      if(value===true)field.check();else field.uncheck();
      continue;
    }
    let text=String(value??'').replace(/\r\n?/g,'\n').replace(/\t/g,'    ');
    const rows=text.split('\n');
    let size=10;
    while(size>=7 && (rows.length*(size+2)>b-y-1 || rows.some(row=>!fits(row,size,r-x-6))))size--;
    if(size<7 || (rows.length>1 && !field.isMultiline())){
      extras.push([label,text]);
      text='['+extras.length+']';
      size=8;
    }
    fill(field,text,size);
  }

  // Long clauses and the attached agreement remain editable in page-sized blocks.
  if(body)extras.push(['Rental agreement',body]);
  let block=0;
  for(const [i,[title,text]] of extras.entries()){
    const lines=[];
    for(const paragraph of text.replace(/\r\n?/g,'\n').replace(/\t/g,'    ').split('\n')){
      let line='';
      for(const word of paragraph.split(/(\s+)/)){
        if(line && lineWidth(line+word)>490){lines.push(line);line='';}
        if(lineWidth(word)<=490)line+=word;
        else for(const char of word){
          if(lineWidth(line+char)>490){lines.push(line);line='';}
          line+=char;
        }
      }
      lines.push(line);
    }
    for(let start=0;start<lines.length;start+=42){
      const page=pdf.addPage([612,792]);
      page.drawText('['+(i+1)+'] '+title+(start?' (continued)':''),{font,x:48,y:735,size:12});
      const chunk=lines.slice(start,start+42);
      if(chunk.every(line=>fits(line,10,500))){
        const area=form.createTextField('Continuation '+(++block));
        area.enableMultiline();
        area.addToPage(page,{x:48,y:65,width:516,height:645,font,borderWidth:0});
        fill(area,chunk.join('\n'),10);
      }else{
        // Helvetica cannot encode every name. Preserve the original text visually.
        for(const [j,line] of chunk.entries()){
          const canvas=document.createElement('canvas');
          canvas.width=1548;canvas.height=45;
          const ctx=canvas.getContext('2d');ctx.font='30px Arial';
          ctx.fillText(line,0,32,1548);
          const image=await pdf.embedPng(canvas.toDataURL());
          page.drawImage(image,{x:48,y:695-j*15,width:516,height:15});
        }
      }
    }
  }
  for(const [i,page] of pdf.getPages().entries()){
    page.drawText('UNSIGNED DRAFT   /   '+revision+'   /   '+(i+1)+' of '+pdf.getPageCount(),{font,x:228,y:29,size:8});
  }
  pdf.setTitle('RentBoss1 - editable landlord draft');
  return new Blob([await pdf.save()],{type:'application/pdf'});
}
