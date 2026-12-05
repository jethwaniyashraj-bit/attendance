import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import { getAuth } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import { getFirestore } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyCyfU5ZTuzq5RFCVRIz6TkvCCGHrTSDu1w",
    authDomain: "smart-attendance-tracker-64666.firebaseapp.com",
    projectId: "smart-attendance-tracker-64666",
    storageBucket: "smart-attendance-tracker-64666.firebasestorage.app",
    messagingSenderId: "256969660116",
    appId: "1:256969660116:web:b2f16f5a5ac50375454d41",
    measurementId: "G-72P8DPLQ91"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);