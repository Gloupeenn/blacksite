(() => {
  const cfg = window.BLACKSITE_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  let db, user, profile, currentView = "dashboard", currentChannel = null, toastTimer, messageSubscription = null;
  const roleNames = {commander:"COMMANDER", intelligence:"INTELLIGENCE", operations:"OPERATIONS", operative:"OPERATIVE"};
  const canManageIntel = () => ["commander","intelligence"].includes(profile?.role);
  const canManageOps = () => ["commander","operations"].includes(profile?.role);
  const isCommander = () => profile?.role === "commander";
  const esc = (s="") => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const date = (s) => s ? new Date(s).toLocaleString("es-AR",{dateStyle:"short",timeStyle:"short"}) : "—";
  const badge = (s) => { let cls=["critical","high","hostile","urgent","classified"].includes(String(s).toLowerCase())?"red":["medium","active","in_progress"].includes(String(s).toLowerCase())?"amber":"gray"; return `<span class="badge ${cls}">${esc(String(s||"UNSPECIFIED").replaceAll("_"," "))}</span>`; };
  const toast = (msg) => { $("toast").textContent=msg; $("toast").classList.add("show"); clearTimeout(toastTimer); toastTimer=setTimeout(()=>$("toast").classList.remove("show"),3200); };
  const fail = (e) => { console.error(e); toast(e?.message || "Operation failed"); };
  const log = async(action,entity_type,entity_id=null,details={}) => { try { await db.from("audit_logs").insert({actor_id:user.id,action,entity_type,entity_id,details}); } catch(e){console.warn("audit",e.message)} };
  const getProfile = async () => {
    const {data,error}=await db.from("profiles").select("*").eq("id",user.id).single();
    if(error) throw error; profile=data;
  };
  const showApp = () => {
    $("login-screen").classList.add("hidden"); $("app").classList.remove("hidden");
    $("user-callsign").textContent=profile.callsign || user.email.split("@")[0].toUpperCase();
    $("user-role").textContent=roleNames[profile.role] || profile.role.toUpperCase();
    $("user-avatar").textContent=(profile.callsign || "OP").slice(0,2).toUpperCase();
    $("footer-user").textContent=`SESSION: ${profile.callsign || user.email}`;
  };
  const page = (title,view) => { $("page-title").textContent=title; $("breadcrumb").textContent=`BLACKSITE / ${view.toUpperCase()}`; currentView=view; document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.view===view)); };
  const setView = async(view) => { page(({dashboard:"COMMAND CENTER",communications:"COMMUNICATIONS",intelligence:"INTELLIGENCE FILES",operations:"OPERATIONS",threats:"THREAT REGISTRY",deaddrop:"DEAD DROP",personnel:"PERSONNEL",audit:"AUDIT LOG"})[view]||view.toUpperCase(),view); $("view").innerHTML='<div class="loading">RETRIEVING RECORDS...</div>'; try { await renderView(view); } catch(e){ $("view").innerHTML=`<div class="panel"><div class="badge red">QUERY ERROR</div><p>${esc(e.message)}</p><p class="tagline">Verificá que hayas ejecutado supabase-schema.sql y configurado las políticas de acceso.</p></div>`; } };
  const panel = (title,body,action="") => `<section class="panel"><div class="panel-head"><div class="panel-title">${title}</div>${action}</div>${body}</section>`;
  const empty = (s="NO RECORDS FOUND") => `<div class="empty">${s}</div>`;
  const stat = (label,value,note) => `<div class="stat-card"><div class="stat-label">${label}</div><div class="stat-value">${value}</div><div class="stat-note">${note}</div></div>`;
  const table = (headers,rows) => rows.length ? `<div class="table-wrap"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>` : empty();
  const addButton = (id,label="＋ NEW RECORD") => `<button class="btn primary" id="${id}">${label}</button>`;
  const formPanel = (title,fields,submitLabel="SAVE RECORD") => `<div class="panel"><div class="panel-title">${title}</div><form id="record-form"><div class="form-grid">${fields}</div><div class="form-actions"><button type="button" class="btn" id="cancel-form">CANCEL</button><button class="btn primary" type="submit">${submitLabel}</button></div></form></div>`;
  const input = (name,label,placeholder="",full=false,type="text") => `<label class="field ${full?"full":""}">${label}<input name="${name}" type="${type}" placeholder="${placeholder}" ${name==="title"||name==="codename"?"required":""}></label>`;
  const select = (name,label,opts,full=false) => `<label class="field ${full?"full":""}">${label}<select name="${name}">${opts.map(o=>`<option value="${o[0]}">${o[1]}</option>`).join("")}</select></label>`;
  const area = (name,label,placeholder="",full=true) => `<label class="field ${full?"full":""}">${label}<textarea name="${name}" placeholder="${placeholder}"></textarea></label>`;
  const bindForm = (onSubmit) => { $("cancel-form")?.addEventListener("click",()=>setView(currentView)); $("record-form")?.addEventListener("submit",async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);const obj=Object.fromEntries(fd.entries());try{await onSubmit(obj);toast("RECORD COMMITTED");await setView(currentView)}catch(err){fail(err)}}); };
  async function renderView(view){
    if(view==="dashboard") return dashboard();
    if(view==="communications") return communications();
    if(view==="intelligence") return intelligence();
    if(view==="operations") return operations();
    if(view==="threats") return threats();
    if(view==="deaddrop") return deaddrop();
    if(view==="personnel") return personnel();
    if(view==="audit") return audit();
  }
  async function dashboard(){
    const [ops,threats,reports,msgs,people]=await Promise.all([
      db.from("operations").select("id,status",{count:"exact"}).in("status",["active","planning"]),
      db.from("threats").select("id",{count:"exact"}).in("level",["critical","high"]),
      db.from("intel_reports").select("id",{count:"exact"}),
      db.from("messages").select("id,body,created_at,channels(name),profiles(callsign)").order("created_at",{ascending:false}).limit(5),
      db.from("profiles").select("id",{count:"exact"}).eq("active",true)
    ]);
    [ops,threats,reports,msgs,people].forEach(r=>{if(r.error)throw r.error});
    const feed=(msgs.data||[]).map(m=>`<div class="feed-item"><b>${esc(m.profiles?.callsign||"OPERATIVE")} // #${esc(m.channels?.name||"CHANNEL")}</b><p>${esc(m.body)}</p><small>${date(m.created_at)}</small></div>`).join("");
    $("view").innerHTML=`<div class="grid stats-grid">${stat("ACTIVE OPERATIONS",ops.count??0,"PLANNING / ACTIVE")}${stat("HIGH-RISK THREATS",threats.count??0,"CRITICAL / HIGH")}${stat("INTELLIGENCE FILES",reports.count??0,"REGISTERED REPORTS")}${stat("ACTIVE PERSONNEL",people.count??0,"AUTHORIZED OPERATIVES")}</div>
    <div class="grid two-col">${panel("LATEST TRANSMISSIONS",feed||empty("NO RECENT TRANSMISSIONS"),`<button class="btn small" data-go="communications">OPEN COMMS →</button>`)}${panel("COMMAND SHORTCUTS",`<div class="quick-actions"><button class="btn" data-go="intelligence">＋ INTEL REPORT</button><button class="btn" data-go="operations">＋ OPERATION</button><button class="btn" data-go="threats">＋ THREAT ENTRY</button><button class="btn" data-go="deaddrop">＋ DEAD DROP</button></div><p class="tagline" style="margin-top:18px">All actions are associated with your authenticated account. Access is enforced by database policies.</p>`)}</div>
    ${panel("NETWORK DIRECTIVE",`<div class="tagline">Maintain operational security. Verify intelligence before acting on it. Do not store real-world personal data, account credentials, or information that members have not agreed to share. BLACKSITE is an independent clan coordination tool, not an official 2b2t service.</div>`)}`;
    document.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>setView(b.dataset.go));
  }
  async function communications(){
    if(messageSubscription){ await db.removeChannel(messageSubscription); messageSubscription=null; }
    const {data:channels,error}=await db.from("channels").select("*").order("id");if(error)throw error;
    if(!currentChannel && channels?.length) currentChannel=channels[0].id;
    $("view").innerHTML=panel("SECURE COMMUNICATIONS",`<div class="chat-layout"><div class="channel-list">${(channels||[]).map(c=>`<button class="channel-btn ${c.id===currentChannel?"active":""}" data-channel="${c.id}"># ${esc(c.name)}</button>`).join("")}</div><div class="chat-main"><div class="section-kicker" id="channel-title">SELECTED CHANNEL</div><div class="chat-feed" id="chat-feed">${empty("SELECT A CHANNEL")}</div><form id="message-form" class="inline-form"><input name="body" maxlength="4000" required placeholder="Transmit message..."><button class="btn primary">SEND ↗</button></form></div></div><p class="tagline">Messages are visible to authenticated clan members. They are protected by account access and database row policies, but are not end-to-end encrypted.</p>`);
    document.querySelectorAll("[data-channel]").forEach(b=>b.onclick=()=>{currentChannel=b.dataset.channel;communications()});
    if(currentChannel){
      const ch=channels.find(c=>c.id===currentChannel);
      $("channel-title").textContent=`CHANNEL // ${ch?.name?.toUpperCase()||"UNKNOWN"}`;
      await loadMessages();
      messageSubscription = db.channel("blacksite-chat-"+currentChannel)
        .on("postgres_changes",{event:"INSERT",schema:"public",table:"messages",filter:`channel_id=eq.${currentChannel}`},()=>loadMessages())
        .subscribe();
    }
    $("message-form").onsubmit=async e=>{e.preventDefault();const body=new FormData(e.currentTarget).get("body").trim();if(!body)return;const {error}=await db.from("messages").insert({channel_id:currentChannel,sender_id:user.id,body});if(error)throw error;await log("MESSAGE_SENT","message",null,{channel_id:currentChannel});e.currentTarget.reset();await loadMessages()};
  }
  async function loadMessages(){const {data,error}=await db.from("messages").select("id,body,created_at,sender_id,profiles(callsign)").eq("channel_id",currentChannel).order("created_at",{ascending:true}).limit(100);if(error)throw error;$("chat-feed").innerHTML=(data||[]).map(m=>`<div class="message"><div class="message-head"><b>${esc(m.profiles?.callsign||"OPERATIVE")}${m.sender_id===user.id?" · YOU":""}</b><small>${date(m.created_at)}</small></div><p>${esc(m.body)}</p></div>`).join("")||empty("NO TRANSMISSIONS IN THIS CHANNEL");$("chat-feed").scrollTop=$("chat-feed").scrollHeight;}
  async function intelligence(){
    const {data,error}=await db.from("intel_reports").select("*,profiles(callsign)").order("created_at",{ascending:false});if(error)throw error;
    const rows=(data||[]).map(r=>`<tr><td><b>${esc(r.title)}</b><div class="tagline">${esc(r.category||"GENERAL")}</div></td><td>${badge(r.classification)}</td><td>${badge(r.status)}</td><td>${esc(r.profiles?.callsign||"—")}</td><td>${date(r.created_at)}</td></tr>`);
    $("view").innerHTML=panel("INTELLIGENCE DATABASE",table(["FILE / CATEGORY","CLASSIFICATION","STATUS","AUTHOR","CREATED"],rows),canManageIntel()?addButton("new-intel"):"");
    if(canManageIntel())$("new-intel").onclick=()=>{ $("view").innerHTML=formPanel("NEW INTELLIGENCE FILE",input("title","FILE TITLE","Operation / subject")+input("category","CATEGORY","Reconnaissance")+select("classification","CLASSIFICATION",[["restricted","RESTRICTED"],["confidential","CONFIDENTIAL"],["secret","SECRET"],["top_secret","TOP SECRET"]])+select("status","STATUS",[["unverified","UNVERIFIED"],["verified","VERIFIED"],["archived","ARCHIVED"]])+input("location","LOCATION / COORDINATES","Optional")+area("content","REPORT CONTENT","Findings, source reliability, evidence references..."));bindForm(async o=>{const {error}=await db.from("intel_reports").insert({...o,created_by:user.id});if(error)throw error;await log("INTEL_CREATED","intel_report",null,{title:o.title})})};
  }
  async function operations(){
    const {data,error}=await db.from("operations").select("*,profiles(callsign)").order("created_at",{ascending:false});if(error)throw error;
    const rows=(data||[]).map(o=>`<tr><td><b>${esc(o.codename)}</b><div class="tagline">${esc(o.title)}</div></td><td>${badge(o.status)}</td><td>${badge(o.priority)}</td><td>${esc(o.location||"—")}</td><td>${esc(o.profiles?.callsign||"—")}</td><td>${date(o.created_at)}</td></tr>`);
    $("view").innerHTML=panel("OPERATIONAL PLANNING",table(["CODENAME / OBJECTIVE","STATUS","PRIORITY","AREA","LEAD","CREATED"],rows),canManageOps()?addButton("new-op"):"");
    if(canManageOps())$("new-op").onclick=()=>{$("view").innerHTML=formPanel("REGISTER OPERATION",input("codename","CODENAME","NIGHTFALL")+input("title","OPERATION TITLE","Reconnaissance of region")+select("status","STATUS",[["planning","PLANNING"],["active","ACTIVE"],["completed","COMPLETED"],["aborted","ABORTED"]])+select("priority","PRIORITY",[["low","LOW"],["normal","NORMAL"],["high","HIGH"],["critical","CRITICAL"]])+input("location","LOCATION / COORDINATES","Optional")+area("objective","OBJECTIVE / BRIEF","Purpose, assignments, notes..."));bindForm(async o=>{const {error}=await db.from("operations").insert({...o,created_by:user.id});if(error)throw error;await log("OPERATION_CREATED","operation",null,{codename:o.codename})})};
  }
  async function threats(){
    const {data,error}=await db.from("threats").select("*,profiles(callsign)").order("updated_at",{ascending:false});if(error)throw error;
    const rows=(data||[]).map(t=>`<tr><td><b>${esc(t.subject)}</b><div class="tagline">${esc(t.kind||"UNKNOWN")}</div></td><td>${badge(t.level)}</td><td>${badge(t.status)}</td><td>${esc(t.last_seen||"—")}</td><td>${esc(t.profiles?.callsign||"—")}</td></tr>`);
    $("view").innerHTML=panel("THREAT REGISTRY",table(["SUBJECT","TYPE","THREAT LEVEL","LAST OBSERVED","REPORTED BY"],rows),canManageIntel()?addButton("new-threat"):"");
    if(canManageIntel())$("new-threat").onclick=()=>{$("view").innerHTML=formPanel("NEW THREAT ENTRY",input("subject","SUBJECT / CLAN","Name or callsign")+input("kind","ENTITY TYPE","Player / group / location")+select("level","THREAT LEVEL",[["low","LOW"],["medium","MEDIUM"],["high","HIGH"],["critical","CRITICAL"]])+select("status","STATUS",[["unverified","UNVERIFIED"],["monitoring","MONITORING"],["hostile","HOSTILE"],["neutralized","NEUTRALIZED"]])+input("last_seen","LAST OBSERVED","Date / coordinates")+area("notes","FIELD NOTES","Observed behavior, source, confidence..."));bindForm(async o=>{const {error}=await db.from("threats").insert({...o,reported_by:user.id});if(error)throw error;await log("THREAT_REPORTED","threat",null,{subject:o.subject})})};
  }
  async function deaddrop(){
    const {data:people,error:pErr}=await db.from("profiles").select("id,callsign").eq("active",true).neq("id",user.id);if(pErr)throw pErr;
    const {data,error}=await db.from("dead_drops").select("*,sender:profiles!dead_drops_sender_id_fkey(callsign),recipient:profiles!dead_drops_recipient_id_fkey(callsign)").or(`sender_id.eq.${user.id},recipient_id.eq.${user.id}`).order("created_at",{ascending:false});if(error)throw error;
    const rows=(data||[]).map(d=>`<tr><td><b>${esc(d.title)}</b><div class="tagline">${esc(d.sender?.callsign||"—")} → ${esc(d.recipient?.callsign||"—")}</div></td><td>${d.recipient_id===user.id?(d.read_at?"READ":"UNREAD"):"SENT"}</td><td>${d.expires_at?date(d.expires_at):"NO EXPIRY"}</td><td>${date(d.created_at)}</td><td><button class="btn small" data-open-drop="${d.id}">OPEN</button></td></tr>`);
    $("view").innerHTML=panel("DEAD DROP // PRIVATE DELIVERY",table(["MESSAGE","STATE","EXPIRES","CREATED",""],rows),`<button class="btn primary" id="new-drop">＋ NEW DROP</button>`)+`<div id="drop-detail"></div><p class="tagline">Only sender and recipient can read a drop. Content is stored in the database; it is not end-to-end encrypted.</p>`;
    $("new-drop").onclick=()=>{$("drop-detail").innerHTML=formPanel("CREATE DEAD DROP",input("title","SUBJECT","Priority dispatch")+select("recipient_id","RECIPIENT",(people||[]).map(p=>[p.id,p.callsign||"OPERATIVE"]))+select("expiry_hours","AUTO-EXPIRY",[["1","1 HOUR"],["24","24 HOURS"],["72","72 HOURS"],["168","7 DAYS"],["0","NO EXPIRY"]])+area("body","MESSAGE CONTENT","Private dispatch..."));bindForm(async o=>{const expiry=o.expiry_hours==="0"?null:new Date(Date.now()+Number(o.expiry_hours)*3600000).toISOString();const {error}=await db.from("dead_drops").insert({title:o.title,body:o.body,recipient_id:o.recipient_id,sender_id:user.id,expires_at:expiry});if(error)throw error;await log("DEADDROP_SENT","dead_drop",null,{recipient_id:o.recipient_id})})};
    document.querySelectorAll("[data-open-drop]").forEach(b=>b.onclick=async()=>{const d=(data||[]).find(x=>x.id===b.dataset.openDrop);if(!d)return;if(d.recipient_id===user.id&&!d.read_at){await db.from("dead_drops").update({read_at:new Date().toISOString()}).eq("id",d.id)}$("drop-detail").innerHTML=panel(esc(d.title),`<div class="tagline">FROM ${esc(d.sender?.callsign||"—")} // TO ${esc(d.recipient?.callsign||"—")} // ${date(d.created_at)}</div><p style="white-space:pre-wrap;line-height:1.8">${esc(d.body)}</p>`)});
  }
  async function personnel(){
    const {data,error}=await db.from("profiles").select("*").order("created_at");if(error)throw error;
    const rows=(data||[]).map(p=>`<tr><td><b>${esc(p.callsign||"UNASSIGNED")}</b><div class="tagline">${esc(p.department||"GENERAL")}</div></td><td>${badge(roleNames[p.role]||p.role)}</td><td>${p.active?badge("ACTIVE"):badge("SUSPENDED")}</td><td>${date(p.created_at)}</td>${isCommander()?`<td><button class="btn small" data-edit-person="${p.id}">EDIT</button></td>`:""}</tr>`);
    $("view").innerHTML=panel("PERSONNEL ROSTER",table(["CALLSIGN / DEPARTMENT","CLEARANCE","STATUS","JOINED",...(isCommander()?[""]:[])],rows),`<span class="badge">${(data||[]).length} REGISTERED</span>`)+`<p class="tagline">New accounts are created by an administrator in Supabase Authentication. Role changes are restricted to COMMANDER.</p>`;
    if(isCommander())document.querySelectorAll("[data-edit-person]").forEach(b=>b.onclick=()=>{const p=data.find(x=>x.id===b.dataset.editPerson);$("view").innerHTML=formPanel("UPDATE PERSONNEL",input("callsign","CALLSIGN",p.callsign||"")+input("department","DEPARTMENT",p.department||"")+select("role","CLEARANCE",[["commander","COMMANDER"],["intelligence","INTELLIGENCE"],["operations","OPERATIONS"],["operative","OPERATIVE"]])+select("active","ACCOUNT STATUS",[["true","ACTIVE"],["false","SUSPENDED"]]));bindForm(async o=>{const {error}=await db.from("profiles").update({callsign:o.callsign,department:o.department,role:o.role,active:o.active==="true"}).eq("id",p.id);if(error)throw error;await log("PERSONNEL_UPDATED","profile",p.id,{role:o.role,active:o.active})})});
  }
  async function audit(){
    const {data,error}=await db.from("audit_logs").select("*,profiles(callsign)").order("created_at",{ascending:false}).limit(150);if(error)throw error;
    const rows=(data||[]).map(a=>`<tr><td>${date(a.created_at)}</td><td>${esc(a.profiles?.callsign||"SYSTEM")}</td><td>${esc(a.action)}</td><td>${esc(a.entity_type)}</td><td><span class="tagline">${esc(JSON.stringify(a.details||{}))}</span></td></tr>`);
    $("view").innerHTML=panel("AUDIT TRAIL",table(["TIMESTAMP","ACTOR","ACTION","ENTITY","DETAILS"],rows))+`<p class="tagline">Append-only event history for ordinary users. Commander access required. Database administrators can still manage records at the infrastructure level.</p>`;
  }
  async function init(){
    if(!cfg.SUPABASE_URL||!cfg.SUPABASE_ANON_KEY||cfg.SUPABASE_URL.includes("TU-PROYECTO")){$("login-error").textContent="SYSTEM NOT CONFIGURED // Edit config.js with your Supabase project credentials.";return}
    db=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY);
    const {data:{session}}=await db.auth.getSession();
    if(session){user=session.user;try{await getProfile();if(!profile.active)throw new Error("ACCOUNT SUSPENDED");showApp();await setView("dashboard")}catch(e){$("login-error").textContent=e.message;await db.auth.signOut()}}
    $("login-form").onsubmit=async e=>{e.preventDefault();$("login-error").textContent="";const {data,error}=await db.auth.signInWithPassword({email:$("email").value,password:$("password").value});if(error){$("login-error").textContent="AUTHENTICATION FAILED // "+error.message;return}user=data.user;try{await getProfile();if(!profile.active)throw new Error("ACCOUNT SUSPENDED");showApp();await log("SESSION_STARTED","session");await setView("dashboard")}catch(err){$("login-error").textContent=err.message;await db.auth.signOut()}};
    $("logout-btn").onclick=async()=>{await log("SESSION_TERMINATED","session");await db.auth.signOut();location.reload()};
    document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>setView(b.dataset.view)));
    setInterval(()=>$("clock").textContent=new Date().toISOString().slice(11,19)+" UTC",1000);
    db.auth.onAuthStateChange((_event,session)=>{if(!session&&user)location.reload()});
  }
  document.addEventListener("DOMContentLoaded",init);
})();
