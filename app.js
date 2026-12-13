
const SUPABASE_URL = "https://ewdysgifusmkftgqxfat.supabase.co";
const SUPABASE_KEY = "sb_publishable_WKizL952vdmV97b9ACPXOA_5Y0r4u-q";
const SERVICES=[
 {name:"Ανδρικό κούρεμα",price:12,minutes:30},
 {name:"Παιδικό κούρεμα",price:8,minutes:20},
 {name:"Κούρεμα + γένια",price:12,minutes:40},
 {name:"Γένια / γενειάδα",price:6,minutes:15},
 {name:"Καθάρισμα αυχένα (ξυραφάκι)",price:6,minutes:10}
];
const $=id=>document.getElementById(id);
const today=new Date();const localDate=new Date(today.getTime()-today.getTimezoneOffset()*60000).toISOString().slice(0,10);
$("day").value=localDate;
let records=JSON.parse(localStorage.getItem("dpl-appointments-v1")||"[]");
function save(){localStorage.setItem("dpl-appointments-v1",JSON.stringify(records));}
function dateLabel(s){return new Date(s+"T12:00:00").toLocaleDateString("el-GR",{weekday:"long",day:"numeric",month:"long",year:"numeric"});}
function render(){
 const date=$("day").value;const list=records.filter(x=>x.date===date).sort((a,b)=>a.time.localeCompare(b.time));
 $("count").textContent=list.length;$("dayLabel").textContent=dateLabel(date);
 $("appointments").innerHTML=list.map(a=>`<article class="appointment"><time>${a.time}</time><div><strong>${esc(a.name)}</strong><small>${esc(a.service)}${a.phone?" · "+esc(a.phone):""}${a.notes?" · "+esc(a.notes):""}</small><button class="delete" data-delete="${a.id}">Διαγραφή</button></div><span class="tag ${a.status}">${a.status==="pending"?"Εκκρεμεί":"Επιβεβαιωμένο"}</span></article>`).join("");
 $("empty").style.display=list.length?"none":"block";
 document.querySelectorAll("[data-delete]").forEach(b=>b.addEventListener("click",()=>{if(confirm("Να διαγραφεί αυτό το ραντεβού;")){records=records.filter(x=>x.id!==b.dataset.delete);save();render();}}));
}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
$("service").innerHTML=SERVICES.map(s=>`<option value="${esc(s.name)}">${esc(s.name)} — ${s.price} € · ${s.minutes}΄</option>`).join("");
$("serviceList").innerHTML=SERVICES.map(s=>`<div class="service-item"><strong>${esc(s.name)}</strong><span>${s.price} €</span><small>${s.minutes} λεπτά</small></div>`).join("");
$("day").addEventListener("change",render);
$("bookingForm").addEventListener("submit",e=>{
 e.preventDefault();const date=$("day").value,time=$("time").value;
 if(records.some(x=>x.date===date&&x.time===time)){ $("formMessage").textContent="Η ώρα αυτή έχει ήδη ραντεβού. Διάλεξε άλλη ώρα.";return; }
 records.push({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),date,time,name:$("name").value.trim(),phone:$("phone").value.trim(),service:$("service").value,status:$("status").value,notes:$("notes").value.trim()});
 save();e.target.reset();$("time").value="09:00";$("formMessage").textContent="Το ραντεβού αποθηκεύτηκε σε αυτή τη συσκευή.";render();
});
if("serviceWorker" in navigator && location.protocol!=="file:"){navigator.serviceWorker.register("./sw.js").catch(()=>{});}
render();
