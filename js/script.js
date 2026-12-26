const nav = document.querySelector('.nav');
const menu = document.querySelector('.menu-toggle');
menu?.addEventListener('click', () => { const open = nav.classList.toggle('open'); menu.setAttribute('aria-expanded', String(open)); });
document.querySelectorAll('.nav a').forEach(link => link.addEventListener('click', () => { nav.classList.remove('open'); menu?.setAttribute('aria-expanded','false'); }));
const observer = new IntersectionObserver(entries => { entries.forEach(entry => { if(entry.isIntersecting){ entry.target.classList.add('visible'); observer.unobserve(entry.target); } }); }, {threshold:.12});
document.querySelectorAll('.reveal').forEach(el => observer.observe(el));
const slider=document.getElementById('serviceSlider'), prev=document.querySelector('.slider-btn.prev'), next=document.querySelector('.slider-btn.next'), dots=document.getElementById('serviceDots');
function cardStep(){const card=slider?.querySelector('.service-card');return card?card.getBoundingClientRect().width+16:300;}
prev?.addEventListener('click',()=>slider.scrollBy({left:-cardStep(),behavior:'smooth'})); next?.addEventListener('click',()=>slider.scrollBy({left:cardStep(),behavior:'smooth'}));
if(slider&&dots){const cards=[...slider.querySelectorAll('.service-card')];const dotCount=Math.max(1,Math.ceil(cards.length/2));dots.innerHTML=Array.from({length:dotCount},(_,i)=>`<span class="${i===0?'active':''}"></span>`).join('');slider.addEventListener('scroll',()=>{const index=Math.min(dotCount-1,Math.round(slider.scrollLeft/(cardStep()*2)));dots.querySelectorAll('span').forEach((d,i)=>d.classList.toggle('active',i===index));});}

// Portfolio category filtering
const filterButtons=[...document.querySelectorAll('.filter-btn')];
const filterItems=[...document.querySelectorAll('.filter-item')];
filterButtons.forEach(button=>button.addEventListener('click',()=>{
  const filter=button.dataset.filter;
  filterButtons.forEach(b=>{b.classList.toggle('active',b===button); b.setAttribute('aria-pressed',b===button?'true':'false');});
  filterItems.forEach(item=>{item.classList.toggle('is-hidden',filter!=='all' && item.dataset.category!==filter);});
}));
filterButtons.forEach(b=>b.setAttribute('aria-pressed',b.classList.contains('active')?'true':'false'));

// Open service / project form values from query parameters when present.
const params=new URLSearchParams(window.location.search);
const serviceField=document.getElementById('service');
if(serviceField && params.get('service')) serviceField.value=params.get('service');

// Improve keyboard visibility for details/interactive cards.
document.querySelectorAll('details summary').forEach(summary=>summary.setAttribute('tabindex','0'));

// Server-backed project enquiry form
(function(){
  const form=document.getElementById('contactForm');
  if(!form) return;
  const status=document.getElementById('formStatus');
  form.addEventListener('submit', async function(e){
    e.preventDefault();
    status.textContent='Sending enquiry…';
    const button=form.querySelector('button[type="submit"]');
    button.disabled=true;
    try{
      const data=Object.fromEntries(new FormData(form).entries());
      const res=await fetch('/api/contact',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(data)});
      const json=await res.json().catch(()=>({}));
      if(!res.ok) throw new Error(json.error||'Please check the form and try again.');
      status.textContent=json.message||'Thank you. Your enquiry has been received.';
      form.reset();
    }catch(err){status.textContent=err.message||'Something went wrong. Please try again.'}
    finally{button.disabled=false}
  });
})();

// Deadline field: open the calendar on click and block past dates
(()=>{
  const d=document.querySelector('input[type="date"]#deadline');
  if(!d) return;
  const n=new Date();
  d.min=new Date(n.getTime()-n.getTimezoneOffset()*60000).toISOString().slice(0,10);
  d.addEventListener('click',()=>{try{d.showPicker()}catch{}});
})();
