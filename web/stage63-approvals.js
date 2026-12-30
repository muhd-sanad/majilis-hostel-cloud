/* Stage 6.3: compact approval list with accessible details dialog. */
(()=>{
 const list=document.getElementById('admin-requests');if(!list)return;
 const overlay=document.createElement('div');overlay.id='hc63-overlay';overlay.hidden=true;
 overlay.innerHTML='<section class="hc63-dialog" role="dialog" aria-modal="true" aria-labelledby="hc63-title" tabindex="-1"><div class="hc63-top"><h2 id="hc63-title">Registration details</h2><button type="button" class="secondary" id="hc63-close" aria-label="Close details">✕ Close</button></div><div id="hc63-content"></div></section>';
 document.body.append(overlay);const content=overlay.querySelector('#hc63-content');let source=null, moved=[],previous=null;
 function close(){if(overlay.hidden)return;for(const node of moved){if(source&&source.isConnected)source.append(node);}moved=[];content.replaceChildren();overlay.hidden=true;document.body.classList.remove('hc63-modal-open');source=null;previous?.focus?.();}
 overlay.querySelector('#hc63-close').onclick=close;
 overlay.addEventListener('click',e=>{if(e.target===overlay)close();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!overlay.hidden)close();});
 function open(item){close();source=item;previous=document.activeElement;const header=item.querySelector('.approval-item-head').cloneNode(true);header.classList.add('hc63-dialog-header');header.querySelector('.hc-request-delete')?.remove();content.append(header);for(const node of Array.from(item.children).filter(n=>n.classList.contains('approval-details')||n.classList.contains('approval-actions')||n.tagName==='BUTTON')){moved.push(node);content.append(node);}overlay.hidden=false;document.body.classList.add('hc63-modal-open');overlay.querySelector('#hc63-close').focus();}
 function decorate(){if(!overlay.hidden&&(!source||!source.isConnected))close();for(const item of list.querySelectorAll('.approval-item:not([data-hc63])')){item.dataset.hc63='1';item.tabIndex=0;item.setAttribute('role','button');item.setAttribute('aria-label','View registration details');const header=item.querySelector('.approval-item-head');if(header){const role=item.querySelector('.approval-details div span');const brief=document.createElement('small');brief.className='hc63-brief';brief.textContent=role?.textContent||'Registration';header.querySelector('div')?.append(brief);
    const originalManage=item.querySelector(':scope > button');
    if(originalManage && item.querySelector('.approval-pill.approved')){
      const manage=document.createElement('button');
      manage.type='button';manage.className='hc63-manage-quick';manage.textContent='Manage';
      manage.setAttribute('aria-label','Manage access for '+(header.querySelector('h3')?.textContent||'user'));
      manage.addEventListener('click',e=>{e.stopPropagation();originalManage.click();});
      header.append(manage);
    }}item.addEventListener('click',e=>{if(e.target.closest('button'))return;open(item);});item.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target===item){e.preventDefault();open(item);}});}}
 new MutationObserver(decorate).observe(list,{childList:true});decorate();
})();
