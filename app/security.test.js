import test from 'node:test';
import assert from 'node:assert/strict';
import { ingressOnly, isHostId, isIngressPeer, parseSwitchCommand } from './security.js';

test('only the Supervisor ingress socket is accepted', () => {
  assert.ok(isIngressPeer('172.30.32.2'));
  assert.ok(isIngressPeer('::ffff:172.30.32.2'));
  for (const address of ['127.0.0.1', '172.30.32.3', '::1', undefined]) assert.equal(isIngressPeer(address), false);
  let status;
  ingressOnly(
    { socket: { remoteAddress: '127.0.0.1' }, headers: { 'x-forwarded-for': '172.30.32.2' } },
    { status(code) { status = code; return this; }, json() {} },
    () => assert.fail('a forwarded header must not grant access')
  );
  assert.equal(status, 403);
});

test('rejects malformed host IDs', () => {
  for (const id of [1, '12']) assert.ok(isHostId(id));
  for (const id of [0, -1, 1.5, '', '1/../2', '1e3', null, true, '9007199254740992']) assert.equal(isHostId(id), false);
});

test('only fresh ON and OFF messages are commands', () => {
  const parse = (topic, payload, retain = false) => parseSwitchCommand('npm_control', topic, Buffer.from(payload), { retain });
  assert.deepEqual(parse('npm_control/switch/proxy_7/set', 'ON'), { id: 7, enabled: true });
  assert.deepEqual(parse('npm_control/switch/proxy_7/set', 'off'), { id: 7, enabled: false });
  assert.equal(parse('npm_control/switch/proxy_7/set', 'OFF', true), null);
  assert.equal(parse('npm_control/switch/proxy_7/set', 'TOGGLE'), null);
  assert.equal(parse('npm_control/switch/proxy_x/set', 'ON'), null);
  assert.equal(parse('npm_control/switch/proxy_/set', 'ON'), null);
  assert.equal(parse('other/switch/proxy_7/set', 'ON'), null);
});
