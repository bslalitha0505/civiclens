var CATS=['Pothole','Garbage','Streetlight','Footpath','Water leak','Road hazard'];
var SEVL=['','Minor','Low','Moderate','High','Dangerous'];
var STAGES=['Pending','In Progress','Fix reported','Resolved'];
if(typeof L==='undefined'){
 var ch=function(){return new Proxy(function(){},{get:function(t,k){return k=='getContainer'?function(){return{style:{}}}:function(){return ch()}},apply:function(){return ch()}})};
 window.L={latLngBounds:function(a,b){return{contains:function(p){return p[0]>=a[0]&&p[0]<=b[0]&&p[1]>=a[1]&&p[1]<=b[1]},pad:function(){return this}}},map:ch,tileLayer:ch,divIcon:function(o){return o},marker:ch};
 document.getElementById('map').innerHTML='<div style="padding:28px;background:#fff;height:100%"><b>The live map couldn’t load.</b><p>Check your internet connection and reload. You can still vote, report issues by choosing a neighbourhood, and open any issue in Google Maps.</p></div>';
}
var BOUNDS=L.latLngBounds([12.80,77.42],[13.18,77.80]);
var issues=[];
var sel=null,mode='board',pin=null,photo=null,nid=8,markers={},pendingDup=null,pinLL=null;
var $=function(s){return document.querySelector(s)};
/* ---- backend connection ---- */
var API=(location.protocol==='file:'||location.port==='5500'||location.port==='5501')?'http://localhost:3000':'';
var VOTER=(function(){try{var v=localStorage.getItem('cl_voter');if(!v){v='v'+Math.random().toString(36).slice(2)+Date.now().toString(36);localStorage.setItem('cl_voter',v)}return v}catch(e){return 'anon'+Math.random().toString(36).slice(2)}})();
function api(path,method,body){return fetch(API+path,{method:method||'GET',headers:{'Content-Type':'application/json','X-Voter':VOTER},body:body?JSON.stringify(body):undefined}).then(function(r){return r.json().then(function(d){if(!r.ok)throw new Error(d.error||'Something went wrong.');return d})})}
function upsert(n){var k=issues.findIndex(function(z){return z.id==n.id});if(k<0)issues.push(n);else issues[k]=n}
function load(){return api('/api/issues').then(function(a){issues=a;render();var m=/^#issue-(\d+)/.exec(location.hash);if(m&&issues.some(function(z){return z.id==m[1]}))select(+m[1],true)}).catch(function(){$('#list').innerHTML='<div class="dupe" role="alert"><b>Can’t reach the CivicLens server.</b><p>Start it with <code>npm start</code> in the project folder, then open <b>http://localhost:3000</b>.</p></div>'})}
function ago(i){var m=Math.floor((Date.now()-i.createdAt)/6e4);if(m<2)return 'just now';if(m<60)return m+' minutes ago';var h=Math.floor(m/60);if(h<24)return h+' hours ago';var d=Math.floor(h/24);if(d<14)return d+' day'+(d>1?'s':'')+' ago';if(d<60)return Math.floor(d/7)+' weeks ago';return Math.floor(d/30)+' months ago'}
function esc(x){return String(x).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function sc(i){var s=50*i.sev/5,v=30*Math.min(1,Math.log(1+i.votes)/Math.log(101)),r=20*Math.min(1,i.reports/5);return{s:s,v:v,r:r,t:Math.round(s+v+r)}}
function col(i){return i.st=='Resolved'?'ok':'v'+i.sev}
function hav(a,b,c,d){var R=6371000,p=Math.PI/180,x=Math.sin((c-a)*p/2),y=Math.sin((d-b)*p/2);return 2*R*Math.asin(Math.sqrt(x*x+Math.cos(a*p)*Math.cos(c*p)*y*y))}
function toast(m){var t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(toast.h);toast.h=setTimeout(function(){t.classList.remove('show')},3000)}
var map=L.map('map',{maxBounds:BOUNDS.pad(.1),maxBoundsViscosity:1,minZoom:11}).setView([12.9716,77.5946],12);
var tl=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Tiles © Esri — Source: Esri, DeLorme, NAVTEQ, USGS · Map data © OpenStreetMap contributors'}).addTo(map);
var fell=false;tl.on('tileerror',function(){if(fell)return;fell=true;map.removeLayer(tl);L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map).on('tileerror',function(){$('#mapNote').hidden=false})});
function icon(i){var c=i.st=='Resolved'?'#17806d':i.sev>=4?'#c8344d':i.sev==3?'#d9822b':'#4f7cac';return L.divIcon({className:'',iconSize:[32,32],iconAnchor:[16,32],html:'<div class="mk'+(sel==i.id?' sel':'')+'" style="background:'+c+'"><span>'+sc(i).t+'</span></div>'})}
function days(i){return Math.floor((Date.now()-i.createdAt)/864e5)}
function overdue(i){return i.st=='Pending'&&days(i)>=14}
function shareUrl(i){return location.href.split('#')[0]+'#issue-'+i.id}
function sorted(){var c=$('#fCat').value,s=$('#fSt').value,q=$('#fQ').value.trim().toLowerCase(),o=$('#fSort').value;
 return issues.filter(function(i){return(!c||i.c==c)&&(!s||i.st==s)&&(!q||(i.t+' '+(i.d||'')).toLowerCase().indexOf(q)>-1)}).sort(function(a,b){
  var r=(b.st!='Resolved')-(a.st!='Resolved');if(r)return r;
  return o=='n'?b.createdAt-a.createdAt:o=='v'?b.votes-a.votes:sc(b).t-sc(a).t})}
function areaOf(i){var b='Other areas',bd=5000;AREAS.forEach(function(a){var k=hav(i.lat,i.lng,a[1],a[2]);if(k<bd){bd=k;b=a[0]}});return b}
function renderInsights(){
 var cats={};CATS.forEach(function(c){cats[c]={o:0,r:0}});
 issues.forEach(function(i){var x=cats[i.c];if(!x)return;if(i.st=='Resolved')x.r++;else x.o++});
 var mx=Math.max(1,Math.max.apply(null,CATS.map(function(c){return cats[c].o+cats[c].r})));
 $('#chart').innerHTML=CATS.map(function(c){var x=cats[c];return '<div class="brow"><span>'+c+'</span><div class="bt" role="img" aria-label="'+c+': '+x.o+' open, '+x.r+' resolved"><i class="bo" style="width:'+(x.o/mx*100)+'%"></i><i class="br" style="width:'+(x.r/mx*100)+'%"></i></div><span class="bn">'+(x.o+x.r)+'</span></div>'}).join('');
 var ar={};issues.forEach(function(i){var a=areaOf(i),z=ar[a]||(ar[a]={n:a,r:0,o:0});if(i.st=='Resolved')z.r++;else z.o++});
 var rows=Object.keys(ar).map(function(k){return ar[k]}).sort(function(a,b){return b.r-a.r||(b.r/(b.r+b.o))-(a.r/(a.r+a.o))||a.o-b.o}).slice(0,5);
 $('#lead').innerHTML=rows.length?rows.map(function(x,n){return '<li><span class="rk">'+(n+1)+'</span><b>'+esc(x.n)+'</b><span class="meta">'+x.r+' resolved · '+x.o+' open</span></li>'}).join(''):'<li class="meta">No issues yet.</li>'}
function life(i){var k=STAGES.indexOf(i.st);return '<div class="life">'+STAGES.map(function(s,n){return '<span class="'+(n<k?'on':n==k?'now':'')+'">'+s+'</span>'}).join('')+'</div>'}
function gmUrl(i){return 'https://www.google.com/maps/dir/?api=1&destination='+i.lat+','+i.lng}
function actions(i){
 var v=i.vols||[],h='';
 if(v.length)h+='<div><b style="color:var(--ink)">Volunteers ('+v.length+'):</b> '+v.map(esc).join(', ')+'</div>';
 if(i.note&&i.st!='Resolved')h+='<div>Update from volunteers: “'+esc(i.note)+'”</div>';
 if(i.st=='Pending'&&(sc(i).t>=60||i.sev>=4))h+='<div class="esc">High priority and still waiting for a volunteer.</div>';
 if(i.sev>=4&&i.st!='Resolved')h+='<div class="esc">Safety first: for hazards like this, mark the spot or warn others. Don’t attempt repairs without proper equipment, and ask the ward office for help if it needs heavy work.</div>';
 if(i.st=='Resolved')return h+'<div>Closed after neighbours confirmed the fix.</div>';
 if(i.st=='Fix reported')return h+'<b style="color:var(--ink)">Is it fixed? ('+(i.conf||0)+' of 2 confirmations)</b><br><button class="btn sm" data-act="yes" data-id="'+i.id+'">Yes, it’s fixed</button> <button class="btn sm ghost" data-act="no" data-id="'+i.id+'">Still broken</button>';
 h+='<div class="vol"><input id="vn'+i.id+'" placeholder="Your name" aria-label="Your name"><button class="btn sm" data-act="vol" data-id="'+i.id+'">I’ll help fix this</button></div>';
 if(v.length)h+='<div class="vol"><input id="vf'+i.id+'" placeholder="What was done? (optional)" aria-label="What was done"><button class="btn sm ghost" data-act="fix" data-id="'+i.id+'">We’ve fixed it</button></div>';
 return h}
function render(){
 var l=sorted();
 $('#list').innerHTML=l.length?l.map(function(i){var p=sc(i),o=sel==i.id;
  return '<div class="it'+(o?' sel':'')+(i.st=='Resolved'?' done':'')+'" data-id="'+i.id+'" tabindex="0">'+
  '<div class="sc '+col(i)+'" title="Priority score">'+(i.st=='Resolved'?'✓':p.t)+'</div><div><h3>'+esc(i.t)+'</h3><div class="meta">'+SEVL[i.sev]+' · '+i.c+' · '+i.st+(overdue(i)?' · <b style="color:var(--rose)">Waiting '+days(i)+' days</b>':'')+'</div></div>'+
  '<button class="vote'+(i.voted?' on':'')+'" data-vote="'+i.id+'" aria-pressed="'+!!i.voted+'"><b>▲ '+i.votes+'</b>'+(i.voted?'Voted':'Upvote')+'</button>'+
  '<div class="mix" title="Severity / votes / reports"><i class="a" style="width:'+p.s+'%"></i><i class="b" style="width:'+p.v+'%"></i><i class="c" style="width:'+p.r+'%"></i></div>'+
  (o?'<div class="det">'+(i.img?'<img src="'+API+i.img+'" alt="Issue photo">':'')+esc(i.d||'')+'<br><em>Score '+p.t+' = severity '+p.s.toFixed(0)+' + votes '+p.v.toFixed(0)+' + reports '+p.r.toFixed(0)+'. '+i.reports+' report'+(i.reports>1?'s':'')+', first seen '+ago(i)+'.</em>'+life(i)+
  actions(i)+'<p><a class="btn sm ghost" target="_blank" rel="noopener" href="'+gmUrl(i)+'">Open in Google Maps</a> <a class="btn sm ghost" target="_blank" rel="noopener" href="https://wa.me/?text='+encodeURIComponent(i.t+' – help get this fixed in Bengaluru: '+shareUrl(i))+'">Share on WhatsApp</a> <button class="btn sm ghost" data-copy="'+i.id+'" type="button">Copy link</button></p>'+'</div>':'')+'</div>'}).join(''):'<p class="meta">No issues match these filters.</p>';
 Object.keys(markers).forEach(function(k){map.removeLayer(markers[k])});markers={};
 l.forEach(function(i){markers[i.id]=L.marker([i.lat,i.lng],{icon:icon(i),title:i.t}).addTo(map).on('click',function(){select(i.id,true)})});
 var o=issues.filter(function(i){return i.st!='Resolved'});
 $('#stats').innerHTML='<span><b>'+o.length+'</b> open</span><span><b>'+o.filter(function(i){return i.sev>=4}).length+'</b> high or dangerous</span><span><b>'+issues.filter(function(i){return i.st=='Resolved'}).length+'</b> resolved</span>';
 renderInsights();
}
function select(id,scroll){
 sel=sel==id&&!scroll?null:id;render();
 var i=issues.find(function(z){return z.id==sel});
 if(i){map.flyTo([i.lat,i.lng],15);var el=document.querySelector('.it[data-id="'+i.id+'"]');if(el&&scroll)el.scrollIntoView({block:'nearest'});
  $('#dir').innerHTML='<h3>'+esc(i.t)+'</h3><p class="meta">Open the exact location in Google Maps for directions from where you are.</p><a class="btn" target="_blank" rel="noopener" href="'+gmUrl(i)+'">Open in Google Maps</a>'}
 else $('#dir').innerHTML='<h3>Find it on Google Maps</h3><p class="meta">Select an issue to open its exact location in Google Maps.</p>'}
function inB(lat,lng){return BOUNDS.contains([lat,lng])}
function locate(cb){if(!navigator.geolocation){toast('Location isn’t available in this browser.');return}
 navigator.geolocation.getCurrentPosition(function(p){var a=p.coords.latitude,b=p.coords.longitude;if(!inB(a,b)){toast('You appear to be outside Bengaluru. Enter a starting point instead.');return}cb({lat:a,lng:b,label:'My location'})},function(){toast('Couldn’t get your location. Allow access or type a starting point.')})}
function geocode(q,cb){if(!q.trim()){toast('Type a place in Bengaluru first.');return}
 fetch('https://photon.komoot.io/api/?limit=1&bbox=77.42,12.80,77.80,13.18&q='+encodeURIComponent(q+' Bengaluru')).then(function(r){return r.json()}).then(function(a){
  var f=a.features&&a.features[0];if(!f){toast('No match in Bengaluru. Try a nearby landmark or road name.');return}cb({lat:f.geometry.coordinates[1],lng:f.geometry.coordinates[0],label:q})}).catch(function(){toast('Search failed. Check your connection, or pick a neighbourhood instead.')})}
/* reporting */
function view(m){mode=m;$('#vBoard').hidden=m!='board';$('#vReport').hidden=m!='report';map.getContainer().style.cursor=m=='report'?'crosshair':'';}
function setPin(lat,lng){
 if(!inB(lat,lng)){toast('CivicLens covers Bengaluru only. Place the pin inside the city.');return}
 pinLL={lat:lat,lng:lng};
 if(!pin){pin=L.marker([lat,lng],{draggable:true}).addTo(map).on('dragend',function(){var p=pin.getLatLng();if(!inB(p.lat,p.lng)){toast('Keep the pin inside Bengaluru.');return}pinLL={lat:p.lat,lng:p.lng};rev(p.lat,p.lng)})}else pin.setLatLng([lat,lng]);
 rev(lat,lng)}
function rev(lat,lng){$('#pinInfo').textContent='Pin at '+lat.toFixed(5)+', '+lng.toFixed(5)+'. Looking up address…';
 fetch('https://photon.komoot.io/reverse?lat='+lat+'&lon='+lng).then(function(r){return r.json()}).then(function(d){var f=d.features&&d.features[0],q=f&&f.properties,n=q?[q.name,q.street,q.district||q.locality,q.city].filter(Boolean).join(', '):'';$('#pinInfo').textContent='Pin: '+(n||lat.toFixed(5)+', '+lng.toFixed(5))}).catch(function(){$('#pinInfo').textContent='Pin at '+lat.toFixed(5)+', '+lng.toFixed(5)})}
map.on('click',function(e){if(mode=='report')setPin(e.latlng.lat,e.latlng.lng)});
function formMsg(m){$('#dupe').innerHTML='<div class="dupe" role="alert" style="border-color:var(--rose)">'+esc(m)+'</div>'}
function reset(){pin&&map.removeLayer(pin);pin=null;pinLL=null;photo=null;$('#area').value='';$('#ttl').value=$('#dsc').value=$('#ph').value=$('#em').value='';$('#prev').innerHTML='';$('#dupe').innerHTML='';$('#aiOut').innerHTML='';$('#pinInfo').textContent='No pin yet. Click the map to place it, then drag to adjust.'}
function add(){var p=pinLL,em=$('#em').value.trim();
 api('/api/issues','POST',{t:$('#ttl').value.trim(),c:$('#cat').value,sev:+$('#sev').value,lat:p.lat,lng:p.lng,d:$('#dsc').value.trim(),photo:photo,email:em}).then(function(n){upsert(n);reset();view('board');render();select(n.id,true);toast('Reported. Your issue is now on the board.'+(em?' We’ll email you status updates.':''))}).catch(function(er){formMsg(er.message)})}
$('#submit').onclick=function(){
 if(!$('#ttl').value.trim()){formMsg('Add a short title so neighbours know what the problem is.');$('#ttl').focus();return}
 if(!pinLL){formMsg('Choose a neighbourhood or place the pin on the map so neighbours know where the problem is.');return}
 var p=pinLL,c=$('#cat').value,d=null,best=1e9;
 issues.forEach(function(i){var k=hav(i.lat,i.lng,p.lat,p.lng);if(i.c==c&&i.st!='Resolved'&&k<150&&k<best){best=k;d=i}});
 if(!d){add();return}
 pendingDup=d;
 $('#dupe').innerHTML='<div class="dupe"><b>Already reported about '+Math.round(best)+' m away</b><p>“'+esc(d.t)+'” has '+d.votes+' votes. Adding your support raises its priority instead of splitting attention.</p><button class="btn" id="merge" type="button">Support the existing issue</button> <button class="btn ghost" id="newone" type="button">This is a different issue</button></div>';
 $('#merge').onclick=function(){api('/api/issues/'+d.id+'/support','POST').then(function(n){upsert(n);reset();view('board');render();select(n.id,true);toast('Merged into the existing issue.')}).catch(function(er){formMsg(er.message)})};
 $('#newone').onclick=add};
var AREAS=[['Majestic',12.9767,77.5713],['MG Road',12.9757,77.6068],['Indiranagar',12.9784,77.6408],['Koramangala',12.9352,77.6245],['HSR Layout',12.9116,77.6389],['BTM Layout',12.9166,77.6101],['Jayanagar',12.9308,77.5838],['JP Nagar',12.9063,77.5857],['Banashankari',12.9255,77.5468],['Rajajinagar',12.9918,77.5528],['Malleshwaram',13.0035,77.5646],['Hebbal',13.0358,77.5970],['Yelahanka',13.1007,77.5963],['Bellandur',12.9304,77.6784],['Marathahalli',12.9569,77.7011],['Whitefield',12.9698,77.7500],['Electronic City',12.8452,77.6602]];
$('#area').innerHTML='<option value="">Choose a neighbourhood…</option>'+AREAS.map(function(a,i){return'<option value="'+i+'">'+a[0]+'</option>'}).join('');
$('#area').onchange=function(){if(this.value==='')return;var a=AREAS[this.value];setPin(a[1],a[2]);map.flyTo([a[1],a[2]],15)};
$('#findAddr').onclick=function(){geocode($('#addr').value,function(p){setPin(p.lat,p.lng);map.flyTo([p.lat,p.lng],17)})};
$('#addr').onkeydown=function(e){if(e.key=='Enter')$('#findAddr').click()};
$('#useLoc').onclick=function(){locate(function(p){setPin(p.lat,p.lng);map.flyTo([p.lat,p.lng],17)})};
$('#ph').onchange=function(){var f=this.files[0];photo=null;$('#prev').innerHTML='';if(!f)return;var r=new FileReader();r.onload=function(){var im=new Image();im.onload=function(){var s=Math.min(1,1280/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.round(im.width*s);c.height=Math.round(im.height*s);c.getContext('2d').drawImage(im,0,0,c.width,c.height);photo=c.toDataURL('image/jpeg',.8);$('#prev').innerHTML='<img src="'+photo+'" alt="Photo preview" style="max-width:160px;border-radius:6px;margin-top:6px">'};im.src=r.result};r.readAsDataURL(f)};
$('#goReport').onclick=$('#topReport').onclick=function(e){e.preventDefault();view('report');window.scrollTo({top:0})};
$('#cancel').onclick=function(){reset();view('board')};
/* board events */
document.addEventListener('click',function(e){
 var cp=e.target.closest('[data-copy]');if(cp){var u=shareUrl({id:cp.dataset.copy});(navigator.clipboard?navigator.clipboard.writeText(u):Promise.reject()).then(function(){toast('Link copied.')}).catch(function(){toast(u)});return}
 var v=e.target.closest('[data-vote]');if(v){var i=issues.find(function(z){return z.id==v.dataset.vote});api('/api/issues/'+i.id+'/vote','POST',{on:!i.voted}).then(function(n){upsert(n);render()}).catch(function(er){toast(er.message)});return}
 var a=e.target.closest('[data-act]');
 if(a){var j=issues.find(function(z){return z.id==a.dataset.id}),k=a.dataset.act,req,ok;
  if(k=='vol'){var nm=($('#vn'+j.id).value||'').trim();if(!nm){toast('Enter your name to volunteer.');return}req=api('/api/issues/'+j.id+'/volunteer','POST',{name:nm});ok=function(){toast('Thanks, '+nm+'. You’re now a volunteer on this issue.')}}
  else if(k=='fix'){req=api('/api/issues/'+j.id+'/fix','POST',{note:($('#vf'+j.id).value||'').trim()});ok=function(){toast('Fix reported. Neighbours can now confirm it.')}}
  else if(k=='yes'){req=api('/api/issues/'+j.id+'/confirm','POST',{ok:true});ok=function(n){toast(n.st=='Resolved'?'Confirmed by neighbours. Issue resolved.':'1 of 2 confirmations received.')}}
  else{req=api('/api/issues/'+j.id+'/confirm','POST',{ok:false});ok=function(){toast('Reopened at its previous priority.')}}
  req.then(function(n){upsert(n);render();ok(n)}).catch(function(er){toast(er.message)});return}
 var c=e.target.closest('.it');if(c&&!e.target.closest('button,input,a'))select(+c.dataset.id)});
document.addEventListener('keydown',function(e){if((e.key=='Enter'||e.key==' ')&&e.target.matches('.it')){e.preventDefault();e.target.click()}});
$('#fCat').innerHTML='<option value="">All categories</option>'+CATS.map(function(c){return'<option>'+c+'</option>'}).join('');
$('#cat').innerHTML=CATS.map(function(c){return'<option>'+c+'</option>'}).join('');
$('#fCat').onchange=$('#fSt').onchange=$('#fSort').onchange=render;$('#fQ').oninput=render;
/* AI severity suggestion */
$('#aiBtn').onclick=function(){
 var t=$('#ttl').value.trim();if(!t){formMsg('Type a short title first so the AI knows what to rate.');$('#ttl').focus();return}
 var b=this;b.disabled=true;$('#aiOut').innerHTML='<div class="ai">Analysing…</div>';
 api('/api/predict','POST',{t:t,d:$('#dsc').value.trim(),c:$('#cat').value,photo:photo}).then(function(r){
  $('#sev').value=r.sev;$('#dupe').innerHTML='';
  $('#aiOut').innerHTML='<div class="ai"><b>'+(r.source=='ai'?'AI suggests':'Estimate')+': '+SEVL[r.sev]+' ('+r.sev+'/5)</b><br>'+esc(r.reason)+'<br><span class="meta">'+(r.source=='ai'?'Powered by Claude. ':'Rule-based estimate. ')+'Severity set above. You can change it before submitting.</span></div>'
 }).catch(function(er){$('#aiOut').innerHTML='<div class="ai">'+esc(er.message)+'</div>'}).then(function(){b.disabled=false})};
/* export for ward offices */
$('#exportCsv').onclick=function(){
 var rows=[['ID','Title','Category','Severity','Priority score','Votes','Reports','Status','Volunteers','Latitude','Longitude','Google Maps','Reported']];
 sorted().forEach(function(i){rows.push([i.id,i.t,i.c,SEVL[i.sev],sc(i).t,i.votes,i.reports,i.st,(i.vols||[]).join('; '),i.lat,i.lng,'https://www.google.com/maps?q='+i.lat+','+i.lng,new Date(i.createdAt).toISOString().slice(0,10)])});
 var csv=rows.map(function(r){return r.map(function(x){var s=String(x);if(/^[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}).join(',')}).join('\r\n');
 var a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv'}));a.download='civiclens-issues.csv';a.click();toast('Exported '+(rows.length-1)+' issues.')};
$('#list').innerHTML='<p class="meta">Loading issues…</p>';
load();