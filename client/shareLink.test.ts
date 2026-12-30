import { test } from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import { buildShareLink } from './src/utils/shareLink';

test('local and LAN links retain port and session', () => {
  const local = buildShareLink('http://localhost:5173', 'room 1', 'local', '192.168.0.105');
  const lan = buildShareLink('http://localhost:5173', 'room 1', 'lan', '192.168.0.105');
  assert.equal(local, 'http://localhost:5173/?session=room+1');
  assert.equal(lan, 'http://192.168.0.105:5173/?session=room+1');
});

test('missing LAN address leaves the current origin intact', () => {
  assert.equal(buildShareLink('http://localhost:5173', 'abc', 'lan', ''), 'http://localhost:5173/?session=abc');
});

test('each selected link is encoded into a distinct QR SVG', async () => {
  const links = (['local', 'lan'] as const).map(mode =>
    buildShareLink('http://localhost:5173', 'abc', mode, '192.168.0.105'));
  const images = await Promise.all(links.map(link => QRCode.toString(link, {
    type: 'svg', color: { dark: '#172018', light: '#ffffff' }, margin: 4, width: 192,
  })));
  assert.ok(images.every(image => image.includes('<svg')));
  assert.notEqual(images[0], images[1]);
  for (const link of links) {
    const code = QRCode.create(link);
    assert.equal(code.segments.map(segment => typeof segment.data === 'string' ? segment.data : Buffer.from(segment.data).toString('utf8')).join(''), link);
  }
});


