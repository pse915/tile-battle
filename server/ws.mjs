// 실시간 게임(번개 광장·서라벌 그랑프리)이 같이 쓰는 WebSocket 바탕 (외부 패키지 없음)
import { createHash } from 'node:crypto';

// ---------- 아주 작은 WebSocket (RFC 6455, 텍스트만) ----------
export function wsWrap(sock) {
  const ws = { open: true, onmessage: null, onclose: null };
  let buf = Buffer.alloc(0);
  ws.send = (obj) => {
    if (!ws.open) return;
    const data = Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj));
    const n = data.length;
    const head = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x81, 127, 0, 0, 0, 0]), Buffer.from([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255])]);
    sock.write(Buffer.concat([head, data]));
  };
  ws.close = () => {
    if (!ws.open) return;
    ws.open = false;
    try {
      sock.end(Buffer.from([0x88, 0]));
    } catch {}
    ws.onclose?.();
  };
  sock.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    if (buf.length > 1 << 20) return ws.close();
    for (;;) {
      if (buf.length < 2) return;
      const op = buf[0] & 15;
      let len = buf[1] & 127;
      let off = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        off = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        len = Number(buf.readBigUInt64BE(2));
        off = 10;
      }
      const masked = buf[1] & 128;
      const mask = masked ? buf.subarray(off, off + 4) : null;
      if (masked) off += 4;
      if (buf.length < off + len) return;
      const data = Buffer.from(buf.subarray(off, off + len));
      buf = buf.subarray(off + len);
      if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      if (op === 8) return ws.close();
      if (op === 9) sock.write(Buffer.concat([Buffer.from([0x8a, data.length]), data]));
      else if (op === 1) {
        let msg;
        try {
          msg = JSON.parse(data.toString('utf8'));
        } catch {
          continue;
        }
        try {
          ws.onmessage?.(msg);
        } catch (err) {
          console.error('실시간 메시지 오류:', err.message);
        }
      }
    }
  });
  sock.on('close', () => {
    if (ws.open) {
      ws.open = false;
      ws.onclose?.();
    }
  });
  sock.on('error', () => sock.destroy());
  return ws;
}

const routes = new WeakMap(); // http 서버 → { 경로: 연결 처리 }
/** http 서버의 주소 하나(예: '/race')에 WebSocket을 붙임. onWs(ws)가 ws.onmessage를 채움 */
export function attachWs(server, path, onWs) {
  let r = routes.get(server);
  if (!r) {
    routes.set(server, (r = {}));
    server.on('upgrade', (req, sock) => {
      const { pathname } = new URL(req.url, 'http://x'), key = req.headers['sec-websocket-key'];
      const hit = Object.keys(r).find((p) => pathname.endsWith(p));
      if (!hit || !key) return sock.destroy();
      const accept = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
      sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
      sock.setNoDelay(true);
      r[hit](wsWrap(sock));
    });
  }
  r[path] = onWs;
}
