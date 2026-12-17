import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newer, pickAsset, bundlePath } from '../updater.mjs';

test('버전 비교', () => {
  assert.ok(newer('0.6.1', '0.6.0'));
  assert.ok(newer('v1.0.0', '0.9.9'));
  assert.ok(!newer('0.6.0', '0.6.0'));
  assert.ok(!newer('0.5.9', '0.6.0'));
});

test('이 컴퓨터에 맞는 dmg 고르기', () => {
  const assets = [{ name: 'a.zip' }, { name: 'DigitAqua-1.0.0-mac-x64.dmg' }, { name: 'DigitAqua-1.0.0-mac-arm64.dmg' }];
  assert.equal(pickAsset(assets, 'arm64').name, 'DigitAqua-1.0.0-mac-arm64.dmg');
  assert.equal(pickAsset([{ name: 'a.zip' }], 'arm64'), null);
});

test('앱 묶음 경로', () => {
  assert.equal(bundlePath('/Applications/DigitAqua.app/Contents/MacOS/DigitAqua'), '/Applications/DigitAqua.app');
  assert.equal(bundlePath('/usr/bin/node'), null);
});
