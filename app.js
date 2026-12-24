import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc, addDoc, collection, getDocs, query, where, orderBy, serverTimestamp, updateDoc, deleteDoc } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-storage.js';
import { firebaseConfig, notificationEndpoint, ADMIN_EMAIL } from './firebase-config.js';

const $ = (s) => document.querySelector(s);
const appReady = firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith('PASTE_') && firebaseConfig.projectId !== 'YOUR_PROJECT_ID';
let auth, db, storage, currentUser = null, isAdmin = false;
const safe = (v='') => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const toast = (msg) => { const el=$('#toast'); el.textContent=msg; el.classList.add('show'); setTimeout(()=>el.classList.remove('show'),3200); };
const showModal = (name) => $('#'+name+'Modal').classList.remove('hidden');
const hideModal = (name) => $('#'+name+'Modal').classList.add('hidden');
const stamp = (v) => v?.toDate ? v.toDate().toLocaleDateString() : '';

if (appReady) {
  const fb = initializeApp(firebaseConfig); auth=getAuth(fb); db=getFirestore(fb); storage=getStorage(fb);
  onAuthStateChanged(auth, async user => {
    currentUser=user; isAdmin=!!user && user.email?.toLowerCase()===ADMIN_EMAIL.toLowerCase();
    $('#loginBtn').classList.toggle('hidden',!!user); $('#logoutBtn').classList.toggle('hidden',!user);
    if (user) { $('#loginBtn').textContent='SIGNED IN'; }
    await loadPublicData();
  });
} else {
  $('#loginBtn').addEventListener('click',()=>toast('প্রথমে README অনুযায়ী Firebase সেটআপ করে firebase-config.js পূরণ করুন।'));
  loadStaticEmpty();
}

function loadStaticEmpty(){ $('#year').textContent=new Date().getFullYear(); }
$('#year').textContent=new Date().getFullYear();
$('#menuBtn').addEventListener('click',()=>$('.topbar').classList.toggle('nav-open'));
document.querySelectorAll('[data-open]').forEach(b=>b.addEventListener('click',()=>{
  if(!appReady){toast('Firebase সেটআপ সম্পন্ন হলে আবেদন চালু হবে।');return;}
  if(!currentUser){login();return;} showModal(b.dataset.open);
}));
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>hideModal(b.dataset.close)));
$('#loginBtn').addEventListener('click',login);
$('#logoutBtn').addEventListener('click',async()=>{await signOut(auth);toast('Logged out.');});

async function login(){
  if(!appReady){toast('Firebase কনফিগারেশন এখনো যোগ করা হয়নি।');return;}
  try{const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});await signInWithPopup(auth,provider);toast('Google Login successful.');}
  catch(e){console.error(e);toast(friendlyError(e));}
}
function friendlyError(e){return e?.code==='auth/popup-blocked'?'Browser popup blocked. Allow popups and try again.':(e?.message||'কিছু একটা সমস্যা হয়েছে।');}

$('#applicationForm').addEventListener('submit',async e=>{
  e.preventDefault(); if(!currentUser){toast('আগে Google Login করুন।');return;}
  const form=e.currentTarget, fd=new FormData(form), msg=$('#applyMessage');
  const data={nickname:String(fd.get('nickname')||'').trim(),uid:String(fd.get('uid')||'').trim(),level:Number(fd.get('level')),rank:String(fd.get('rank')||''),mainRole:String(fd.get('mainRole')||''),secondRole:String(fd.get('secondRole')||''),preferredSquad:String(fd.get('preferredSquad')||'Any squad'),about:String(fd.get('about')||'').trim(),status:'pending',photoConsent:fd.get('photoConsent')==='on',applicantUid:currentUser.uid,applicantEmail:currentUser.email||'',createdAt:serverTimestamp(),updatedAt:serverTimestamp()};
  if(!data.nickname||!data.uid||!data.level||!data.rank||!data.mainRole){msg.textContent='সব বাধ্যতামূলক তথ্য পূরণ করুন।';return;}
  if(data.mainRole===data.secondRole){msg.textContent='Main Role ও Second Role একই হতে পারবে না।';return;}
  const file=fd.get('photo'); if(file && file.size){if(file.size>2*1024*1024){msg.textContent='ছবির সাইজ ২ MB-এর মধ্যে রাখুন।';return;}if(!['image/jpeg','image/png','image/webp'].includes(file.type)){msg.textContent='JPG, PNG অথবা WebP ছবি দিন।';return;}}
  try{
    msg.textContent='Submitting…'; let photoPath='';
    if(file && file.size){const path=`applications/${currentUser.uid}/profile-${Date.now()}`;const up=await uploadBytes(ref(storage,path),file,{contentType:file.type});photoPath=up.ref.fullPath;}
    const old=await getDoc(doc(db,'applications',currentUser.uid));
    if(old.exists() && old.data().status==='approved'){msg.textContent='আপনি ইতিমধ্যে approved player. পরিবর্তনের জন্য Admin-এর সাথে যোগাযোগ করুন।';return;}
    await setDoc(doc(db,'applications',currentUser.uid),{...data,photoPath,createdAt:old.exists()?old.data().createdAt:serverTimestamp()});
    msg.textContent='Application submitted! Admin review করার পর status update হবে.'; form.reset();
    if(notificationEndpoint){fetch(notificationEndpoint,{method:'POST',mode:'no-cors',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'application',nickname:data.nickname,role:data.mainRole,uid:data.uid})}).catch(console.warn);}
    await loadMyProfile();
  }catch(err){console.error(err);msg.textContent=friendlyError(err);}
});

async function loadMyProfile(){
 if(!currentUser)return; const [a,p]=await Promise.all([getDoc(doc(db,'applications',currentUser.uid)),getDoc(doc(db,'players',currentUser.uid))]);
 const d=a.exists()?a.data():null, pub=p.exists()?p.data():null;
 $('#myProfile').innerHTML=d?`<p><strong>${safe(d.nickname)}</strong> · ${safe(d.status||'pending').toUpperCase()}</p><p>UID: ${safe(d.uid)}<br>Level: ${safe(d.level)} · Rank: ${safe(d.rank)}<br>Role: ${safe(d.mainRole)}${d.secondRole?' / '+safe(d.secondRole):''}<br>Squad: ${safe(pub?.squad||d.preferredSquad||'Not assigned')}</p>${d.status==='pending'?'<p>Your application is waiting for admin review.</p>':''}${pub?'<p>Your public player profile is active.</p>':''}`:'No application found yet. Use Apply Now to submit your player application.';
}

async function loadPublicData(){
 if(!db){loadStaticEmpty();return;}
 try{
  const ps=await getDocs(query(collection(db,'players'),where('approved','==',true)));
  const players=ps.docs.map(x=>({id:x.id,...x.data()}));
  $('#playerCount').textContent=String(players.length).padStart(2,'0')+' APPROVED';
  $('#playerGrid').innerHTML=players.length?players.map(p=>`<article class="player-card">${p.photoURL?`<img class="player-avatar" src="${safe(p.photoURL)}" alt="${safe(p.nickname)}">`:'<div class="player-avatar"></div>'}<div><h3>${safe(p.nickname)}</h3><p>${safe(p.mainRole)} · ${safe(p.squad||'Squad pending')}<br>Level ${safe(p.level)} · ${safe(p.rank)}</p></div></article>`).join(''):'<div class="empty-state">The roster is being assembled.<br><small>Approved players will appear here.</small></div>';
  const [ts,ns]=await Promise.all([getDocs(query(collection(db,'tournaments'),orderBy('createdAt','desc'))),getDocs(query(collection(db,'notices'),orderBy('createdAt','desc')))]);
  renderContent('#tournamentList',ts.docs.map(x=>x.data()),'No tournaments announced yet.');
  renderContent('#noticeList',ns.docs.map(x=>x.data()),'No notices published yet.');
 }catch(e){console.error(e);toast('Public data load হয়নি। Firebase Rules ও setup পরীক্ষা করুন।');}
}
function renderContent(selector,items,empty){$(selector).innerHTML=items.length?items.map(x=>`<article class="content-item"><div><h3>${safe(x.title||'Update')}</h3><p>${safe(x.description||'')}</p>${x.location?`<p>Location: ${safe(x.location)}</p>`:''}</div><time>${safe(x.date||'')}</time></article>`).join(''):`<div class="empty-state">${empty}</div>`;}

// Admin entry: visible only to the configured admin Google account; Firestore Rules enforce this too.
const adminShortcut=document.createElement('button');adminShortcut.className='btn btn-outline hidden';adminShortcut.id='adminBtn';adminShortcut.textContent='ADMIN';$('.nav-actions').prepend(adminShortcut);
adminShortcut.addEventListener('click',openAdmin);
const profileShortcut=document.createElement('button');profileShortcut.className='btn btn-outline hidden';profileShortcut.id='profileBtn';profileShortcut.textContent='MY PROFILE';$('.nav-actions').prepend(profileShortcut);
profileShortcut.addEventListener('click',async()=>{await loadMyProfile();showModal('profile');});
const authObserverFix=setInterval(()=>{if(currentUser){profileShortcut.classList.remove('hidden');adminShortcut.classList.toggle('hidden',!isAdmin);}else{profileShortcut.classList.add('hidden');adminShortcut.classList.add('hidden');}},700);

async function openAdmin(){if(!isAdmin){toast('Admin access denied.');return;}showModal('admin');await renderAdmin('applications');}
async function renderAdmin(tab){
 const root=$('#adminContent');root.innerHTML='<p class="muted">Loading admin data…</p>';
 root.innerHTML=`<div class="admin-tabs"><button data-tab="applications" class="${tab==='applications'?'active':''}">Applications</button><button data-tab="players" class="${tab==='players'?'active':''}">Players</button><button data-tab="tournaments" class="${tab==='tournaments'?'active':''}">Tournaments</button><button data-tab="notices" class="${tab==='notices'?'active':''}">Notices</button></div><div id="adminTabBody"></div>`;
 root.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>renderAdmin(b.dataset.tab)));
 const body=$('#adminTabBody');
 try{
  if(tab==='applications'){
   const snap=await getDocs(collection(db,'applications'));const rows=snap.docs.map(d=>({id:d.id,...d.data()}));
   body.innerHTML=rows.length?`<div style="overflow:auto"><table class="admin-table"><thead><tr><th>Player</th><th>Game details</th><th>Role / Squad</th><th>Status</th><th>Action</th></tr></thead><tbody>${rows.map(r=>`<tr><td><b>${safe(r.nickname)}</b><br><small>${safe(r.applicantEmail)}</small></td><td>UID ${safe(r.uid)}<br>Lv ${safe(r.level)} · ${safe(r.rank)}</td><td>${safe(r.mainRole)}<br>${safe(r.preferredSquad)}</td><td>${safe(r.status)}</td><td>${r.status!=='approved'?`<button class="approve" data-approve="${r.id}">Approve</button>`:''}<button data-reject="${r.id}" class="reject">Reject</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty-state">No applications yet.</div>';
   body.querySelectorAll('[data-approve]').forEach(b=>b.addEventListener('click',()=>approvePlayer(b.dataset.approve)));
   body.querySelectorAll('[data-reject]').forEach(b=>b.addEventListener('click',()=>rejectPlayer(b.dataset.reject)));
  }else if(tab==='players'){
   const snap=await getDocs(collection(db,'players'));const rows=snap.docs.map(d=>({id:d.id,...d.data()}));
   body.innerHTML=`<form id="playerEdit" class="admin-form"><input name="uid" placeholder="Application UID (Google user UID)" required><input name="squad" placeholder="Squad 1 / Squad 2 / Squad 3 / Squad 4" required><button class="btn btn-red full-row">Update squad</button></form>`+(rows.length?`<div style="overflow:auto"><table class="admin-table"><tr><th>Player</th><th>Role</th><th>Squad</th><th>Action</th></tr>${rows.map(r=>`<tr><td>${safe(r.nickname)}</td><td>${safe(r.mainRole)}</td><td>${safe(r.squad)}</td><td><button data-remove="${r.id}" class="reject">Remove public profile</button></td></tr>`).join('')}</table></div>`:'<div class="empty-state">No approved players.</div>');
   $('#playerEdit').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);await updateDoc(doc(db,'players',String(f.get('uid'))),{squad:String(f.get('squad'))});toast('Squad updated.');await renderAdmin('players');});
   body.querySelectorAll('[data-remove]').forEach(b=>b.addEventListener('click',async()=>{if(confirm('Remove this public player profile?')){await deleteDoc(doc(db,'players',b.dataset.remove));toast('Profile removed from public roster.');await renderAdmin('players');await loadPublicData();}}));
  }else{
   const coll=tab;const snap=await getDocs(collection(db,coll));const rows=snap.docs.map(d=>({id:d.id,...d.data()}));
   body.innerHTML=`<form id="contentForm" class="admin-form"><input name="title" placeholder="Title" required><input name="date" placeholder="Date / time (optional)"><input name="location" placeholder="Location (tournament only)"><textarea class="full-row" name="description" placeholder="Details" rows="3" required></textarea><button class="btn btn-red full-row">Publish ${tab==='notices'?'notice':'tournament'}</button></form>`+(rows.length?rows.map(r=>`<div class="content-item"><div><h3>${safe(r.title)}</h3><p>${safe(r.description)}</p></div><button class="mini-btn" data-delete="${r.id}">Delete</button></div>`).join(''):'<div class="empty-state">Nothing published yet.</div>');
   $('#contentForm').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);await addDoc(collection(db,coll),{title:String(f.get('title')),date:String(f.get('date')),location:String(f.get('location')),description:String(f.get('description')),createdAt:serverTimestamp(),createdBy:currentUser.uid});toast('Published successfully.');await renderAdmin(tab);await loadPublicData();});
   body.querySelectorAll('[data-delete]').forEach(b=>b.addEventListener('click',async()=>{if(confirm('Delete this item?')){await deleteDoc(doc(db,coll,b.dataset.delete));await renderAdmin(tab);await loadPublicData();}}));
  }
 }catch(e){console.error(e);body.innerHTML=`<p class="form-message">Could not load this section: ${safe(e.message)}</p>`;}
}
async function approvePlayer(uid){
 try{const aRef=doc(db,'applications',uid),snap=await getDoc(aRef);if(!snap.exists())throw Error('Application not found');const d=snap.data();let photoURL='';
  if(d.photoPath && d.photoConsent){try{photoURL=await getDownloadURL(ref(storage,d.photoPath));}catch(e){console.warn('Photo unavailable',e);}}
  const squad=d.preferredSquad==='Any squad'?'Squad 1':d.preferredSquad;
  const publicData={nickname:d.nickname,uid:d.uid,level:d.level,rank:d.rank,mainRole:d.mainRole,secondRole:d.secondRole||'',squad,photoURL,approved:true,approvedAt:serverTimestamp()};
  await setDoc(doc(db,'players',uid),publicData);await updateDoc(aRef,{status:'approved',updatedAt:serverTimestamp()});toast('Player approved and added to public roster.');await renderAdmin('applications');await loadPublicData();
 }catch(e){console.error(e);toast(friendlyError(e));}
}
async function rejectPlayer(uid){try{await updateDoc(doc(db,'applications',uid),{status:'rejected',updatedAt:serverTimestamp()});toast('Application rejected.');await renderAdmin('applications');}catch(e){toast(friendlyError(e));}}
