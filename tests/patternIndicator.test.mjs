import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    EXTENSION_ID,
    PATTERN_CLASSES,
    SETTINGS_SCHEMA,
    I18N_MESSAGES,
    ringDist,
    ringStep,
    formatTime,
    parseDeclaredLevel,
    formatLevelLabel,
    getScoreGrade,
    computeHandAssignments,
    analyzeHandKinematics,
    analyzeChartPatterns,
    activate,
} from '../packages/pattern-indicator/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const extDir = path.join(rootDir, 'packages', 'pattern-indicator');

const ALLOWED_PERMS = new Set([
    'editor:read',
    'editor:write',
    'chart:read',
    'view:read',
    'playback:read',
    'playback:seek',
    'render:overlay',
    'commands:register',
    'events:subscribe',
    'settings:read',
    'settings:override',
    'assets:read',
    'assets:override',
    'ui:toast',
    'ui:menu',
    'ui:popover',
    'ui:overlay',
    'storage',
    'i18n:register',
]);

test('pattern-indicator manifest.json 符合 WMCX Extension API v1 規範', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8'));

    assert.equal(manifest.id, EXTENSION_ID);
    assert.match(manifest.id, /^[a-z0-9][a-z0-9_-]*(\.[a-z0-9][a-z0-9_-]*)+$/i);
    assert.ok(manifest.name && typeof manifest.name === 'string');
    assert.match(manifest.version, /^\d+\.\d+\.\d+/);
    assert.equal(manifest.apiVersion, 1);
    assert.equal(manifest.entry, 'index.js');
    assert.equal(manifest.runtime, 'trusted');
    assert.ok(manifest.homepage.startsWith('https://'));
    assert.ok(Array.isArray(manifest.permissions));
    for (const perm of manifest.permissions) {
        assert.ok(ALLOWED_PERMS.has(perm), `未授權或無效權限: ${perm}`);
    }
});

test('安全性規範檢查：不得包含 eval、new Function 或 innerHTML', () => {
    const code = fs.readFileSync(path.join(extDir, 'index.js'), 'utf8');
    assert.equal(/\beval\s*\(/.test(code), false, '禁止使用 eval()');
    assert.equal(/\bnew\s+Function\s*\(/.test(code), false, '禁止使用 new Function()');
    assert.equal(/\.innerHTML\b/.test(code), false, '禁止直接賦值 innerHTML');
});

test('幾何與等級格式化輔助函式行為正確', () => {
    assert.equal(ringDist(1, 8), 1);
    assert.equal(ringDist(1, 5), 4);
    assert.equal(ringStep(8, 1), 1);
    assert.equal(ringStep(1, 8), -1);
    assert.equal(formatTime(84), '1:24');
    assert.equal(parseDeclaredLevel('13+'), 13.7);
    assert.equal(parseDeclaredLevel('14'), 14.2);
    assert.equal(formatLevelLabel(13.8), '13+');
    assert.equal(formatLevelLabel(14.3), '14');
    assert.equal(getScoreGrade(8.2), 'S+');
    assert.equal(getScoreGrade(6.8), 'S');
    assert.equal(getScoreGrade(5.0), 'A');
    assert.equal(getScoreGrade(3.0), 'B');
    assert.equal(getScoreGrade(1.2), 'C');
    assert.equal(getScoreGrade(0.4), '-');
});

test('空譜面與僅含地雷音符時安全回傳無資料狀態', () => {
    const empty = analyzeChartPatterns([], 120, { lv_5: '13+' }, 5);
    assert.equal(empty.hasData, false);
    assert.equal(empty.levelLabel, '-');
    assert.equal(empty.categories.length, 10);
    assert.equal(empty.handSummary.flowSmoothness, 100);

    const minesOnly = analyzeChartPatterns([
        { type: 'tap', pos: 1, time: 1.0, isMine: true },
        { type: 'tap', pos: 2, time: 1.5, isMine: true },
    ], 120, null, 5);
    assert.equal(minesOnly.hasData, false);
});

test('能準確辨識各配置特徵並依配置提高難度判斷（不修改凍結快照）', () => {
    // 1. 低密度基礎譜面 (約 Lv.3~5)
    const easyNotes = [];
    for (let i = 0; i < 90; i++) {
        easyNotes.push(Object.freeze({
            type: 'tap',
            pos: (i % 8) + 1,
            time: 1 + i * 0.9,
            isBreak: false,
            isHold: false,
            isMine: false,
            isEx: false,
        }));
    }
    const frozenEasy = Object.freeze(easyNotes);
    const frozenMaidata = Object.freeze({ lv_4: '4' });
    const easyRes = analyzeChartPatterns(frozenEasy, 90, frozenMaidata, 4);

    assert.equal(easyRes.hasData, true);
    assert.ok(easyRes.constant >= 1.0 && easyRes.constant <= 6.5, `基礎譜面推估應在合理低難度區間: ${easyRes.constant}`);
    const easyByKey = Object.fromEntries(easyRes.categories.map((c) => [c.key, c]));
    assert.ok(easyByKey.burst.score <= 0.5, `低速基礎譜面不應虛高爆發分: ${easyByKey.burst.score}`);
    assert.equal(easyByKey.sweep.score, 0, `低速基礎譜面不應誤判掃鍵: ${easyByKey.sweep.score}`);
    assert.equal(easyByKey.jack.score, 0, `低速基礎譜面不應誤判縱連: ${easyByKey.jack.score}`);
    assert.ok(easyByKey.displacement.score <= 0.5, `低速基礎譜面不應虛高錯位分: ${easyByKey.displacement.score}`);
    assert.equal(easyByKey.starMatrix.score, 0, `無滑星基礎譜面星星陣應為 0: ${easyByKey.starMatrix.score}`);
    assert.equal(easyByKey.crossHand.score, 0, `低速基礎譜面反手應為 0: ${easyByKey.crossHand.score}`);
    assert.equal(easyByKey.scatter.score, 0, `低速基礎譜面散打應為 0: ${easyByKey.scatter.score}`);
    assert.ok(easyByKey.handFlow.score <= 0.5, `低速基礎譜面手順動線不應虛高: ${easyByKey.handFlow.score}`);
    assert.ok(easyRes.handSummary.flowSmoothness >= 75, `低速順手譜面流暢度應 >= 75%: ${easyRes.handSummary.flowSmoothness}`);

    // 2. 高密度 + 掃鍵 + 縱連 + 星星陣高難度譜面 (應顯著高於基礎譜面)
    const hardNotes = [];
    let t = 1.0;
    // 加入連續順時針掃鍵 1->2->3->4->5->6->7->8 (每 0.08s)
    for (let r = 0; r < 8; r++) {
        for (let p = 1; p <= 8; p++) {
            hardNotes.push(Object.freeze({
                type: 'tap',
                pos: p,
                time: t,
                isBreak: false,
                isHold: false,
                isMine: false,
                isEx: false,
            }));
            t += 0.085;
        }
    }
    // 加入同鍵縱連 (pos 3 連打)
    for (let j = 0; j < 24; j++) {
        hardNotes.push(Object.freeze({
            type: 'tap',
            pos: 3,
            time: t,
            isBreak: false,
            isHold: false,
            isMine: false,
            isEx: false,
        }));
        t += 0.11;
    }
    // 加入錯位雙押與並發星星陣
    for (let s = 0; s < 16; s++) {
        const p1 = (s % 8) + 1;
        const p2 = ((s + 2) % 8) + 1;
        hardNotes.push(Object.freeze({
            type: 'tap',
            pos: p1,
            time: t,
            isDouble: true,
        }));
        hardNotes.push(Object.freeze({
            type: 'tap',
            pos: p2,
            time: t,
            isDouble: true,
        }));
        hardNotes.push(Object.freeze({
            type: 'slide',
            pos: p1,
            slideEnd: ((p1 + 3) % 8) + 1,
            slideType: '-',
            firstSlide: true,
            lastSlide: true,
            slideDelay: 0.15,
            slideDuration: 0.5,
            time: t,
        }));
        hardNotes.push(Object.freeze({
            type: 'slide',
            pos: p2,
            slideEnd: ((p2 + 3) % 8) + 1,
            slideType: '-',
            firstSlide: true,
            lastSlide: true,
            slideDelay: 0.15,
            slideDuration: 0.5,
            time: t,
        }));
        t += 0.22;
    }
    // 加入壓鍵複合 (Hold overlap)
    hardNotes.push(Object.freeze({
        type: 'hold',
        pos: 1,
        time: t,
        holdDuration: 2.0,
    }));
    for (let k = 0; k < 10; k++) {
        hardNotes.push(Object.freeze({
            type: 'tap',
            pos: (k % 4) + 3,
            time: t + 0.1 + k * 0.16,
        }));
    }

    const hardRes = analyzeChartPatterns(Object.freeze(hardNotes), t + 5, { lv_5: '13+' }, 5);
    assert.equal(hardRes.hasData, true);
    assert.ok(hardRes.constant > easyRes.constant + 5.0, `高配置譜面應遠高於基礎譜面 (${hardRes.constant} vs ${easyRes.constant})`);

    const byKey = Object.fromEntries(hardRes.categories.map((c) => [c.key, c]));
    assert.ok(byKey.sweep.score >= 2.5, `應偵測到顯著掃鍵配置: ${byKey.sweep.score}`);
    assert.ok(byKey.sweep.details.run >= 8, `掃鍵最長連掃應 >= 8: ${byKey.sweep.details.run}`);
    assert.ok(byKey.jack.score >= 2.5, `應偵測到顯著縱連配置: ${byKey.jack.score}`);
    assert.ok(byKey.displacement.score >= 1.5, `應偵測到顯著錯位配置: ${byKey.displacement.score}`);
    assert.ok(byKey.starMatrix.score >= 2.5, `應偵測到顯著星星陣配置: ${byKey.starMatrix.score}`);
    assert.ok(byKey.tech.details.holdOv >= 8, `應偵測到壓鍵複合: ${byKey.tech.details.holdOv}`);
    assert.equal(hardRes.timelineBins.length, 48);

    const pctSum = hardRes.categories.reduce((s, c) => s + c.sharePct, 0);
    assert.ok(pctSum >= 95 && pctSum <= 105, `難度構成佔比總和應接近 100%: ${pctSum}`);
});

test('擴充生命週期與 Shadow DOM 浮動面板整合測試', () => {
    const prevDocument = globalThis.document;
    const prevWindow = globalThis.window;

    function createMockEl(tag) {
        const el = {
            tagName: tag.toUpperCase(),
            className: '',
            classList: {
                _set: new Set(),
                toggle(cls, force) {
                    if (force === undefined) {
                        if (this._set.has(cls)) this._set.delete(cls);
                        else this._set.add(cls);
                    } else if (force) {
                        this._set.add(cls);
                    } else {
                        this._set.delete(cls);
                    }
                },
                contains(cls) {
                    return this._set.has(cls);
                },
            },
            textContent: '',
            title: '',
            type: '',
            style: {},
            children: [],
            listeners: {},
            shadowRoot: null,
            append(...nodes) {
                for (const n of nodes) el.children.push(n);
            },
            appendChild(n) {
                el.children.push(n);
                return n;
            },
            addEventListener(ev, fn) {
                if (!el.listeners[ev]) el.listeners[ev] = [];
                el.listeners[ev].push(fn);
            },
            click() {
                for (const fn of el.listeners.click || []) fn({ target: el });
            },
            attachShadow() {
                el.shadowRoot = createMockEl('shadow-root');
                return el.shadowRoot;
            },
            getBoundingClientRect() {
                return { left: 100, top: 60, width: 360, height: 400 };
            },
            closest() {
                return null;
            },
        };
        return el;
    }

    globalThis.document = {
        createElement: (tag) => createMockEl(tag),
        createTextNode: (txt) => ({ nodeType: 3, textContent: txt }),
    };
    globalThis.window = {
        innerWidth: 1280,
        innerHeight: 800,
        addEventListener() {},
        removeEventListener() {},
    };

    try {
        const widgetHost = createMockEl('div');
        const registeredMenu = [];
        const registeredCommands = {};
        const events = {};
        const storageMap = new Map();
        const toasts = [];
        const seeks = [];

        const sampleNotes = Array.from({ length: 64 }, (_, i) => Object.freeze({
            type: 'tap',
            pos: (i % 8) + 1,
            time: 1 + i * 0.1,
        }));

        const mockCtx = {
            apiVersion: 1,
            extensionId: EXTENSION_ID,
            chart: {
                getSnapshot: () => Object.freeze({
                    difficulty: 5,
                    maidata: Object.freeze({ lv_5: '11' }),
                    duration: 30,
                    notes: Object.freeze(sampleNotes),
                    tags: Object.freeze([]),
                }),
            },
            playback: {
                getState: () => ({ isPlaying: false, realTime: 5, globalTime: 5 }),
                getDuration: () => 30,
                seek: (t) => {
                    seeks.push(t);
                    return true;
                },
            },
            commands: {
                register: (id, handler) => {
                    registeredCommands[id] = handler;
                    return () => delete registeredCommands[id];
                },
            },
            events: {
                on: (ev, cb) => {
                    events[ev] = cb;
                    return () => delete events[ev];
                },
            },
            ui: {
                createFloatingWidget: () => ({ element: widgetHost, dispose: () => {} }),
                registerMenuItem: (item) => {
                    registeredMenu.push(item);
                    return () => {};
                },
                getSettings: (schema) => Object.fromEntries(schema.map((s) => [s.key, s.default])),
                openPopover: () => ({ close: () => {}, getValues: () => ({}) }),
                toast: (opts) => {
                    toasts.push(opts);
                    return null;
                },
            },
            storage: {
                get: (k, d) => (storageMap.has(k) ? storageMap.get(k) : d),
                set: (k, v) => {
                    storageMap.set(k, v);
                    return true;
                },
            },
            i18n: {
                registerTranslations: () => () => {},
                t: (k) => I18N_MESSAGES['zh-TW'][k] || k,
            },
        };

        const cleanup = activate(mockCtx);
        assert.equal(typeof cleanup, 'function');
        assert.ok(widgetHost.shadowRoot, '應透過 Shadow DOM 隔離掛載 UI');
        assert.equal(registeredMenu.length, 4);
        assert.ok(registeredCommands.togglePanel);
        assert.ok(registeredCommands.toggleCollapse);
        assert.ok(registeredCommands.showSummary);

        const findByClass = (node, cls) => {
            const out = [];
            if (node.className && String(node.className).split(/\s+/).includes(cls)) out.push(node);
            for (const c of node.children || []) {
                if (c && typeof c === 'object') out.push(...findByClass(c, cls));
            }
            return out;
        };

        const flowRows = findByClass(widgetHost.shadowRoot, 'pi-flow-row');
        assert.equal(flowRows.length, 1, '應渲染手順流暢度列');

        const classCards = findByClass(widgetHost.shadowRoot, 'pi-class-card');
        assert.equal(classCards.length, 10, '應渲染十大配置類圖卡片');

        const peakBtns = findByClass(widgetHost.shadowRoot, 'pi-peak-btn');
        assert.ok(peakBtns.length >= 1, '應渲染配置峰值跳轉按鈕');
        peakBtns[0].click();
        assert.equal(seeks.length, 1);

        const tlBars = findByClass(widgetHost.shadowRoot, 'pi-tl-bar');
        assert.equal(tlBars.length, 48, '應渲染 48 段全曲配置強度時間軸');
        tlBars[24].click();
        assert.equal(seeks.length, 2);

        registeredCommands.showSummary();
        assert.equal(toasts.length, 1);
        assert.ok(toasts[0].content.includes('Lv.'));

        // 切換顯示與收合不應拋錯
        registeredCommands.toggleCollapse();
        registeredCommands.togglePanel();
        registeredCommands.togglePanel();

        cleanup();
    } finally {
        globalThis.document = prevDocument;
        globalThis.window = prevWindow;
    }
});

test('散打偵測：能區分多點不規則散打與二鍵交互／圓周掃鍵', () => {
    const seqScatter = [1, 5, 2, 7, 3, 8, 4, 6];
    const scatterNotes = [];
    for (let i = 0; i < 64; i++) {
        scatterNotes.push(Object.freeze({
            type: 'tap',
            pos: seqScatter[i % seqScatter.length],
            time: 1 + i * 0.1,
        }));
    }
    const scatterRes = analyzeChartPatterns(Object.freeze(scatterNotes), 12, null, 5);
    const scatterCat = scatterRes.categories.find((c) => c.key === 'scatter');
    assert.ok(scatterCat.score >= 2.0, `不規則高速多點跳躍應判定為散打: ${scatterCat.score}`);

    const trillNotes = [];
    for (let i = 0; i < 64; i++) {
        trillNotes.push(Object.freeze({
            type: 'tap',
            pos: i % 2 === 0 ? 1 : 2,
            time: 1 + i * 0.1,
        }));
    }
    const trillRes = analyzeChartPatterns(Object.freeze(trillNotes), 12, null, 5);
    const trillScatter = trillRes.categories.find((c) => c.key === 'scatter');
    assert.equal(trillScatter.score, 0, `單純二鍵交互不應誤判為散打: ${trillScatter.score}`);

    const sweepNotes = [];
    for (let i = 0; i < 64; i++) {
        sweepNotes.push(Object.freeze({
            type: 'tap',
            pos: (i % 8) + 1,
            time: 1 + i * 0.1,
        }));
    }
    const sweepRes = analyzeChartPatterns(Object.freeze(sweepNotes), 12, null, 5);
    const sweepScatter = sweepRes.categories.find((c) => c.key === 'scatter');
    assert.equal(sweepScatter.score, 0, `圓周掃鍵不應誤判為散打: ${sweepScatter.score}`);
});

test('強制反手偵測與手順流暢度對推估難度之調節效果', () => {
    // 1. 強制反手：同時起手 7 (L) + 1h (R, x=+0.38r)，在右手鎖定於 1 期間，左手被迫跨越右手去打最右側 2 / 3 (x=+0.92r)
    const crossNotes = [];
    let t = 1.0;
    for (let k = 0; k < 6; k++) {
        crossNotes.push(Object.freeze({ type: 'tap', pos: 7, time: t }));
        crossNotes.push(Object.freeze({ type: 'hold', pos: 1, time: t, holdDuration: 1.5 }));
        for (let m = 0; m < 6; m++) {
            crossNotes.push(Object.freeze({
                type: 'tap',
                pos: m % 2 === 0 ? 2 : 3,
                time: t + 0.18 + m * 0.18,
            }));
        }
        t += 1.65;
    }
    const hkCross = analyzeHandKinematics(Object.freeze(crossNotes));
    const crossRes = analyzeChartPatterns(Object.freeze(crossNotes), t + 1, null, 5);
    const crossCat = crossRes.categories.find((c) => c.key === 'crossHand');
    assert.ok(hkCross.hardCross >= 1, `鎖手跨區應偵測到強制反手: hardCross=${hkCross.hardCross}`);
    assert.ok(crossCat.score > 0, `反手配置分數應 > 0: ${crossCat.score}`);

    // 2. 同速同物量：左右半場自然交替順手譜面 vs 反手跨區高跳動譜面
    const smoothNotes = [];
    const awkwardNotes = [];
    const smoothPos = [7, 2, 6, 3, 8, 1, 5, 4];
    for (let i = 0; i < 120; i++) {
        const ts = 1 + i * 0.14;
        smoothNotes.push(Object.freeze({ type: 'tap', pos: smoothPos[i % smoothPos.length], time: ts }));
    }
    let ta = 1.0;
    for (let b = 0; b < 15; b++) {
        awkwardNotes.push(Object.freeze({ type: 'tap', pos: 7, time: ta }));
        awkwardNotes.push(Object.freeze({ type: 'hold', pos: 1, time: ta, holdDuration: 1.05 }));
        const awkSeq = [2, 6, 3, 7, 2, 5];
        for (let k = 0; k < 6; k++) {
            awkwardNotes.push(Object.freeze({ type: 'tap', pos: awkSeq[k], time: ta + 0.14 + k * 0.14 }));
        }
        ta += 1.12;
    }

    const smoothRes = analyzeChartPatterns(Object.freeze(smoothNotes), 20, null, 5);
    const awkwardRes = analyzeChartPatterns(Object.freeze(awkwardNotes), 20, null, 5);
    assert.ok(
        smoothRes.handSummary.flowSmoothness > awkwardRes.handSummary.flowSmoothness + 10,
        `順手譜面流暢度應明顯高於鎖手反手跨區譜面 (${smoothRes.handSummary.flowSmoothness}% vs ${awkwardRes.handSummary.flowSmoothness}%)`
    );
    assert.ok(
        awkwardRes.constant > smoothRes.constant,
        `反手卡手譜面推估定數應高於同速順手譜面 (${awkwardRes.constant} vs ${smoothRes.constant})`
    );

    const dpCheck = computeHandAssignments(smoothNotes);
    assert.equal(dpCheck.stats.total, 120);
});
