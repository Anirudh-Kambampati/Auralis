// Health classification and the consecutive-failure threshold.
import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyDbError, isFailoverEligible, redactSecrets, safeMessage } from './errors.js';
import { createHealthMonitor } from './monitor.js';

const silent = { log() {}, warn() {}, error() {} };
const fail = (code, message = 'nope') => { const err = new Error(message); err.code = code; return err; };

test('a wrong password is an authentication fault, never a failover', () => {
  const c = classifyDbError(fail('28P01', 'password authentication failed for user "auralis"'));
  assert.equal(c.kind, 'auth');
  assert.equal(c.failoverEligible, false);
});

test('a missing table is a schema fault, never a failover', () => {
  const c = classifyDbError(fail('42P01', 'relation "players" does not exist'));
  assert.equal(c.kind, 'schema');
  assert.equal(c.failoverEligible, false);
});

test('SQLSTATE 53000 is resource exhaustion and is eligible', () => {
  const c = classifyDbError(fail('53000', 'insufficient resources'));
  assert.equal(c.kind, 'quota');
  assert.equal(c.resourceExhaustion, true);
  assert.equal(c.failoverEligible, true);
});

test('a paused project and a dead socket are eligible', () => {
  assert.equal(classifyDbError(fail('57P03', 'cannot connect now')).kind, 'suspended');
  assert.equal(classifyDbError(fail('ECONNREFUSED', 'connect ECONNREFUSED')).kind, 'network');
  assert.equal(classifyDbError(fail('ETIMEDOUT', 'connect ETIMEDOUT')).kind, 'timeout');
  assert.equal(isFailoverEligible(fail('57P01', 'admin shutdown')), true);
  assert.equal(isFailoverEligible({ message: 'Project is paused' }), true);
});

test('connection strings are never printed', () => {
  const text = 'could not connect to postgres://user:secret@db.example.com:5432/auralis password=hunter2';
  const clean = redactSecrets(text);
  assert.ok(!clean.includes('secret'));
  assert.ok(!clean.includes('hunter2'));
  assert.ok(clean.includes('<redacted>'));
  assert.ok(!safeMessage(new Error(text)).includes('secret'));
});

test('one failure is not an outage; the threshold is', async () => {
  let outage = 0; let recovered = 0;
  const monitor = createHealthMonitor({
    probe: async () => { throw fail('ETIMEDOUT', 'connect ETIMEDOUT'); },
    threshold: 3, logger: silent,
    onOutage: () => { outage += 1; },
    onRecovered: () => { recovered += 1; },
  });
  assert.equal((await monitor.check()).outage, false);
  assert.equal((await monitor.check()).outage, false);
  assert.equal(outage, 0);
  assert.equal((await monitor.check()).outage, true);
  assert.equal(outage, 1);
  await monitor.check();
  assert.equal(outage, 1, 'an outage is announced once, not on every probe');
  assert.equal(recovered, 0);
});

test('auth and schema failures never raise an outage, however many there are', async () => {
  for (const code of ['28P01', '42P01']) {
    let outage = 0;
    const monitor = createHealthMonitor({
      probe: async () => { throw fail(code); },
      threshold: 2, logger: silent, onOutage: () => { outage += 1; },
    });
    for (let i = 0; i < 5; i += 1) await monitor.check();
    assert.equal(outage, 0, `${code} must not fail over`);
    assert.equal(monitor.failures, 5);
  }
});

test('a quota failure at the threshold raises an outage, and recovery clears it', async () => {
  let healthy = false; let outage = 0; let recovered = 0;
  const monitor = createHealthMonitor({
    probe: async () => {
      if (healthy) return { ok: true };
      throw fail('53000', 'insufficient resources');
    },
    threshold: 2, logger: silent,
    onOutage: (event) => { outage += 1; assert.equal(event.kind, 'quota'); },
    onRecovered: () => { recovered += 1; },
  });
  await monitor.check();
  assert.equal(outage, 0);
  await monitor.check();
  assert.equal(outage, 1);
  healthy = true;
  const after = await monitor.check();
  assert.equal(after.ok, true);
  assert.equal(after.outage, false);
  assert.equal(recovered, 1);
});

test('a probe that never answers is a timeout, not a hang', async () => {
  const monitor = createHealthMonitor({
    probe: () => new Promise(() => {}),
    timeoutMs: 10, threshold: 1, logger: silent,
  });
  const result = await monitor.check();
  assert.equal(result.ok, false);
  assert.equal(result.kind, 'timeout');
  assert.equal(result.outage, true);
});
