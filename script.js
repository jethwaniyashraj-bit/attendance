
import { auth, db } from "./firebase.js";

import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  doc, getDoc, setDoc, runTransaction
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

let currentUser = null;
let appData = {
  subjects: [],
  history: [],
  processedSessions: []
};

let scanner = null;
let scannerRunning = false;
let authReady = false;

const $ = id => document.getElementById(id);

function percentage(a,t) {
  return t ? a/t*100 : 0;
}

function format(value) {
  return value.toFixed(1)+"%";
}

function today() {
  return new Date().toLocaleDateString("en-IN",{
    day:"2-digit",month:"short",year:"numeric"
  });
}

// AUTH SESSION
onAuthStateChanged(auth,async user => {
  if(authReady) return;
  authReady = true;

  if(!user) {
    location.replace("auth.html");
    return;
  }

  currentUser = user;
  $("studentName").textContent = user.displayName || "Student";
  $("todayDate").textContent = today();

  try {
    await setDoc(doc(db,"users",user.uid),{
      name:user.displayName || "Student",
      email:user.email || "",
      role:"student"
    },{merge:true});

    const ref = doc(db,"studentData",user.uid);
    const snap = await getDoc(ref);

    if(snap.exists()) {
      const data = snap.data();
      appData = {
        subjects:Array.isArray(data.subjects)?data.subjects:[],
        history:Array.isArray(data.history)?data.history:[],
        processedSessions:Array.isArray(data.processedSessions)
          ?data.processedSessions:[]
      };
    } else {
      await setDoc(ref,appData);
    }

    updateDashboard();

  } catch(error) {
    $("qrMessage").textContent = "Firebase error: "+error.message;
  }
});

// SAVE
async function saveData() {
  if(!currentUser) throw new Error("Please login again.");

  await setDoc(doc(db,"studentData",currentUser.uid),appData);
}

// DASHBOARD
function updateDashboard() {
  let total=0,attended=0;

  appData.subjects.forEach(s=>{
    total+=Number(s.total)||0;
    attended+=Number(s.attended)||0;
  });

  const p=percentage(attended,total);

  $("totalClasses").textContent=total;
  $("attendedClasses").textContent=attended;
  $("attendancePercentage").textContent=format(p);

  $("attendanceStatus").textContent=
    total===0?"Add subjects to get started":
    p>=75?"You are meeting the 75% target":
    "Below the 75% target";

  $("alertBox").hidden=total===0||p>=75;
  $("alertMessage").textContent=
    "Your attendance is "+format(p)+".";

  renderSubjects();
  renderCalculator();
  renderHistory();
}

// ADD SUBJECT
$("subjectForm").addEventListener("submit",async e=>{
  e.preventDefault();

  const name=$("subjectName").value.trim();

  if(!name) return;

  if(appData.subjects.some(s=>
    s.name.toLowerCase()===name.toLowerCase()
  )){
    alert("Subject already exists.");
    return;
  }

  appData.subjects.push({
    id:crypto.randomUUID(),
    name,
    total:0,
    attended:0
  });

  try{
    await saveData();
    $("subjectName").value="";
    updateDashboard();
  }catch(error){
    alert(error.message);
  }
});

// SUBJECT DISPLAY
function renderSubjects() {
  const list=$("subjectList");
  list.innerHTML="";

  $("subjectCount").textContent=
    appData.subjects.length+" subjects";

  $("emptySubjects").hidden=appData.subjects.length>0;

  appData.subjects.forEach(s=>{
    const p=percentage(s.attended,s.total);

    const card=document.createElement("div");
    card.className="subject-card";

    const title=document.createElement("h3");
    title.textContent=s.name;

    const info=document.createElement("p");
    info.textContent=
      s.attended+" attended out of "+s.total+" classes";

    const percent=document.createElement("p");
    percent.textContent=format(p);

    const track=document.createElement("div");
    track.className="progress";

    const fill=document.createElement("div");
    fill.className="fill"+(p<75?" low":"");
    fill.style.width=Math.min(p,100)+"%";

    track.appendChild(fill);
    card.append(title,info,percent,track);
    list.appendChild(card);
  });
}

// CALCULATOR
function renderCalculator() {
  const select=$("calculatorSubject");
  const old=select.value;

  select.innerHTML='<option value="">Select a subject</option>';

  appData.subjects.forEach(s=>{
    const option=document.createElement("option");
    option.value=s.id;
    option.textContent=s.name;
    select.appendChild(option);
  });

  if(appData.subjects.some(s=>s.id===old)){
    select.value=old;
  }
}

$("calculateButton").addEventListener("click",()=>{
  const s=appData.subjects.find(
    x=>x.id===$("calculatorSubject").value
  );

  if(!s){
    $("calculatorResult").textContent="Please select a subject.";
    return;
  }

  const p=percentage(s.attended,s.total);

  if(s.total===0){
    $("calculatorResult").textContent="No attendance records yet.";
  }else if(p>=75){
    const canMiss=Math.floor(
      (s.attended-.75*s.total)/.75
    );

    $("calculatorResult").textContent=
      "You can miss "+canMiss+" upcoming classes.";
  }else{
    const required=Math.ceil(
      (.75*s.total-s.attended)/.25
    );

    $("calculatorResult").textContent=
      "Attend "+required+" consecutive classes to reach 75%.";
  }
});

// HISTORY
function renderHistory() {
  const body=$("historyBody");
  body.innerHTML="";

  $("emptyHistory").hidden=appData.history.length>0;

  appData.history.slice(0,50).forEach(h=>{
    const row=document.createElement("tr");

    [h.date,h.subject,h.status].forEach(value=>{
      const cell=document.createElement("td");
      cell.textContent=value;
      row.appendChild(cell);
    });

    body.appendChild(row);
  });
}

// QR SCANNER
$("startScanner").addEventListener("click",async()=>{
  if(!window.Html5Qrcode){
    $("qrMessage").textContent="QR scanner library not loaded.";
    return;
  }

  if(scannerRunning) return;

  try{
    scanner=new Html5Qrcode("reader");

    await scanner.start(
      {facingMode:"environment"},
      {fps:10,qrbox:{width:250,height:250}},
      async decodedText=>{
        await stopScanner();
        await processQR(decodedText);
      },
      ()=>{}
    );

    scannerRunning=true;
    $("startScanner").disabled=true;
    $("stopScanner").disabled=false;
    $("qrMessage").textContent="Scan the attendance QR.";

  }catch(error){
    $("qrMessage").textContent=
      "Camera error. Use HTTPS or localhost. "+error.message;
  }
});

async function stopScanner(){
  if(scanner&&scannerRunning){
    try{
      await scanner.stop();
      await scanner.clear();
    }catch(error){
      console.log(error);
    }
  }

  scannerRunning=false;
  $("startScanner").disabled=false;
  $("stopScanner").disabled=true;
}

$("stopScanner").addEventListener("click",stopScanner);

// QR VALIDATION
async function processQR(text){
  try{
    const qr=JSON.parse(text);

    if(qr.type!=="SMART_ATTENDANCE"||
       !qr.sessionId||!qr.token){
      throw new Error("Invalid QR code.");
    }

    const sessionRef=doc(db,"qrSessions",qr.sessionId);
    const studentRef=doc(db,"studentData",currentUser.uid);

    await runTransaction(db,async transaction=>{
      const sessionSnap=await transaction.get(sessionRef);
      const studentSnap=await transaction.get(studentRef);

      if(!sessionSnap.exists()){
        throw new Error("QR session not found.");
      }

      const session=sessionSnap.data();

      if(!session.active||
         session.token!==qr.token||
         Date.now()>session.expiresAt){
        throw new Error("QR expired or invalid.");
      }

      const data=studentSnap.exists()?studentSnap.data():{};

      const subjects=Array.isArray(data.subjects)?data.subjects:[];
      const history=Array.isArray(data.history)?data.history:[];
      const processed=Array.isArray(data.processedSessions)
        ?data.processedSessions:[];

      if(processed.includes(qr.sessionId)){
        throw new Error("Attendance already marked.");
      }

      const subject=subjects.find(
        s=>s.name===session.subject
      );

      if(!subject){
        throw new Error("Please add this subject first.");
      }

      subject.total=(Number(subject.total)||0)+1;
      subject.attended=(Number(subject.attended)||0)+1;

      history.unshift({
        date:today(),
        subject:subject.name,
        status:"Present"
      });

      processed.push(qr.sessionId);

      transaction.set(studentRef,{
        subjects,
        history:history.slice(0,500),
        processedSessions:processed.slice(-200)
      });
    });

    const latest=await getDoc(studentRef);
    const data=latest.data();

    appData={
      subjects:data.subjects||[],
      history:data.history||[],
      processedSessions:data.processedSessions||[]
    };

    updateDashboard();
    $("qrMessage").textContent="Attendance marked successfully!";

  }catch(error){
    $("qrMessage").textContent=error.message;
  }
}

// CSV REPORT
$("downloadReport").addEventListener("click",()=>{
  if(!appData.subjects.length){
    alert("Please add a subject first.");
    return;
  }

  const rows=[
    ["Subject","Total Classes","Attended","Percentage"],
    ...appData.subjects.map(s=>[
      s.name,s.total,s.attended,format(percentage(s.attended,s.total))
    ]),
    [],
    ["Date","Subject","Status"],
    ...appData.history.map(h=>[h.date,h.subject,h.status])
  ];

  const csv="\uFEFF"+rows.map(row=>
    row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")
  ).join("\n");

  const url=URL.createObjectURL(
    new Blob([csv],{type:"text/csv;charset=utf-8;"})
  );

  const link=document.createElement("a");
  link.href=url;
  link.download="attendance-report.csv";
  link.click();

  URL.revokeObjectURL(url);
});

// LOGOUT
$("logout").addEventListener("click",async()=>{
  await stopScanner();
  await signOut(auth);
  location.replace("auth.html");
});
