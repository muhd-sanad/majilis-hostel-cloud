(()=>{
const cap=window.Capacitor;
const native=cap?.isNativePlatform?.()===true||['android','ios'].includes(cap?.getPlatform?.());
const narrow=window.matchMedia('(max-width: 899px)');
const dash=document.getElementById('dashboard'), side=document.getElementById('hc-desktop-sidebar');if(!dash||!side)return;
const bar=document.createElement('nav');bar.id='hc-native-nav';bar.setAttribute('aria-label','App navigation');bar.hidden=true;
const paths=['M3 10l9-7 9 7v11h-6v-7H9v7H3Z','M4 5h16v16H4ZM8 2v6m8-6v6M4 10h16m-12 5 3 3 5-5','M3 7h17l-4-4m4 4-4 4M21 17H4l4-4m-4 4 4 4','M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z','M4 6h16M4 12h16M4 18h16'];
const labels=['Home','Attendance','Leaves','Cloud AI','More'];
const sheet=document.createElement('dialog');sheet.id='hc-native-more';sheet.setAttribute('aria-label','More services');sheet.innerHTML='<header><strong>More services</strong><button type="button" aria-label="Close">×</button></header><div></div>';document.body.append(bar,sheet);sheet.querySelector('header button').onclick=()=>sheet.close();
const links=()=>[...side.querySelectorAll('button.hc-side-link')].filter(b=>!b.hidden);
const find=t=>links().find(b=>b.textContent.trim()===t);
let active=0;const tabs=labels.map((label,i)=>{const b=document.createElement('button');b.type='button';b.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[i]}"/></svg><span>${label}</span>`;b.onclick=()=>go(i);bar.append(b);return b;});
function select(i){active=i;tabs.forEach((b,j)=>{b.classList.toggle('selected',i===j);if(i===j)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});}
function closeAI(){document.querySelector('#hc-ai-panel:not([hidden]) [data-close]')?.click();}
function more(){const list=sheet.querySelector('div');list.replaceChildren();for(const source of links()){const b=document.createElement('button');b.type='button';b.textContent=source.textContent.trim();b.onclick=()=>{sheet.close();source.click();};list.append(b);}sheet.showModal();}
function go(i){if(i!==3)closeAI();if(i===0){if(typeof window.hcGoDashboard==='function')window.hcGoDashboard();else{find('Overview')?.click();document.getElementById('refresh-account')?.click();}}else if(i===1||i===2){const source=find(i===1?'Attendance':'Leave & Movement');if(!source){more();select(4);return;}source.click();}else if(i===3){const launch=document.querySelector('.hc-ai-launch');if(launch&&launch.getAttribute('aria-expanded')!=='true')launch.click();}else more();select(i);}
function sync(){const on=native&&dash.classList.contains('active')&&!!document.body.dataset.hcDashboardRole;bar.hidden=!on;document.body.classList.toggle('hc-native-nav-on',on);if(!on){if(sheet.open)sheet.close();select(0);return;}side.classList.remove('hc-menu-open');document.getElementById('hc-side-menu')?.setAttribute('aria-expanded','false');tabs[1].hidden=!find('Attendance');tabs[2].hidden=!find('Leave & Movement');tabs[3].hidden=!!document.querySelector('.hc-ai-root')?.hidden||!document.querySelector('.hc-ai-launch');if(tabs[active].hidden)select(0);}
let queued=false;function schedule(){if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;sync();});}new MutationObserver(schedule).observe(dash,{attributes:true,attributeFilter:['class','hidden'],subtree:true,childList:true});new MutationObserver(schedule).observe(side,{attributes:true,attributeFilter:['hidden'],subtree:true});new MutationObserver(schedule).observe(document.body,{attributes:true,attributeFilter:['data-hc-dashboard-role']});const ai=document.querySelector('.hc-ai-root');if(ai)new MutationObserver(schedule).observe(ai,{attributes:true,attributeFilter:['hidden'],subtree:true});narrow.addEventListener('change',schedule);window.addEventListener('resize',schedule);select(0);sync();
})();
