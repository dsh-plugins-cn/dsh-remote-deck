import assert from 'node:assert/strict'
import { dirname, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const {
  DELIVERY_POLICY_SECTION_NAME,
  DELIVERY_POLICY_SECTION_ORDER,
  DELIVERY_POLICY_TEXT,
  deliveryPolicyEnabled,
  isRemoteDeliverySession,
} = await import(pathToFileURL(`${root}/lib/delivery-policy.js`).href)

test('delivery policy is enabled by default and only "0" disables it', () => {
  assert.equal(deliveryPolicyEnabled({}), true)
  assert.equal(deliveryPolicyEnabled({ DSH_REMOTE_DECK_DELIVERY_POLICY: '1' }), true)
  assert.equal(deliveryPolicyEnabled({ DSH_REMOTE_DECK_DELIVERY_POLICY: 'true' }), true)
  assert.equal(deliveryPolicyEnabled({ DSH_REMOTE_DECK_DELIVERY_POLICY: 'false' }), true)
  assert.equal(deliveryPolicyEnabled({ DSH_REMOTE_DECK_DELIVERY_POLICY: '0' }), false)
})

test('remote session detection only accepts a resolved routing target', () => {
  assert.equal(isRemoteDeliverySession({ connectionId: 'conn1', path: '/data/ws' }), true)
  assert.equal(isRemoteDeliverySession(null), false)
  assert.equal(isRemoteDeliverySession(undefined), false)
})

test('delivery policy is a generic remote-delivery fallback', () => {
  assert.match(DELIVERY_POLICY_TEXT, /远程工作区/)
  assert.match(DELIVERY_POLICY_TEXT, /`present`/)
  assert.match(DELIVERY_POLICY_TEXT, /兜底/)
  assert.match(DELIVERY_POLICY_TEXT, /本地规则/)
  assert.match(DELIVERY_POLICY_TEXT, /打包给我/)
  assert.match(DELIVERY_POLICY_TEXT, /\/tmp/)
  assert.ok(!/交付包|临时分析|AgentFlow/.test(DELIVERY_POLICY_TEXT))
  assert.ok(DELIVERY_POLICY_TEXT.length < 1200)
})

test('delivery policy has a stable section identity and placement', () => {
  assert.equal(DELIVERY_POLICY_SECTION_NAME, 'remote-deck:delivery-policy')
  assert.equal(DELIVERY_POLICY_SECTION_ORDER, 9500)
  assert.ok(Number.isFinite(DELIVERY_POLICY_SECTION_ORDER))
})
