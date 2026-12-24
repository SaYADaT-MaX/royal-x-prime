# Royal X Prime — Website Starter

এটি Royal X Prime-এর responsive esports website starter। GitHub Pages-এ static website হিসেবে চলবে; Google Login, application, approved player roster, player portal, admin panel, tournament এবং notice-এর জন্য Firebase লাগবে।

## 1) Firebase project তৈরি

1. https://console.firebase.google.com/ এ গিয়ে নতুন project তৈরি করো (যেমন `royal-x-prime`)।
2. Project settings → General → Your apps → Web app (`</>`) তৈরি করো।
3. Firebase-এর দেওয়া config কপি করে `firebase-config.js`-এর placeholder-গুলো বসাও।
4. Authentication → Sign-in method → Google enable করো।
5. Authentication → Settings → Authorized domains-এ তোমার GitHub Pages domain যোগ করো: `YOUR_GITHUB_USERNAME.github.io`।
6. Firestore Database তৈরি করো। Firebase Console → Firestore → Rules-এ `firestore.rules` ফাইলের নিয়ম paste করে Publish করো।
7. Storage চালু করে Storage → Rules-এ `storage.rules` paste করে Publish করো।

**Admin email:** `mdsayadathossainshafi@gmail.com` — এই Google account দিয়েই Admin Panel-এ ঢুকতে হবে। অন্য কারও email-কে admin করতে হলে `firebase-config.js`, `firestore.rules` এবং `storage.rules`—তিন জায়গাতেই admin email বদলে rules আবার publish করতে হবে।

## 2) GitHub Pages-এ প্রকাশ

1. GitHub-এ নতুন public repository তৈরি করো, যেমন `royal-x-prime`।
2. এই folder-এর সব ফাইল repository-তে upload করো (folder-এর ভেতরের ফাইলগুলো সরাসরি repository root-এ থাকবে)।
3. Repository → Settings → Pages → Deploy from a branch → `main` → `/ (root)` → Save।
4. কিছুক্ষণ পর সাইটের ঠিকানা হবে `https://YOUR_GITHUB_USERNAME.github.io/royal-x-prime/`।
5. Firebase Authentication → Authorized domains-এ `YOUR_GITHUB_USERNAME.github.io` যোগ করা থাকতে হবে।

## 3) কীভাবে কাজ করবে

- Visitor: Home, public approved players, squads, tournaments ও notices দেখতে পারবে।
- Applicant: Google Login → Apply Now → nickname, UID, level, rank, roles, squad preference ও optional photo দিয়ে আবেদন করবে।
- Admin: নির্ধারিত Gmail দিয়ে Login করলে Admin button দেখা যাবে। Applications থেকে Approve করলে player public roster-এ যাবে। Reject করলে public হবে না।
- Admin Players tab থেকে squad পরিবর্তন বা public profile সরানো যাবে। Tournament ও Notices tab থেকে পোস্ট করা/মুছে ফেলা যাবে।
- Player: নিজের Google account দিয়ে Login করে My Profile থেকে নিজের application status ও profile details দেখতে পারবে।

## 4) গুরুত্বপূর্ণ নিরাপত্তা ও সীমাবদ্ধতা

- Firebase rules admin email দিয়ে admin access enforce করে; শুধু UI-তে button লুকানো নিরাপত্তা নয়।
- Profile photo optional। Photo consent checkbox না দিলে ছবির URL public profile-এ প্রকাশ করা হবে না। ছবি প্রকাশের আগে player-এর অনুমতি নিশ্চিত করো।
- এই starter-এ applicant-এর email private application document-এ থাকে; public player document-এ email/phone/real name রাখা হয় না।
- WhatsApp contact button এখনো যোগ করা হয়নি, কারণ এই project-এ নির্দিষ্ট নম্বর configure করা নেই।
- Gmail notification backend এখনো configure করা নেই। Browser থেকে Gmail password দিয়ে email পাঠানো নিরাপদ নয়। পরে Firebase Cloud Function/Email extension বা নিরাপদ server-side service দিয়ে notification যুক্ত করতে হবে।
- Firebase Storage, Firestore usage এবং image hosting-এর জন্য free quotas আছে; quota/plan ও billing details Firebase Console-এ দেখে নিও।
- Firestore/Storage rules publish না করে real applications নেওয়া শুরু কোরো না। Rules ভুল হলে private data expose হতে পারে বা form কাজ নাও করতে পারে।

## 5) Test checklist

- Admin Google account দিয়ে login হচ্ছে কি না।
- অন্য Google account দিয়ে আবেদন জমা হচ্ছে কি না।
- Applicant অন্যের application পড়তে পারছে না কি না।
- Admin approve করলে শুধু approved profile public হচ্ছে কি না।
- Rejected/pending profile public হচ্ছে না কি না।
- Tournament/notice admin ছাড়া কেউ create/delete করতে পারছে না কি না।
- Photo consent ছাড়া profile photo public হচ্ছে না কি না।

## Files

- `index.html` — website structure
- `style.css` — responsive black/red/gold design
- `app.js` — Firebase login, applications, public roster, admin tools
- `firebase-config.js` — তোমার Firebase web config
- `firestore.rules` — database access rules
- `storage.rules` — photo upload/read rules
