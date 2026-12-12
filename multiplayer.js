(() => {
 const $=id=>document.getElementById(id),panel=$("mp-panel"),status=$("mp-status"),playersEl=$("mp-players"),eventsEl=$("mp-events");
 let socket=null,roomCode="",playerId="",lastSend=0,chatName="بازیکن",voiceStream=null,voiceEnabled=false,voicePendingStart=false;
 let playerKey="";
 try{playerKey=localStorage.getItem("nexora-player-key")||"";if(!/^[a-zA-Z0-9-]{16,80}$/.test(playerKey)){playerKey=crypto.randomUUID();localStorage.setItem("nexora-player-key",playerKey)}}catch{playerKey=(crypto.randomUUID?crypto.randomUUID():("nexora-"+Math.random().toString(36).slice(2)+Date.now()))}
 window.adventurersSaveProfile=()=>{if(socket&&socket.readyState===WebSocket.OPEN&&window.adventurersGetProfileData)send({type:"saveProfile",profile:window.adventurersGetProfileData()})};const voicePeers=new Map(),pendingIce=new Map();
 const remotes=new Map(),chatBox=$("global-chat-messages");
const pingBadge=document.getElementById("nexora-ping")||document.createElement("div");pingBadge.id="nexora-ping";pingBadge.textContent="پینگ اتصال: -- ms";
Object.assign(pingBadge.style,{position:"fixed",left:"12px",top:"calc(48px + env(safe-area-inset-top,0px))",zIndex:"999999",padding:"8px 12px",minWidth:"150px",textAlign:"center",borderRadius:"12px",background:"rgba(8,20,38,.96)",border:"2px solid #52d6ff",boxShadow:"0 3px 14px rgba(0,0,0,.65)",color:"#7dffb0",font:"bold 14px Tahoma",pointerEvents:"none",display:"block",visibility:"visible"});
if(!pingBadge.isConnected)document.body.appendChild(pingBadge);
let pingSentAt=0,pingTimer=null,lastPing=0,pingAwaiting=false;
function pingStart(){if(pingTimer)clearInterval(pingTimer);pingTimer=setInterval(()=>{if(socket&&socket.readyState===WebSocket.OPEN){pingSentAt=performance.now();pingAwaiting=true;pingBadge.textContent="پینگ اتصال: در حال سنجش…";send({type:"ping",sentAt:pingSentAt})}else{pingBadge.textContent="پینگ اتصال: قطع";pingBadge.style.color="#ff9b9b"}},3000)}
pingStart();
 const say=t=>{status.textContent=t};
 const addEvent=t=>{const p=document.createElement("div");p.textContent=t;eventsEl.prepend(p);while(eventsEl.children.length>5)eventsEl.lastChild.remove()};
 function chatLine(name,text){const p=document.createElement("div");p.textContent=name+": "+text;chatBox.appendChild(p);while(chatBox.children.length>80)chatBox.firstChild.remove();chatBox.scrollTop=chatBox.scrollHeight}
 $("multi")?.addEventListener("click",()=>{panel.hidden=!panel.hidden});
 $("mp-close").addEventListener("click",()=>panel.hidden=true);
 const serverInput=$("mp-server");
 try{serverInput.value=localStorage.getItem("adventurers-server-url")||"wss://adventurers-multiplayer-nfdd.onrender.com"}catch{serverInput.value="wss://adventurers-multiplayer-nfdd.onrender.com"}
 const nameInput=$("mp-name");nameInput.value=playerName||"بازیکن";
 function connect(){
  const url=serverInput.value.trim();if(!/^wss?:\/\//i.test(url)){say("آدرس سرور باید با wss:// یا ws:// شروع شود.");return false}
  try{localStorage.setItem("adventurers-server-url",url)}catch{}
  if(socket&&socket.readyState===WebSocket.OPEN)return true;
  if(socket&&socket.readyState===WebSocket.CONNECTING)return true;
  try{socket=new WebSocket(url)}catch(e){say("آدرس سرور معتبر نیست.");return false}
  say("در حال اتصال به سرور...");
  socket.onopen=()=>{say("به سرور وصل شدی.");$("global-chat-status").textContent="چت جهانی متصل است؛ پیام خودت را بفرست.";pingSentAt=performance.now();pingAwaiting=true;pingBadge.textContent="پینگ اتصال: در حال سنجش…";send({type:"ping",sentAt:pingSentAt});};
  socket.onclose=()=>{pingAwaiting=false;pingBadge.textContent="پینگ اتصال: قطع";pingBadge.style.color="#ff9b9b";say("اتصال قطع شد. اگر Render خواب بوده، دوباره تلاش کن.");$("global-chat-status").textContent="اتصال چت قطع شد";$("online-count").textContent="● آنلاین: ۰";roomCode="";playersEl.textContent="";clearRemotes()};
  socket.onerror=()=>say("اتصال به سرور برقرار نشد؛ آدرس Render را بررسی کن.");
  socket.onmessage=e=>{let m;try{m=JSON.parse(e.data)}catch{return}handle(m)};
  return true;
 }
 window.adventurersConnect=connect;
 window.adventurersEnterWorld=(name,character)=>{chatName=name||playerName||"بازیکن";whenReady(()=>send({type:"enterWorld",name:chatName,character:character||"Ranger",playerKey,initialProfile:window.adventurersGetProfileData?window.adventurersGetProfileData():{}}))};
 window.adventurersUpdateState=(pos,rotation)=>{if(roomCode!=="WORLD"||!socket||socket.readyState!==WebSocket.OPEN)return;const now=performance.now();if(now-lastSend<65)return;lastSend=now;send({type:"state",x:pos.x,y:pos.y,z:pos.z,rotation})};
 const send=o=>{if(socket&&socket.readyState===WebSocket.OPEN)socket.send(JSON.stringify(o));else say("اول به سرور وصل شو.")};
 function characterById(id){return(CH||[]).find(c=>c.id===id)||CH[0]}
 async function addRemote(p){
  if(!p||p.id===playerId||remotes.has(p.id))return;
  const c=characterById(p.character);
  try{const [gltf,clips]=await Promise.all([load(U(c.file)),getClips()]),model=gltf.scene,bounds=new THREE.Box3().setFromObject(model),scale=2/Math.max(.01,bounds.max.y-bounds.min.y);
   model.scale.setScalar(scale);model.position.y=-bounds.min.y*scale;const root=new THREE.Group();root.add(model);root.position.set(p.x||0,p.y||0,p.z||0);root.rotation.y=p.rotation||0;G.add(root);
   const mixer=new THREE.AnimationMixer(model),idle=clips.Idle_A?mixer.clipAction(clips.Idle_A):null;if(idle)idle.play();
   remotes.set(p.id,{root,target:{x:p.x||0,y:p.y||0,z:p.z||0,rotation:p.rotation||0},name:p.name||"دوست",mixer,clips,action:idle,motion:"idle"});addEvent((p.name||"دوست")+" وارد بازی شد.");
  }catch(err){console.warn("Remote character load failed",err)}
 }
 function updatePlayer(p){if(!p||p.id===playerId)return;const r=remotes.get(p.id);if(!r){addRemote(p);return}r.target={x:p.x||0,y:p.y||0,z:p.z||0,rotation:p.rotation||0}}
 window.adventurersTickRemotes=(dt)=>{
  for(const r of remotes.values()){
   const t=r.target,dx=t.x-r.root.position.x,dz=t.z-r.root.position.z,dist=Math.hypot(dx,dz);
   r.root.position.x+=dx*Math.min(1,dt*12);r.root.position.y+=(t.y-r.root.position.y)*Math.min(1,dt*12);
   r.root.position.z+=dz*Math.min(1,dt*12);
   let da=((t.rotation-r.root.rotation.y+Math.PI*3)%(Math.PI*2))-Math.PI;
   r.root.rotation.y+=da*Math.min(1,dt*10);
   const moving=dist>.035,walk=Object.keys(r.clips).find(k=>/walk|run|movement/i.test(k));
   const idle=Object.keys(r.clips).find(k=>/idle/i.test(k));
   const desired=moving?(walk||idle):idle;
   if(desired&&r.motion!==desired){
    const next=r.mixer.clipAction(r.clips[desired]);next.reset().fadeIn(.16).play();
    if(r.action)r.action.fadeOut(.16);r.action=next;r.motion=desired;
   }
   r.mixer.update(dt);
  }
 };
 function clearRemotes(){for(const r of remotes.values())G.remove(r.root);remotes.clear()}
 
 const voiceBtn=$("voice-toggle"),voiceStatus=$("voice-status"),audioBin=$("voice-audio-bin");audioBin.hidden=false;
 function voiceSay(t){voiceStatus.textContent=t}
 function makePeer(id){
  if(voicePeers.has(id))return voicePeers.get(id);
  const pc=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"},{urls:"stun:stun1.l.google.com:19302"}]});pendingIce.set(id,[]);
  voicePeers.set(id,pc);
  if(voiceStream)voiceStream.getTracks().forEach(track=>pc.addTrack(track,voiceStream));
  pc.onicecandidate=e=>{if(e.candidate)send({type:"voiceSignal",to:id,signal:{candidate:e.candidate}})};
  pc.ontrack=e=>{let audio=document.getElementById("voice-audio-"+id);if(!audio){audio=document.createElement("audio");audio.id="voice-audio-"+id;audio.autoplay=true;audio.playsInline=true;audioBin.appendChild(audio)}audio.srcObject=e.streams[0];audio.play().catch(()=>voiceSay("برای شنیدن صدای دوستان، صدای مرورگر را فعال کن."))};
  pc.onconnectionstatechange=()=>{if(pc.connectionState==="connected")voiceSay("🎙️ ویس متصل است");if(["failed","disconnected","closed"].includes(pc.connectionState))voiceSay("اتصال صوتی ناپایدار شد؛ دوباره تلاش کن.")};
  return pc;
 }
 async function callPeer(id){
  if(!voiceEnabled||!voiceStream||id===playerId)return;
  try{const pc=makePeer(id);if(pc.signalingState!=="stable")return;const offer=await pc.createOffer();await pc.setLocalDescription(offer);send({type:"voiceSignal",to:id,signal:{description:pc.localDescription}})}catch(e){console.warn("Voice call",e);voiceSay("برقراری تماس صوتی انجام نشد.")}
 }
 async function handleVoiceSignal(m){
  if(!voiceEnabled||!voiceStream)return;
  try{const pc=makePeer(m.from);if(m.signal.description){if(m.signal.description.type==="offer"&&pc.signalingState!=="stable")await pc.setLocalDescription({type:"rollback"});await pc.setRemoteDescription(m.signal.description);const queued=pendingIce.get(m.from)||[];for(const c of queued)await pc.addIceCandidate(c).catch(()=>{});pendingIce.set(m.from,[]);if(m.signal.description.type==="offer"){voiceStream.getTracks().forEach(t=>{if(!pc.getSenders().some(s=>s.track===t))pc.addTrack(t,voiceStream)});const answer=await pc.createAnswer();await pc.setLocalDescription(answer);send({type:"voiceSignal",to:m.from,signal:{description:pc.localDescription}})}}else if(m.signal.candidate){if(pc.remoteDescription)await pc.addIceCandidate(m.signal.candidate);else{const q=pendingIce.get(m.from)||[];q.push(m.signal.candidate);pendingIce.set(m.from,q)}}}catch(e){console.warn("Voice signaling",e);voiceSay("مشکل در اتصال صدای دوست؛ دوباره تلاش کن.")}
 }
 function closeVoice(){voicePendingStart=false;for(const pc of voicePeers.values())pc.close();voicePeers.clear();pendingIce.clear();audioBin.innerHTML="";if(voiceStream){voiceStream.getTracks().forEach(t=>t.stop());voiceStream=null}voiceEnabled=false;voiceBtn.setAttribute("aria-pressed","false");voiceBtn.textContent="🎙️ ویس جهانی"}
 async function startVoice(){
  if(voiceEnabled&&voiceStream){if(roomCode==="WORLD")for(const id of remotes.keys())await callPeer(id);return}
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){voiceSay("میکروفون پشتیبانی نمی‌شود؛ با Chrome و HTTPS وارد شو.");return}
  try{
   // Request microphone directly inside the user's tap, before any WebSocket wait.
   voiceStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
   voiceEnabled=true;voiceBtn.setAttribute("aria-pressed","true");voiceBtn.textContent="🔴 خاموش کردن ویس";
   if(roomCode!=="WORLD"){
    voicePendingStart=true;voiceSay("میکروفون روشن شد؛ در حال ورود به دنیای مشترک...");
    if(!connect())throw new Error("اتصال به سرور برقرار نشد");
    whenReady(()=>{if(roomCode!=="WORLD")send({type:"enterWorld",name:chatName||playerName||"بازیکن",character:sel&&sel.id||"Ranger"})});
    return;
   }
   voiceSay("میکروفون روشن است؛ در حال اتصال به بازیکنان...");
   for(const id of remotes.keys())await callPeer(id);
  }catch(e){closeVoice();voiceSay(e.name==="NotAllowedError"?"اجازه میکروفون داده نشده؛ دسترسی میکروفون سایت را فعال کن.":(e.message||"میکروفون در دسترس نیست."))}
 }
 voiceBtn.addEventListener("click",()=>{if(voiceEnabled){closeVoice();voiceSay("میکروفون خاموش شد.");return}voicePendingStart=true;startVoice()});window.adventurersToggleVoice=()=>voiceBtn.click();
 function handle(m){
  if(m.type==="voiceSignal"){handleVoiceSignal(m);return}
  if(m.type==="pong"){if(Number.isFinite(m.sentAt)&&pingAwaiting&&pingSentAt){lastPing=Math.max(1,Math.round(performance.now()-pingSentAt));pingAwaiting=false;pingBadge.textContent="پینگ اتصال: "+lastPing+" ms";pingBadge.style.color=lastPing<100?"#7dffb0":lastPing<220?"#ffe08a":"#ff9b9b"}return}
  if(m.type==="profileLoaded"){if(window.adventurersApplyProfile)window.adventurersApplyProfile(m.profile||{});if(window.adventurersSaveProfile)window.adventurersSaveProfile();say("اطلاعات بازیکن از دیتابیس بازیابی شد.");return}
  if(m.type==="profileSaved"){say("اطلاعات بازیکن ذخیره شد.");return}
  if(m.type==="profileError"){say(m.message||"ذخیره اطلاعات با مشکل روبه‌رو شد.");return}
  if(m.type==="error"||m.type==="chatError"){say(m.message||"خطا");if(m.type==="chatError")$("global-chat-status").textContent=m.message||"ارسال پیام ناموفق بود";return}
  if(m.type==="onlineCount"){$("online-count").textContent="● آنلاین: "+m.count.toLocaleString("fa-IR");return}
  if(m.type==="chatHistory"){(m.messages||[]).forEach(line=>chatLine(line.name||"بازیکن",line.text||""));return}
  if(m.type==="globalChat"){chatLine(m.name||"بازیکن",m.text||"");$("global-chat-status").textContent="پیام برای همه بازیکنان آنلاین ارسال شد";return}
  if(m.type==="worldJoined"||m.type==="roomCreated"||m.type==="joinedRoom"){
   roomCode=m.type==="worldJoined"?"WORLD":m.code;playerId=m.selfId||playerId;$("mp-code").value=roomCode;say("اتاق آماده است. کد دعوت: "+roomCode);
   clearRemotes();const remotePlayers=(m.players||[]).filter(p=>p.id!==playerId);const loads=remotePlayers.map(p=>{if(voiceEnabled&&playerId<p.id)callPeer(p.id);return addRemote(p)});renderPlayers(m.players||[]);if(voicePendingStart){voicePendingStart=false;Promise.all(loads).then(()=>{for(const id of remotes.keys())callPeer(id);voiceSay("🎙️ ویس آماده است؛ با دوستان صحبت کن.")})}return;
  }
  if(m.type==="playerJoined"){addRemote(m.player);if(voiceEnabled&&m.player&&playerId<m.player.id)callPeer(m.player.id);renderPlayers(m.players||[]);return}
  if(m.type==="playerLeft"){const r=remotes.get(m.id);if(r)G.remove(r.root);remotes.delete(m.id);const pc=voicePeers.get(m.id);if(pc)pc.close();voicePeers.delete(m.id);const au=$("voice-audio-"+m.id);if(au)au.remove();renderPlayers(m.players||[]);return}
  if(m.type==="state"){updatePlayer(m.player);return}
  if(m.type==="mission"){addEvent("⚔ "+m.by+" رویداد گروهی را شروع کرد: "+m.title);return}
  if(m.type==="leftRoom"){roomCode="";clearRemotes();closeVoice();say("از اتاق خارج شدی.");return}
 }
 function renderPlayers(list){playersEl.textContent="بازیکنان آنلاین جهان: "+list.length}
 function whenReady(fn){let tries=0,done=false;const poll=()=>{if(done)return;if(socket&&socket.readyState===WebSocket.OPEN){done=true;fn();return}if(++tries>60){done=true;say("اتصال به سرور زمان‌بر شد؛ دوباره تلاش کن.");$("global-chat-status").textContent="اتصال به سرور برقرار نشد.";return}if(!socket||socket.readyState===WebSocket.CLOSED||socket.readyState===WebSocket.CLOSING)connect();setTimeout(poll,150)};poll()}
 $("mp-create").addEventListener("click",()=>{if(!connect())return;chatName=nameInput.value.trim()||playerName;whenReady(()=>send({type:"createRoom",name:chatName,character:sel&&sel.id||"Ranger"}))});
 $("mp-join").addEventListener("click",()=>{if(!connect())return;const code=$("mp-code").value.trim().toUpperCase();if(code.length!==6){say("کد دعوت باید ۶ حرف یا عدد باشد.");return}chatName=nameInput.value.trim()||playerName;whenReady(()=>send({type:"joinRoom",code,name:chatName,character:sel&&sel.id||"Ranger"}))});
 $("mp-copy").addEventListener("click",async()=>{if(roomCode!=="WORLD"){say("اتصال به دنیای مشترک برقرار می‌شود.");return}try{await navigator.clipboard.writeText(roomCode);say("کد دعوت کپی شد: "+roomCode)}catch{say("کد دعوت: "+roomCode+" (دستی کپی کن)")}});
 $("mp-mission").addEventListener("click",()=>{if(roomCode!=="WORLD"){say("هنوز وارد دنیای مشترک نشدی.");return}send({type:"mission",title:"ماجراجویی گروهی در جنگل اسرارآمیز"})});
 $("global-chat-toggle").addEventListener("click",()=>{
  const box=$("global-chat"),opening=box.hidden;box.hidden=!opening;
  if(opening){
   chatName=(nameInput.value||playerName||"بازیکن").trim();
   $("global-chat-status").textContent="در حال اتصال به چت جهانی...";
   if(connect())whenReady(()=>{$("global-chat-status").textContent="چت جهانی متصل است؛ پیام خودت را بنویس."});
   setTimeout(()=>{if(!box.hidden)$("global-chat-input").focus()},120);
  }
 });
 $("global-chat-close").addEventListener("click",()=>$("global-chat").hidden=true);
 $("global-chat-form").addEventListener("submit",e=>{e.preventDefault();const input=$("global-chat-input"),value=input.value.trim();if(!value)return;if(!connect())return;whenReady(()=>{send({type:"globalChat",name:chatName,text:value});input.value=""})});
 function tick(now){requestAnimationFrame(tick);
  for(const r of remotes.values()){const t=r.target,o=r.root.position;o.x+=(t.x-o.x)*.28;o.y+=(t.y-o.y)*.28;o.z+=(t.z-o.z)*.28;let d=t.rotation-r.root.rotation.y;d=Math.atan2(Math.sin(d),Math.cos(d));r.root.rotation.y+=d*.28;const moving=Math.hypot(t.x-o.x,t.z-o.z)>.08,next=moving?"run":"idle";if(r.mixer&&r.motion!==next){const clip=r.clips[moving?"Running_A":"Idle_A"]||r.clips[moving?"Walking_B":"Idle_A"];if(clip){const action=r.mixer.clipAction(clip);action.reset().fadeIn(.18).play();if(r.action)r.action.fadeOut(.18);r.action=action;r.motion=next}}if(r.mixer)r.mixer.update(.016)}
 }
 requestAnimationFrame(tick);
})();