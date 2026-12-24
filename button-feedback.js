/* Delegated feedback also covers controls added dynamically after page load.
 * Never delay, intercept, repeat or perform a button's real action. */
(() => {
 const selector='button,input[type=button],input[type=submit],input[type=reset],a[href],[role=button],[role=tab],summary';
 const timers=new WeakMap();
 document.addEventListener('click',event=>{
  const target=event.target instanceof Element?event.target.closest(selector):null;
  if(!target||target.matches(':disabled,[aria-disabled=true]')||target.closest('[inert]'))return;
  target.setAttribute('data-rb-press','');
  clearTimeout(timers.get(target));
  timers.set(target,setTimeout(()=>{target.removeAttribute('data-rb-press');timers.delete(target);},220));
 },{capture:true,passive:true});
})();
