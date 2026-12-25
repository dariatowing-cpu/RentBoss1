import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {helpTopics,helpTopic,suggestedHelp,resolveHelpQuestion} from '../help-chat-answers.mjs';
const paths=["index.html","login.html","register.html","property.html","tenant.html","landlord.html","admin.html"];
test('finds supported help topics and never invents unsupported answers',()=>{
 const pairs=[['How do I apply for this apartment?','application'],['My account is pending','approval'],['Can’t sign in','forgot'],['How do I sign my lease?','lease'],['Where can I pay rent?','payments'],['See my background check','screening'],['How do I message my landlord?','message'],['My shower needs a repair','maintenance'],['How do I list a property?','listing']];
 for(const [q,t] of pairs)assert.deepEqual(resolveHelpQuestion(q),{kind:'answer',topic:t},q);
 assert.deepEqual(resolveHelpQuestion('Tell me the weather'),{kind:'unknown'});assert.equal(resolveHelpQuestion('  '),null);
 assert.equal(helpTopic('constructor'),null);
});
test('does not process common personal information or credential assignments',()=>{
 for(const text of ['card 4111 1111 1111 1111','foo@example.test','password: sample','111-22-3333'])assert.deepEqual(resolveHelpQuestion(text),{kind:'private'});
});
test('all entry pages load help independently of login, and answers link only to real local pages',()=>{
 for(const path of paths){
  const h=readFileSync(new URL('../'+path,import.meta.url),'utf8');
  assert.match(h,/<link rel="stylesheet" href="help-chat\.css\?v=1">/);
  assert.match(h,/<script type="module" src="help-chat\.mjs\?v=1"><\/script>/);
  assert.ok(suggestedHelp(path).every(x=>helpTopics.includes(x)));
 }
 for(const id of helpTopics)for(const [,url] of helpTopic(id).links){
  const [page,hash]=url.split('#');assert.ok(paths.includes(page));
  const h=readFileSync(new URL('../'+page,import.meta.url),'utf8');if(hash)assert.match(h,new RegExp('id=["\\x27]'+hash+'["\\x27]'));
 }
 const js=readFileSync(new URL('../help-chat.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(js,/\bfetch\s*\(|localStorage|sessionStorage|innerHTML|supabase/);
});
