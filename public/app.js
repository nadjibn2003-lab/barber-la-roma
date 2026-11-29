// المرحلة الأولى: واجهات PWA. ربط Firebase والمصادقة الآمنة يتم بعد إنشاء مشروع Firebase.
const $=id=>document.getElementById(id);
const screens=['landing','auth','customer','adminLogin','admin'];
function show(id){screens.forEach(x=>$(x).classList.toggle('hidden',x!==id))}
$('toAuth').onclick=()=>show('auth');$('adminEntry').onclick=()=>show('adminLogin');
document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>show(b.dataset.go));
$('registerTab').onclick=()=>{ $('registerForm').classList.remove('hidden');$('loginForm').classList.add('hidden');$('registerTab').classList.add('active');$('loginTab').classList.remove('active')};
$('loginTab').onclick=()=>{ $('loginForm').classList.remove('hidden');$('registerForm').classList.add('hidden');$('loginTab').classList.add('active');$('registerTab').classList.remove('active')};
$('registerForm').onsubmit=e=>{e.preventDefault();$('authMsg').textContent='واجهة التسجيل جاهزة. يلزم ربط خدمة تحقق الهاتف والخادم الآمن قبل إنشاء حساب حقيقي.'};
$('loginForm').onsubmit=e=>{e.preventDefault();$('authMsg').textContent='سيتم تفعيل تسجيل الدخول بعد ربط قاعدة البيانات والتحقق من رقم الهاتف.'};
$('adminForm').onsubmit=e=>{e.preventDefault();$('adminMsg').textContent='لوحة الإدارة محمية وستُفعّل بعد إنشاء حساب المدير في Firebase.'};
const d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());$('date').min=d.toISOString().slice(0,10);
$('date').onchange=()=>{let opts='<option value="">اختر الساعة</option>';for(let h=9;h<20;h++)for(let m of [0,30])opts+=`<option>${String(h).padStart(2,'0')}:${m?'30':'00'}</option>`;$('time').innerHTML=opts};
$('bookingForm').onsubmit=e=>{e.preventDefault();$('bookingMsg').textContent='نموذج الحجز جاهز، وسيتم إرسال الطلب بعد ربط Firebase.'};
$('customerLogout').onclick=()=>show('landing');$('adminLogout').onclick=()=>show('landing');
if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js');
let installPrompt;$('install').classList.add('hidden');window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('install').classList.remove('hidden')});$('install').onclick=async()=>{if(installPrompt){installPrompt.prompt();installPrompt=null}};
