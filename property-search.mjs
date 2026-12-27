import {db} from './config.js';
export const PAGE_SIZE=12;
const tokens=value=>String(value??'').normalize('NFKC').match(/[\p{L}\p{N}]+/gu)?.slice(0,8)||[];
const clean=(value,limit)=>String(value??'').trim().slice(0,limit);
export function searchFilters(raw={}){
 const rent=clean(raw.rent,16), beds=clean(raw.beds,3);
 return {location:clean(raw.location,100),type:clean(raw.type,40),rent:rent!==''&&Number.isFinite(Number(rent))&&Number(rent)>=0&&Number(rent)<=1000000?Number(rent):null,beds:['0','1','2','3'].includes(beds)?Number(beds):null};
}
export function locationExpression(value){
 const groups=tokens(value).map(term=>['property_name','address','unit_number','city','state'].map(field=>field+'.ilike.*'+term+'*').join(','));
 if(groups.length===1)return groups[0];
 return groups.length?'and('+groups.map(group=>'or('+group+')').join(',')+')':'';
}
export function buildSearch(client,filters,page=0){
 let query=client.from('rentboss_public_listings').select('id,public_slug,property_name,address,unit_number,city,state,monthly_rent,property_type,bedrooms,bathrooms,available_from',{count:'exact'});
 const expr=locationExpression(filters.location);if(expr)query=query.or(expr);
 const kind=tokens(filters.type).join(' ');if(kind)query=query.ilike('property_type','*'+kind+'*');
 if(filters.rent!==null)query=query.lte('monthly_rent',filters.rent);
 if(filters.beds===3)query=query.gte('bedrooms',3);
 else if(filters.beds!==null)query=query.eq('bedrooms',filters.beds);
 return query.order('monthly_rent',{ascending:true,nullsFirst:false}).order('id',{ascending:true}).range(page*PAGE_SIZE,page*PAGE_SIZE+PAGE_SIZE-1);
}
export function externalSearch(domain,filters){
 if(!['zillow.com','apartments.com'].includes(domain))throw Error('Unknown provider');
 const q=['site:'+domain,'rentals',filters.location,filters.type,filters.beds===0?'studio':filters.beds===null?'':filters.beds+(filters.beds===3?'+':'')+' bedrooms',filters.rent===null?'':'max $'+filters.rent+' monthly rent'].filter(Boolean).join(' ');
 const url=new URL('https://www.google.com/search');url.searchParams.set('q',q);return url.href;
}
export function listingURL(row,base){const url=new URL('property.html',base);if(row.public_slug)url.searchParams.set('slug',row.public_slug);else url.searchParams.set('id',row.id);return url.href;}
const money=n=>n===null||n===''||!Number.isFinite(Number(n))?'Contact for rent':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(Number(n))+' / month';
function node(tag,text,cls){const x=document.createElement(tag);if(text!==undefined)x.textContent=String(text);if(cls)x.className=cls;return x;}
function card(row){
 const article=node('article',undefined,'card listing-card');article.append(node('h3',row.property_name||row.property_type||'Rental property'),node('p',money(row.monthly_rent),'listing-price'));
 const address=[row.address,row.unit_number?'Unit '+row.unit_number:'',row.city,row.state].filter(Boolean).join(', ');if(address)article.append(node('p',address));
 const details=[row.property_type,row.bedrooms===null?null:row.bedrooms+' bed',row.bathrooms===null?null:row.bathrooms+' bath'].filter(Boolean).join(' · ');if(details)article.append(node('p',details));
 if(row.available_from)article.append(node('p','Available from '+row.available_from));
 const link=node('a','View listing','button');link.href=listingURL(row,location.href);article.append(link);return article;
}
function mount(){
 const form=document.getElementById('propertySearch'),status=document.getElementById('searchStatus'),results=document.getElementById('searchResults'),previous=document.getElementById('previousPage'),next=document.getElementById('nextPage'),pageLabel=document.getElementById('pageNumber');
 let page=0,version=0,filters;
 const values=()=>searchFilters(Object.fromEntries(new FormData(form)));
 const external=()=>{const f=values();document.getElementById('searchZillow').href=externalSearch('zillow.com',f);document.getElementById('searchApartments').href=externalSearch('apartments.com',f);};
 const params=new URLSearchParams(location.search);for(const name of ['location','rent','type','beds'])if(params.has(name))form.elements[name].value=params.get(name);
 async function run(){
  const v=++version;previous.disabled=next.disabled=true;status.textContent='Searching available rentals…';results.replaceChildren();pageLabel.textContent='';
  try{const client=await db();const {data,error,count}=await buildSearch(client,filters,page);if(v!==version)return;if(error)throw error;
   const total=count??data.length;status.textContent=total?total+' available listing'+(total===1?'':'s')+' found.':'No RentBoss1 listings match. Try different filters or search other websites.';
   results.replaceChildren(...data.map(card));pageLabel.textContent=total?'Page '+(page+1)+' of '+Math.ceil(total/PAGE_SIZE):'';
   previous.disabled=page===0;next.disabled=(page+1)*PAGE_SIZE>=total;
  }catch{if(v===version){status.textContent='RentBoss1 search is temporarily unavailable. Try Search Properties again or use the external searches below.';previous.disabled=page===0;}}
 }
 function start(){filters=values();page=0;external();void run();}
 form.addEventListener('input',external);
 form.addEventListener('submit',e=>{e.preventDefault();start();});
 form.addEventListener('reset',()=>setTimeout(start,0));
 previous.onclick=()=>{if(page>0){page--;void run();}};
 next.onclick=()=>{page++;void run();};
 start();
}
if(typeof document!=='undefined'&&document.getElementById('propertySearch'))mount();
