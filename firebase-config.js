// ========================================
// ROYAL X PRIME
// Firebase Configuration
// File: firebase-config.js
// ========================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";

import {
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  browserLocalPersistence
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

import {
  getFirestore
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

import {
  getAnalytics,
  isSupported
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-analytics.js";

// Firebase Configuration
export const firebaseConfig = {
  apiKey: "AIzaSyD3DxIHJ-PIxcWK0XUK7kZ4uo8xFkZ_Kl0",
  authDomain: "royal-x-prime.firebaseapp.com",
  projectId: "royal-x-prime",
  storageBucket: "royal-x-prime.firebasestorage.app",
  messagingSenderId: "632099754320",
  appId: "1:632099754320:web:c2b672e77bc09761209c55",
  measurementId: "G-EZF036D9CS"
};

// Initialize Firebase
export const app = initializeApp(firebaseConfig);

// Firebase Authentication
export const auth = getAuth(app);

// Google Login Provider
export const googleProvider = new GoogleAuthProvider();

googleProvider.setCustomParameters({
  prompt: "select_account"
});

// Keep login session on the browser
export const authPersistence = setPersistence(
  auth,
  browserLocalPersistence
);

// Firestore Database
export const db = getFirestore(app);

// Admin Account
export const ADMIN_EMAIL = "mdsayadathossainshafi@gmail.com";

// Website Information
export const WEBSITE_NAME = "Royal X Prime";
export const TEAM_SHORT_NAME = "RXP";

// Firebase Analytics (optional)
export const analyticsReady = isSupported()
  .then((supported) => {
    if (supported) {
      return getAnalytics(app);
    }
    return null;
  })
  .catch(() => null);