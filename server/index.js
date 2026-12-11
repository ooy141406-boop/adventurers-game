const http = require("http");
const { WebSocketServer, WebSocket } = require("ws");

const PORT = Number(process.env.PORT || 10000);
const rooms = new Map();
const server = http.createServer((req, res) => {
  res.writeHead(200, { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*" });
  res.end(JSON.stringify({ ok: true, service: "adventurers-multiplayer", rooms: rooms.size }));
});
const wss = new WebSocketServer({ server, maxPayload: 4096 });
const send = (ws, data) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data)); };
const roomSnapshot = room => [...room.players.values()].map(p => ({ id:p.id, name:p.name, character:p.character, x:p.x, y:p.y, z:p.z, rotation:p.rotation }));
function broadcast(room, data, except) {
  for (const p of room.players.values()) if (p.ws !== except) send(p.ws, data);
}
function makeCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code;
  do { code = Array.from({length:6},()=>chars[Math.floor(Math.random()*chars.length)]).join(""); } while (rooms.has(code));
  return code;
}
function leave(ws) {
  const code=ws.roomCode; if(!code) return;
  const room=rooms.get(code); ws.roomCode=null;
  if(!room) return;
  room.players.delete(ws.playerId);
  broadcast(room,{type:"playerLeft",id:ws.playerId,players:roomSnapshot(room)});
  if(room.players.size===0) rooms.delete(code);
}
wss.on("connection", ws => {
  ws.playerId = Math.random().toString(36).slice(2,10);
  ws.roomCode = null;
  ws.on("message", raw => {
    let msg; try { msg=JSON.parse(raw.toString()); } catch { return send(ws,{type:"error",message:"پیام نامعتبر است"}); }
    if (!msg || typeof msg.type!=="string") return;
    if (msg.type==="createRoom") {
      leave(ws);
      const code=makeCode(), room={players:new Map()};
      const p={id:ws.playerId,ws,name:String(msg.name||"بازیکن").slice(0,16),character:String(msg.character||"Ranger").slice(0,32),x:0,y:0,z:0,rotation:0};
      room.players.set(p.id,p); rooms.set(code,room); ws.roomCode=code;
      send(ws,{type:"roomCreated",code,selfId:ws.playerId,players:roomSnapshot(room)}); return;
    }
    if (msg.type==="joinRoom") {
      const code=String(msg.code||"").toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,6);
      const room=rooms.get(code);
      if(!room) return send(ws,{type:"error",message:"اتاق پیدا نشد؛ کد را بررسی کن."});
      if(ws.roomCode===code) return send(ws,{type:"error",message:"همین حالا داخل این اتاق هستی."});
      if(room.players.size>=8) return send(ws,{type:"error",message:"ظرفیت اتاق پر شده است."});
      leave(ws);
      const p={id:ws.playerId,ws,name:String(msg.name||"بازیکن").slice(0,16),character:String(msg.character||"Ranger").slice(0,32),x:0,y:0,z:0,rotation:0};
      room.players.set(p.id,p);ws.roomCode=code;
      send(ws,{type:"joinedRoom",code,selfId:ws.playerId,players:roomSnapshot(room)});
      broadcast(room,{type:"playerJoined",player:{id:p.id,name:p.name,character:p.character},players:roomSnapshot(room)},ws); return;
    }
    const room=ws.roomCode&&rooms.get(ws.roomCode); if(!room) return;
    const player=room.players.get(ws.playerId); if(!player) return;
    if(msg.type==="state") {
      for(const k of ["x","y","z","rotation"]) if(Number.isFinite(msg[k])) player[k]=Math.max(-100,Math.min(100,msg[k]));
      broadcast(room,{type:"state",player:{id:player.id,name:player.name,character:player.character,x:player.x,y:player.y,z:player.z,rotation:player.rotation}},ws);
    } else if(msg.type==="mission") {
      const title=String(msg.title||"رویداد گروهی").slice(0,80);
      const event={type:"mission",title,by:player.name};
      broadcast(room,event,ws);
      send(ws,event);
    } else if(msg.type==="leave") { leave(ws); send(ws,{type:"leftRoom"}); }
  });
  ws.on("close",()=>leave(ws));
  ws.on("error",()=>leave(ws));
});
server.listen(PORT,"0.0.0.0",()=>console.log("Adventurers multiplayer server listening on "+PORT));
