import { helpTopic, resolveHelpQuestion, suggestedHelp } from './help-chat-answers.mjs?v=1';
function el(tag,cls,text){
 const node=document.createElement(tag);if(cls)node.className=cls;if(text)node.textContent=text;return node;
}
function button(label,cls){const b=el('button',cls,label);b.type='button';return b;}
export function mountHelpChat(root=document.body){
 if(!root||document.getElementById('rbHelpDialog'))return;
 const page=location.pathname.split('/').pop()||'index.html';
 const start=button('Help Chat','rb-help-fab');
 start.setAttribute('aria-haspopup','dialog');start.setAttribute('aria-controls','rbHelpDialog');
 const dialog=el('dialog','rb-help-dialog');dialog.id='rbHelpDialog';dialog.setAttribute('aria-labelledby','rbHelpTitle');
 const top=el('div','rb-help-top'),title=el('h2',null,'RentBoss1 Help');title.id='rbHelpTitle';
 const close=button('Close','rb-help-close');top.append(title,close);
 const guide=el('p','rb-help-guide','Automated answers to common questions. This chat can’t see your account, and your questions aren’t sent or saved. Please don’t enter private information.');
 const log=el('div','rb-help-log');log.setAttribute('role','log');log.setAttribute('aria-label','Conversation');log.setAttribute('aria-live','polite');
 const chips=el('div','rb-help-topics');
 const form=el('form','rb-help-form');const question=el('input');question.type='text';question.id='rbHelpQuestion';question.maxLength=250;question.placeholder='Ask a basic question';question.autocomplete='off';question.setAttribute('aria-label','Question for RentBoss1 Help');
 const send=button('Send','rb-help-send');send.type='submit';form.append(question,send);
 function line(label,content,links=[]){
  const bubble=el('div','rb-help-bubble');const who=el('strong',null,label);bubble.append(who,el('p',null,content));
  if(links.length){const list=el('div','rb-help-links');for(const [label,href] of links){const a=el('a',null,label);a.href=href;list.append(a);}bubble.append(list);}
  log.append(bubble);while(log.children.length>14)log.firstElementChild.remove();log.scrollTop=log.scrollHeight;
 }
 function answer(id){
  const topic=helpTopic(id);if(!topic)return;
  line('You',topic.label);line('RentBoss1 Help',topic.answer,topic.links);
 }
 for(const id of suggestedHelp(page)){
  const b=button(helpTopic(id).label,'rb-help-topic');b.onclick=()=>answer(id);chips.append(b);
 }
 form.onsubmit=e=>{
  e.preventDefault();const typed=question.value.trim();if(!typed)return;question.value='';
  const result=resolveHelpQuestion(typed);
  if(result.kind==='private')line('RentBoss1 Help','Please leave out contact information, passwords, and identification or payment numbers. Rephrase the question in general terms.');
  else if(result.kind==='answer'){
   const topic=helpTopic(result.topic);line('You',topic.label);line('RentBoss1 Help',topic.answer,topic.links);
  }else line('RentBoss1 Help','I don’t have an answer for that yet. Try a suggested topic or ask about signing in, applications, leases, screening, maintenance, or paying rent.');
 };
 start.onclick=()=>{if(!dialog.open){dialog.showModal();close.focus();}};
 close.onclick=()=>dialog.close();dialog.onclose=()=>{question.value='';start.focus();};
 line('RentBoss1 Help','Choose a topic below or type a general question.');
 dialog.append(top,guide,log,chips,form);root.append(start,dialog);
}
mountHelpChat();
