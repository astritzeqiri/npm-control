import mqtt from 'mqtt';
import { parseSwitchCommand } from './security.js';

let mqttClient = null;
let getOptsRef = () => ({})
let npmGetRef = null
let npmPostRef = null
let npmPutRef = null
let sseBroadcastRef = () => {}
let bumpStateVersionRef = () => {}

export function getClient(){
  return mqttClient;
}

export function getMqttConf(){
  const o = getOptsRef();
  return o.mqtt || { enabled: false };
}

export function haTopics(hostId){
  const cfg = getMqttConf();
  const base = (cfg.base_topic || 'npm_control').replace(/\/$/, '');
  const nodeId = 'npm_control';
  const objectId = `proxy_${hostId}`;
  const discoveryPrefix = (cfg.discovery_prefix || 'homeassistant').replace(/\/$/, '');
  return {
    availability: `${base}/status`,
    state: `${base}/switch/${objectId}/state`,
    command: `${base}/switch/${objectId}/set`,
    discovery: `${discoveryPrefix}/switch/${nodeId}/${objectId}/config`
  };
}

export function publish(topic, payload, retain = true, qos = 1){
  if (!mqttClient) return;
  const data = typeof payload === 'string' ? payload : JSON.stringify(payload);
  mqttClient.publish(topic, data, { retain, qos });
}

function pickIconForHost(h){
  const parts = [];
  if (Array.isArray(h.domain_names)) parts.push(h.domain_names.join(' '));
  if (h.forward_host) parts.push(String(h.forward_host));
  const hay = parts.join(' ').toLowerCase();

  const checks = [
    ['frigate', 'mdi:cctv'],
    ['jellyfin', 'mdi:play-circle'],
    ['jellyseer', 'mdi:movie-search'],
    ['jellyseerr', 'mdi:movie-search'],
    ['radarr', 'mdi:filmstrip'],
    ['sonarr', 'mdi:television-classic'],
    ['bazarr', 'mdi:subtitles'],
    ['lidarr', 'mdi:music'],
    ['deluge', 'mdi:download'],
    ['qbittorrent', 'mdi:download'],
    ['transmission', 'mdi:download'],
    ['homeassistant', 'mdi:home-assistant'],
    ['home-assistant', 'mdi:home-assistant'],
    ['unifi', 'mdi:router-network'],
    ['linksys', 'mdi:router-network'],
    ['router', 'mdi:router-network'],
    ['nextcloud', 'mdi:cloud'],
    ['grafana', 'mdi:chart-line'],
    ['prometheus', 'mdi:fire']
  ];
  for (const [k, v] of checks) {
    if (hay.includes(k)) return v;
  }
  if (String(h.forward_scheme || '').toLowerCase() === 'https' || Number(h.forward_port) === 443) {
    return 'mdi:lock';
  }
  if (String(h.forward_scheme || '').toLowerCase() === 'http') {
    return 'mdi:web';
  }
  return 'mdi:connection';
}

async function fetchAllHosts(){
  return await npmGetRef('/api/nginx/proxy-hosts');
}

async function fetchHostById(id){
  try {
    return await npmGetRef(`/api/nginx/proxy-hosts/${id}`);
  } catch {
    const all = await fetchAllHosts();
    return all.find(x => Number(x.id) === Number(id));
  }
}

export async function publishDiscoveryAndStateForHosts(hosts){
  const cfg = getMqttConf();
  if (!cfg.enabled || !mqttClient) return;
  for (const h of hosts) {
    const t = haTopics(h.id);
    const name = (h.domain_names && h.domain_names[0]) ? `NPM: ${h.domain_names[0]}` : `NPM Proxy ${h.id}`;
    const device = {
      identifiers: [ 'npm_control_js' ],
      name: 'Nginx Proxy Manager',
      model: 'NPM Control JS'
    };
    const discoveryPayload = {
      name,
      unique_id: `npm_control_proxy_${h.id}`,
      command_topic: t.command,
      state_topic: t.state,
      availability: [ { topic: t.availability } ],
      payload_on: 'ON',
      payload_off: 'OFF',
      state_on: 'ON',
      state_off: 'OFF',
      device,
      icon: pickIconForHost(h)
    };
    publish(t.discovery, discoveryPayload, true, 1);
    publish(t.state, h.enabled ? 'ON' : 'OFF', true, 1);
  }
}

function subscribeCommandWildcards(){
  const cfg = getMqttConf();
  if (!cfg.enabled || !mqttClient) return;
  const base = (cfg.base_topic || 'npm_control').replace(/\/$/, '');
  const topicPattern = `${base}/switch/+/set`;
  mqttClient.subscribe(topicPattern, { qos: 1 }, (err, granted) => {
    if (err) {
      console.error('[MQTT] Subscribe error:', err.message || String(err));
    } else {
      const g = granted && granted[0] ? granted[0] : { qos: '?' };
      console.log(`[MQTT] Subscribed to ${topicPattern} (qos ${g.qos})`);
    }
  });
}

async function handleCommand(topic, payload, packet){
  const base = (getMqttConf().base_topic || 'npm_control').replace(/\/$/, '');
  const command = parseSwitchCommand(base, topic, payload, packet);
  if (!command) return;
  const { id, enabled: desiredEnabled } = command;
  try {
    if (desiredEnabled) {
      try { await npmPostRef(`/api/nginx/proxy-hosts/${id}/enable`); }
      catch { await npmPutRef(`/api/nginx/proxy-hosts/${id}`, { enabled: true }); }
    } else {
      try { await npmPostRef(`/api/nginx/proxy-hosts/${id}/disable`); }
      catch { await npmPutRef(`/api/nginx/proxy-hosts/${id}`, { enabled: false }); }
    }
    console.log(`[MQTT] Command handled for proxy_${id}: ${desiredEnabled ? 'ON' : 'OFF'}`);
    const t = haTopics(id);
    publish(t.state, desiredEnabled ? 'ON' : 'OFF', true, 1);
    sseBroadcastRef('state', { id, enabled: desiredEnabled, source: 'mqtt' });
    bumpStateVersionRef();
    setTimeout(async () => {
      try {
        const h2 = await fetchHostById(id);
        const enabled2 = !!(h2 && h2.enabled);
        publish(t.state, enabled2 ? 'ON' : 'OFF', true, 1);
        sseBroadcastRef('state', { id, enabled: enabled2, source: 'mqtt' });
        bumpStateVersionRef();
      } catch {}
    }, 1000);
  } catch {
    const t = haTopics(id);
    try {
      const h = await fetchHostById(id);
      const enabled = !!(h && h.enabled);
      publish(t.state, enabled ? 'ON' : 'OFF', true, 1);
      sseBroadcastRef('state', { id, enabled, source: 'mqtt' });
      bumpStateVersionRef();
    } catch {}
  }
}

export async function initMqtt(deps){
  getOptsRef = deps.getOpts;
  npmGetRef = deps.npmGet;
  npmPostRef = deps.npmPost;
  npmPutRef = deps.npmPut;
  sseBroadcastRef = deps.sseBroadcast;
  bumpStateVersionRef = deps.bumpStateVersion;

  const cfg = getMqttConf();
  if (!cfg.enabled) return;
  try {
    console.log(`[MQTT] Connecting to ${cfg.url} ...`);
    mqttClient = mqtt.connect(cfg.url, {
      username: cfg.username || undefined,
      password: cfg.password || undefined,
      clean: true,
      reconnectPeriod: 5000,
      will: { topic: haTopics(0).availability, payload: 'offline', qos: 1, retain: true }
    });

    mqttClient.on('connect', async (connack) => {
      console.log(`[MQTT] Connected (sessionPresent=${!!(connack && connack.sessionPresent)})`);
      publish(haTopics(0).availability, 'online', true, 1);
      console.log('[MQTT] Availability published: online');
      subscribeCommandWildcards();
      try {
        const hosts = await fetchAllHosts();
        await publishDiscoveryAndStateForHosts(hosts);
        console.log(`[MQTT] Discovery/state published for ${hosts.length} host(s)`);
      } catch (e) {
        console.error('[MQTT] Unable to publish hosts:', e?.message || e);
      }
    });
    mqttClient.on('reconnect', () => { console.log('[MQTT] Reconnecting...'); });
    mqttClient.on('offline', () => { console.log('[MQTT] Offline'); });
    mqttClient.on('close', () => { console.log('[MQTT] Connection closed'); });
    mqttClient.on('end', () => { console.log('[MQTT] Client ended'); });
    mqttClient.on('error', (err) => { console.error('[MQTT] Error:', err && err.message ? err.message : String(err)); });
    mqttClient.on('message', (topic, payload, packet) => {
      handleCommand(topic, payload, packet);
    });
  } catch {}
}


