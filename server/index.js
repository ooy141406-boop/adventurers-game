const http = require("http");
const { WebSocketServer, WebSocket } = require("ws");
const PORT = Number(process.env.PORT || 10000);
const rooms = new Map();
const clients = new Set();
const chatHistory = [];
const world = { players: new Map() };
const SUPABASE_URL_RAW = String(process.env.SUPABASE_URL || "");
const SUPABASE_URL = SUPABASE_URL_RAW.endsWith("/") ? SUPABASE_URL_RAW.slice(0,-1) : SUPABASE_URL_RAW;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const dbReady = !!(SUPABASE_URL && SUPABASE_KEY);
async function dbRequest(path, options={}) {
  if (!dbReady) throw new Error("Supabase environment variables are missing");
  const headers = { apikey: SUPABASE_KEY, "content-type": "application/json", ...(options.headers || {}) };
  if (SUPABASE_KEY.startsWith("eyJ")) headers.Authorization = "Bearer " + SUPABASE_KEY;
  const response = await fetch(SUPABASE_URL + "/rest/v1/" + path, { ...options, headers });
  if (!response.ok) throw new Error("Supabase HTTP " + response.status + ": " + (await response.text()).slice(0, 400));
  if (response.status === 204) return null;
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}
async function loadProfile(ws, playerKey, name, character, initialProfile) {
  try {
    const rows = await dbRequest("game_players?player_key=eq." + encodeURIComponent(playerKey) + "&select=player_key,display_name,character_id,level,gold,gems,inventory&limit=1");
    let profile = rows && rows[0];
    if (!profile) {
      const inventory = initialProfile && initialProfile.inventory && typeof initialProfile.inventory === "object"
        ? initialProfile.inventory : {owned:{},equipped:""};
      const created = await dbRequest("game_players?on_conflict=player_key&select=player_key,display_name,character_id,level,gold,gems,inventory", {
        method:"POST", headers:{Prefer:"resolution=merge-duplicates,return=representation"},
        body:JSON.stringify({
          player_key:playerKey, display_name:name, character_id:character,
          level:Math.max(1,Math.min(999,Number(initialProfile && initialProfile.level)||1)),
          gold:Math.max(0,Math.min(1000000000,Number.isFinite(Number(initialProfile && initialProfile.gold))?Number(initialProfile.gold):500)),
          gems:Math.max(0,Math.min(100000000,Number.isFinite(Number(initialProfile && initialProfile.gems))?Number(initialProfile.gems):20)),
          inventory
        })
      });
      profile = created && created[0];
    }
    if (profile) send(ws,{type:"profileLoaded",profile});
  } catch (e) {
    console.error("Supabase profile load failed:",e.message);
    send(ws,{type:"profileError",message:"ذخیره‌ساز موقتاً در دسترس نیست؛ اطلاعات محلی حفظ می‌شود."});
  }
}
async function saveProfile(ws, data) {
  if (!dbReady || !ws.playerKey || !data || typeof data !== "object") return;
  const safeInt=(v,fallback,max=1000000000)=>Number.isSafeInteger(Number(v))?Math.max(0,Math.min(max,Number(v))):fallback;
  const inv=data.inventory&&typeof data.inventory==="object"?data.inventory:{};
  const owned=inv.owned&&typeof inv.owned==="object"?inv.owned:{};
  const cleanOwned={};
  for(const k of ["sword","bow","arrows","hero"]) cleanOwned[k]=safeInt(owned[k],0,9999);
  const payload={
    player_key:ws.playerKey,
    display_name:String(data.display_name||ws.playerName||"بازیکن").slice(0,24),
    character_id:String(data.character_id||"Ranger").slice(0,32),
    level:safeInt(data.level,1,999),gold:safeInt(data.gold,500),
    gems:safeInt(data.gems,20,100000000),
    inventory:{owned:cleanOwned,equipped:["sword","bow"].includes(inv.equipped)?inv.equipped:""}
  };
  try {
    await dbRequest("game_players?on_conflict=player_key",{
      method:"POST",headers:{Prefer:"resolution=merge-duplicates,return=minimal"},
      body:JSON.stringify(payload)
    });
    send(ws,{type:"profileSaved"});
  } catch(e) {
    console.error("Supabase profile save failed:",e.message);
    send(ws,{type:"profileError",message:"ذخیره اطلاعات انجام نشد؛ اتصال را بررسی می‌کنیم."});
  }
}
async function persistChat(name,text,playerKey) {
  if(!dbReady) return null;
  try {
    const rows=await dbRequest("global_chat?select=id,player_name,message,created_at",{
      method:"POST",headers:{Prefer:"return=representation"},
      body:JSON.stringify({player_key:playerKey||"guest",player_name:name,message:text})
    });
    return rows&&rows[0]||null;
  } catch(e) { console.error("Supabase chat save failed:",e.message);return null; }
}
async function sendChatHistory(ws) {
  if(!dbReady) { send(ws,{type:"chatHistory",messages:chatHistory.slice(-30)});return; }
  try {
    const rows=await dbRequest("global_chat?select=player_name,message,created_at&order=created_at.desc&limit=40");
    send(ws,{type:"chatHistory",messages:(rows||[]).reverse().map(r=>({name:r.player_name,text:r.message,at:r.created_at}))});
  } catch(e) { console.error("Supabase chat history failed:",e.message);send(ws,{type:"chatHistory",messages:chatHistory.slice(-30)}); }
}
const server = http.createServer((req, res) => {
  res.writeHead(200, { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*" });
  res.end(JSON.stringify({ ok: true, service: "adventurers-multiplayer", rooms: rooms.size, online: clients.size }));
});
const wss = new WebSocketServer({ server, maxPayload: 4096 });
const send = (ws, data) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data)); };
const roomSnapshot = room => [...room.players.values()].map(p => ({ id:p.id, name:p.name, character:p.character, x:p.x, y:p.y, z:p.z, rotation:p.rotation }));
function broadcast(room, data, except) { for (const p of room.players.values()) if (p.ws !== except) send(p.ws, data); }
function broadcastAll(data) { for (const ws of clients) send(ws, data); }
function onlineUpdate() { broadcastAll({type:"onlineCount",count:clients.size}); }
function makeCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code; do { code = Array.from({length:6},()=>chars[Math.floor(Math.random()*chars.length)]).join(""); } while (rooms.has(code));
  return code;
}
function leave(ws) {
  const code=ws.roomCode; if(!code) return;
  const room=code==="WORLD"?world:rooms.get(code); ws.roomCode=null; if(!room) return;
  room.players.delete(ws.playerId);
  broadcast(room,{type:"playerLeft",id:ws.playerId,players:roomSnapshot(room)});
  if(room.players.size===0) rooms.delete(code);
}
wss.on("connection", ws => {
  ws.playerId = Math.random().toString(36).slice(2,10); ws.roomCode = null; ws.lastChatAt=0;
  clients.add(ws); send(ws,{type:"onlineCount",count:clients.size}); sendChatHistory(ws); onlineUpdate();
  ws.on("message", raw => {
    let msg; try { msg=JSON.parse(raw.toString()); } catch { return send(ws,{type:"error",message:"پیام نامعتبر است"}); }
    if (!msg || typeof msg.type!=="string") return;
    if(msg.type==="ping"){send(ws,{type:"pong",sentAt:Number(msg.sentAt)||0});return;}
    if(msg.type==="globalChat"){
      const now=Date.now(), text=String(msg.text||"").replace(/[<>]/g,"").trim().slice(0,180);
      if(!text)return;
      if(now-ws.lastChatAt<650)return send(ws,{type:"chatError",message:"برای ارسال پیام کمی صبر کن."});
      ws.lastChatAt=now;
      const name=String(msg.name||"بازیکن").slice(0,16);
      const line={type:"globalChat",name,text,at:now};
      chatHistory.push(line);if(chatHistory.length>60)chatHistory.shift();
      persistChat(name,text,ws.playerKey).then(saved=>{
        if(saved){line.id=saved.id;line.at=saved.created_at;}
        broadcastAll(line);
      }); return;
    }
    if(msg.type==="enterWorld"){
      const playerKey=String(msg.playerKey||"").slice(0,80);
      if(!/^[a-zA-Z0-9-]{16,80}$/.test(playerKey)) return send(ws,{type:"error",message:"شناسه بازیکن معتبر نیست؛ بازی را دوباره بارگذاری کن."});
      leave(ws);
      const p={id:ws.playerId,ws,name:String(msg.name||"بازیکن").slice(0,16),character:String(msg.character||"Ranger").slice(0,32),x:0,y:0,z:0,rotation:0};
      ws.playerKey=playerKey;ws.playerName=p.name;world.players.set(p.id,p);ws.roomCode="WORLD";
      send(ws,{type:"worldJoined",selfId:ws.playerId,players:roomSnapshot(world)});
      broadcast(world,{type:"playerJoined",player:{id:p.id,name:p.name,character:p.character},players:roomSnapshot(world)},ws);
      loadProfile(ws,playerKey,p.name,p.character,msg.initialProfile);return;
    }
    if(msg.type==="saveProfile"){saveProfile(ws,msg.profile);return;}
    if (msg.type==="createRoom") {
      leave(ws); const code=makeCode(), room={players:new Map()};
      const p={id:ws.playerId,ws,name:String(msg.name||"بازیکن").slice(0,16),character:String(msg.character||"Ranger").slice(0,32),x:0,y:0,z:0,rotation:0};
      room.players.set(p.id,p); rooms.set(code,room); ws.roomCode=code;
      send(ws,{type:"roomCreated",code,selfId:ws.playerId,players:roomSnapshot(room)}); return;
    }
    if (msg.type==="joinRoom") {
      const code=String(msg.code||"").toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,6),room=rooms.get(code);
      if(!room) return send(ws,{type:"error",message:"اتاق پیدا نشد؛ کد را بررسی کن."});
      if(ws.roomCode===code) return send(ws,{type:"error",message:"همین حالا داخل این اتاق هستی."});
      if(room.players.size>=8) return send(ws,{type:"error",message:"ظرفیت اتاق پر شده است."});
      leave(ws);
      const p={id:ws.playerId,ws,name:String(msg.name||"بازیکن").slice(0,16),character:String(msg.character||"Ranger").slice(0,32),x:0,y:0,z:0,rotation:0};
      room.players.set(p.id,p);ws.roomCode=code;
      send(ws,{type:"joinedRoom",code,selfId:ws.playerId,players:roomSnapshot(room)});
      broadcast(room,{type:"playerJoined",player:{id:p.id,name:p.name,character:p.character},players:roomSnapshot(room)},ws); return;
    }
    if(msg.type==="voiceSignal"){
      const room=ws.roomCode==="WORLD"?world:(ws.roomCode&&rooms.get(ws.roomCode));if(!room)return;
      const target=room.players.get(String(msg.to||""));if(!target||target.ws===ws)return;
      const signal=msg.signal;if(!signal||(!signal.description&&!signal.candidate))return;
      send(target.ws,{type:"voiceSignal",from:ws.playerId,signal});return;
    }
    const room=ws.roomCode==="WORLD"?world:(ws.roomCode&&rooms.get(ws.roomCode)); if(!room) return;
    const player=room.players.get(ws.playerId); if(!player) return;
    if(msg.type==="state") {
      for(const k of ["x","y","z","rotation"]) if(Number.isFinite(msg[k])) player[k]=Math.max(-620,Math.min(620,msg[k]));
      broadcast(room,{type:"state",player:{id:player.id,name:player.name,character:player.character,x:player.x,y:player.y,z:player.z,rotation:player.rotation}},ws);
    } else if(msg.type==="mission") {
      const event={type:"mission",title:String(msg.title||"رویداد گروهی").slice(0,80),by:player.name};
      broadcast(room,event,ws);send(ws,event);
    } else if(msg.type==="leave") { leave(ws); send(ws,{type:"leftRoom"}); }
  });
  ws.on("close",()=>{leave(ws);clients.delete(ws);onlineUpdate()});
  ws.on("error",()=>{leave(ws);clients.delete(ws);onlineUpdate()});
});
server.listen(PORT,"0.0.0.0",()=>console.log("Adventurers multiplayer server listening on "+PORT));
