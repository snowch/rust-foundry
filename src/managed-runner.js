import {loadCompiler,releaseCompiler,configureCompiler,observeCompiler,compilerStatus} from './compiler.js';
import {mountRuntimeRecovery} from './runtime-recovery.mjs';
const choices=[5,15,30,60],idleKey='rust-foundry:runner-idle',introKey='rust-foundry:runner-intro:1';
let runLabel='Run example',minutes=30,ack=false,lastUse=0,timer,origin,previousPhase;
try{const saved=Number(localStorage.getItem(idleKey));if(choices.includes(saved))minutes=saved;ack=localStorage.getItem(introKey)==='1';}catch{}
const button=document.getElementById('code-runner-open'),summary=document.getElementById('runner-summary');
const availability=document.createElement('p');availability.className='lab-header-announcement';availability.setAttribute('role','status');document.body.append(availability);
const dialog=document.createElement('dialog');dialog.id='code-runner-dialog';dialog.setAttribute('aria-labelledby','runner-title');
dialog.innerHTML=`<div class="runner-heading"><h2 id="runner-title">Code runner</h2><button type="button" data-close>Close</button></div><p data-state role="status">Click Run in a lesson to start the code runner automatically.</p><dl class="runner-measures"><div><dt><abbr title="WebAssembly">WASM</abbr> memory allocated</dt><dd data-memory>0.0 MiB</dd></div><div><dt>Last compile and run</dt><dd data-timing>No completed run</dd></div></dl><p class="runner-measure-note">The runner does not report its WASM allocation while active. Other browser memory is excluded. Time includes compilation and execution, excluding toolchain preparation.</p><label class="runner-timeout" for="runner-idle">Keep ready between runs<select id="runner-idle" aria-describedby="runner-idle-help">${choices.map(n=>`<option value="${n}">${n} minutes</option>`).join('')}</select></label><p class="runner-setting-note" id="runner-idle-help">Frees memory after this time without a run. Saved in this browser.</p><div class="runner-actions"><button type="button" data-start>Start code runner</button><button type="button" data-stop hidden>Free memory</button></div><p class="runner-setting-note">Stopping keeps your code, results and saved TinyDB files. TinyDB statements use a smaller program and do not need the full compiler.</p>`;document.body.append(dialog);
// Runner settings are a dismissible, nonmodal panel. Keep introductions and recovery modal.
function mountRunnerPanel(button,dialog){
 dialog.classList.add('code-runner-panel');
 button.setAttribute('aria-controls',dialog.id);button.setAttribute('aria-expanded','false');
 const fit=()=>{if(!dialog.open)return;const anchor=button.getBoundingClientRect(),height=window.visualViewport?.height??innerHeight;dialog.style.top=Math.min(anchor.bottom+8,Math.max(8,height-dialog.offsetHeight-8))+'px';dialog.style.left=Math.max(8,Math.min(anchor.right-dialog.offsetWidth,innerWidth-dialog.offsetWidth-8))+'px';};
 let returnFocus=button;
 const close=(restore=false)=>{if(dialog.open)dialog.close();button.setAttribute('aria-expanded','false');if(restore)(returnFocus?.isConnected?returnFocus:button).focus({preventScroll:true});};
 const open=()=>{if(dialog.open)return;returnFocus=document.activeElement===document.body||document.activeElement.closest('dialog:not([open])')?button:document.activeElement;dialog.show();button.setAttribute('aria-expanded','true');fit();dialog.querySelector('[data-close]').focus({preventScroll:true});};
 dialog.addEventListener('close',()=>button.setAttribute('aria-expanded','false'));
 document.addEventListener('pointerdown',event=>{if(dialog.open&&!dialog.contains(event.target)&&!button.contains(event.target))close();});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&dialog.open&&!document.querySelector('dialog:modal')){event.preventDefault();close(dialog.contains(document.activeElement));}});
 addEventListener('resize',fit);addEventListener('scroll',fit,{passive:true});addEventListener('hashchange',()=>close());
 if(typeof ResizeObserver==='function')new ResizeObserver(fit).observe(dialog);
 return {open,close,toggle:()=>dialog.open?close(true):open()};
}
const panel=mountRunnerPanel(button,dialog);
const intro=document.createElement('dialog');intro.id='runner-intro';intro.setAttribute('aria-labelledby','runner-intro-title');intro.innerHTML='<h2 id="runner-intro-title">Code runs on your device</h2><p>The Rust compiler and your program use this device’s CPU and memory. The prepared compiler stays ready between lessons and the Rust editor so later runs start faster.</p><p data-time></p><p>Use <strong>Code runner</strong> in the header to change the time or free memory sooner. Your code, results and saved workspace files are kept.</p><button class="primary" type="button" data-continue>Continue run</button><button type="button" data-settings>Runner settings</button>';document.body.append(intro);
// Remember the initiating control before it becomes disabled or focus moves.
document.addEventListener('click',event=>{if(window.rustFoundryApp?.isBusy())return;const control=event.target.closest?.('#run,#db-run,.inline-controls .primary,#code-runner-dialog [data-start]');if(control)runLabel=control.matches('[data-start]')?'Start runner in Code runner':control.textContent.trim();},true);
document.addEventListener('keydown',event=>{if(window.rustFoundryApp?.isBusy())return;if((event.ctrlKey||event.metaKey)&&event.key==='Enter'){const mode=event.target.closest?.('.inline-runner')?.dataset.mode;if(!mode&&document.getElementById('database-view').hidden&&document.getElementById('practice-view').hidden)return;runLabel=mode==='exercise'?'Run checks':mode==='reference'?'Run reference':mode?'Run example':!document.getElementById('database-view').hidden?'Run statements':'Run code';}},true);
const recovery=mountRuntimeRecovery({save:()=>window.rustFoundryState.save(),beforeOpen(){const focus=intro.open?origin:dialog.open?button:document.activeElement;if(intro.open)intro.close('cancel');if(dialog.open)dialog.close();return focus;},runLabel:()=>runLabel});
function acknowledge(){ack=true;try{localStorage.setItem(introKey,'1');}catch{}}
function beforeStart({signal,explicit}){
 if(explicit){acknowledge();return Promise.resolve();}if(ack)return Promise.resolve();
 origin=document.activeElement;intro.querySelector('[data-time]').textContent=`It is released after ${minutes} minutes without a run.`;intro.returnValue='';intro.showModal();
 return new Promise((resolve,reject)=>{
  const abort=()=>{if(intro.open)intro.close('cancel');};
  const close=()=>{signal?.removeEventListener('abort',abort);if(intro.returnValue==='continue'&&!signal?.aborted){acknowledge();resolve();}else reject(new DOMException('Run cancelled.','AbortError'));};
  signal?.addEventListener('abort',abort,{once:true});intro.addEventListener('close',close,{once:true});if(signal?.aborted)abort();
 });
}
function render(state=compilerStatus()){
 summary.textContent=state.phase;dialog.querySelector('[data-state]').textContent=state.phase==='Stopped'?'Click Run in a lesson to start the code runner automatically.':state.phase;
 const category=state.phase==='Could not start'||!crossOriginIsolated?'unavailable':state.loading||state.active?'busy':state.ready?'ready':'neutral';
 const label={ready:'ready',busy:'busy',neutral:'not initialised',unavailable:'unavailable'}[category];if(button.dataset.runnerStatus!==category){button.dataset.runnerStatus=category;button.setAttribute('aria-label','Code runner: '+label);button.title='Code runner: '+label;availability.textContent='Code runner: '+label;}
 dialog.querySelector('[data-memory]').textContent=state.active||state.loading||state.ready?'Unavailable':'0.0 MiB';dialog.querySelector('[data-timing]').textContent=state.lastRunMs==null?'No completed run':(state.lastRunMs/1000).toFixed(1)+' s';
 dialog.querySelector('[data-start]').hidden=state.ready||state.loading||state.active>0||state.phase==='Starting';dialog.querySelector('[data-start]').disabled=!crossOriginIsolated||state.loading||state.active>0||state.phase==='Starting';
 dialog.querySelector('[data-stop]').hidden=!state.ready&&!state.loading&&!state.active;dialog.querySelector('[data-stop]').textContent=state.active?'Stop run':state.loading?'Stop startup':'Free memory';
 clearTimeout(timer);if(state.ready&&!state.loading&&!state.active){if(previousPhase!=='Ready')lastUse=Date.now();timer=setTimeout(checkIdle,Math.max(10,minutes*60000-(Date.now()-lastUse)));}previousPhase=state.phase;
}
function free(reason='Stopped'){
 if(intro.open)intro.close('cancel');window.rustFoundryApp?.stopAll();releaseCompiler();window.rustFoundryApp?.releaseCaches();clearTimeout(timer);summary.textContent=reason;dialog.querySelector('[data-state]').textContent=reason==='Stopped'?'Click Run in a lesson to start the code runner automatically.':reason;
}
function checkIdle(){const state=compilerStatus();if(!state.ready||state.loading||state.active)return;const left=minutes*60000-(Date.now()-lastUse);if(left<=0)free('Stopped after inactivity');else{clearTimeout(timer);timer=setTimeout(checkIdle,left);}}
configureCompiler({beforeStart,failure:()=>recovery.open()});observeCompiler(render);render();
button.onclick=()=>{origin=button;render();panel.toggle();};dialog.querySelector('[data-close]').onclick=()=>panel.close(true);
dialog.querySelector('[data-start]').onclick=async()=>{try{await loadCompiler({explicit:true});}catch(error){if(error.name!=='AbortError')recovery.open();}};
dialog.querySelector('[data-stop]').onclick=()=>free();
dialog.querySelector('#runner-idle').value=String(minutes);dialog.querySelector('#runner-idle').onchange=event=>{minutes=Number(event.target.value);try{localStorage.setItem(idleKey,String(minutes));dialog.querySelector('#runner-idle-help').textContent='Frees memory after this time without a run. Saved in this browser.';}catch{dialog.querySelector('#runner-idle-help').textContent='Applies to this tab. The browser could not save this setting.';}checkIdle();};
intro.addEventListener('cancel',event=>{event.preventDefault();intro.close('cancel');origin?.focus();});intro.querySelector('[data-continue]').onclick=()=>intro.close('continue');intro.querySelector('[data-settings]').onclick=()=>{intro.close('cancel');panel.open();};
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')checkIdle();});addEventListener('pagehide',()=>free());
window.rustFoundryRunner={free,recovery,status:compilerStatus,get introOpen(){return intro.open;}};
