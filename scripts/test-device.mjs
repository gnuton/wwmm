import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const device = require('../device.cjs');

function pad(overrides = {}) {
  return {
    connected: true,
    id: 'Xbox 360 Controller (STANDARD GAMEPAD Vendor: 045e Product: 028e)',
    mapping: 'standard',
    buttons: [],
    axes: [0, 0, 0, 0],
    ...overrides,
  };
}

// ---- pad selection ----
{
  const xbox = pad();
  const nonStandard = pad({ id: 'Generic USB Joystick', mapping: '' });
  const virtualRemote = pad({ id: 'webOS Virtual Smart Remote', mapping: '' });
  // Prefer standard-mapped pad even when it is not first.
  assert.equal(device.selectPad([nonStandard, xbox]), xbox);
  // Skip virtual remotes entirely.
  assert.equal(device.selectPad([virtualRemote, nonStandard]), nonStandard);
  assert.equal(device.selectPad([virtualRemote]), null);
  // Sparse arrays (undefined entries) are safe.
  const sparse = [];
  sparse[0] = null;
  sparse[2] = xbox;
  assert.equal(device.selectPad(sparse), xbox);
  // Fallback to first connected pad when none reports standard mapping.
  assert.equal(device.selectPad([nonStandard]), nonStandard);
  // Disconnected pads ignored.
  assert.equal(device.selectPad([pad({ connected: false })]), null);
  assert.equal(device.selectPad(null), null);
  assert.equal(device.selectPad(undefined), null);

  // Reliable connected/usable pad collection for multi-player setup.
  const disconnected = pad({ connected: false, id: 'offline pad' });
  const usable = device.getConnectedPads([virtualRemote, disconnected, xbox, nonStandard]);
  assert.equal(usable.length, 2);
  assert.ok(usable.includes(xbox));
  assert.ok(usable.includes(nonStandard));
  assert.equal(device.countConnectedPads([virtualRemote, disconnected, xbox, nonStandard]), 2);
  assert.equal(device.countConnectedPads(null), 0);
  assert.equal(device.countConnectedPads([virtualRemote, disconnected]), 0);
  const many = device.getConnectedPads(Array.from({ length: 4 }, (_, i) => pad({ id: `pad ${i}` })));
  assert.equal(many.length, 4);
}

// ---- pad family / issues ----
{
  assert.equal(device.padFamily('Microsoft X-Box 360 pad 0 (STANDARD GAMEPAD Vendor: 28de Product: 11ff)'), 'steam-input');
  assert.equal(device.padFamily('28de-11ff-Microsoft X-Box 360 pad 0'), 'steam-input');
  assert.equal(device.padFamily('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)'), 'xbox');
  assert.equal(device.padFamily('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'), 'ps');
  assert.equal(device.padFamily('054c-09cc-Wireless Controller'), 'ps');
  assert.equal(device.padFamily('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)'), 'switch');
  assert.equal(device.padFamily('8BitDo Pro 2 (Vendor: 2dc8 Product: 3106)'), '8bitdo');
  assert.equal(device.padFamily('Some USB pad'), 'generic');
  assert.deepEqual(device.padFamilyLabel(pad({ id: 'DualSense Wireless Controller Vendor: 054c' })), { family: 'ps', coin: 'Share', start: 'Options' });
  assert.deepEqual(device.padFamilyLabel(pad()), { family: 'xbox', coin: 'View', start: 'Menu' });

  assert.equal(device.padIssue(null), 'no-pad');
  assert.equal(device.padIssue(pad()), null);
  assert.equal(device.padIssue(pad({ mapping: '' })), 'non-standard');
  assert.equal(device.padIssue(pad({ id: 'webOS Virtual Smart Remote', mapping: '' })), 'virtual-remote');
  assert.match(device.padIssueText('non-standard'), /non-standard/i);
  assert.match(device.padIssueText('no-pad'), /press any button/i);
}

// ---- TV remote key normalization ----
{
  assert.deepEqual(device.normalizeRemoteKey({ keyCode: 40 }), { key: 'ArrowDown', code: 'ArrowDown' });
  assert.deepEqual(device.normalizeRemoteKey({ keyCode: 38 }), { key: 'ArrowUp', code: 'ArrowUp' });
  assert.deepEqual(device.normalizeRemoteKey({ keyCode: 37 }), { key: 'ArrowLeft', code: 'ArrowLeft' });
  assert.deepEqual(device.normalizeRemoteKey({ keyCode: 39 }), { key: 'ArrowRight', code: 'ArrowRight' });
  assert.deepEqual(device.normalizeRemoteKey({ keyCode: 13 }), { key: 'Enter', code: 'Enter' });
  assert.deepEqual(device.normalizeRemoteKey({ keyCode: 461 }), { key: 'Escape', code: 'Escape' });
  assert.deepEqual(device.normalizeRemoteKey({ keyCode: 10009 }), { key: 'Escape', code: 'Escape' });
  assert.deepEqual(device.normalizeRemoteKey({ keyCode: 29443 }), { key: 'Enter', code: 'Enter' });
  assert.deepEqual(device.normalizeRemoteKey({ key: 'GoBack' }), { key: 'Escape', code: 'Escape' });
  assert.deepEqual(device.normalizeRemoteKey({ keyCode: 0, which: 38 }), { key: 'ArrowUp', code: 'ArrowUp' });
  assert.equal(device.normalizeRemoteKey({ key: 'a', code: 'KeyA' }), null);
  assert.equal(device.normalizeRemoteKey(null), null);
  assert.equal(device.isBackEvent({ keyCode: 461 }), true);
  assert.equal(device.isBackEvent({ keyCode: 10009 }), true);
  assert.equal(device.isBackEvent({ key: 'GoBack' }), true);
  assert.equal(device.isBackEvent({ key: 'Escape' }), true);
  assert.equal(device.isBackEvent({ key: 'ArrowDown', keyCode: 40 }), false);
  assert.equal(device.isVirtualRemoteId('Virtual TV Remote'), true);
  assert.equal(device.isVirtualRemoteId('webOS Virtual Smart Remote'), true);
  assert.equal(device.isVirtualRemoteId('Xbox Wireless Controller'), false);
}

// ---- platform detection ----
{
  const desktop = device.detect({
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130 Safari/537.36',
    screen: { width: 1920, height: 1080 },
    coarsePointer: false,
    finePointer: true,
    maxTouchPoints: 0,
    pads: [],
  });
  assert.equal(desktop.platform, 'pc');
  assert.equal(desktop.inputMode, 'keyboard');
  assert.equal(desktop.hasFinePointer, true);
  assert.equal(desktop.isTouchPrimary, false);
  assert.equal(desktop.isTV, false);

  const desktopWithPad = device.detect({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130 Safari/537.36',
    screen: { width: 1920, height: 1080 },
    coarsePointer: false,
    finePointer: true,
    pads: [pad()],
  });
  assert.equal(desktopWithPad.platform, 'pc');
  assert.equal(desktopWithPad.inputMode, 'gamepad');
  assert.equal(desktopWithPad.padFamily, 'xbox');
  assert.equal(desktopWithPad.padIssue, null);
  assert.equal(desktopWithPad.pads.length, 1);

  // detect() exposes only connected, usable pads (no virtual remotes/disconnected).
  const multiPads = device.detect({
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130 Safari/537.36',
    finePointer: true,
    coarsePointer: false,
    pads: [
      pad({ id: 'pad 1' }),
      pad({ id: 'webOS Virtual Smart Remote' }),
      pad({ id: 'offline', connected: false }),
      pad({ id: 'pad 2' }),
      pad({ id: 'pad 3' }),
      pad({ id: 'pad 4' }),
    ],
  });
  assert.equal(multiPads.pads.length, 4);
  assert.equal(device.countConnectedPads(multiPads.pads), 4);

  const phone = device.detect({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36',
    screen: { width: 412, height: 915 },
    coarsePointer: true,
    finePointer: false,
    maxTouchPoints: 5,
    pads: [],
  });
  assert.equal(phone.platform, 'phone');
  assert.equal(phone.inputMode, 'touch');
  assert.equal(phone.isTouchPrimary, true);
  assert.equal(phone.hasFinePointer, false);

  const tablet = device.detect({
    userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1',
    screen: { width: 820, height: 1180 },
    coarsePointer: true,
    finePointer: false,
    maxTouchPoints: 5,
    pads: [],
  });
  assert.equal(tablet.platform, 'tablet');
  assert.equal(tablet.isTouchPrimary, true);

  const deck = device.detect({
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/109 Safari/537.36',
    screen: { width: 1280, height: 800 },
    coarsePointer: true,
    finePointer: true,
    maxTouchPoints: 10,
    pads: [pad({ id: 'Microsoft X-Box 360 pad 0 (STANDARD GAMEPAD Vendor: 28de Product: 11ff)' })],
  });
  assert.equal(deck.platform, 'steamdeck');
  assert.equal(deck.padFamily, 'steam-input');
  assert.equal(deck.hasFinePointer, true);
  assert.equal(deck.inputMode, 'gamepad');

  const webos = device.detect({
    userAgent: 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/87 Safari/537.36',
    screen: { width: 1920, height: 1080 },
    coarsePointer: false,
    finePointer: false,
    maxTouchPoints: 0,
    pads: [],
  });
  assert.equal(webos.platform, 'webos');
  assert.equal(webos.isTV, true);
  assert.equal(webos.inputMode, 'remote');
  assert.equal(webos.hasFinePointer, false, 'TV remote-only must not count as a fine pointer');

  const tizen = device.detect({
    userAgent: 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 6.0) AppleWebKit/537.36',
    screen: { width: 1920, height: 1080 },
    pads: [],
  });
  assert.equal(tizen.platform, 'tizen');
  assert.equal(tizen.isTV, true);

  const firetv = device.detect({
    userAgent: 'Mozilla/5.0 (Linux; Android 11; AFTKA) AppleWebKit/537.36 Silk/120.0',
    screen: { width: 1920, height: 1080 },
    pads: [],
  });
  assert.equal(firetv.platform, 'firetv');

  const androidtv = device.detect({
    userAgent: 'Mozilla/5.0 (Linux; Android 12; BRAVIA 4K) AppleWebKit/537.36 Chrome/130 Safari/537.36',
    screen: { width: 1920, height: 1080 },
    pads: [],
  });
  assert.equal(androidtv.platform, 'androidtv');

  // "after" in a UA must not be misread as a Fire TV model (AFT...).
  const desktopAfter = device.detect({
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) after-test Chrome/130 Safari/537.36',
    screen: { width: 1920, height: 1080 },
    pads: [],
  });
  assert.equal(desktopAfter.platform, 'pc');
}

// ---- trackball preference & auto rule ----
{
  assert.equal(device.normalizeTrackballPref('bogus'), 'auto');
  const storage = {
    value: null,
    getItem() { return this.value; },
    setItem(k, v) { this.value = v; },
  };
  assert.equal(device.getTrackballPreference(storage), 'auto');
  assert.equal(device.setTrackballPreference(storage, 'on'), 'on');
  assert.equal(device.getTrackballPreference(storage), 'on');
  assert.equal(device.setTrackballPreference(storage, 'bogus'), 'auto');
  assert.equal(device.getTrackballPreference({ getItem() { throw new Error('blocked'); } }), 'auto');
  assert.equal(device.setTrackballPreference({ setItem() { throw new Error('quota'); } }, 'off'), 'off');

  // Auto: only trackball-class games AND a fine pointer.
  assert.equal(device.shouldEnableMouseTrackball({ primaryControl: 'trackball', preference: 'auto', hasFinePointer: true }), true);
  assert.equal(device.shouldEnableMouseTrackball({ primaryControl: 'dial', preference: 'auto', hasFinePointer: true }), true);
  assert.equal(device.shouldEnableMouseTrackball({ primaryControl: 'paddle', preference: 'auto', hasFinePointer: true }), true);
  assert.equal(device.shouldEnableMouseTrackball({ primaryControl: 'joystick', preference: 'auto', hasFinePointer: true }), false);
  assert.equal(device.shouldEnableMouseTrackball({ primaryControl: 'trackball', preference: 'auto', hasFinePointer: false }), false);
  // Explicit overrides win regardless of class/pointer.
  assert.equal(device.shouldEnableMouseTrackball({ primaryControl: 'joystick', preference: 'on', hasFinePointer: false }), true);
  assert.equal(device.shouldEnableMouseTrackball({ primaryControl: 'trackball', preference: 'off', hasFinePointer: true }), false);
  assert.equal(device.shouldEnableMouseTrackball(), false);
  assert.equal(device.shouldEnableMouseTrackball(null), false);
}

// ---- coin/start labels & hints ----
{
  const ps = device.detect({ userAgent: 'X', pads: [pad({ id: 'DualSense Vendor: 054c' })], finePointer: true, coarsePointer: false });
  assert.deepEqual(device.getCoinStartLabels(ps), { coin: 'Share', start: 'Options', family: 'ps' });
  const phone = device.detect({ userAgent: 'Mobile Android', maxTouchPoints: 5, coarsePointer: true, finePointer: false, screen: { width: 390, height: 844 } });
  assert.deepEqual(device.getCoinStartLabels(phone), { coin: 'Coin', start: 'Start', family: 'touch' });
  assert.ok(device.hints({ platform: 'steamdeck' }).some((h) => /Menu/.test(h)));
  assert.ok(device.hints({ platform: 'webos' }).some((h) => /D-pad/.test(h)));
  assert.ok(device.hints({ platform: 'androidtv' }).some((h) => /Chrome/.test(h)));
  assert.ok(device.hints({ platform: 'phone' }).some((h) => /Touch controls are available to Player 1 in Players & inputs/i.test(h)));
  assert.ok(!device.hints({ platform: 'phone' }).some((h) => /appear automatically/i.test(h)));
  assert.ok(device.hints({ platform: 'pc' }).length > 0);
}

console.log('ok - device detection and controller helpers tests passed');
