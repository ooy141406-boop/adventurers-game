(() => {
  const $ = id => document.getElementById(id);
  const panel=$("mp-panel"), status=$("mp-status"), playersEl=$("mp-players"), eventsEl=$("mp-events");
  let socket=null, roomCode="", playerId="", lastSend=0;
  const remotes=new Map();
  const say=t=>{status.textContent=t};
  const addEvent=t=>{const p=document.createElement("div");p.textContent=t;eventsEl.prepend(p);while(eventsEl.children.length>5)eventsEl.lastChild.remove()};
  $("multi").addEventListener("click",()=>{panel.hidden=!panel.hidden});
  $("mp-close").addEventListener("click",()=>panel.hidden=true);
  const serverInput=$("mp-server");
  try{serverInput.value=localStorage.getItem("adventurers-server-url")||"wss://adventurers-multiplayer-nfdd.onrender.com"}catch{serverInput.value="wss://adventurers-multiplayer-nfdd.onrender.com"}
  const nameInput=$("mp-name");
  nameInput.value=playerName||"بازیکن";
  function connect() {
    const url=serverInput.value.trim();
    if(!/^wss?:\/\//i.test(url)){say("آدرس سرور باید با wss:// یا ws:// شروع شود.");return false}
    try{localStorage.setItem("adventurers-server-url",url)}catch{}
    if(socket&&socket.readyState===WebSocket.OPEN)return true;
    try{socket=new WebSocket(url)}catch(e){say("آدرس سرور معتبر نیست.");return false}
    say("در حال اتصال به سرور...");
    socket.onopen=()=>say("به سرور وصل شدی. حالا اتاق بساز یا کد دوستت را وارد کن.");
    socket.onclose=()=>{say("اتصال قطع شد. اگر Render خواب بوده، چند ثانیه صبر و دوباره تلاش کن.");roomCode="";playersEl.textContent="";clearRemotes()};
    socket.onerror=()=>say("اتصال به سرور برقرار نشد؛ آدرس Render را بررسی کن.");
    socket.onmessage=e=>{let m;try{m=JSON.parse(e.data)}catch{return} handle(m)};
    return true;
  }
  const send=o=>{if(socket&&socket.readyState===WebSocket.OPEN)socket.send(JSON.stringify(o));else say("اول به سرور وصل شو.")};
  function characterById(id){return (CH||[]).find(c=>c.id===id)||CH[0]}
  async function addRemote(p){
    if(!p||p.id===playerId||remotes.has(p.id))return;
    const c=characterById(p.character);
    try{
      const gltf=await load(U(c.file)), model=gltf.scene;
      const bounds=new THREE.Box3().setFromObject(model), scale=2/Math.max(.01,bounds.max.y-bounds.min.y);
      model.scale.setScalar(scale);model.position.y=-bounds.min.y*scale;
      const root=new THREE.Group();root.add(model);root.position.set(p.x||0,p.y||0,p.z||0);root.rotation.y=p.rotation||0;
      G.add(root);remotes.set(p.id,{root,target:{x:p.x||0,y:p.y||0,z:p.z||0,rotation:p.rotation||0},name:p.name||"دوست"});
      addEvent((p.name||"دوست")+" وارد بازی شد.");
    }catch(err){console.warn("Remote character load failed",err)}
  }
  function updatePlayer(p){
    if(!p||p.id===playerId)return;
    const r=remotes.get(p.id);if(!r){addRemote(p);return}
    r.target={x:p.x||0,y:p.y||0,z:p.z||0,rotation:p.rotation||0};
  }
  function clearRemotes(){for(const r of remotes.values())G.remove(r.root);remotes.clear()}
  function handle(m){
    if(m.type==="error"){say(m.message||"خطا");return}
    if(m.type==="roomCreated"||m.type==="joinedRoom"){
      roomCode=m.code;playerId=m.selfId||playerId;
      $("mp-code").value=roomCode;say("اتاق آماده است. کد دعوت: "+roomCode);
      clearRemotes();(m.players||[]).forEach(p=>{if(p.id!==playerId)addRemote(p)});
      renderPlayers(m.players||[]);return;
    }
    if(m.type==="playerJoined"){addRemote(m.player);renderPlayers(m.players||[]);return}
    if(m.type==="playerLeft"){const r=remotes.get(m.id);if(r)G.remove(r.root);remotes.delete(m.id);renderPlayers(m.players||[]);return}
    if(m.type==="state"){updatePlayer(m.player);return}
    if(m.type==="mission"){addEvent("⚔ "+m.by+" رویداد گروهی را شروع کرد: "+m.title);return}
    if(m.type==="leftRoom"){roomCode="";clearRemotes();say("از اتاق خارج شدی.");return}
  }
  function renderPlayers(list){playersEl.textContent="بازیکنان اتاق: "+list.map(p=>p.name).join("، ")}
  $("mp-create").addEventListener("click",()=>{
    if(!connect())return;
    const wait=()=>{if(socket&&socket.readyState===WebSocket.OPEN)send({type:"createRoom",name:nameInput.value.trim()||playerName,character:sel&&sel.id||"Ranger"});else setTimeout(wait,250)};
    wait();
  });
  $("mp-join").addEventListener("click",()=>{
    if(!connect())return;
    const code=$("mp-code").value.trim().toUpperCase();
    if(code.length!==6){say("کد دعوت باید ۶ حرف یا عدد باشد.");return}
    const wait=()=>{if(socket&&socket.readyState===WebSocket.OPEN)send({type:"joinRoom",code,name:nameInput.value.trim()||playerName,character:sel&&sel.id||"Ranger"});else setTimeout(wait,250)};
    wait();
  });
  $("mp-copy").addEventListener("click",async()=>{
    if(!roomCode){say("اول یک اتاق بساز.");return}
    try{await navigator.clipboard.writeText(roomCode);say("کد دعوت کپی شد: "+roomCode)}catch{say("کد دعوت: "+roomCode+" (دستی کپی کن)")}
  });
  $("mp-mission").addEventListener("click",()=>{if(!roomCode){say("اول وارد یک اتاق شو.");return}send({type:"mission",title:"ماجراجویی گروهی در جنگل اسرارآمیز"})});
  function tick(now){
    requestAnimationFrame(tick);
    if(!roomCode||!socket||socket.readyState!==WebSocket.OPEN||!actor||mode!=="g")return;
    if(now-lastSend>90){lastSend=now;const o=actor.root;send({type:"state",x:o.position.x,y:o.position.y,z:o.position.z,rotation:o.rotation.y})}
    for(const r of remotes.values()){
      const t=r.target,o=r.root.position;
      o.x+=(t.x-o.x)*.28;o.y+=(t.y-o.y)*.28;o.z+=(t.z-o.z)*.28;
      let d=t.rotation-r.root.rotation.y;d=Math.atan2(Math.sin(d),Math.cos(d));r.root.rotation.y+=d*.28;
    }
  }
  requestAnimationFrame(tick);
})();