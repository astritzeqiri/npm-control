// Ingress authentication happens at the Supervisor. Never trust forwarded IP headers.
export function isIngressPeer(address) {
  return address === '172.30.32.2' || address === '::ffff:172.30.32.2';
}

export function ingressOnly(req, res, next) {
  if (!isIngressPeer(req.socket.remoteAddress)) {
    return res.status(403).json({ error: 'Access through Home Assistant Ingress only' });
  }
  next();
}

export function isHostId(value) {
  return (typeof value === 'number' || (typeof value === 'string' && /^[1-9]\d*$/.test(value)))
    && Number.isSafeInteger(Number(value)) && Number(value) > 0;
}

// Returns { id, enabled } for a fresh ON/OFF command, or null for anything else.
// Retained messages are replayed on every reconnect, so they are never commands.
export function parseSwitchCommand(base, topic, payload, packet) {
  if (packet?.retain) return null;
  const prefix = `${base}/switch/proxy_`;
  if (!topic.startsWith(prefix) || !topic.endsWith('/set')) return null;
  const id = topic.slice(prefix.length, -'/set'.length);
  const command = String(payload).trim().toUpperCase();
  if (!isHostId(id) || !['ON', 'OFF'].includes(command)) return null;
  return { id: Number(id), enabled: command === 'ON' };
}
