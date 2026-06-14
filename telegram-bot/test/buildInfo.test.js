'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// INFRA-BOT-CI-CD-HARDENING-1 — build provenance is pure + secret-free.

const { getBuildInfo, SERVICE_NAME } = require('../src/buildInfo')

test('getBuildInfo: reads CI build args from env', () => {
  const bi = getBuildInfo({ GIT_SHA: 'abc1234', BUILD_TIME: '2026-06-14T00:00:00Z', IMAGE_VERSION: 'main-abc1234' })
  assert.equal(bi.serviceName, 'telegram-bot')
  assert.equal(bi.role, 'telegram-bot')
  assert.equal(bi.gitSha, 'abc1234')
  assert.equal(bi.buildTime, '2026-06-14T00:00:00Z')
  assert.equal(bi.imageVersion, 'main-abc1234')
  assert.equal(typeof bi.version, 'string')
})

test('getBuildInfo: falls back to unknown / package version when env is unset', () => {
  const bi = getBuildInfo({})
  assert.equal(bi.gitSha, 'unknown')
  assert.equal(bi.buildTime, 'unknown')
  // imageVersion falls back to the package.json version (not "unknown")
  assert.equal(bi.imageVersion, bi.version)
  assert.notEqual(bi.version, '')
})

test('getBuildInfo: blank/whitespace env values are treated as unset', () => {
  const bi = getBuildInfo({ GIT_SHA: '   ', BUILD_TIME: '' })
  assert.equal(bi.gitSha, 'unknown')
  assert.equal(bi.buildTime, 'unknown')
})

test('SERVICE_NAME is the stable role label', () => {
  assert.equal(SERVICE_NAME, 'telegram-bot')
})
