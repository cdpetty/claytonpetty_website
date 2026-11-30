import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { secp256k1 } from '@noble/curves/secp256k1';
import { sha256 } from '@noble/hashes/sha256';
import { ripemd160 } from '@noble/hashes/ripemd160';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const moduleSource = [...html.matchAll(/<script\s+type="module">([\s\S]*?)<\/script>/g)]
    .at(-1)[1].replace(/^\s*import\s+.*?;\s*$/gm, '');
const TARGET = '12c6DSiU4Rq3P4ZxziKxzrL5LmMBrzjrJX';
const ONE_ADDRESS = '1EHNa6Q4Jz2uvNExL497mE43ikXhwF6kZm';
const ONE_HEX = '0'.repeat(63) + '1';
const WIN_KEY = 'impossible_lottery:win';
const SESSION_PREFIX = 'impossible_lottery:session:';
const BLOCK_ONE_PUBLIC_KEY = '0496b538e853519c726a2c91e61ec11600ae1390813a627c66fb8be7947be63c52da7589379515d4e0a604f8141781e62294721166bf621e73a82cbf2342c858ee';
let nextVisit = 0;

function eventTarget() {
    const listeners = new Map();
    return {
        addEventListener(type, listener) {
            if (!listeners.has(type)) listeners.set(type, []);
            listeners.get(type).push(listener);
        },
        dispatch(type, event = {}) {
            for (const listener of listeners.get(type) || []) listener(event);
        },
    };
}

function page({ storage = new Map(), hidden = false, target = TARGET,
    deniedStorage = false, onAlert = () => {}, keys = [], hasRandomUUID = true } = {}) {
    let now = 0;
    let generated = 0;
    let nextFrame = 0;
    const frames = new Map();
    const intervals = new Map();
    const alerts = [];
    const nodes = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => [id, {
        textContent: '', hidden: id === 'lottery-win', dataset: {}, style: {},
        classList: { add() {}, remove() {}, toggle() {} },
        setAttribute(name, value) { this[name] = value; },
        removeAttribute(name) { delete this[name]; },
    }]));
    const document = { ...eventTarget(), hidden,
        get visibilityState() { return this.hidden ? 'hidden' : 'visible'; },
        getElementById(id) {
            assert.ok(nodes.has(id), `Missing HTML element: ${id}`);
            return nodes.get(id);
        },
    };
    const window = eventTarget();
    const localStorage = {
        get length() { if (deniedStorage) throw new Error('Storage unavailable'); return storage.size; },
        key(index) { if (deniedStorage) throw new Error('Storage unavailable'); return [...storage.keys()][index] ?? null; },
        getItem(key) { if (deniedStorage) throw new Error('Storage unavailable'); return storage.get(key) ?? null; },
        setItem(key, value) {
            if (deniedStorage) throw new Error('Storage unavailable');
            storage.set(key, String(value));
        },
        removeItem(key) { if (deniedStorage) throw new Error('Storage unavailable'); storage.delete(key); },
    };
    const context = vm.createContext({
        secp256k1, sha256, ripemd160, Uint8Array, Intl, Date, console,
        document, window, localStorage,
        performance: { now: () => now },
        crypto: {
            ...(hasRandomUUID ? { randomUUID: () => `test-visit-${++nextVisit}` } : {}),
            getRandomValues(bytes) {
                if (bytes.length !== 32) {
                    const visit = (++nextVisit).toString(16).padStart(bytes.length * 2, '0');
                    bytes.set(Buffer.from(visit, 'hex'));
                    return bytes;
                }
                const value = keys[generated] ?? ONE_HEX;
                generated++;
                bytes.set(Buffer.from(value, 'hex'));
                return bytes;
            },
        },
        requestAnimationFrame(callback) {
            frames.set(++nextFrame, callback);
            return nextFrame;
        },
        cancelAnimationFrame(id) { frames.delete(id); },
        setInterval(callback, milliseconds) {
            const id = intervals.size + 1;
            intervals.set(id, { callback, milliseconds });
            return id;
        },
        clearInterval(id) { intervals.delete(id); },
        alert(message) { onAlert(message, storage); alerts.push(message); },
    });
    vm.runInContext(moduleSource.replace(TARGET, target), context);
    return {
        context, document, window, localStorage, storage, alerts,
        get generated() { return generated; },
        get pendingFrames() { return frames.size; },
        node: id => nodes.get(id),
        number: id => Number(nodes.get(id).textContent.replace(/[^\d.-]/g, '')),
        setTime(value) { assert.ok(value >= now); now = value; },
        frame(value) {
            this.setTime(value);
            const pending = [...frames.entries()];
            for (const [id, callback] of pending) {
                frames.delete(id);
                callback(now);
            }
        },
        save() { for (const { callback } of intervals.values()) callback(); },
        visibility(hiddenValue, value) {
            this.setTime(value);
            document.hidden = hiddenValue;
            document.dispatch('visibilitychange');
        },
        storageEvent(key = null) { window.dispatch('storage', { key, storageArea: localStorage }); },
    };
}

function records(storage) {
    return [...storage].filter(([key]) => key.startsWith(SESSION_PREFIX))
        .map(([, value]) => JSON.parse(value));
}

function totalRecords(storage, field) {
    return records(storage).reduce((total, record) => total + record[field], 0);
}

test('uses the uncompressed public key and preserves known Bitcoin address vectors', () => {
    const p = page({ hidden: true });
    const privateKey = Uint8Array.from(Buffer.from(ONE_HEX, 'hex'));
    assert.equal(p.context.deriveAddress(privateKey), ONE_ADDRESS);
    assert.equal(p.context.addressFromPublicKey(secp256k1.getPublicKey(privateKey, true)),
        '1BgGZ9tcN4rm9KBzDn7KprQz87SZ26SAMH');
    const publicKey = Uint8Array.from(Buffer.from(BLOCK_ONE_PUBLIC_KEY, 'hex'));
    assert.equal(p.context.addressFromPublicKey(publicKey), TARGET);
    const compressed = secp256k1.ProjectivePoint.fromHex(publicKey).toRawBytes(true);
    assert.equal(p.context.addressFromPublicKey(compressed), '1PKW9GWX2P2JhCSR17BXa4B8MJ4ozUjW9Y');
});

test('a periodic save cannot truncate the current keys-per-second sample', () => {
    const p = page();
    p.frame(9500);
    const sampleStart = p.generated;
    p.frame(9750);
    p.frame(10000);
    p.save();
    p.frame(10500);
    assert.equal(p.number('keys-per-sec'), p.generated - sampleStart);
    p.save();
    assert.equal(totalRecords(p.storage, 'attempts'), p.generated);
});

test('background tabs pause guessing and exclude hidden time, including lifecycle restores', () => {
    const p = page();
    p.frame(1000);
    p.visibility(true, 2000);
    const beforeHidden = p.generated;
    assert.equal(p.pendingFrames, 0);
    p.setTime(62000);
    p.save();
    assert.equal(totalRecords(p.storage, 'seconds'), 2);
    assert.equal(p.generated, beforeHidden);
    p.visibility(false, 62000);
    p.window.dispatch('pageshow', { persisted: true });
    assert.equal(p.pendingFrames, 1, 'visible restore must not schedule duplicate work');
    p.frame(63000);
    p.setTime(64000);
    p.window.dispatch('pagehide', { persisted: true });
    assert.equal(p.pendingFrames, 0);
    assert.equal(totalRecords(p.storage, 'seconds'), 4);
    const beforeCache = p.generated;
    p.setTime(124000);
    p.window.dispatch('pageshow', { persisted: true });
    assert.equal(p.pendingFrames, 1);
    p.frame(125000);
    p.save();
    assert.equal(totalRecords(p.storage, 'seconds'), 5);
    assert.equal(p.generated - beforeCache, 32);
});

test('a page opened in the background does not count time before becoming visible', () => {
    const p = page({ hidden: true });
    assert.equal(p.pendingFrames, 0);
    assert.equal(p.generated, 0);
    p.setTime(60000);
    p.save();
    assert.equal(totalRecords(p.storage, 'seconds'), 0);
    p.visibility(false, 60000);
    p.frame(61000);
    p.save();
    assert.equal(totalRecords(p.storage, 'seconds'), 1);
});

test('concurrent tabs preserve legacy totals and each other across saves and reloads', () => {
    const legacy = JSON.stringify({ attempts: 100, visits: 7, seconds: 20 });
    const storage = new Map([['impossible_lottery', legacy]]);
    const a = page({ storage });
    const b = page({ storage });
    a.frame(1000);
    b.frame(1000);
    a.save();
    b.save();
    a.storageEvent();
    b.storageEvent();
    const expected = 100 + a.generated + b.generated;
    assert.equal(storage.get('impossible_lottery'), legacy);
    assert.equal(records(storage).length, 2);
    assert.equal(totalRecords(storage, 'attempts'), a.generated + b.generated);
    assert.equal(a.number('total-attempts'), expected);
    assert.equal(b.number('total-attempts'), expected);
    assert.equal(a.number('total-visits'), 9);
    assert.equal(b.number('total-visits'), 9);
    a.window.dispatch('pagehide', { persisted: false });
    a.window.dispatch('pagehide', { persisted: false });
    const reloaded = page({ storage, hidden: true });
    reloaded.save();
    assert.equal(reloaded.number('total-attempts'), expected);
    assert.equal(reloaded.number('total-visits'), 10);
    assert.equal(totalRecords(storage, 'seconds'), 2);
});

test('HTTP contexts without randomUUID still assign distinct counters to concurrent tabs', () => {
    const storage = new Map();
    const a = page({ storage, hasRandomUUID: false });
    const b = page({ storage, hasRandomUUID: false });
    a.frame(1000);
    b.frame(1000);
    a.save();
    b.save();
    a.storageEvent();
    b.storageEvent();
    assert.equal(records(storage).length, 2);
    assert.equal(totalRecords(storage, 'attempts'), a.generated + b.generated);
    assert.equal(a.number('total-attempts'), a.generated + b.generated);
    assert.equal(b.number('total-attempts'), a.generated + b.generated);
});

test('a match saves the complete key before alerting, stays visible, and restores after reload', () => {
    let persistedAtAlert;
    const storage = new Map();
    const p = page({ storage, target: ONE_ADDRESS,
        onAlert(_message, values) { persistedAtAlert = values.get(WIN_KEY); },
    });
    p.frame(1000);
    assert.ok(persistedAtAlert, 'winning key must be persisted before the alert');
    const saved = JSON.parse(persistedAtAlert);
    assert.equal(saved.privateKey, ONE_HEX);
    assert.equal(saved.address, ONE_ADDRESS);
    assert.equal(p.node('lottery-win').hidden, false);
    assert.equal(p.node('winning-privkey').textContent, ONE_HEX);
    assert.equal(p.pendingFrames, 0);
    assert.equal(p.alerts.length, 1);
    p.setTime(61000);
    p.save();
    assert.equal(totalRecords(storage, 'seconds'), 1, 'a stopped match must not add elapsed time');
    const reloaded = page({ storage, target: ONE_ADDRESS });
    assert.equal(reloaded.generated, 0);
    assert.equal(reloaded.pendingFrames, 0);
    assert.equal(reloaded.alerts.length, 0);
    assert.equal(reloaded.node('lottery-win').hidden, false);
    assert.equal(reloaded.node('winning-privkey').textContent, ONE_HEX);
});

test('a winning key saved by another tab stops guessing and remains recoverable', () => {
    const storage = new Map();
    const running = page({ storage, target: ONE_ADDRESS });
    const winning = page({ storage, target: ONE_ADDRESS });
    winning.frame(1000);
    running.storageEvent(WIN_KEY);
    assert.equal(running.pendingFrames, 0);
    assert.equal(running.alerts.length, 0, 'only the tab that finds a match should alert');
    assert.equal(running.node('lottery-win').hidden, false);
    assert.equal(running.node('winning-privkey').textContent, ONE_HEX);
    assert.equal(JSON.parse(storage.get(WIN_KEY)).privateKey, ONE_HEX);
});

test('a storage failure still leaves the full winning key on the page', () => {
    const p = page({ target: ONE_ADDRESS, deniedStorage: true });
    p.frame(1000);
    assert.equal(p.node('lottery-win').hidden, false);
    assert.equal(p.node('winning-privkey').textContent, ONE_HEX);
    assert.match(p.node('winning-storage').textContent, /could not save/i);
    assert.equal(p.pendingFrames, 0);
    assert.equal(p.alerts.length, 1);
});

test('invalid private keys are skipped without stopping the next batch', () => {
    const p = page({ keys: ['0'.repeat(64)] });
    p.frame(1000);
    p.save();
    assert.equal(totalRecords(p.storage, 'attempts'), p.generated - 1);
    assert.equal(p.pendingFrames, 1);
});
