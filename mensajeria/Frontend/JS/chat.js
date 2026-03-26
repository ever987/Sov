"use strict";
const API = "http://127.0.0.1:8000";

// ── GUARDIA DE SESIÓN ────────────────────────────────────────────────────
const myId = Number(localStorage.getItem("user_id"));
const myUsername = localStorage.getItem("username") || "";
if (!myId) { alert("Debes iniciar sesión"); location.href = "index.html"; }

// ── ESTADO ───────────────────────────────────────────────────────────────
let mode = null, currentTarget = null, lastMsgId = 0, pollTimer = null;
let currentGroupData = null;
let myBlockedIds = new Set();
const unread = {}, lastKnown = {};
let selEl = null, selId = null, selMine = false, selMsg = null;
let pendingFile = null;
let isSending = false;
let replyToId = null, replyToSender = null, replyToText = null;
const starredIds = new Set();
// pinnedMsgs: Map de chatKey → {msgId, text}
const pinnedMsgs = new Map();

// Estado online real — viene del backend (last_seen en DB)
const onlineStatus = {}; // uid → Date() del último mensaje recibido EN VIVO (poll)
const lastSeen     = {}; // uid → Date() del last_seen que viene del backend
const ONLINE_TIMEOUT = 120000; // 2 min = online

// ── UTILS ─────────────────────────────────────────────────────────────────
function escHtml(s){ return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }
function show(id,v){ const el=document.getElementById(id); if(el) el.style.display=v?"inline-block":"none"; }
function parseTime(ts){
    if(ts && !ts.endsWith("Z") && !ts.includes("+") && !ts.match(/[+-]\d{2}:\d{2}$/)) ts=ts+"Z";
    return new Date(ts);
}
function formatTime(ts){ return parseTime(ts).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}); }
function getFileIcon(name){
    const ext=name.split(".").pop().toLowerCase();
    if(["jpg","jpeg","png","gif","webp"].includes(ext)) return "🖼️";
    if(["mp4","mov","avi","mkv","webm"].includes(ext)) return "🎬";
    if(["mp3","wav","ogg","m4a"].includes(ext)) return "🎵";
    if(ext==="pdf") return "📄";
    if(["doc","docx"].includes(ext)) return "📝";
    if(["xls","xlsx"].includes(ext)) return "📊";
    return "📎";
}

// ── NOTIFICACIONES ────────────────────────────────────────────────────────
function updateNotifStatus(){
    const el=document.getElementById("dd-notif-txt"); if(!el) return;
    const ok=typeof Notification!=="undefined"&&Notification.permission==="granted";
    el.textContent=ok?"Notificaciones: ON":"Activar notificaciones";
}
async function toggleNotif(){
    if(!("Notification" in window)) return;
    if(Notification.permission!=="granted") await Notification.requestPermission();
    updateNotifStatus();
}
function showToast(title,body){
    const c=document.getElementById("toast-container");
    const t=document.createElement("div"); t.className="toast";
    t.innerHTML=`<div class="toast-title">${escHtml(String(title))}</div><div class="toast-body">${escHtml(String(body))}</div>`;
    t.onclick=()=>t.remove(); c.appendChild(t);
    setTimeout(()=>t.parentNode&&t.remove(),4500);
}
function chatKey(){ return mode&&currentTarget?`${mode}_${currentTarget}`:null; }
function notify(title,body,key){
    if(key!==chatKey()){
        unread[key]=(unread[key]||0)+1; updateBadge(key); showToast(title,body);
        if(typeof Notification!=="undefined"&&Notification.permission==="granted")
            new Notification(title,{body:String(body)});
    }
}
function updateBadge(key){
    const b=document.querySelector(`[data-key="${key}"] .notif-badge`); if(!b) return;
    const n=unread[key]||0; b.textContent=n>9?"9+":n; b.classList.toggle("show",n>0);
}
function clearBadge(key){ unread[key]=0; updateBadge(key); }

// ── INIT ──────────────────────────────────────────────────────────────────
(async()=>{ await Promise.allSettled([loadMyBlocks(),loadContacts(),loadGroups()]); })();
updateNotifStatus();
// Actualizar last_seen de todos los contactos cada 30s
setInterval(refreshAllLastSeen, 30000);
async function refreshAllLastSeen(){
    const uids = [...document.querySelectorAll("[data-uid]")].map(el=>el.dataset.uid).filter(Boolean);
    if(!uids.length) return;
    try{
        const res = await fetch(`${API}/auth/last-seen?user_ids=${uids.join(",")}`);
        if(!res.ok) return;
        const data = await res.json();
        for(const [uid, ts] of Object.entries(data)){
            if(ts) lastSeen[Number(uid)] = new Date(ts);
        }
        uids.forEach(uid=>updateOnlineDot(Number(uid)));
        if(mode==="private"&&currentTarget) updateHdrStatus(currentTarget);
    }catch(e){}
}

// ── MENÚ REENVIAR A USUARIO ───────────────────────────────────────────────
// Modal de selección de destinatario para reenviar
let forwardContent = null;
let forwardFile    = null;

function openForwardModal(text){
    forwardContent = text || null;
    forwardFile    = null;

    const list = document.getElementById("forward-list");
    if(!list) return;
    list.innerHTML = "";

    // ── Sección Chats ──
    const contacts = [...document.querySelectorAll("#contacts-list .list-item")];
    if(contacts.length){
        const lbl=document.createElement("div"); lbl.className="fwd-section-label"; lbl.textContent="Chats";
        list.appendChild(lbl);
        contacts.forEach(li=>{
            const uid  = Number(li.dataset.key?.replace("private_",""));
            const name = li.querySelector(".item-name")?.textContent||"";
            if(!uid) return;
            const row = document.createElement("div"); row.className="fwd-row";
            row.innerHTML=`<div class="avatar av-user fwd-av">${escHtml(name[0].toUpperCase())}</div><div class="fwd-info"><span class="fwd-name">${escHtml(name)}</span><span class="fwd-sub">Chat privado</span></div>`;
            row.onclick=()=>doForward("private",uid,name,row);
            list.appendChild(row);
        });
    }

    // ── Sección Grupos ──
    const groups = [...document.querySelectorAll("#groups-list .list-item")];
    if(groups.length){
        const lbl=document.createElement("div"); lbl.className="fwd-section-label"; lbl.textContent="Grupos";
        list.appendChild(lbl);
        groups.forEach(li=>{
            const gid  = Number(li.dataset.key?.replace("group_",""));
            const name = li.querySelector(".item-name")?.textContent||"";
            const sub  = li.querySelector(".item-sub")?.textContent||"Grupo";
            if(!gid) return;
            const row = document.createElement("div"); row.className="fwd-row";
            row.innerHTML=`<div class="avatar av-group fwd-av">${escHtml(name[0].toUpperCase())}</div><div class="fwd-info"><span class="fwd-name">${escHtml(name)}</span><span class="fwd-sub">${escHtml(sub)}</span></div>`;
            row.onclick=()=>doForward("group",gid,name,row);
            list.appendChild(row);
        });
    }

    document.getElementById("forward-modal").classList.add("open");
}

async function doForward(toMode, toTarget, toName, rowEl){
    document.querySelectorAll(".fwd-row").forEach(r=>r.classList.remove("fwd-selected"));
    rowEl.classList.add("fwd-selected");
    rowEl.style.opacity="0.5";

    try{
        if(forwardContent){
            const content = forwardContent; // sin prefijo, la burbuja mostrará "Reenviado"
            const body = toMode==="private"
                ? {sender_id:myId, receiver_id:toTarget, content, is_forwarded:true}
                : {sender_id:myId, group_id:toTarget,   content, is_forwarded:true};
            const url = toMode==="private" ? `${API}/messages/` : `${API}/messages/group`;
            const res = await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
            if(res.ok){
                const msg = await res.json();
                // Si el reenvío es al chat actual, renderizarlo con etiqueta
                if((toMode===mode) && (toMode==="private"?toTarget===currentTarget:toTarget===currentTarget)){
                    msg._forwarded = true;
                    renderMsg(msg, true);
                    lastMsgId = msg.id;
                }
            }
        }
        showToast(`✅ Reenviado a ${toName}`,"");
    }catch(e){
        showToast("Error al reenviar","");
    }
    setTimeout(()=>{
        closeModal("forward-modal");
        document.getElementById("forward-modal").classList.remove("open");
    },500);
}

// ── MENÚ ADJUNTAR ─────────────────────────────────────────────────────────
function toggleAttachMenu(e){
    e.stopPropagation();
    document.getElementById("attach-menu").classList.toggle("open");
}
function closeAttachMenu(){
    document.getElementById("attach-menu").classList.remove("open");
}
document.addEventListener("click", e=>{
    const menu = document.getElementById("attach-menu");
    const wrap = menu?.closest(".attach-wrap");
    if(menu && !wrap?.contains(e.target)) closeAttachMenu();
});
function pickFile(inputId){ closeAttachMenu(); document.getElementById(inputId).click(); }

["fi-doc","fi-media","fi-audio"].forEach(id=>{
    document.getElementById(id).addEventListener("change", e=>{
        const files = Array.from(e.target.files);
        if(!files.length) return;
        openPreview(files[0]);
        e.target.value="";
    });
});

// ── PREVISUALIZACIÓN ───────────────────────────────────────────────────────
function openPreview(file){
    pendingFile = file;
    const body  = document.getElementById("preview-body");
    const title = document.getElementById("preview-title");
    document.getElementById("preview-caption").value = "";
    body.innerHTML = "";
    title.textContent = file.name;

    const url = URL.createObjectURL(file);
    const ext = file.name.split(".").pop().toLowerCase();
    if(["jpg","jpeg","png","gif","webp"].includes(ext)){
        const img = document.createElement("img"); img.src = url; body.appendChild(img);
    } else if(["mp4","mov","avi","mkv","webm"].includes(ext)){
        const vid = document.createElement("video"); vid.src=url; vid.controls=true; body.appendChild(vid);
    } else if(["mp3","wav","ogg","m4a"].includes(ext)){
        const aud = document.createElement("audio"); aud.src=url; aud.controls=true; body.appendChild(aud);
    } else {
        const info = document.createElement("div"); info.className="preview-file-info";
        const size = file.size<1024*1024 ? (file.size/1024).toFixed(1)+" KB" : (file.size/1024/1024).toFixed(2)+" MB";
        info.innerHTML=`<div class="preview-file-icon">${getFileIcon(file.name)}</div><div class="preview-file-name">${escHtml(file.name)}</div><div class="preview-file-size">${size}</div>`;
        body.appendChild(info);
    }
    document.getElementById("preview-modal").classList.add("open");
    document.getElementById("preview-caption").focus();
}
function closePreview(){
    document.getElementById("preview-modal").classList.remove("open");
    document.getElementById("preview-body").innerHTML="";
}
function cancelPreview(){ pendingFile=null; closePreview(); }
function cancelFile(){ cancelPreview(); }

async function sendFromPreview(){
    if(!pendingFile||!currentTarget||isSending) return;
    const fileToSend = pendingFile;
    const caption    = document.getElementById("preview-caption").value.trim();
    closePreview();

    isSending = true;
    document.getElementById("send").disabled = true;
    try{
        const fd = new FormData();
        fd.append("file", fileToSend);
        fd.append("sender_id", myId);
        let res;
        if(mode==="private"){
            fd.append("receiver_id", currentTarget);
            res = await fetch(`${API}/files/private`,{method:"POST",body:fd});
        } else {
            fd.append("group_id", currentTarget);
            res = await fetch(`${API}/files/group`,{method:"POST",body:fd});
        }
        if(!res.ok){
            const err=await res.json().catch(()=>({}));
            showToast("Error al enviar",err.detail||`HTTP ${res.status}`);
        } else {
            const msg=await res.json();
            if(msg.id){ renderMsg(msg,true); lastMsgId=msg.id; }
        }
        // FIX: enviar caption como mensaje de texto separado si existe
        if(caption && res?.ok){
            const body = mode==="private"
                ? {sender_id:myId, receiver_id:currentTarget, content:caption}
                : {sender_id:myId, group_id:currentTarget,   content:caption};
            const url = mode==="private" ? `${API}/messages/` : `${API}/messages/group`;
            const r2  = await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
            if(r2.ok){ const m2=await r2.json(); if(m2.id){renderMsg(m2,true);lastMsgId=m2.id;} }
        }
    }catch(e){
        showToast("Error de conexión","Verifica que el servidor esté corriendo");
    } finally {
        pendingFile=null; isSending=false;
        document.getElementById("send").disabled=false;
        document.getElementById("message").value="";
        document.getElementById("message").focus();
    }
}

// ── BLOQUEOS ──────────────────────────────────────────────────────────────
async function loadMyBlocks(){
    try{
        const res=await fetch(`${API}/auth/blocks?blocker_id=${myId}`);
        if(res.ok) myBlockedIds=new Set((await res.json()).map(u=>u.id));
    }catch(e){}
}

// ── TABS ──────────────────────────────────────────────────────────────────
function switchTab(t){
    ["c","g"].forEach(x=>{
        document.getElementById(`tab-${x}`).classList.toggle("active",x===t);
        document.getElementById(`panel-${x}`).classList.toggle("active",x===t);
    });
}

// ── ONLINE STATUS ─────────────────────────────────────────────────────────
// Detectar si un usuario está online basado en su último mensaje
function markOnline(userId){
    // Mensaje nuevo en vivo → marcar online localmente
    onlineStatus[userId] = Date.now();
    lastSeen[userId]     = new Date();
    updateOnlineDot(userId);
    updateHdrStatus(userId);
}
function recordLastSeen(userId, ts){
    if(!ts) return;
    const d = parseTime(ts);
    if(!lastSeen[userId] || d > lastSeen[userId]) lastSeen[userId] = d;
    updateOnlineDot(userId);
}
function isOnline(userId){
    const last = onlineStatus[userId];
    return last && (Date.now() - last) < ONLINE_TIMEOUT;
}
function formatLastSeen(userId){
    if(isOnline(userId)) return "En línea";
    const d = lastSeen[userId]; // Date object o undefined
    if(!d) return "Desconectado";
    const now   = new Date();
    const diffMs  = now - d;
    const diffMin = Math.floor(diffMs/60000);
    const diffH   = Math.floor(diffMs/3600000);
    const diffD   = Math.floor(diffMs/86400000);
    if(diffMin < 2)  return "hace un momento";
    if(diffMin < 60) return `hace ${diffMin} min`;
    if(diffH   < 24) return `hoy a las ${d.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}`;
    if(diffD   === 1)return `ayer a las ${d.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}`;
    return `el ${d.toLocaleDateString([],{day:"2-digit",month:"2-digit"})} a las ${d.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}`;
}
function updateOnlineDot(userId){
    const dot = document.querySelector(`[data-uid="${userId}"] .online-dot`);
    if(!dot) return;
    const online = isOnline(userId);
    dot.classList.toggle("online", online);
    dot.title = formatLastSeen(userId);
}
function updateHdrStatus(userId){
    if(mode!=="private"||currentTarget!==userId) return;
    const hdrSub=document.getElementById("hdr-sub");
    hdrSub.textContent = formatLastSeen(userId);
    hdrSub.style.color = isOnline(userId) ? "var(--ok)" : "var(--muted)";
}
// Actualizar dots y header cada 30s
setInterval(()=>{
    document.querySelectorAll("[data-uid]").forEach(el=>{
        const uid = Number(el.dataset.uid);
        if(uid) updateOnlineDot(uid);
    });
    if(mode==="private"&&currentTarget) updateHdrStatus(currentTarget);
},30000);

// ── CONTACTOS ─────────────────────────────────────────────────────────────
async function loadContacts(){
    const ul=document.getElementById("contacts-list");
    try{
        const res=await fetch(`${API}/auth/users`);
        if(!res.ok) throw new Error(`HTTP ${res.status}`);
        const list=await res.json(); ul.innerHTML="";
        const others=list.filter(u=>u.id!==myId);
        if(!others.length){ul.innerHTML=`<li style="padding:14px 16px;color:var(--muted);font-size:.78rem">No hay otros usuarios</li>`;return;}
        // Obtener last_seen de todos en bulk
        const uids = others.map(u=>u.id).join(",");
        try{
            const lsRes = await fetch(`${API}/auth/last-seen?user_ids=${uids}`);
            if(lsRes.ok){
                const lsData = await lsRes.json();
                for(const [uid, ts] of Object.entries(lsData)){
                    if(ts) lastSeen[Number(uid)] = new Date(ts);
                }
            }
        }catch(e){}
        others.forEach(u=>{
            const key=`private_${u.id}`;
            const sub=myBlockedIds.has(u.id)?"🚫 bloqueado":"";
            const li=buildItem(u.username[0].toUpperCase(),"av-user",u.username,sub,key,u.id);
            li.onclick=()=>selectChat("private",u.id,u.username,"av-user",li,key);
            ul.appendChild(li);
        });
    }catch(e){ul.innerHTML=`<li style="padding:14px 16px;color:var(--danger);font-size:.78rem">⚠ ${e.message}</li>`;}
}

// ── GRUPOS ────────────────────────────────────────────────────────────────
async function loadGroups(){
    const ul=document.getElementById("groups-list");
    try{
        const res=await fetch(`${API}/groups/`);
        if(!res.ok) throw new Error(`HTTP ${res.status}`);
        const groups=await res.json(); ul.innerHTML="";
        if(!groups.length){ul.innerHTML=`<li style="padding:14px 16px;color:var(--muted);font-size:.78rem">Sin grupos aún</li>`;return;}
        groups.forEach(g=>{
            const key=`group_${g.id}`;
            const count=Array.isArray(g.members)?g.members.length:0;
            const sub=`${count} miembro${count!==1?"s":""}${g.admin_only?" · 🔒":""}`;
            const li=buildItem(g.name[0].toUpperCase(),"av-group",g.name,sub,key,null);
            li.onclick=()=>selectChat("group",g.id,g.name,"av-group",li,key);
            ul.appendChild(li);
        });
    }catch(e){ul.innerHTML=`<li style="padding:14px 16px;color:var(--danger);font-size:.78rem">⚠ ${e.message}</li>`;}
}

function buildItem(letter,avClass,name,sub,key,uid){
    const li=document.createElement("li");
    li.className="list-item"; li.dataset.key=key;
    if(uid) li.dataset.uid=uid;
    li.innerHTML=`
        <div style="position:relative;flex-shrink:0">
            <div class="avatar ${avClass}">${escHtml(letter)}</div>
            ${uid?`<span class="online-dot" title="Desconectado"></span>`:""}
        </div>
        <div style="flex:1;overflow:hidden;min-width:0">
            <div class="item-name">${escHtml(name)}</div>
            ${sub?`<div class="item-sub">${escHtml(sub)}</div>`:""}
        </div>
        <div class="notif-badge">0</div>`;
    return li;
}

// ── SELECCIONAR CHAT ──────────────────────────────────────────────────────
async function selectChat(m,target,name,avClass,el,key){
    document.querySelectorAll(".list-item").forEach(i=>i.classList.remove("active"));
    el.classList.add("active");
    mode=m; currentTarget=target; lastMsgId=0;
    clearBadge(key); closeMembersPanel(); hideCtx();

    const av=document.getElementById("hdr-avatar");
    av.style.display="flex"; av.className=`avatar ${avClass}`; av.textContent=name[0].toUpperCase();
    document.getElementById("hdr-title").textContent=name;
    document.getElementById("hdr-desc").textContent="";
    document.getElementById("output").innerHTML="";
    // Limpiar banner de pin anterior y mostrar el del nuevo chat
    document.getElementById("pinned-banner")?.remove();
    const ck = `${m}_${target}`;
    if(pinnedMsgs.has(ck)) showPinnedBanner(pinnedMsgs.get(ck).text);

    document.getElementById("message").disabled=false;
    document.getElementById("send").disabled=false;
    document.getElementById("btn-attach").disabled=false;
    document.getElementById("message").focus();

    // Mostrar último visto en header (se actualiza en updateHdrStatus)
    const hdrSub = document.getElementById("hdr-sub");
    hdrSub.style.color = "";
    if(m==="private") updateHdrStatus(target);

    const pvt=m==="private", grp=m==="group";
    show("btn-block",pvt); show("btn-unblock",false);
    show("btn-del-chat",pvt);
    show("btn-members",grp); show("btn-add-member",grp);
    show("btn-edit-desc",false); show("btn-toggle-admin",false);
    show("btn-del-grp-chat",grp); show("btn-del-group",false);
    show("btn-leave-group",grp);
    updateDropdownForMode();

    if(pvt){
        const blocked=myBlockedIds.has(target);
        show("btn-block",!blocked); show("btn-unblock",blocked);
        document.getElementById("admin-only-badge").style.display="none";
    }
    if(grp){ await refreshGroupData(target); hdrSub.textContent="Grupo"; }

    clearInterval(pollTimer);
    if(m==="private") await loadPrivate(target);
    else await loadGroup(target);
    pollTimer=setInterval(poll,3000);
}

async function refreshGroupData(groupId){
    try{
        const res=await fetch(`${API}/groups/${groupId}`);
        if(!res.ok) return;
        const g=await res.json(); currentGroupData=g;
        document.getElementById("hdr-desc").textContent=g.description||"";
        document.getElementById("admin-only-badge").style.display=g.admin_only?"inline-block":"none";
        const myM=g.members.find(m=>m.id===myId);
        const iAmAdmin=myM?.role==="admin";
        show("btn-toggle-admin",iAmAdmin);
        show("btn-edit-desc",iAmAdmin);
        show("btn-del-group",iAmAdmin);
        show("btn-leave-group",true);
        document.getElementById("btn-toggle-admin").textContent=g.admin_only?"🔓 Abrir chat":"🔒 Modo admin";
        renderMembersList(g); return g;
    }catch(e){console.error(e);}
}

// ── MIEMBROS ──────────────────────────────────────────────────────────────
function toggleMembersPanel(){
    const p=document.getElementById("members-panel"); p.classList.toggle("open");
    if(p.classList.contains("open")&&currentGroupData) renderMembersList(currentGroupData);
}
function closeMembersPanel(){ document.getElementById("members-panel").classList.remove("open"); }

function renderMembersList(group){
    const ul=document.getElementById("members-list"); ul.innerHTML="";
    const myM=group.members.find(m=>m.id===myId);
    const iAmAdmin=myM?.role==="admin";
    group.members.forEach(m=>{
        const isMe=m.id===myId;
        const li=document.createElement("li"); li.className="member-row";
        li.innerHTML=`<div class="member-info"><div class="member-av">${m.username[0].toUpperCase()}</div><div><div class="member-name">${escHtml(m.username)}${isMe?" (tú)":""}</div><span class="role-badge ${m.role==="admin"?"role-admin":"role-member"}">${m.role}</span></div></div><div class="member-actions" id="mact-${m.id}"></div>`;
        ul.appendChild(li);
        if(iAmAdmin&&!isMe){
            const acts=li.querySelector(`#mact-${m.id}`);
            const br=document.createElement("button"); br.className="btn-xs warn";
            br.textContent=m.role==="admin"?"⬇ Degradar":"⬆ Promover";
            br.onclick=()=>setMemberRole(m.id,m.role==="admin"?"member":"admin"); acts.appendChild(br);
            const bk=document.createElement("button"); bk.className="btn-xs danger"; bk.textContent="✕ Expulsar";
            bk.onclick=()=>removeMember(m.id,m.username); acts.appendChild(bk);
        }
    });
}
async function setMemberRole(userId,newRole){
    await fetch(`${API}/groups/${currentTarget}/set-role`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({user_id:userId,role:newRole})});
    await refreshGroupData(currentTarget);
}
async function removeMember(userId,username){
    if(!confirm(`¿Expulsar a ${username}?`)) return;
    const res=await fetch(`${API}/groups/${currentTarget}/remove-member`,{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({user_id:userId})});
    if(res.ok){await refreshGroupData(currentTarget);await loadGroups();}
}
async function toggleAdminOnly(){
    if(!currentGroupData) return;
    await fetch(`${API}/groups/${currentTarget}/set-admin-only`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({admin_only:!currentGroupData.admin_only})});
    await refreshGroupData(currentTarget); await loadGroups();
}

// ── DESCRIPCIÓN ───────────────────────────────────────────────────────────
document.getElementById("btn-save-desc").onclick=async()=>{
    const desc=document.getElementById("desc-input").value;
    const errEl=document.getElementById("err-desc"); errEl.textContent="";
    const res=await fetch(`${API}/groups/${currentTarget}/description?user_id=${myId}`,{
        method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({description:desc})
    });
    if(res.ok){closeModal("modal-desc");document.getElementById("hdr-desc").textContent=desc;currentGroupData.description=desc;showToast("Descripción actualizada","");}
    else errEl.textContent="Error al guardar";
};

// ── ELIMINAR GRUPO ────────────────────────────────────────────────────────
function confirmDeleteGroup(){
    document.getElementById("modal-confirm-title").textContent="🗑 ¿Eliminar grupo?";
    document.getElementById("modal-confirm-body").textContent="Se eliminarán todos los mensajes, miembros e historial del grupo para siempre.";
    document.getElementById("btn-confirm-action").textContent="Sí, eliminar";
    document.getElementById("btn-confirm-action").onclick=doDeleteGroup;
    openModal("modal-confirm");
}
async function doDeleteGroup(){
    const res=await fetch(`${API}/groups/${currentTarget}?user_id=${myId}`,{method:"DELETE"});
    if(res.ok){closeModal("modal-confirm");resetChatUI();clearInterval(pollTimer);mode=null;currentTarget=null;await loadGroups();showToast("Grupo eliminado","");}
}

// ── BLOQUEAR / DESBLOQUEAR ────────────────────────────────────────────────
async function blockCurrentUser(){
    if(!confirm("¿Bloquear a este usuario?")) return;
    const res=await fetch(`${API}/auth/block?blocker_id=${myId}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({blocked_id:currentTarget})});
    if(res.ok){myBlockedIds.add(currentTarget);show("btn-block",false);show("btn-unblock",true);await loadContacts();showToast("Bloqueado","");}
}
async function unblockCurrentUser(){
    const res=await fetch(`${API}/auth/block/${currentTarget}?blocker_id=${myId}`,{method:"DELETE"});
    if(res.ok){myBlockedIds.delete(currentTarget);show("btn-block",true);show("btn-unblock",false);await loadContacts();showToast("Desbloqueado","");}
}

// ── BORRAR CHATS ──────────────────────────────────────────────────────────
function confirmDeleteChat(){
    document.getElementById("modal-confirm-title").textContent="🗑 ¿Borrar chat?";
    document.getElementById("modal-confirm-body").textContent="Se eliminarán todos los mensajes de esta conversación. Esta acción no se puede deshacer.";
    document.getElementById("btn-confirm-action").textContent="Sí, eliminar";
    document.getElementById("btn-confirm-action").onclick=doDeleteChat;
    openModal("modal-confirm");
}
async function doDeleteChat(){
    await fetch(`${API}/messages/conversation/${myId}/${currentTarget}`,{method:"DELETE"});
    document.getElementById("output").innerHTML=""; closeModal("modal-confirm"); showToast("Chat borrado","");
}
function confirmDeleteGroupChat(){
    document.getElementById("modal-confirm-title").textContent="🗑 ¿Borrar mensajes?";
    document.getElementById("modal-confirm-body").textContent="Se eliminarán todos los mensajes del grupo. Esta acción no se puede deshacer.";
    document.getElementById("btn-confirm-action").textContent="Sí, eliminar";
    document.getElementById("btn-confirm-action").onclick=doDeleteGroupChat;
    openModal("modal-confirm");
}
async function doDeleteGroupChat(){
    await fetch(`${API}/messages/group/${currentTarget}`,{method:"DELETE"});
    document.getElementById("output").innerHTML=""; closeModal("modal-confirm"); showToast("Chat borrado","");
}

// ── RENDER MENSAJE ────────────────────────────────────────────────────────
function renderMsg(msg, mine, replyOverride){
    const out=document.getElementById("output");
    if(document.querySelector(`[data-id="${msg.id}"]`)) return;

    // NO marcar online aquí — renderMsg se llama con historial también
    // El online solo se actualiza en poll() cuando llega un mensaje nuevo

    const div=document.createElement("div");
    const isStarred = starredIds.has(msg.id);
    div.className=`message ${mine?"my-msg":"other-msg"}${isStarred?" starred":""}`;
    div.dataset.id=msg.id;
    const time=formatTime(msg.timestamp);
    let mediaHtml="";
    const type=msg.msg_type||"text";
    const url=msg.file_url?`${API}${msg.file_url}`:"";

    // Etiqueta reenviado
    const isForwarded = msg._forwarded || (msg.content && msg.content.startsWith("⏩ "));
    const forwardedLabel = isForwarded
        ? `<div class="msg-forwarded">↪ Reenviado</div>`
        : "";
    // Limpiar prefijo ⏩ del contenido si existe (ya se muestra en la etiqueta)
    if(isForwarded && msg.content) msg.content = msg.content.replace(/^⏩ /,"");

    if(type==="image"&&url) mediaHtml=`<img class="msg-image" src="${url}" onclick="openLightbox('${url}')" alt="${escHtml(msg.file_name||'')}">`;
    else if(type==="video"&&url) mediaHtml=`<video class="msg-video" controls src="${url}"></video>`;
    else if(type==="audio"&&url) mediaHtml=`<audio class="msg-audio" controls src="${url}"></audio>`;
    else if(type==="file"&&url) mediaHtml=`<a class="msg-file" href="${url}" target="_blank" download="${escHtml(msg.file_name||'archivo')}"><span class="msg-file-icon">${getFileIcon(msg.file_name||'')}</span><span class="msg-file-name">${escHtml(msg.file_name||'archivo')}</span></a>`;

    // ── CHECKS: ✓ enviado | ✓✓ gris = entregado | ✓✓ azul = leído ──
    let checksHtml="";
    if(mine){
        if(msg.is_read) checksHtml=`<span class="msg-checks checks-read" title="Visto">✓✓</span>`;
        else checksHtml=`<span class="msg-checks checks-delivered" title="Entregado">✓✓</span>`;
    }

    // Reply ref
    const refSender  = replyOverride?.sender  || msg.reply_to_sender  || "";
    const refContent = replyOverride?.content || msg.reply_to_content || "";
    const replyRef = refContent
        ? `<div class="msg-reply-ref" onclick="scrollToMsg(${msg.reply_to_id||0})">
               <div class="msg-reply-ref-bar"></div>
               <div class="msg-reply-ref-body">
                   <div class="msg-reply-ref-name">${escHtml(refSender)}</div>
                   <div class="msg-reply-ref-text">${escHtml(refContent)}</div>
               </div>
           </div>` : "";

    div.innerHTML=`
        ${forwardedLabel}
        <div class="msg-actions">
            <button class="msg-act-btn" title="Responder" onclick="quickReply(${msg.id},'${escHtml(msg.sender_username)}',this)">↩</button>
            <button class="msg-act-btn" title="Reenviar"  onclick="quickForward(${msg.id})">↪</button>
            <button class="msg-act-btn" title="Destacar"  onclick="quickStar(${msg.id},this)">⭐</button>
        </div>
        ${!mine?`<div class="msg-sender">${escHtml(msg.sender_username)}</div>`:""}
        ${replyRef}
        ${mediaHtml}
        ${msg.content?`<div class="msg-content">${escHtml(msg.content)}</div>`:""}
        <div class="msg-time"><span>${time}</span>${checksHtml}</div>`;

    div.addEventListener("contextmenu",e=>{e.preventDefault();showCtx(e,div,msg.id,mine,msg);});
    let lpt;
    div.addEventListener("touchstart",e=>{lpt=setTimeout(()=>showCtx(e.touches[0],div,msg.id,mine,msg),500);},{passive:true});
    div.addEventListener("touchend",()=>clearTimeout(lpt));
    out.appendChild(div); out.scrollTop=out.scrollHeight;
}

// ── LIGHTBOX ──────────────────────────────────────────────────────────────
function openLightbox(url){document.getElementById("lightbox-img").src=url;document.getElementById("lightbox").classList.add("open");}
function closeLightbox(){document.getElementById("lightbox").classList.remove("open");document.getElementById("lightbox-img").src="";}
document.getElementById("lightbox").addEventListener("click",e=>{if(e.target===document.getElementById("lightbox"))closeLightbox();});

// ── CARGAR HISTORIAL ──────────────────────────────────────────────────────
async function loadPrivate(id){
    try{
        // Cargar pin del chat privado
        const pinRes = await fetch(`${API}/messages/pin/private?user1_id=${myId}&user2_id=${id}`).catch(()=>null);
        if(pinRes?.ok){
            const pin = await pinRes.json();
            if(pin){
                const key=`private_${id}`;
                pinnedMsgs.set(key,{msgId:pin.message_id,text:pin.message_content||"📎 Archivo"});
                showPinnedBanner(pin.message_content||"📎 Archivo");
            }
        }
        // Cargar starred del usuario
        const starRes = await fetch(`${API}/messages/star/${myId}`).catch(()=>null);
        if(starRes?.ok){
            const stars = await starRes.json();
            stars.filter(s=>s.message_type==="private").forEach(s=>starredIds.add(s.message_id));
        }
        const res=await fetch(`${API}/messages/${myId}/${id}`);
        if(!res.ok){console.error("loadPrivate:",res.status);return;}
        const msgs=await res.json();
        msgs.forEach(m=>{
            renderMsg(m,m.sender_id===myId);
            if(m.id>lastMsgId) lastMsgId=m.id;
        });
        fetch(`${API}/messages/read/${id}/${myId}`,{method:"POST"}).catch(()=>{});
        updateHdrStatus(id);
    }catch(e){console.error(e);}
}
async function loadGroup(id){
    try{
        // Cargar pin del grupo
        const pinRes = await fetch(`${API}/messages/pin/group/${id}`).catch(()=>null);
        if(pinRes?.ok){
            const pin = await pinRes.json();
            if(pin){
                const key=`group_${id}`;
                pinnedMsgs.set(key,{msgId:pin.message_id,text:pin.message_content||"📎 Archivo"});
                showPinnedBanner(pin.message_content||"📎 Archivo");
            }
        }
        // Cargar starred del usuario
        const starRes = await fetch(`${API}/messages/star/${myId}`).catch(()=>null);
        if(starRes?.ok){
            const stars = await starRes.json();
            stars.filter(s=>s.message_type==="group").forEach(s=>starredIds.add(s.message_id));
        }
        const res=await fetch(`${API}/messages/group/${id}?user_id=${myId}`);
        if(!res.ok){console.error("loadGroup:",res.status);return;}
        const msgs=await res.json();
        msgs.forEach(m=>{
            renderMsg(m,m.sender_id===myId);
            if(m.id>lastMsgId) lastMsgId=m.id;
        });
    }catch(e){console.error(e);}
}

// ── ENVIAR MENSAJE ────────────────────────────────────────────────────────
async function sendMsg(){
    if(isSending) return;
    const input=document.getElementById("message");
    const text=input.value.trim();
    if(!text&&!pendingFile) return;
    if(!currentTarget) return;

    isSending=true;
    document.getElementById("send").disabled=true;
    const savedText=text;
    const savedReplyId     = replyToId;
    const savedReplySender = replyToSender;
    const savedReplyText   = replyToText;
    input.value="";

    try{
        let res;
        if(pendingFile){
            const fd=new FormData(); fd.append("file",pendingFile); fd.append("sender_id",myId);
            if(mode==="private"){ fd.append("receiver_id",currentTarget); res=await fetch(`${API}/files/private`,{method:"POST",body:fd}); }
            else { fd.append("group_id",currentTarget); res=await fetch(`${API}/files/group`,{method:"POST",body:fd}); }
            cancelFile();
        } else {
            const replyPayload = savedReplyId ? {reply_to_id:savedReplyId} : {};
            if(mode==="private"){
                res=await fetch(`${API}/messages/`,{method:"POST",headers:{"Content-Type":"application/json"},
                    body:JSON.stringify({sender_id:myId,receiver_id:currentTarget,content:savedText,...replyPayload})});
            } else {
                res=await fetch(`${API}/messages/group`,{method:"POST",headers:{"Content-Type":"application/json"},
                    body:JSON.stringify({sender_id:myId,group_id:currentTarget,content:savedText,...replyPayload})});
            }
        }
        if(!res.ok){
            const err=await res.json().catch(()=>({}));
            showToast("Error al enviar",err.detail||`HTTP ${res.status}`);
            input.value=savedText;
        } else {
            const msg=await res.json();
            if(msg.id){
                const localReply = savedReplyId ? {sender:savedReplySender,content:savedReplyText} : null;
                renderMsg(msg,true,localReply);
                lastMsgId=msg.id;
                cancelReply();
            }
        }
    }catch(e){
        showToast("Error de conexión","Verifica que el servidor esté corriendo");
        input.value=savedText;
    } finally {
        isSending=false;
        document.getElementById("send").disabled=false;
        input.focus();
    }
}
document.getElementById("send").addEventListener("click",sendMsg);
document.getElementById("message").addEventListener("keydown",e=>{
    if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendMsg();}
});

// ── POLLING ───────────────────────────────────────────────────────────────
async function poll(){
    if(!currentTarget) return;
    try{
        const url=mode==="private"
            ?`${API}/messages/${myId}/${currentTarget}`
            :`${API}/messages/group/${currentTarget}?user_id=${myId}`;
        const res=await fetch(url); if(!res.ok) return;
        const msgs=await res.json();
        let hasNew=false;
        msgs.forEach(m=>{
            if(m.id>lastMsgId){
                renderMsg(m,m.sender_id===myId); lastMsgId=m.id;
                if(m.sender_id!==myId){
                    notify(m.sender_username,m.content||"📎 Archivo",chatKey());
                    hasNew=true;
                    // Marcar online SOLO si el mensaje es muy reciente (< 3 min)
                    const msgAge = Date.now() - parseTime(m.timestamp).getTime();
                    if(msgAge < 180000) markOnline(m.sender_id);
                    else recordLastSeen(m.sender_id, m.timestamp);
                }
            }
            // Actualizar checks en tiempo real
            if(mode==="private"&&m.sender_id===myId){
                const el=document.querySelector(`[data-id="${m.id}"] .msg-checks`);
                if(el){
                    if(m.is_read){ el.className="msg-checks checks-read"; el.textContent="✓✓"; el.title="Visto"; }
                    else { el.className="msg-checks checks-delivered"; el.textContent="✓✓"; el.title="Entregado"; }
                }
            }
        });
        if(hasNew&&mode==="private"){
            fetch(`${API}/messages/read/${currentTarget}/${myId}`,{method:"POST"}).catch(()=>{});
        }
        // Actualizar estado online en header para chats privados
        if(mode==="private"){
            const hdrSub=document.getElementById("hdr-sub");
            hdrSub.textContent = isOnline(currentTarget)?"🟢 En línea":"⚫ Desconectado";
        }
    }catch(e){}
}

// Polling de badges para chats no activos
setInterval(async()=>{
    for(const li of document.querySelectorAll("#contacts-list .list-item")){
        const uid=Number(li.dataset.key?.replace("private_",""));
        if(!uid||(mode==="private"&&currentTarget===uid)) continue;
        try{
            const msgs=await(await fetch(`${API}/messages/${myId}/${uid}`)).json();
            if(!msgs.length) continue;
            const latest=msgs[msgs.length-1],key=`private_${uid}`;
            if(latest.sender_id!==myId) recordLastSeen(latest.sender_id, latest.timestamp);
            if(lastKnown[key]===undefined){lastKnown[key]=latest.id;continue;}
            if(latest.id>lastKnown[key]&&latest.sender_id!==myId){
                lastKnown[key]=latest.id;
                notify(latest.sender_username,latest.content||"📎 Archivo",key);
            }
        }catch(e){}
    }
    for(const li of document.querySelectorAll("#groups-list .list-item")){
        const gid=Number(li.dataset.key?.replace("group_",""));
        if(!gid||(mode==="group"&&currentTarget===gid)) continue;
        try{
            const msgs=await(await fetch(`${API}/messages/group/${gid}?user_id=${myId}`)).json();
            if(!msgs.length) continue;
            const latest=msgs[msgs.length-1],key=`group_${gid}`;
            if(lastKnown[key]===undefined){lastKnown[key]=latest.id;continue;}
            if(latest.id>lastKnown[key]&&latest.sender_id!==myId){
                lastKnown[key]=latest.id;
                const name=li.querySelector(".item-name")?.textContent??"Grupo";
                notify(name,`${latest.sender_username}: ${latest.content||"📎 Archivo"}`,key);
            }
        }catch(e){}
    }
},4000);

// ── REPLY ─────────────────────────────────────────────────────────────────
function setReply(msgId,sender,text){
    replyToId=msgId; replyToSender=sender; replyToText=text;
    document.getElementById("reply-bar-name").textContent=sender;
    document.getElementById("reply-bar-text").textContent=text||"📎 Archivo";
    document.getElementById("reply-bar").classList.add("show");
    document.getElementById("message").focus();
}
function cancelReply(){
    replyToId=null; replyToSender=null; replyToText=null;
    document.getElementById("reply-bar").classList.remove("show");
}

// ── MENÚ CONTEXTUAL ───────────────────────────────────────────────────────
function showCtx(e,el,id,mine,msg){
    if(selEl) selEl.classList.remove("selected");
    selEl=el; selId=id; selMine=mine; selMsg=msg||null;
    el.classList.add("selected");
    document.getElementById("ctx-del-all").style.display=mine?"flex":"none";
    const starEl=document.getElementById("ctx-star");
    const pinEl=document.getElementById("ctx-pin");
    if(starEl) starEl.textContent=starredIds.has(id)?"⭐ Quitar destacado":"⭐ Destacar";
    const ckey=chatKey();
    if(pinEl) pinEl.textContent=(ckey&&pinnedMsgs.has(ckey)&&pinnedMsgs.get(ckey).msgId===id)?"📌 Desfijar":"📌 Fijar mensaje";
    const menu=document.getElementById("msg-ctx");
    menu.classList.add("open");
    menu.style.left=`${Math.min(e.clientX,window.innerWidth-210)}px`;
    menu.style.top=`${Math.min(e.clientY,window.innerHeight-280)}px`;
}
function hideCtx(){
    document.getElementById("msg-ctx").classList.remove("open");
    if(selEl){selEl.classList.remove("selected");selEl=null;}
    selId=null; selMine=false; selMsg=null;
}
function ctxCopy(){
    const t=selEl?.querySelector(".msg-content")?.textContent||"";
    navigator.clipboard.writeText(t).then(()=>showToast("Copiado",""));
    hideCtx();
}
function ctxReply(){
    if(!selEl) return;
    const sender=selEl.querySelector(".msg-sender")?.textContent||(selMine?"Tú":"?");
    const text=selEl.querySelector(".msg-content")?.textContent||"";
    setReply(selId,sender,text);
    hideCtx();
}
function ctxForward(){
    if(!selEl) return;
    const text = selEl.querySelector(".msg-content")?.textContent||"";
    openForwardModal(text);
    hideCtx();
}
async function ctxStar(){
    if(!selId) return;
    const msgType = mode==="private"?"private":"group";
    if(starredIds.has(selId)){
        starredIds.delete(selId);
        selEl?.classList.remove("starred");
        await fetch(`${API}/messages/star?user_id=${myId}&message_id=${selId}&message_type=${msgType}`,{method:"DELETE"}).catch(()=>{});
        showToast("Destacado eliminado","");
    } else {
        starredIds.add(selId);
        selEl?.classList.add("starred");
        await fetch(`${API}/messages/star`,{method:"POST",headers:{"Content-Type":"application/json"},
            body:JSON.stringify({user_id:myId,message_id:selId,message_type:msgType})}).catch(()=>{});
        showToast("Mensaje destacado ⭐","");
    }
    hideCtx();
}
async function ctxPin(){
    if(!selId||!chatKey()) return;
    const key = chatKey();
    const text = selEl?.querySelector(".msg-content")?.textContent||"📎 Archivo";
    if(pinnedMsgs.has(key) && pinnedMsgs.get(key).msgId===selId){
        // Desfijar
        pinnedMsgs.delete(key);
        document.getElementById("pinned-banner")?.remove();
        if(mode==="private"){
            await fetch(`${API}/messages/pin/private?user1_id=${myId}&user2_id=${currentTarget}`,{method:"DELETE"}).catch(()=>{});
        } else {
            await fetch(`${API}/messages/pin/group/${currentTarget}?user_id=${myId}`,{method:"DELETE"}).catch(()=>{});
        }
        showToast("Mensaje desfijado","");
    } else {
        // Fijar
        pinnedMsgs.set(key, {msgId:selId, text});
        showPinnedBanner(text);
        if(mode==="private"){
            await fetch(`${API}/messages/pin/private`,{method:"POST",headers:{"Content-Type":"application/json"},
                body:JSON.stringify({message_id:selId,message_content:text,pinned_by:myId,user1_id:myId,user2_id:currentTarget})}).catch(()=>{});
        } else {
            await fetch(`${API}/messages/pin/group/${currentTarget}`,{method:"POST",headers:{"Content-Type":"application/json"},
                body:JSON.stringify({message_id:selId,message_content:text,pinned_by:myId})}).catch(()=>{});
        }
        showToast("Mensaje fijado 📌","");
    }
    const pinEl=document.getElementById("ctx-pin");
    if(pinEl) pinEl.textContent=(pinnedMsgs.has(key)&&pinnedMsgs.get(key).msgId===selId)?"📌 Desfijar":"📌 Fijar mensaje";
    hideCtx();
}
function showPinnedBanner(text){
    let banner=document.getElementById("pinned-banner");
    if(!banner){
        banner=document.createElement("div");
        banner.id="pinned-banner";
        banner.style.cssText="padding:8px 16px;background:var(--elevated);border-bottom:1px solid var(--border);border-left:3px solid var(--warn);font-size:.78rem;color:var(--text);display:flex;align-items:center;gap:8px;flex-shrink:0;cursor:pointer;";
        banner.innerHTML=`<span>📌</span><span id="pinned-text" style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500"></span><button onclick="event.stopPropagation();document.getElementById('pinned-banner').remove()" style="background:none;border:none;color:var(--muted);cursor:pointer;font-size:.9rem;padding:0 4px">✕</button>`;
        // Insertar DENTRO del wrapper del output (el div flex), antes del #output
        const wrapper = document.getElementById("output").parentElement;
        wrapper.insertBefore(banner, document.getElementById("output"));
    }
    document.getElementById("pinned-text").textContent=text;
}
async function ctxDeleteMe(){
    if(!selId) return;
    const url=mode==="private"?`${API}/messages/del-private/${selId}?user_id=${myId}&scope=me`:`${API}/messages/del-group/${selId}?user_id=${myId}&scope=me`;
    const res=await fetch(url,{method:"DELETE"});
    if(res.ok){selEl.remove();showToast("Eliminado","");}
    hideCtx();
}
async function ctxDeleteAll(){
    if(!selId||!selMine) return;
    const url=mode==="private"?`${API}/messages/del-private/${selId}?user_id=${myId}&scope=all`:`${API}/messages/del-group/${selId}?user_id=${myId}&scope=all`;
    const res=await fetch(url,{method:"DELETE"});
    if(res.ok){selEl.remove();showToast("Eliminado para todos","");}
    hideCtx();
}
document.addEventListener("click",e=>{
    const m=document.getElementById("msg-ctx");
    if(m.classList.contains("open")&&!m.contains(e.target)) hideCtx();
});

// ── SCROLL TO REPLIED MSG ─────────────────────────────────────────────────
function scrollToMsg(msgId){
    if(!msgId) return;
    const el=document.querySelector(`[data-id="${msgId}"]`);
    if(!el) return;
    el.scrollIntoView({behavior:"smooth",block:"center"});
    el.style.transition="outline .1s";
    el.style.outline="2px solid var(--accent)";
    el.style.outlineOffset="2px";
    setTimeout(()=>{el.style.outline="";el.style.outlineOffset="";},1200);
}

// ── QUICK ACTIONS ─────────────────────────────────────────────────────────
function quickReply(msgId,sender,btn){
    const bubble=btn.closest(".message");
    const text=bubble?.querySelector(".msg-content")?.textContent||"";
    setReply(msgId,sender,text);
}
function quickForward(msgId){
    const bubble=document.querySelector(`[data-id="${msgId}"]`);
    const text=bubble?.querySelector(".msg-content")?.textContent||"";
    openForwardModal(text);
}
async function quickStar(msgId,btn){
    const bubble=btn.closest(".message");
    const msgType = mode==="private"?"private":"group";
    if(starredIds.has(msgId)){
        starredIds.delete(msgId);
        bubble?.classList.remove("starred");
        await fetch(`${API}/messages/star?user_id=${myId}&message_id=${msgId}&message_type=${msgType}`,{method:"DELETE"}).catch(()=>{});
    } else {
        starredIds.add(msgId);
        bubble?.classList.add("starred");
        await fetch(`${API}/messages/star`,{method:"POST",headers:{"Content-Type":"application/json"},
            body:JSON.stringify({user_id:myId,message_id:msgId,message_type:msgType})}).catch(()=>{});
        showToast("⭐ Destacado","");
    }
}

// ── RESOLVER USERNAMES ────────────────────────────────────────────────────
async function resolveUsernames(raw){
    const ids=[];
    for(const name of raw.split(",").map(s=>s.trim()).filter(Boolean)){
        const res=await fetch(`${API}/auth/user/${name}`);
        if(!res.ok) throw new Error(`Usuario "${name}" no encontrado`);
        ids.push((await res.json()).id);
    }
    return ids;
}

// ── MODALES ───────────────────────────────────────────────────────────────
document.getElementById("btn-new-group").onclick=()=>{
    document.getElementById("new-group-name").value="";
    document.getElementById("new-group-desc").value="";
    document.getElementById("new-group-members").value="";
    document.getElementById("err-group").textContent="";
    openModal("modal-group");
};
document.getElementById("btn-create-group").onclick=async()=>{
    const name=document.getElementById("new-group-name").value.trim();
    const desc=document.getElementById("new-group-desc").value.trim();
    const raw=document.getElementById("new-group-members").value.trim();
    const errEl=document.getElementById("err-group"); errEl.textContent="";
    if(!name){errEl.textContent="Escribe un nombre";return;}
    let ids=[myId];
    if(raw){try{(await resolveUsernames(raw)).forEach(id=>{if(!ids.includes(id))ids.push(id);});}catch(e){errEl.textContent=e.message;return;}}
    try{
        const res=await fetch(`${API}/groups/`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,description:desc,member_ids:ids})});
        if(!res.ok){errEl.textContent=(await res.json()).detail;return;}
        const g=await res.json(); closeModal("modal-group");
        await loadGroups(); switchTab("g");
        setTimeout(()=>{const li=document.querySelector(`[data-key="group_${g.id}"]`);if(li)li.click();},100);
    }catch(e){errEl.textContent="Error de conexión";}
};
document.getElementById("btn-confirm-member").onclick=async()=>{
    const raw=document.getElementById("add-member-input").value.trim();
    const errEl=document.getElementById("err-member"); errEl.textContent="";
    if(!raw){errEl.textContent="Escribe al menos un username";return;}
    let ids; try{ids=await resolveUsernames(raw);}catch(e){errEl.textContent=e.message;return;}
    try{
        const res=await fetch(`${API}/groups/${currentTarget}/add-members`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({member_ids:ids})});
        const result=await res.json();
        if(!res.ok){errEl.textContent=result.detail;return;}
        closeModal("modal-add-member"); document.getElementById("add-member-input").value="";
        await refreshGroupData(currentTarget); await loadGroups();
        showToast("Miembros añadidos",result.added?.join(", ")||"");
    }catch(e){errEl.textContent="Error de conexión";}
};
function openModal(id){document.getElementById(id).classList.add("open");}
function closeModal(id){document.getElementById(id).classList.remove("open");}
document.addEventListener("keydown",e=>{
    if(e.key==="Escape"){
        document.querySelectorAll(".modal-overlay.open").forEach(m=>m.classList.remove("open"));
        document.getElementById("forward-modal")?.classList.remove("open");
        cancelPreview(); hideCtx(); closeLightbox();
    }
});

// ── SALIR DEL GRUPO ───────────────────────────────────────────────────────
async function leaveGroup(){
    if(!currentTarget) return;
    document.getElementById("modal-confirm-title").textContent="🚶 ¿Salir del grupo?";
    document.getElementById("modal-confirm-body").textContent="Dejarás de recibir mensajes de este grupo.";
    document.getElementById("btn-confirm-action").textContent="Sí, salir";
    document.getElementById("btn-confirm-action").onclick=async()=>{
        const res=await fetch(`${API}/groups/${currentTarget}/leave/${myId}`,{method:"DELETE"});
        if(res.ok){closeModal("modal-confirm");resetChatUI();clearInterval(pollTimer);mode=null;currentTarget=null;await loadGroups();showToast("Saliste del grupo","");}
    };
    openModal("modal-confirm");
}

// ── RESET UI ──────────────────────────────────────────────────────────────
function resetChatUI(){
    document.getElementById("output").innerHTML="";
    document.getElementById("hdr-title").textContent="Selecciona un chat";
    document.getElementById("hdr-sub").textContent="";
    document.getElementById("hdr-desc").textContent="";
    document.getElementById("hdr-avatar").style.display="none";
    document.getElementById("admin-only-badge").style.display="none";
    document.getElementById("message").disabled=true;
    document.getElementById("send").disabled=true;
    document.getElementById("btn-attach").disabled=true;
    ["btn-members","btn-add-member","btn-toggle-admin","btn-del-grp-chat",
     "btn-del-group","btn-edit-desc","btn-leave-group","btn-block","btn-unblock","btn-del-chat"]
    .forEach(id=>show(id,false));
}

// ── DROPDOWN ──────────────────────────────────────────────────────────────
function toggleDropdown(){ document.getElementById("dropdown-menu").classList.toggle("open"); }
function closeDropdown(){ document.getElementById("dropdown-menu").classList.remove("open"); }
document.addEventListener("click",e=>{
    const dd=document.getElementById("main-dropdown");
    if(dd&&!dd.contains(e.target)) closeDropdown();
},{capture:true});
function openEditDesc(){
    document.getElementById("desc-input").value=currentGroupData?.description||"";
    document.getElementById("err-desc").textContent="";
    openModal("modal-desc");
}
function updateDropdownForMode(){
    const pvt=mode==="private",grp=mode==="group";
    document.getElementById("dd-sep-pvt").style.display=pvt?"block":"none";
    document.getElementById("dd-sec-pvt").style.display=pvt?"block":"none";
    document.getElementById("dd-sep-grp").style.display=grp?"block":"none";
    document.getElementById("dd-sec-grp").style.display=grp?"block":"none";
    updateNotifStatus();
}