/**
 * index.js
 * Web mai Chart X 譜面配置指示器擴充程式 (Chart Pattern Indicator Extension)
 *
 * 依官方 Extension API v1 開發：
 * - 非侵入式讀取 `ctx.chart.getSnapshot()` 唯讀快照（零就地修改）。
 * - 結合 Beam Search DP 手順解析引擎，偵測十大譜面配置類型：
 *   物量體力、爆發交互、散打亂點、掃鍵輪轉、縱連連打、錯位雙押、反手交錯、手順動線、星星陣型、複合技術。
 * - 依據經 6,843 份配對 `data.json` 官方定數之實戰 `maidata` 譜面校準的模型，
 *   結合反手、散打與人體工學手順流暢度推估整體定數與等級（1 ~ 15）。
 * - 使用 Shadow DOM 呈現分類類圖（Pattern Class Diagram）、手順流暢度條、難度構成條與全曲配置強度時間軸，
 *   不採用雷達圖，並支援拖曳定位、精簡膠囊收合、點擊峰值時間跳轉與多語系切換。
 */

export const EXTENSION_ID = 'com.susuy0725.pattern-indicator';

const EXT_SETTINGS_STORAGE_KEY = 'pattern_indicator_settings_v1';
const EXT_WIDGET_STATE_KEY = 'pattern_indicator_widget_state_v1';

// ============================================================================
// 1. 經 maidata + data.json + 手順解析引擎校準之難度模型參數
// ============================================================================

const MODEL_BIAS = 2.3771;

const MODEL_WEIGHTS = Object.freeze({
    density: 0.55189,
    burst: 0.025,
    sweep: 0.025,
    jack: 0.025,
    displacement: 0.025,
    starMatrix: 0.025,
    tech: 0.03352,
    crossHand: 0.025,
    scatter: 0.025,
    handFlow: 0.025,
    top1: 0.02,
    top2: 0.02,
    awkwardness: 0.15119,
    sqrtAvgNps: 0.69326,
    sqrtNps5P95: 0.05413,
    logSlideRate: 0.78528,
    sqrtP90Vel: 0.67126,
});

const CALIBRATION_KNOTS = Object.freeze([
    [3.9146, 2.4608],
    [4.5791, 2.9167],
    [5.0511, 3.5497],
    [5.4335, 4.2771],
    [5.9393, 5.2691],
    [6.6546, 6.6334],
    [7.3149, 7.6038],
    [7.9948, 8.3582],
    [9.0689, 9.5775],
    [10.0832, 10.5181],
    [10.9424, 11.3938],
    [12.0029, 12.4232],
    [12.895, 12.8742],
    [13.6135, 13.2804],
    [14.2902, 13.6006],
    [14.9986, 14.0029],
    [15.6648, 14.3436],
    [16.4987, 14.6018],
]);

export const PATTERN_CLASSES = Object.freeze([
    { key: 'density', color: '#38bdf8', shortTag: '物量' },
    { key: 'burst', color: '#fb7185', shortTag: '爆發' },
    { key: 'scatter', color: '#ef4444', shortTag: '散打' },
    { key: 'sweep', color: '#34d399', shortTag: '掃鍵' },
    { key: 'jack', color: '#fbbf24', shortTag: '縱連' },
    { key: 'displacement', color: '#a78bfa', shortTag: '錯位' },
    { key: 'crossHand', color: '#fb923c', shortTag: '反手' },
    { key: 'handFlow', color: '#2dd4bf', shortTag: '手順' },
    { key: 'starMatrix', color: '#f59e0b', shortTag: '星星陣' },
    { key: 'tech', color: '#f472b6', shortTag: '技術' },
]);

const DIFFICULTY_SLOT_NAMES = Object.freeze({
    1: 'EASY',
    2: 'BASIC',
    3: 'ADV',
    4: 'EXP',
    5: 'MAS',
    6: 'Re:MAS',
});

// ============================================================================
// 2. 多語系字典與宣告式設定結構
// ============================================================================

export const I18N_MESSAGES = Object.freeze({
    'zh-TW': {
        panelTitle: '譜面配置指示器',
        popoverTitle: '譜面配置指示器設定',
        menuTogglePanel: '顯示 / 隱藏配置指示器',
        menuToggleCollapse: '切換精簡 / 展開檢視',
        menuShowSummary: '顯示當前譜面難度摘要',
        menuSettings: '配置指示器設定',
        optVisible: '顯示浮動指示器面板',
        optCollapsed: '以精簡膠囊模式顯示',
        optShowTimeline: '顯示全曲配置強度時間軸',
        optShowClassDetails: '顯示各配置分類屬性細項',
        optOpacity: '面板不透明度',
        optPanelWidth: '面板寬度版型',
        widthCompact: '精巧 (316px)',
        widthNormal: '標準 (360px)',
        widthWide: '寬版 (412px)',
        noChartTitle: '尚未載入有效譜面',
        noChartHint: '於編輯器輸入或開啟譜面後，將自動解析配置與推估難度。',
        estLabel: '配置推估定數',
        declaredLabel: '標記難度',
        diffDeltaLabel: '偏差',
        contributionTitle: '難度構成佔比',
        taxonomyTitle: '十大配置類圖',
        timelineTitle: '全曲配置強度時間軸 (點擊跳轉)',
        peakJump: '峰值 {time}',
        statObjects: '物件 {count}',
        statAvgNps: '均速 {nps}/s',
        statPeakNps: '峰值 {nps}/s',
        statDuration: '時長 {dur}',
        flowLabel: '手順流暢度',
        flowSmooth: '順手',
        flowModerate: '適中',
        flowAwkward: '複雜／卡手',
        flowAdjust: '流暢度修正 {delta}',
        handBalance: 'L{left}% / R{right}%',
        class_density: '物量體力',
        class_burst: '爆發交互',
        class_scatter: '散打亂點',
        class_sweep: '掃鍵輪轉',
        class_jack: '縱連連打',
        class_displacement: '錯位雙押',
        class_crossHand: '反手交錯',
        class_handFlow: '手順動線',
        class_starMatrix: '星星陣型',
        class_tech: '複合技術',
        archBalanced: '均衡綜合',
        archShortDraft: '片段草稿',
        toastNoChart: '目前譜面尚無足夠音符可供配置分析',
        toastShown: '已顯示譜面配置指示器',
        toastHidden: '已隱藏譜面配置指示器',
        toastSummary: '推估 Lv.{level}（定數 {constant}）｜主配置：{archetypes}｜流暢度 {smooth}%｜均速 {nps}/s',
        btnCollapse: '收合為膠囊',
        btnExpand: '展開詳細類圖',
        btnSettings: '設定',
        btnHide: '隱藏',
        attrDensity: '12s持續 {p85}/s · T{tap}/H{hold}/S{slide}/To{touch}',
        attrBurst: '2s峰 {peak2}/s · 高速交互 {burst} · 極速連段 {trill}',
        attrScatter: '多點散打 {hits} · 大跨距散打 {wide}',
        attrSweep: '掃鍵音符 {hits} · 最長連掃 {run} 鍵 (順{cw}/逆{ccw})',
        attrJack: '縱連次數 {hits} · 高速縱連 {fast} · 最長 {run} 連',
        attrDisplacement: '異位雙押切分 {disp} · 大跨度快跳 {jump} · 非對稱雙押 {asym}',
        attrCrossHand: '強制反手 {hard} · 動態交錯 {soft} · 深跨半場 {deep}',
        attrHandFlow: '卡手跳鍵 {awk} · 極速移位 {fast} · P90手速 {p90vel}',
        attrStarMatrix: '滑星 {slides} · 並發重疊 {overlap} · 同時多星 {multi} · 星中擊打 {tapSlide}',
        attrTech: '壓鍵複合 {holdOv} · Touch {touch} · 同時押 {sim} · 絕讚 {brk}',
    },
    'zh-CN': {
        panelTitle: '谱面配置指示器',
        popoverTitle: '谱面配置指示器设置',
        menuTogglePanel: '显示 / 隐藏配置指示器',
        menuToggleCollapse: '切换精简 / 展开视图',
        menuShowSummary: '显示当前谱面难度摘要',
        menuSettings: '配置指示器设置',
        optVisible: '显示浮动指示器面板',
        optCollapsed: '以精简胶囊模式显示',
        optShowTimeline: '显示全曲配置强度时间轴',
        optShowClassDetails: '显示各配置分类属性细项',
        optOpacity: '面板不透明度',
        optPanelWidth: '面板宽度版型',
        widthCompact: '精巧 (316px)',
        widthNormal: '标准 (360px)',
        widthWide: '宽版 (412px)',
        noChartTitle: '尚未加载有效谱面',
        noChartHint: '在编辑器输入或打开谱面后，将自动解析配置与推估难度。',
        estLabel: '配置推估定数',
        declaredLabel: '标记难度',
        diffDeltaLabel: '偏差',
        contributionTitle: '难度构成占比',
        taxonomyTitle: '十大配置类图',
        timelineTitle: '全曲配置强度时间轴 (点击跳转)',
        peakJump: '峰值 {time}',
        statObjects: '物件 {count}',
        statAvgNps: '均速 {nps}/s',
        statPeakNps: '峰值 {nps}/s',
        statDuration: '时长 {dur}',
        flowLabel: '手顺流畅度',
        flowSmooth: '顺手',
        flowModerate: '适中',
        flowAwkward: '复杂／卡手',
        flowAdjust: '流畅度修正 {delta}',
        handBalance: 'L{left}% / R{right}%',
        class_density: '物量体力',
        class_burst: '爆发交互',
        class_scatter: '散打乱点',
        class_sweep: '扫键轮转',
        class_jack: '纵连连打',
        class_displacement: '错位双押',
        class_crossHand: '反手交错',
        class_handFlow: '手顺动线',
        class_starMatrix: '星星阵型',
        class_tech: '复合技术',
        archBalanced: '均衡综合',
        archShortDraft: '片段草稿',
        toastNoChart: '当前谱面尚无足够音符可供配置分析',
        toastShown: '已显示谱面配置指示器',
        toastHidden: '已隐藏谱面配置指示器',
        toastSummary: '推估 Lv.{level}（定数 {constant}）｜主配置：{archetypes}｜流畅度 {smooth}%｜均速 {nps}/s',
        btnCollapse: '收合为胶囊',
        btnExpand: '展开详细类图',
        btnSettings: '设置',
        btnHide: '隐藏',
        attrDensity: '12s持续 {p85}/s · T{tap}/H{hold}/S{slide}/To{touch}',
        attrBurst: '2s峰 {peak2}/s · 高速交互 {burst} · 极速连段 {trill}',
        attrScatter: '多点散打 {hits} · 大跨距散打 {wide}',
        attrSweep: '扫键音符 {hits} · 最长连扫 {run} 键 (顺{cw}/逆{ccw})',
        attrJack: '纵连次数 {hits} · 高速纵连 {fast} · 最长 {run} 连',
        attrDisplacement: '异位双押切分 {disp} · 大跨度快跳 {jump} · 非对称双押 {asym}',
        attrCrossHand: '强制反手 {hard} · 动态交错 {soft} · 深跨半场 {deep}',
        attrHandFlow: '卡手跳键 {awk} · 极速移位 {fast} · P90手速 {p90vel}',
        attrStarMatrix: '滑星 {slides} · 并发重叠 {overlap} · 同时多星 {multi} · 星中击打 {tapSlide}',
        attrTech: '压键复合 {holdOv} · Touch {touch} · 同时押 {sim} · 绝赞 {brk}',
    },
    'en': {
        panelTitle: 'Pattern Indicator',
        popoverTitle: 'Pattern Indicator Settings',
        menuTogglePanel: 'Show / Hide Pattern Indicator',
        menuToggleCollapse: 'Toggle Compact / Expanded View',
        menuShowSummary: 'Show Chart Difficulty Summary',
        menuSettings: 'Pattern Indicator Settings',
        optVisible: 'Show floating indicator panel',
        optCollapsed: 'Use compact pill mode',
        optShowTimeline: 'Show full-chart pattern intensity strip',
        optShowClassDetails: 'Show pattern class attribute details',
        optOpacity: 'Panel opacity',
        optPanelWidth: 'Panel width preset',
        widthCompact: 'Compact (316px)',
        widthNormal: 'Standard (360px)',
        widthWide: 'Wide (412px)',
        noChartTitle: 'No Active Chart',
        noChartHint: 'Load or type notes in the editor to analyze patterns and estimate difficulty.',
        estLabel: 'Est. Constant',
        declaredLabel: 'Chart Lv.',
        diffDeltaLabel: 'Delta',
        contributionTitle: 'Difficulty Contribution Breakdown',
        taxonomyTitle: 'Pattern Class Matrix',
        timelineTitle: 'Chart Pattern Intensity Timeline (Click to Seek)',
        peakJump: 'Peak {time}',
        statObjects: 'Obj {count}',
        statAvgNps: 'Avg {nps}/s',
        statPeakNps: 'Peak {nps}/s',
        statDuration: 'Len {dur}',
        flowLabel: 'Hand Flow',
        flowSmooth: 'Smooth',
        flowModerate: 'Moderate',
        flowAwkward: 'Complex',
        flowAdjust: 'Flow Adj {delta}',
        handBalance: 'L{left}% / R{right}%',
        class_density: 'Density & Stamina',
        class_burst: 'Burst & Trill',
        class_scatter: 'Scatter Streams',
        class_sweep: 'Sweep & Spin',
        class_jack: 'Jacks & Repeats',
        class_displacement: 'Displacement',
        class_crossHand: 'Cross-Hand',
        class_handFlow: 'Hand Movement',
        class_starMatrix: 'Star Matrix',
        class_tech: 'Hold & Touch Tech',
        archBalanced: 'Balanced',
        archShortDraft: 'Short Draft',
        toastNoChart: 'Not enough notes to analyze chart patterns',
        toastShown: 'Pattern Indicator shown',
        toastHidden: 'Pattern Indicator hidden',
        toastSummary: 'Est. Lv.{level} ({constant}) | Focus: {archetypes} | Flow {smooth}% | Avg {nps}/s',
        btnCollapse: 'Collapse',
        btnExpand: 'Expand',
        btnSettings: 'Settings',
        btnHide: 'Hide',
        attrDensity: '12s P85 {p85}/s · T{tap}/H{hold}/S{slide}/To{touch}',
        attrBurst: '2s Peak {peak2}/s · Fast Alt {burst} · 16th+ {trill}',
        attrScatter: 'Scatter hits {hits} · Wide scatter {wide}',
        attrSweep: 'Sweep hits {hits} · Max run {run} (CW {cw}/CCW {ccw})',
        attrJack: 'Jack hits {hits} · Fast jacks {fast} · Max {run}x',
        attrDisplacement: 'Chord shifts {disp} · Wide jumps {jump} · Asym {asym}',
        attrCrossHand: 'Hard cross {hard} · Dynamic {soft} · Deep reach {deep}',
        attrHandFlow: 'Awkward leaps {awk} · Fast moves {fast} · P90 vel {p90vel}',
        attrStarMatrix: 'Slides {slides} · Overlaps {overlap} · Multi {multi} · Tap+Slide {tapSlide}',
        attrTech: 'Hold-tap {holdOv} · Touch {touch} · Chords {sim} · Break {brk}',
    },
    'ja': {
        panelTitle: '譜面配置インジケーター',
        popoverTitle: '譜面配置インジケーター設定',
        menuTogglePanel: 'インジケーター表示 / 非表示',
        menuToggleCollapse: 'コンパクト / 詳細表示切替',
        menuShowSummary: '現在の譜面難易度サマリーを表示',
        menuSettings: 'インジケーター設定',
        optVisible: 'フローティングパネルを表示',
        optCollapsed: 'コンパクトピル表示を使用',
        optShowTimeline: '全体配置強度タイムラインを表示',
        optShowClassDetails: '配置クラス詳細属性を表示',
        optOpacity: 'パネル不透明度',
        optPanelWidth: 'パネル幅',
        widthCompact: 'コンパクト (316px)',
        widthNormal: '標準 (360px)',
        widthWide: 'ワイド (412px)',
        noChartTitle: '有効な譜面がありません',
        noChartHint: 'エディタに譜面を読み込むと、配置解析と難易度推定を自動実行します。',
        estLabel: '推定定数',
        declaredLabel: '表記Lv',
        diffDeltaLabel: '差分',
        contributionTitle: '難易度構成比率',
        taxonomyTitle: '10大配置クラス図',
        timelineTitle: '全体配置強度タイムライン (クリックで移動)',
        peakJump: 'ピーク {time}',
        statObjects: '総数 {count}',
        statAvgNps: '平均 {nps}/s',
        statPeakNps: '最大 {nps}/s',
        statDuration: '長さ {dur}',
        flowLabel: '運指スムーズ度',
        flowSmooth: '自然',
        flowModerate: '標準',
        flowAwkward: '複雑・難運指',
        flowAdjust: '運指補正 {delta}',
        handBalance: 'L{left}% / R{right}%',
        class_density: '物量・体力',
        class_burst: '乱打・発狂',
        class_scatter: '散打・乱れ',
        class_sweep: '回転・流し',
        class_jack: '縦連打',
        class_displacement: 'ズレ・乱打押し',
        class_crossHand: '交差・出張',
        class_handFlow: '運指動線',
        class_starMatrix: 'スライド複合',
        class_tech: 'ホールド・タッチ技術',
        archBalanced: '総合バランス',
        archShortDraft: 'ショートドラフト',
        toastNoChart: '配置解析に十分なノーツがありません',
        toastShown: '譜面配置インジケーターを表示しました',
        toastHidden: '譜面配置インジケーターを非表示にしました',
        toastSummary: '推定 Lv.{level}（定数 {constant}）｜傾向：{archetypes}｜運指 {smooth}%｜平均 {nps}/s',
        btnCollapse: '折りたたむ',
        btnExpand: '展開',
        btnSettings: '設定',
        btnHide: '非表示',
        attrDensity: '12s持続 {p85}/s · T{tap}/H{hold}/S{slide}/To{touch}',
        attrBurst: '2s最大 {peak2}/s · 高速交互 {burst} · 16分超 {trill}',
        attrScatter: '散打数 {hits} · 大移動散打 {wide}',
        attrSweep: '回転打数 {hits} · 最大連続 {run} (時計{cw}/反時計{ccw})',
        attrJack: '縦連数 {hits} · 高速縦連 {fast} · 最大 {run} 連',
        attrDisplacement: '同時押し移動 {disp} · 大移動 {jump} · 非対称 {asym}',
        attrCrossHand: '強制交差 {hard} · 動的交差 {soft} · 深出張 {deep}',
        attrHandFlow: '無理移動 {awk} · 超高速移動 {fast} · P90速度 {p90vel}',
        attrStarMatrix: 'Slide {slides} · 重複 {overlap} · 同時複数 {multi} · 混フレ {tapSlide}',
        attrTech: '拘束 {holdOv} · Touch {touch} · 同時 {sim} · Break {brk}',
    },
});

const DEFAULT_SETTINGS = Object.freeze({
    visible: true,
    collapsed: false,
    showTimeline: true,
    showClassDetails: true,
    opacity: 0.94,
    panelWidth: 'normal',
});

export const SETTINGS_SCHEMA = Object.freeze([
    {
        key: 'visible',
        type: 'boolean',
        default: DEFAULT_SETTINGS.visible,
        label: '顯示浮動指示器面板',
        labelKey: `ext.${EXTENSION_ID}.optVisible`,
    },
    {
        key: 'collapsed',
        type: 'boolean',
        default: DEFAULT_SETTINGS.collapsed,
        label: '以精簡膠囊模式顯示',
        labelKey: `ext.${EXTENSION_ID}.optCollapsed`,
    },
    {
        key: 'showTimeline',
        type: 'boolean',
        default: DEFAULT_SETTINGS.showTimeline,
        label: '顯示全曲配置強度時間軸',
        labelKey: `ext.${EXTENSION_ID}.optShowTimeline`,
    },
    {
        key: 'showClassDetails',
        type: 'boolean',
        default: DEFAULT_SETTINGS.showClassDetails,
        label: '顯示各配置分類屬性細項',
        labelKey: `ext.${EXTENSION_ID}.optShowClassDetails`,
    },
    {
        key: 'opacity',
        type: 'number',
        default: DEFAULT_SETTINGS.opacity,
        min: 0.4,
        max: 1.0,
        step: 0.02,
        label: '面板不透明度',
        labelKey: `ext.${EXTENSION_ID}.optOpacity`,
    },
    {
        key: 'panelWidth',
        type: 'select',
        default: DEFAULT_SETTINGS.panelWidth,
        label: '面板寬度版型',
        labelKey: `ext.${EXTENSION_ID}.optPanelWidth`,
        options: [
            { value: 'compact', label: '精巧 (316px)', labelKey: `ext.${EXTENSION_ID}.widthCompact` },
            { value: 'normal', label: '標準 (360px)', labelKey: `ext.${EXTENSION_ID}.widthNormal` },
            { value: 'wide', label: '寬版 (412px)', labelKey: `ext.${EXTENSION_ID}.widthWide` },
        ],
    },
]);

// ============================================================================
// 3. 幾何與數學輔助工具
// ============================================================================

const clamp = (val, min, max) => (val < min ? min : val > max ? max : val);

export function ringDist(p1, p2) {
    const d = Math.abs(p1 - p2);
    return Math.min(d, 8 - d);
}

export function ringStep(p1, p2) {
    let d = ((p2 - p1) % 8 + 8) % 8;
    if (d > 4) d -= 8;
    return d;
}

export function formatTime(sec) {
    const s = Math.max(0, Number(sec) || 0);
    const mins = Math.floor(s / 60);
    const rem = Math.floor(s % 60);
    return `${mins}:${String(rem).padStart(2, '0')}`;
}

export function parseDeclaredLevel(lvStr) {
    if (!lvStr || typeof lvStr !== 'string') return null;
    const trimmed = lvStr.trim();
    if (!trimmed) return null;
    const match = trimmed.match(/^(\d+)(\+)?$/);
    if (!match) {
        const f = Number.parseFloat(trimmed);
        return Number.isFinite(f) ? f : null;
    }
    const base = Number.parseInt(match[1], 10);
    return match[2] ? base + 0.7 : base + 0.2;
}

export function formatLevelLabel(constant) {
    const c = clamp(Number(constant) || 1, 1, 15.5);
    const rounded = Math.round(c * 10) / 10;
    const base = Math.floor(rounded);
    const frac = rounded - base;
    if (base >= 15) return '15';
    if (base >= 7 && frac >= 0.6) return `${base}+`;
    return `${base}`;
}

export function getScoreGrade(score) {
    if (score >= 8.0) return 'S+';
    if (score >= 6.5) return 'S';
    if (score >= 4.5) return 'A';
    if (score >= 2.5) return 'B';
    if (score >= 1.0) return 'C';
    return '-';
}

export function getLevelTierColor(constant) {
    if (constant >= 14.6) return '#f43f5e';
    if (constant >= 13.6) return '#c084fc';
    if (constant >= 12.0) return '#a855f7';
    if (constant >= 9.5) return '#ef4444';
    if (constant >= 7.0) return '#f59e0b';
    return '#22c55e';
}

function satScore(val, halfVal, power = 1.2) {
    if (val <= 0) return 0;
    const xp = Math.pow(val, power);
    const kp = Math.pow(halfVal, power);
    return (10 * xp) / (xp + kp);
}

function interpolateCalibratedLevel(rawScore) {
    const first = CALIBRATION_KNOTS[0];
    const second = CALIBRATION_KNOTS[1];
    if (rawScore <= first[0]) {
        const slope = (second[1] - first[1]) / Math.max(0.01, second[0] - first[0]);
        return clamp(first[1] + (rawScore - first[0]) * slope, 1.0, 15.2);
    }
    const lastIdx = CALIBRATION_KNOTS.length - 1;
    const last = CALIBRATION_KNOTS[lastIdx];
    const prev = CALIBRATION_KNOTS[lastIdx - 1];
    if (rawScore >= last[0]) {
        const slope = (last[1] - prev[1]) / Math.max(0.01, last[0] - prev[0]);
        return clamp(last[1] + (rawScore - last[0]) * slope, 1.0, 15.2);
    }
    for (let i = 1; i < CALIBRATION_KNOTS.length; i++) {
        const k1 = CALIBRATION_KNOTS[i];
        if (rawScore <= k1[0]) {
            const k0 = CALIBRATION_KNOTS[i - 1];
            const t = (rawScore - k0[0]) / Math.max(0.0001, k1[0] - k0[0]);
            return clamp(k0[1] + t * (k1[1] - k0[1]), 1.0, 15.2);
        }
    }
    return 15.0;
}

// ============================================================================
// 3.5 內嵌手順解析引擎核心 (Beam Search DP, B = 8) 與手順運動學分析
// ============================================================================

const scaleBase = 100;
const innerCirleBase = (scaleBase * 0.889) / 2;

const noteRefPos = Array.from({ length: 8 }, (_, i) => {
    const a = ((i - 1.5) * Math.PI) / 4;
    const rot = a + Math.PI / 2;
    return {
        x: Math.cos(a) * innerCirleBase,
        y: Math.sin(a) * innerCirleBase,
        rot,
        cosRot: Math.cos(rot),
        sinRot: Math.sin(rot),
    };
});

const touchRefPos = {
    A: Array.from({ length: 8 }, (_, i) => {
        const a = ((i - 1.5) * Math.PI) / 4;
        return { x: Math.cos(a) * innerCirleBase * 0.833, y: Math.sin(a) * innerCirleBase * 0.833, rot: a + Math.PI / 2 };
    }),
    B: Array.from({ length: 8 }, (_, i) => {
        const a = ((i - 1.5) * Math.PI) / 4;
        return { x: Math.cos(a) * innerCirleBase * 0.458, y: Math.sin(a) * innerCirleBase * 0.458, rot: a + Math.PI / 2 };
    }),
    C: [{ x: 0, y: 0 }],
    D: Array.from({ length: 8 }, (_, i) => {
        const a = ((i - 2) * Math.PI) / 4;
        return { x: Math.cos(a) * innerCirleBase * 0.854, y: Math.sin(a) * innerCirleBase * 0.854, rot: a + Math.PI / 2 };
    }),
    E: Array.from({ length: 8 }, (_, i) => {
        const a = ((i - 2) * Math.PI) / 4;
        return { x: Math.cos(a) * innerCirleBase * 0.645, y: Math.sin(a) * innerCirleBase * 0.645, rot: a + Math.PI / 2 };
    }),
};

const REST_POS = {
    L: { x: -0.28 * scaleBase, y: 0.22 * scaleBase },
    R: { x: 0.28 * scaleBase, y: 0.22 * scaleBase },
};

function getNoteScreenPos(noteOrPos) {
    if (noteOrPos && typeof noteOrPos === 'object') {
        if (noteOrPos.touchPos) {
            const tp = noteOrPos.touchPos;
            if (tp === 'C') return { x: touchRefPos.C[0].x, y: touchRefPos.C[0].y };
            const group = touchRefPos[tp];
            const idx = (noteOrPos.pos || 1) - 1;
            if (group && group[idx]) return { x: group[idx].x, y: group[idx].y };
            return { x: 0, y: 0 };
        }
        const pos = parseInt(noteOrPos.pos, 10);
        if (pos >= 1 && pos <= 8 && noteRefPos[pos - 1]) {
            return { x: noteRefPos[pos - 1].x, y: noteRefPos[pos - 1].y };
        }
        return { x: 0, y: 0 };
    }
    if (typeof noteOrPos === 'number') {
        const idx = noteOrPos - 1;
        if (idx >= 0 && idx < 8 && noteRefPos[idx]) return { x: noteRefPos[idx].x, y: noteRefPos[idx].y };
        return { x: 0, y: 0 };
    }
    if (typeof noteOrPos === 'string') {
        const trimmed = noteOrPos.trim().toUpperCase();
        if (trimmed === 'C' || trimmed === 'C1' || trimmed === 'C2') return { x: 0, y: 0 };
        const touchMatch = trimmed.match(/^([ABCDE])([1-8])$/);
        if (touchMatch) {
            const group = touchRefPos[touchMatch[1]];
            const idx = parseInt(touchMatch[2], 10) - 1;
            if (group && group[idx]) return { x: group[idx].x, y: group[idx].y };
        }
        const num = parseInt(trimmed, 10);
        if (num >= 1 && num <= 8 && noteRefPos[num - 1]) return { x: noteRefPos[num - 1].x, y: noteRefPos[num - 1].y };
    }
    return { x: 0, y: 0 };
}

function resolveWifiWingPaths(slideNote, stateL = REST_POS.L, stateR = REST_POS.R) {
    const w1 = slideNote?.wPaths?.w1 || null;
    const w2 = slideNote?.wPaths?.w2 || null;

    if (!w1 || !w2) {
        const startPt = getNoteScreenPos(slideNote?.pos);
        const endPos = parseInt(slideNote?.slideEnd || slideNote?.pos, 10);
        if (endPos >= 1 && endPos <= 8 && !w1 && !w2) {
            const leftWingEnd = noteRefPos[(endPos - 2 + 8) % 8];
            const rightWingEnd = noteRefPos[endPos % 8];
            const makeLinearWing = (endPt) => ({
                getPointAt: (t) => {
                    const u = clamp(t, 0, 1);
                    return {
                        x: startPt.x + (endPt.x - startPt.x) * u,
                        y: startPt.y + (endPt.y - startPt.y) * u,
                        rot: Math.atan2(endPt.y - startPt.y, endPt.x - startPt.x),
                    };
                },
            });
            const syn1 = makeLinearWing(leftWingEnd);
            const syn2 = makeLinearWing(rightWingEnd);
            const dist1L2R =
                Math.hypot(leftWingEnd.x - stateL.x, leftWingEnd.y - stateL.y) +
                Math.hypot(rightWingEnd.x - stateR.x, rightWingEnd.y - stateR.y);
            const dist2L1R =
                Math.hypot(rightWingEnd.x - stateL.x, rightWingEnd.y - stateL.y) +
                Math.hypot(leftWingEnd.x - stateR.x, leftWingEnd.y - stateR.y);
            if (Math.abs(leftWingEnd.x - rightWingEnd.x) > 1.5) {
                return leftWingEnd.x < rightWingEnd.x
                    ? { wLeftPath: syn1, wRightPath: syn2 }
                    : { wLeftPath: syn2, wRightPath: syn1 };
            }
            return dist1L2R <= dist2L1R
                ? { wLeftPath: syn1, wRightPath: syn2 }
                : { wLeftPath: syn2, wRightPath: syn1 };
        }
        return {
            wLeftPath: w1 || slideNote?.path || null,
            wRightPath: w2 || slideNote?.path || null,
        };
    }

    const p1 = typeof w1.getPointAt === 'function' ? w1.getPointAt(1) : null;
    const p2 = typeof w2.getPointAt === 'function' ? w2.getPointAt(1) : null;
    if (p1 && p2) {
        if (Math.abs(p1.x - p2.x) > 1.5) {
            return p1.x < p2.x ? { wLeftPath: w1, wRightPath: w2 } : { wLeftPath: w2, wRightPath: w1 };
        }
        const dist1L2R = Math.hypot(p1.x - stateL.x, p1.y - stateL.y) + Math.hypot(p2.x - stateR.x, p2.y - stateR.y);
        const dist2L1R = Math.hypot(p2.x - stateL.x, p2.y - stateL.y) + Math.hypot(p1.x - stateR.x, p1.y - stateR.y);
        return dist1L2R <= dist2L1R ? { wLeftPath: w1, wRightPath: w2 } : { wLeftPath: w2, wRightPath: w1 };
    }
    return { wLeftPath: w1, wRightPath: w2 };
}

function cloneHandState(s) {
    return { x: s.x, y: s.y, time: s.time, lockUntil: s.lockUntil };
}

function getPosKey(n) {
    return n.touchPos ? `${n.touchPos}${n.touchPos === 'C' ? '' : n.pos}` : String(n.pos);
}

function getNoteOverrideKey(note) {
    if (!note) return '';
    const t = Number(note.time || 0).toFixed(4);
    const posKey = getPosKey(note);
    const type = note.type || 'tap';
    return `${t}|${type}|${posKey}`;
}

function resolveManualHand(note, manualOverrides) {
    if (!note) return null;
    if (note.manualHand === 'L' || note.manualHand === 'R' || note.manualHand === 'BOTH') return note.manualHand;
    if (manualOverrides) {
        const key = getNoteOverrideKey(note);
        const val = manualOverrides instanceof Map ? manualOverrides.get(key) : manualOverrides[key];
        if (val === 'L' || val === 'R' || val === 'BOTH') return val;
    }
    return null;
}

function getSingleOuterButtonInfo(step) {
    if (!step || step.slideItems.length > 0) return null;
    const activeHeads = step.headItems.filter((it) => !it.note.isMine || it.manualHand);
    if (activeHeads.length !== 1) return null;
    const n = activeHeads[0].note;
    if (!n || n.touchPos) return null;
    const pos = parseInt(n.pos, 10);
    if (!(pos >= 1 && pos <= 8)) return null;
    return { pos, isHold: n.type === 'hold' || Boolean(n.holdDuration) };
}

function markCircularSweepSteps(timelineSteps) {
    const len = timelineSteps.length;
    if (len < 3) return;
    const singleInfos = new Array(len);
    for (let i = 0; i < len; i++) singleInfos[i] = getSingleOuterButtonInfo(timelineSteps[i]);

    const transDirs = new Int8Array(len);
    for (let i = 1; i < len; i++) {
        const infoPrev = singleInfos[i - 1];
        const infoCur = singleInfos[i];
        if (!infoPrev || infoPrev.isHold || !infoCur) continue;
        const dt = timelineSteps[i].time - timelineSteps[i - 1].time;
        if (dt < 0.015 || dt > 0.22) continue;
        const diff = (infoCur.pos - infoPrev.pos + 8) % 8;
        if (diff === 1) transDirs[i] = 1;
        else if (diff === 7) transDirs[i] = -1;
    }

    let i = 1;
    while (i < len) {
        const dir = transDirs[i];
        if (dir === 0) { i++; continue; }
        const segStart = i;
        while (i + 1 < len && transDirs[i + 1] === dir) i++;
        const segEnd = i;
        const runLen = segEnd - segStart + 1;
        const runStart = segStart - 1;

        let isSweep = false;
        if (runLen >= 3) {
            isSweep = true;
        } else if (runLen === 2) {
            const avgDt = (timelineSteps[segEnd].time - timelineSteps[runStart].time) / 2;
            const prevRev = transDirs[runStart] === -dir;
            const nextRev = segEnd + 1 < len && transDirs[segEnd + 1] === -dir;
            if (avgDt <= 0.13 && !prevRev && !nextRev) isSweep = true;
        }

        if (isSweep) {
            timelineSteps[runStart].sweepStartDir = dir;
            for (let k = segStart; k <= segEnd; k++) {
                timelineSteps[k].isSweepContinuation = true;
                timelineSteps[k].sweepDir = dir;
            }
        }
        i = segEnd + 1;
    }
}

function getSingleTouchInfo(step) {
    if (!step || step.slideItems.length > 0 || step.isSweepContinuation || step.sweepStartDir) return null;
    const activeHeads = step.headItems.filter((it) => !it.note.isMine || it.manualHand);
    if (activeHeads.length !== 1) return null;
    const item = activeHeads[0];
    const n = item.note;
    if (!n || !n.touchPos) return null;
    return { x: item.nx, y: item.ny, isHold: n.type === 'hold' || Boolean(n.holdDuration) };
}

function markTouchSweepSteps(timelineSteps) {
    const len = timelineSteps.length;
    if (len < 3) return;
    const touchInfos = new Array(len);
    for (let i = 0; i < len; i++) touchInfos[i] = getSingleTouchInfo(timelineSteps[i]);

    const transitions = new Array(len).fill(null);
    const minDist = 0.15 * innerCirleBase;
    const maxDist = 0.85 * innerCirleBase;

    for (let i = 1; i < len; i++) {
        const prev = touchInfos[i - 1];
        const cur = touchInfos[i];
        if (!prev || prev.isHold || !cur) continue;
        const dt = timelineSteps[i].time - timelineSteps[i - 1].time;
        if (dt < 0.015 || dt > 0.22) continue;
        const dx = cur.x - prev.x;
        const dy = cur.y - prev.y;
        const dist = Math.hypot(dx, dy);
        if (dist >= minDist && dist <= maxDist) transitions[i] = { dx, dy, dist };
    }

    let i = 1;
    while (i < len) {
        if (!transitions[i]) { i++; continue; }
        const segStart = i;
        while (i + 1 < len && transitions[i + 1]) {
            const v1 = transitions[i];
            const v2 = transitions[i + 1];
            const cosTheta = (v1.dx * v2.dx + v1.dy * v2.dy) / (v1.dist * v2.dist);
            if (cosTheta < 0.4) break;
            i++;
        }
        const segEnd = i;
        if (segEnd - segStart + 1 >= 2) {
            for (let k = segStart; k <= segEnd; k++) timelineSteps[k].isSweepContinuation = true;
        }
        i = segEnd + 1;
    }
}

function getEffectiveHandPos(st, hand, actionTime) {
    const idleGap = actionTime - st.time;
    if (idleGap > 0.8 && st.lockUntil <= actionTime) {
        const relaxT = clamp((idleGap - 0.8) / 0.6, 0, 1);
        const rest = REST_POS[hand];
        return { x: st.x + (rest.x - st.x) * relaxT, y: st.y + (rest.y - st.y) * relaxT };
    }
    return { x: st.x, y: st.y };
}

function scoreAndApplyAction(dpState, hand, nx, ny, actionTime, opts) {
    const {
        endTime,
        lockUntil,
        endX = nx,
        endY = ny,
        midX = (nx + endX) / 2,
        isSingleHead = false,
        posKey = null,
        allowLock = true,
        isSlide = false,
        handAtStartPos = null,
        usedHandsOtherPos = null,
        starHeadHand = null,
        isSweepContinuation = false,
        sweepStartDir = 0,
        relayHand = null,
        relayChainEndTime = -10,
        skipSameStepOtherCross = false,
    } = opts;

    const st = hand === 'L' ? dpState.stateL : dpState.stateR;
    const otherHand = hand === 'L' ? 'R' : 'L';
    const otherSt = hand === 'L' ? dpState.stateR : dpState.stateL;
    let deltaCost = 0;

    const lockCheckLimit = isSlide && relayHand === hand
        ? Math.max(actionTime + 0.015, relayChainEndTime + 0.015)
        : actionTime + 0.015;
    if (allowLock && st.lockUntil > lockCheckLimit) deltaCost += 10000;

    if (isSlide) {
        if (handAtStartPos === hand) deltaCost -= 25;
        else if (usedHandsOtherPos && usedHandsOtherPos.has(hand)) deltaCost += 700;
        if (starHeadHand) {
            if (starHeadHand === hand && !(usedHandsOtherPos && usedHandsOtherPos.has(hand))) deltaCost -= 60;
            else if (starHeadHand !== hand) deltaCost += 40;
        }
        if (relayHand) {
            if (relayHand === hand && !(usedHandsOtherPos && usedHandsOtherPos.has(hand))) deltaCost -= 160;
            else if (relayHand !== hand) deltaCost += 120;
        }
    }

    const effPos = getEffectiveHandPos(st, hand, actionTime);
    const dNorm = Math.hypot(nx - effPos.x, ny - effPos.y) / innerCirleBase;
    const dt = Math.max(0.025, actionTime - st.time);
    const distCost = isSweepContinuation && dpState.lastHand === hand
        ? 8 * dNorm
        : 42 * dNorm + 65 * (dNorm * dNorm);
    deltaCost += distCost;

    if (isSweepContinuation) {
        if (dpState.lastHand === hand) deltaCost -= 140;
        else if (dpState.lastHand && dpState.lastHand !== hand) deltaCost += 180;
    } else if (!isSlide) {
        if (sweepStartDir === 1 && hand === 'R') deltaCost -= 15;
        else if (sweepStartDir === -1 && hand === 'L') deltaCost -= 15;

        if (dpState.lastHand === hand && dpState.lastActionTime > -9) {
            const dtPrev = Math.min(Math.max(0.025, actionTime - dpState.lastActionTime), dt);
            if (dtPrev < 0.28) {
                const urgency = (0.28 - dtPrev) / 0.20;
                if (dNorm > 0.05) {
                    const dtEff = Math.max(0.02, dtPrev - 0.04);
                    deltaCost += urgency * (135 + 60 * (dNorm / dtEff));
                } else if (dtPrev >= 0.11) {
                    deltaCost -= 35;
                } else {
                    deltaCost += 45;
                }
            } else if (dtPrev < 0.55 && dNorm <= 0.05) {
                deltaCost -= 35;
            }
        } else if (dpState.lastHand && dpState.lastHand !== hand) {
            deltaCost += 14 * (dNorm / Math.min(0.8, dt));
            if (st.time > -9 && dt < 0.22 && dNorm > 0.25) {
                const urgency = (0.22 - dt) / 0.18;
                const dtEff = Math.max(0.02, dt - 0.03);
                deltaCost += urgency * (110 + 50 * (dNorm / dtEff));
            }
        } else if (st.time > -9 && dt < 0.22 && dNorm > 0.25) {
            const urgency = (0.22 - dt) / 0.18;
            const dtEff = Math.max(0.02, dt - 0.03);
            deltaCost += urgency * (110 + 50 * (dNorm / dtEff));
        }
    }

    if (!(isSweepContinuation && dpState.lastHand === hand) && !(isSlide && relayHand === hand)) {
        const refX = isSlide ? 0.25 * nx + 0.45 * midX + 0.30 * endX : nx;
        const deadZone = 0.05 * innerCirleBase;
        const halfWeight = isSlide ? 24 : 20;
        if (hand === 'L' && refX > deadZone) deltaCost += halfWeight * (refX / innerCirleBase);
        else if (hand === 'R' && refX < -deadZone) deltaCost += halfWeight * (-refX / innerCirleBase);

        const otherIdle = actionTime - otherSt.time;
        const otherLocked = otherSt.lockUntil > actionTime + 0.015;
        if (!skipSameStepOtherCross && (otherLocked || otherIdle < 1.1)) {
            const otherEff = getEffectiveHandPos(otherSt, otherHand, actionTime);
            const crossAmount = (x) => {
                if (hand === 'L' && x > otherEff.x + 2) return (x - otherEff.x) / innerCirleBase;
                if (hand === 'R' && x < otherEff.x - 2) return (otherEff.x - x) / innerCirleBase;
                return 0;
            };
            const maxCross = isSlide ? Math.max(crossAmount(nx), crossAmount(endX)) : crossAmount(nx);
            if (maxCross > 0) {
                deltaCost += otherLocked ? 140 + 240 * maxCross : 75 + 150 * maxCross;
            }
        }
    }

    const nextL = cloneHandState(dpState.stateL);
    const nextR = cloneHandState(dpState.stateR);
    const targetSt = hand === 'L' ? nextL : nextR;
    targetSt.time = Math.max(targetSt.time, endTime);
    targetSt.lockUntil = Math.max(targetSt.lockUntil, lockUntil);
    targetSt.x = endX;
    targetSt.y = endY;

    return {
        stateL: nextL,
        stateR: nextR,
        lastHand: isSingleHead || isSweepContinuation ? hand : dpState.lastHand,
        lastActionTime: isSingleHead || isSweepContinuation ? actionTime : dpState.lastActionTime,
        lastPosKey: isSingleHead || isSweepContinuation ? posKey : dpState.lastPosKey,
        cost: dpState.cost + deltaCost,
    };
}

function getSlideMetricLength(slideNote) {
    if (!slideNote) return 0;
    if (slideNote.path && typeof slideNote.path.totalLength === 'number' && slideNote.path.totalLength > 0) {
        return slideNote.path.totalLength;
    }
    if (slideNote.path && typeof slideNote.path.getPointAt === 'function') {
        let len = 0;
        let prev = slideNote.path.getPointAt(0);
        for (let k = 1; k <= 8; k++) {
            const cur = slideNote.path.getPointAt(k / 8);
            if (prev && cur) len += Math.hypot(cur.x - prev.x, cur.y - prev.y);
            prev = cur;
        }
        if (len > 0) return len;
    }
    return slideNote.slideDuration || 0;
}

function isSlidePathOverlapPrefix(shortSlide, longSlide) {
    if (!shortSlide || !longSlide) return false;
    if (shortSlide.slideType === 'w' || longSlide.slideType === 'w') return false;

    const pShort = shortSlide.path;
    const pLong = longSlide.path;
    if (pShort && typeof pShort.getPointAt === 'function' && pLong && typeof pLong.getPointAt === 'function') {
        const SAMPLES = 32;
        const longPts = new Array(SAMPLES + 1);
        for (let k = 0; k <= SAMPLES; k++) longPts[k] = pLong.getPointAt(k / SAMPLES);
        const s0 = pShort.getPointAt(0);
        const l0 = longPts[0];
        if (!s0 || !l0 || Math.hypot(s0.x - l0.x, s0.y - l0.y) > 0.18 * innerCirleBase) return false;

        const uList = [0.2, 0.4, 0.6, 0.8, 1.0];
        let prevK = 0;
        let firstBestK = -1;
        const tol = 0.18 * innerCirleBase;

        for (let idx = 0; idx < uList.length; idx++) {
            const pt = pShort.getPointAt(uList[idx]);
            if (!pt) return false;
            let bestK = -1;
            let bestDist = Infinity;
            for (let k = prevK; k <= SAMPLES; k++) {
                const lpt = longPts[k];
                if (!lpt) continue;
                const d = Math.hypot(pt.x - lpt.x, pt.y - lpt.y);
                if (d < bestDist) { bestDist = d; bestK = k; }
            }
            if (bestK < 0 || bestDist > tol) return false;
            if (idx === 0) firstBestK = bestK;
            prevK = bestK;
        }

        if (prevK < 4) return false;
        const sEarly = pShort.getPointAt(0.2);
        const lEarly = longPts[Math.max(1, firstBestK)];
        if (sEarly && lEarly) {
            const dot = (sEarly.x - s0.x) * (lEarly.x - l0.x) + (sEarly.y - s0.y) * (lEarly.y - l0.y);
            if (dot <= 0) return false;
        }
        return true;
    }

    if (shortSlide.pos === longSlide.pos && shortSlide.slideType === longSlide.slideType) {
        if (shortSlide.slideType === '>' || shortSlide.slideType === '<') return true;
        if (shortSlide.slideEnd === longSlide.slideEnd) return true;
    }
    return false;
}

function clusterStepSlides(slideItems) {
    if (!slideItems || slideItems.length === 0) return [];
    const specialClusters = [];
    const normalByHead = new Map();

    for (const sItem of slideItems) {
        const s = sItem.note;
        if ((s.isMine && !sItem.manualHand) || (s.slideType === 'w' && !sItem.manualHand)) {
            specialClusters.push({ kind: 'single', items: [sItem], repItem: sItem });
            continue;
        }
        const headKey = s.firstSlide
            ? `${s.index ?? 'no_idx'}_${s.pos}_${Math.round((s.time || 0) * 1000)}`
            : `chain_${s.index ?? 'no_idx'}_${s.pos}_${Math.round((s.time || 0) * 1000)}_${s.slideEnd}`;
        if (!normalByHead.has(headKey)) normalByHead.set(headKey, []);
        normalByHead.get(headKey).push(sItem);
    }

    const clusters = [...specialClusters];
    for (const group of normalByHead.values()) {
        if (group.length === 1) {
            clusters.push({ kind: 'cluster', items: group, repItem: group[0] });
            continue;
        }
        const sorted = [...group].sort((a, b) => getSlideMetricLength(b.note) - getSlideMetricLength(a.note));
        const subClusters = [];
        for (const item of sorted) {
            let joined = false;
            for (const cl of subClusters) {
                const rep = cl.repItem;
                const manualCompatible = !item.manualHand || !rep.manualHand || item.manualHand === rep.manualHand;
                if (manualCompatible && isSlidePathOverlapPrefix(item.note, rep.note)) {
                    cl.items.push(item);
                    if (!rep.manualHand && item.manualHand) cl.manualHand = item.manualHand;
                    joined = true;
                    break;
                }
            }
            if (!joined) {
                subClusters.push({ kind: 'cluster', items: [item], repItem: item, manualHand: item.manualHand || null });
            }
        }
        clusters.push(...subClusters);
    }
    return clusters;
}

/**
 * 自動推算譜面中每顆音符的左右手順 ('L' | 'R' | 'BOTH')，不修改凍結快照物件。
 * @param {Array<Object>} notes
 * @param {Object} [options]
 * @returns {{ assignments: WeakMap<Object, Object>, records: Array<Object>, stats: Object }}
 */
export function computeHandAssignments(notes, options = {}) {
    const assignments = new WeakMap();
    const records = [];
    const stats = { total: 0, left: 0, right: 0, both: 0, manual: 0, mines: 0, sweeps: 0 };

    if (!Array.isArray(notes) || notes.length === 0) {
        return { assignments, records, stats };
    }

    const manualOverrides = options.manualOverrides || null;
    const actionItems = [];
    for (let i = 0; i < notes.length; i++) {
        const n = notes[i];
        if (!n) continue;
        const manualHand = resolveManualHand(n, manualOverrides);
        if (n.type === 'slide') {
            actionItems.push({ kind: 'slide', actionTime: n.time + (n.slideDelay || 0), order: 1, note: n, manualHand });
        } else {
            const pt = getNoteScreenPos(n);
            actionItems.push({ kind: 'note', actionTime: n.time, order: 0, note: n, manualHand, nx: pt.x, ny: pt.y });
        }
    }

    actionItems.sort((a, b) => a.actionTime - b.actionTime || a.order - b.order);

    const timelineSteps = [];
    let idx = 0;
    while (idx < actionItems.length) {
        const stepTime = actionItems[idx].actionTime;
        const headItems = [];
        const slideItems = [];
        let endIdx = idx;
        while (endIdx < actionItems.length && Math.abs(actionItems[endIdx].actionTime - stepTime) < 0.005) {
            const item = actionItems[endIdx];
            if (item.kind === 'slide') slideItems.push(item);
            else headItems.push(item);
            endIdx++;
        }
        timelineSteps.push({ time: stepTime, headItems, slideItems });
        idx = endIdx;
    }

    markCircularSweepSteps(timelineSteps);
    markTouchSweepSteps(timelineSteps);
    for (let i = 0; i < timelineSteps.length; i++) {
        if (timelineSteps[i].isSweepContinuation) stats.sweeps += 1;
    }

    const BEAM_WIDTH = 8;
    let beam = [{
        stateL: { x: REST_POS.L.x, y: REST_POS.L.y, time: -10, lockUntil: -10 },
        stateR: { x: REST_POS.R.x, y: REST_POS.R.y, time: -10, lockUntil: -10 },
        lastHand: null,
        lastActionTime: -10,
        lastPosKey: null,
        activeChains: [],
        recentStarHeads: [],
        cost: 0,
        prevNode: null,
        stepAssignments: null,
    }];

    for (let sIdx = 0; sIdx < timelineSteps.length; sIdx++) {
        const step = timelineSteps[sIdx];
        const stepTime = step.time;
        const activeHeads = step.headItems.filter((it) => !it.note.isMine || it.manualHand);
        const mineHeads = step.headItems.filter((it) => it.note.isMine && !it.manualHand);
        const nextBeam = [];

        for (const baseState of beam) {
            let headCombinations = [];
            if (activeHeads.length === 0) {
                headCombinations = [{ assignments: [], nextState: baseState }];
            } else if (activeHeads.length === 1) {
                const it = activeHeads[0];
                const n = it.note;
                const candidateHands = it.manualHand ? [it.manualHand] : ['L', 'R'];
                const isHold = n.type === 'hold' || (n.type === 'touch' && n.holdDuration);
                const endTime = isHold ? n.time + (n.holdDuration || 0) : n.time;
                const lockUntil = isHold ? endTime : -10;

                for (const h of candidateHands) {
                    if (h === 'BOTH') {
                        headCombinations.push({
                            assignments: [{ note: n, hand: 'BOTH', isManual: Boolean(it.manualHand), nx: it.nx, ny: it.ny }],
                            nextState: baseState,
                        });
                        continue;
                    }
                    const updated = scoreAndApplyAction(baseState, h, it.nx, it.ny, stepTime, {
                        endTime,
                        lockUntil,
                        isSingleHead: true,
                        posKey: getPosKey(n),
                        isSweepContinuation: Boolean(step.isSweepContinuation),
                        sweepStartDir: step.sweepStartDir || 0,
                    });
                    headCombinations.push({
                        assignments: [{ note: n, hand: h, isManual: Boolean(it.manualHand), nx: it.nx, ny: it.ny }],
                        nextState: { ...baseState, ...updated },
                    });
                }
            } else if (activeHeads.length === 2) {
                const a = activeHeads[0];
                const b = activeHeads[1];
                const pairs = [];
                if (a.manualHand && b.manualHand) pairs.push([a.manualHand, b.manualHand]);
                else if (a.manualHand) pairs.push([a.manualHand, a.manualHand === 'L' ? 'R' : 'L']);
                else if (b.manualHand) pairs.push([b.manualHand === 'L' ? 'R' : 'L', b.manualHand]);
                else pairs.push(['L', 'R'], ['R', 'L']);

                for (const [hA, hB] of pairs) {
                    const applyOne = (st, item, h) => {
                        if (h === 'BOTH') return st;
                        const isHold = item.note.type === 'hold' || (item.note.type === 'touch' && item.note.holdDuration);
                        const endTime = isHold ? item.note.time + (item.note.holdDuration || 0) : item.note.time;
                        const lockUntil = isHold ? endTime : -10;
                        const u = scoreAndApplyAction(st, h, item.nx, item.ny, stepTime, { endTime, lockUntil, isSingleHead: false });
                        return { ...st, ...u };
                    };

                    let crossChordPenalty = 0;
                    if (hA === 'L' && hB === 'R' && a.nx > b.nx + 3) {
                        crossChordPenalty = 140 + 260 * ((a.nx - b.nx) / innerCirleBase);
                    } else if (hA === 'R' && hB === 'L' && b.nx > a.nx + 3) {
                        crossChordPenalty = 140 + 260 * ((b.nx - a.nx) / innerCirleBase);
                    }

                    const st1 = applyOne(baseState, a, hA);
                    const st2 = applyOne(st1, b, hB);
                    st2.cost += crossChordPenalty;
                    st2.lastHand = null;

                    headCombinations.push({
                        assignments: [
                            { note: a.note, hand: hA, isManual: Boolean(a.manualHand), nx: a.nx, ny: a.ny },
                            { note: b.note, hand: hB, isManual: Boolean(b.manualHand), nx: b.nx, ny: b.ny },
                        ],
                        nextState: st2,
                    });
                }
            } else {
                let stCur = baseState;
                const assigns = [];
                for (const item of activeHeads) {
                    const h = item.manualHand || (item.nx < 0 ? 'L' : 'R');
                    if (h !== 'BOTH') {
                        const isHold = item.note.type === 'hold' || (item.note.type === 'touch' && item.note.holdDuration);
                        const endTime = isHold ? item.note.time + (item.note.holdDuration || 0) : item.note.time;
                        const lockUntil = isHold ? endTime : -10;
                        const u = scoreAndApplyAction(stCur, h, item.nx, item.ny, stepTime, { endTime, lockUntil, isSingleHead: false });
                        stCur = { ...stCur, ...u };
                    }
                    assigns.push({ note: item.note, hand: h, isManual: Boolean(item.manualHand), nx: item.nx, ny: item.ny });
                }
                stCur.lastHand = null;
                headCombinations.push({ assignments: assigns, nextState: stCur });
            }

            const mineAssigns = mineHeads.map((it) => ({
                note: it.note,
                hand: it.nx < -1 ? 'L' : 'R',
                isManual: false,
                isMineDefault: true,
            }));

            for (const combo of headCombinations) {
                const nextStarHeads = (baseState.recentStarHeads || []).filter((sh) => sh.time >= stepTime - 2.5);
                for (const a of combo.assignments) {
                    if (a.note.isStar && (a.hand === 'L' || a.hand === 'R')) {
                        nextStarHeads.push({ time: a.note.time, pos: a.note.pos, hand: a.hand });
                    }
                }

                let branchPool = [{
                    state: combo.nextState,
                    chains: (baseState.activeChains || []).filter((c) => c.endTime > stepTime - 0.05),
                    assigns: [...combo.assignments, ...mineAssigns],
                    slideEndHands: [],
                }];

                const slideClusters = clusterStepSlides(step.slideItems);
                for (const cl of slideClusters) {
                    const sItem = cl.repItem;
                    const s = sItem.note;
                    const sManualHand = cl.manualHand || sItem.manualHand;
                    const nextPool = [];
                    const startPt = s.path && typeof s.path.getPointAt === 'function' ? s.path.getPointAt(0) : getNoteScreenPos(s.pos);
                    const midPt = s.path && typeof s.path.getPointAt === 'function' ? s.path.getPointAt(0.5) : null;
                    const endPt = s.path && typeof s.path.getPointAt === 'function' ? s.path.getPointAt(1) : getNoteScreenPos(s.slideEnd || s.pos);
                    const sx = startPt ? startPt.x : 0;
                    const sy = startPt ? startPt.y : 0;
                    const ex = endPt ? endPt.x : sx;
                    const ey = endPt ? endPt.y : sy;
                    const midX = midPt ? midPt.x : (sx + ex) / 2;
                    let clusterEnd = 0;
                    for (const br of cl.items) {
                        const brEnd = br.note.time + (br.note.slideDelay || 0) + (br.note.slideDuration || 0);
                        if (brEnd > clusterEnd) clusterEnd = brEnd;
                    }
                    const slideEnd = clusterEnd;

                    if (s.isMine && !sManualHand) {
                        for (const p of branchPool) {
                            nextPool.push({
                                ...p,
                                assigns: [...p.assigns, { note: s, hand: sx < -1 ? 'L' : 'R', isManual: false, isMineDefault: true }],
                            });
                        }
                        branchPool = nextPool;
                        continue;
                    }

                    if (s.slideType === 'w' && !sManualHand) {
                        for (const p of branchPool) {
                            const { wLeftPath, wRightPath } = resolveWifiWingPaths(s, p.state.stateL, p.state.stateR);
                            const wLEnd = wLeftPath && typeof wLeftPath.getPointAt === 'function' ? wLeftPath.getPointAt(1) : endPt;
                            const wREnd = wRightPath && typeof wRightPath.getPointAt === 'function' ? wRightPath.getPointAt(1) : endPt;

                            let penalty = 0;
                            if (p.state.stateL.lockUntil > stepTime + 0.015) penalty += 10000;
                            if (p.state.stateR.lockUntil > stepTime + 0.015) penalty += 10000;
                            for (const a of combo.assignments) {
                                if (Math.hypot(a.nx - sx, a.ny - sy) > 0.08 * innerCirleBase) penalty += 500;
                            }

                            const nextL = {
                                x: wLEnd ? wLEnd.x : ex,
                                y: wLEnd ? wLEnd.y : ey,
                                time: Math.max(p.state.stateL.time, slideEnd),
                                lockUntil: Math.max(p.state.stateL.lockUntil, slideEnd),
                            };
                            const nextR = {
                                x: wREnd ? wREnd.x : ex,
                                y: wREnd ? wREnd.y : ey,
                                time: Math.max(p.state.stateR.time, slideEnd),
                                lockUntil: Math.max(p.state.stateR.lockUntil, slideEnd),
                            };

                            nextPool.push({
                                state: { ...p.state, stateL: nextL, stateR: nextR, lastHand: null, cost: p.state.cost + penalty },
                                chains: p.chains,
                                assigns: [...p.assigns, { note: s, hand: 'BOTH', isManual: false, wLeftPath, wRightPath }],
                                slideEndHands: p.slideEndHands,
                            });
                        }
                        branchPool = nextPool;
                        continue;
                    }

                    const matchingStarHead = nextStarHeads.find((sh) => sh.pos === s.pos && Math.abs(sh.time - s.time) < 0.005);
                    const starHeadHand = matchingStarHead ? matchingStarHead.hand : null;

                    for (const p of branchPool) {
                        const existingChain = !s.firstSlide
                            ? (
                                p.chains.find(
                                    (c) => c.index === s.index && Math.abs(c.baseTime - s.time) < 0.002 &&
                                        c.endPos === s.pos && Math.abs(c.endTime - stepTime) < 0.01
                                ) ||
                                p.chains.find((c) => c.index === s.index && Math.abs(c.baseTime - s.time) < 0.002)
                            )
                            : null;
                        const relayChain = !existingChain
                            ? p.chains.find(
                                (c) =>
                                    c.endTime >= stepTime - 0.15 &&
                                    c.endTime <= stepTime + 0.06 &&
                                    ((typeof c.endX === 'number' && Math.hypot(c.endX - sx, c.endY - sy) <= 0.15 * innerCirleBase) ||
                                        (c.endPos && c.endPos === s.pos))
                            )
                            : null;
                        const forcedHand = sManualHand || (existingChain ? existingChain.hand : null);
                        const candHands = forcedHand ? [forcedHand] : ['L', 'R'];

                        let handAtStartPos = null;
                        const usedHandsOtherPos = new Set();
                        for (const a of combo.assignments) {
                            const d = Math.hypot(a.nx - sx, a.ny - sy);
                            if (d <= 0.08 * innerCirleBase) handAtStartPos = a.hand;
                            else usedHandsOtherPos.add(a.hand);
                        }

                        for (const h of candHands) {
                            const isContinuationFromSameStepHead = handAtStartPos === h;
                            const otherHand = h === 'L' ? 'R' : 'L';
                            const skipSameStepOtherCross = p.slideEndHands.some((se) => se.hand === otherHand);
                            const u = scoreAndApplyAction(p.state, h, sx, sy, stepTime, {
                                endTime: slideEnd,
                                lockUntil: slideEnd,
                                endX: ex,
                                endY: ey,
                                midX,
                                isSingleHead: false,
                                allowLock: !isContinuationFromSameStepHead,
                                isSlide: true,
                                handAtStartPos,
                                usedHandsOtherPos,
                                starHeadHand,
                                relayHand: relayChain ? relayChain.hand : null,
                                relayChainEndTime: relayChain ? relayChain.endTime : -10,
                                skipSameStepOtherCross,
                            });

                            const addedChains = cl.items.map((br) => {
                                const bn = br.note;
                                const bEndPt = bn.path && typeof bn.path.getPointAt === 'function'
                                    ? bn.path.getPointAt(1)
                                    : getNoteScreenPos(bn.slideEnd || bn.pos);
                                return {
                                    index: bn.index,
                                    baseTime: bn.time,
                                    endPos: bn.slideEnd,
                                    endX: bEndPt ? bEndPt.x : ex,
                                    endY: bEndPt ? bEndPt.y : ey,
                                    hand: h,
                                    endTime: bn.time + (bn.slideDelay || 0) + (bn.slideDuration || 0),
                                };
                            });

                            const nextChains = [
                                ...p.chains.filter((c) => c !== existingChain && c !== relayChain),
                                ...addedChains,
                            ];
                            const newAssigns = cl.items.map((br) => ({
                                note: br.note,
                                hand: h,
                                isManual: Boolean(br.manualHand),
                            }));

                            nextPool.push({
                                state: { ...p.state, ...u },
                                chains: nextChains,
                                assigns: [...p.assigns, ...newAssigns],
                                slideEndHands: [...p.slideEndHands, { hand: h, sx, sy, ex, repX: 0.55 * midX + 0.45 * ex }],
                            });
                        }
                    }
                    branchPool = nextPool;
                }

                for (const finalBranch of branchPool) {
                    let branchCost = finalBranch.state.cost;
                    if (finalBranch.slideEndHands.length >= 2) {
                        for (let aIdx = 0; aIdx < finalBranch.slideEndHands.length; aIdx++) {
                            for (let bIdx = aIdx + 1; bIdx < finalBranch.slideEndHands.length; bIdx++) {
                                const seA = finalBranch.slideEndHands[aIdx];
                                const seB = finalBranch.slideEndHands[bIdx];
                                const sameStart = Math.hypot(seA.sx - seB.sx, seA.sy - seB.sy) <= 0.1 * innerCirleBase;
                                const xA = sameStart ? seA.repX : seA.ex;
                                const xB = sameStart ? seB.repX : seB.ex;
                                if (seA.hand === 'L' && seB.hand === 'R' && xA > xB + 2) {
                                    branchCost += 140 + 240 * ((xA - xB) / innerCirleBase);
                                } else if (seA.hand === 'R' && seB.hand === 'L' && xB > xA + 2) {
                                    branchCost += 140 + 240 * ((xB - xA) / innerCirleBase);
                                }
                            }
                        }
                    }
                    nextBeam.push({
                        ...finalBranch.state,
                        cost: branchCost,
                        activeChains: finalBranch.chains,
                        recentStarHeads: nextStarHeads,
                        prevNode: baseState,
                        stepAssignments: finalBranch.assigns,
                    });
                }
            }
        }

        nextBeam.sort((a, b) => a.cost - b.cost);
        beam = nextBeam.slice(0, BEAM_WIDTH);
    }

    if (beam.length > 0) {
        const stack = [];
        let cur = beam[0];
        while (cur) {
            if (cur.stepAssignments) stack.push(cur.stepAssignments);
            cur = cur.prevNode;
        }
        for (let s = stack.length - 1; s >= 0; s--) {
            for (const item of stack[s]) {
                const entry = {
                    note: item.note,
                    hand: item.hand,
                    isManual: Boolean(item.isManual),
                    wLeftPath: item.wLeftPath || null,
                    wRightPath: item.wRightPath || null,
                };
                assignments.set(item.note, entry);
                records.push(entry);

                stats.total += 1;
                if (item.isMineDefault) {
                    stats.mines += 1;
                } else {
                    if (item.hand === 'L') stats.left += 1;
                    else if (item.hand === 'R') stats.right += 1;
                    else if (item.hand === 'BOTH') stats.both += 1;
                    if (item.isManual) stats.manual += 1;
                }
            }
        }
    }

    return { assignments, records, stats };
}

/**
 * 結合手順解析引擎結果，計算反手、散打、手順動線指標與去速度偏差之人體工學手順流暢度。
 * @param {Array<Object>} notes
 * @returns {Object}
 */
export function analyzeHandKinematics(notes) {
    const timestamps = {
        crossHand: [],
        scatter: [],
        handFlow: [],
    };
    const emptyRes = {
        hardCross: 0,
        softCross: 0,
        deepCrossMid: 0,
        scatterHits: 0,
        wideScatterHits: 0,
        awkwardSameHand: 0,
        highVelMoves: 0,
        lockedSingleHits: 0,
        handReversals: 0,
        p90HandVel: 0,
        flowSmoothness: 100,
        leftRatio: 50,
        rightRatio: 50,
        timestamps,
    };
    if (!Array.isArray(notes) || notes.length === 0) return emptyRes;

    const handRes = computeHandAssignments(notes);
    const records = handRes.records || [];
    const actions = [];

    for (const rec of records) {
        const n = rec.note;
        if (!n || (n.isMine && !rec.isManual)) continue;
        if (rec.hand !== 'L' && rec.hand !== 'R') continue;
        const isSlide = n.type === 'slide';
        const actionTime = isSlide ? n.time + (n.slideDelay || 0) : n.time;
        const isHold = !isSlide && (n.type === 'hold' || (n.type === 'touch' && n.holdDuration));
        const endTime = isSlide
            ? actionTime + (n.slideDuration || 0)
            : (isHold ? n.time + (n.holdDuration || 0) : n.time);
        const lockUntil = (isSlide || isHold) ? endTime : -10;
        const startPt = isSlide
            ? (n.path && typeof n.path.getPointAt === 'function' ? n.path.getPointAt(0) : getNoteScreenPos(n.pos))
            : getNoteScreenPos(n);
        const endPt = isSlide
            ? (n.path && typeof n.path.getPointAt === 'function' ? n.path.getPointAt(1) : getNoteScreenPos(n.slideEnd || n.pos))
            : startPt;
        actions.push({
            note: n,
            hand: rec.hand,
            isSlide,
            isHold,
            time: actionTime,
            endTime,
            lockUntil,
            sx: startPt?.x || 0,
            sy: startPt?.y || 0,
            ex: endPt?.x || 0,
            ey: endPt?.y || 0,
            posKey: getPosKey(n),
            outerPos: !n.touchPos && !isSlide ? (parseInt(n.pos, 10) || 0) : 0,
        });
    }
    actions.sort((a, b) => a.time - b.time || (a.isSlide ? 1 : 0) - (b.isSlide ? 1 : 0));

    const st = {
        L: { x: REST_POS.L.x, y: REST_POS.L.y, time: -10, lockUntil: -10, prevDx: 0, prevDy: 0, prevMoveTime: -10, posKey: null },
        R: { x: REST_POS.R.x, y: REST_POS.R.y, time: -10, lockUntil: -10, prevDx: 0, prevDy: 0, prevMoveTime: -10, posKey: null },
    };

    let hardCross = 0;
    let softCross = 0;
    let deepCrossMid = 0;
    let awkwardSameHand = 0;
    let highVelMoves = 0;
    let lockedSingleHits = 0;
    let handReversals = 0;
    let smoothMoves = 0;
    let totalFlowMoves = 0;
    const handVels = [];

    let scatterHits = 0;
    let wideScatterHits = 0;
    const recentFastPos = [];
    let prevNonSlide = null;
    let prevSweepDir = 0;
    let prevSweepRun = 1;

    let i = 0;
    while (i < actions.length) {
        let j = i;
        const stepT = actions[i].time;
        while (j < actions.length && Math.abs(actions[j].time - stepT) <= 0.005) j++;
        const group = actions.slice(i, j);

        const gL = group.find((a) => a.hand === 'L' && !a.isSlide);
        const gR = group.find((a) => a.hand === 'R' && !a.isSlide);
        if (gL && gR && gL.sx > gR.sx + 0.14 * innerCirleBase) {
            hardCross++;
            timestamps.crossHand.push(stepT);
        }

        const nonSlideInGroup = group.filter((g) => !g.isSlide).length;

        for (const act of group) {
            const h = act.hand;
            const oh = h === 'L' ? 'R' : 'L';
            const curSt = st[h];
            const othSt = st[oh];
            const ep = getEffectiveHandPos(curSt, h, act.time);
            const othEp = getEffectiveHandPos(othSt, oh, act.time);
            const dx = act.sx - ep.x;
            const dy = act.sy - ep.y;
            const dNorm = Math.hypot(dx, dy) / innerCirleBase;
            const dtHand = Math.max(0.03, act.time - curSt.time);
            const othLocked = othSt.lockUntil > act.time + 0.02;
            const othIdle = act.time - othSt.time;

            let isSmoothStep = false;
            if (!act.isSlide && prevNonSlide && act.outerPos > 0 && prevNonSlide.outerPos > 0) {
                const dtAll = act.time - prevNonSlide.time;
                const stp = ringStep(prevNonSlide.outerPos, act.outerPos);
                if ((stp === 1 || stp === -1) && dtAll <= 0.175 && dtAll > 0.01) {
                    if (prevSweepDir === stp) prevSweepRun++;
                    else { prevSweepDir = stp; prevSweepRun = 2; }
                    if (prevSweepRun >= 3) isSmoothStep = true;
                } else {
                    prevSweepDir = 0;
                    prevSweepRun = 1;
                }
            }

            // 1. 反手 (Cross-hand)
            let isCrossThis = false;
            if (!isSmoothStep) {
                const crossAmt = h === 'L' ? (act.sx - othEp.x) / innerCirleBase : (othEp.x - act.sx) / innerCirleBase;
                const slideEndCross = act.isSlide
                    ? (h === 'L' ? (act.ex - othEp.x) / innerCirleBase : (othEp.x - act.ex) / innerCirleBase)
                    : 0;
                const maxCross = Math.max(crossAmt, slideEndCross);

                if (othLocked && maxCross > 0.16) {
                    hardCross++;
                    isCrossThis = true;
                    timestamps.crossHand.push(act.time);
                } else if (othIdle <= 0.30 && maxCross > 0.28 && !(gL && gR)) {
                    softCross++;
                    isCrossThis = true;
                    timestamps.crossHand.push(act.time);
                }

                const deepAmt = h === 'L' ? act.sx / innerCirleBase : -act.sx / innerCirleBase;
                if (deepAmt > 0.55 && dtHand <= 0.25 && curSt.time > -9) {
                    deepCrossMid++;
                    timestamps.crossHand.push(act.time);
                }
            }

            // 2. 手順動線與流暢度 (Hand flow & ergonomic smoothness)
            if (curSt.time > -9 && dtHand <= 0.85) {
                const vel = dNorm / dtHand;
                handVels.push(vel);
                totalFlowMoves++;

                const samePos = act.posKey === curSt.posKey;
                const isAwkwardSame = !act.isSlide && !isSmoothStep && !samePos && dtHand <= 0.22 && dNorm >= 0.45 && vel >= 2.6;
                if (isAwkwardSame) {
                    awkwardSameHand++;
                    timestamps.handFlow.push(act.time);
                }
                if (vel >= 4.8 && dNorm >= 0.65 && !isSmoothStep) {
                    highVelMoves++;
                    timestamps.handFlow.push(act.time);
                }
                if (othLocked && !act.isSlide && dtHand <= 0.32) {
                    lockedSingleHits++;
                    timestamps.handFlow.push(act.time);
                }

                let isReversal = false;
                if (curSt.prevMoveTime > -9 && act.time - curSt.prevMoveTime <= 0.26 && dNorm >= 0.40) {
                    const prevLen = Math.hypot(curSt.prevDx, curSt.prevDy);
                    const curLen = Math.hypot(dx, dy);
                    if (prevLen > 0.40 * innerCirleBase && curLen > 0.40 * innerCirleBase) {
                        const cos = (curSt.prevDx * dx + curSt.prevDy * dy) / (prevLen * curLen);
                        if (cos < -0.52) {
                            handReversals++;
                            isReversal = true;
                            timestamps.handFlow.push(act.time);
                        }
                    }
                }

                const naturalHalf = (h === 'L' && act.sx <= 0.25 * innerCirleBase) || (h === 'R' && act.sx >= -0.25 * innerCirleBase);
                const extremeTeleport = vel >= 7.2 && dNorm >= 0.85 && !isSmoothStep;
                if (!isCrossThis && !isAwkwardSame && !isReversal && !extremeTeleport && (naturalHalf || isSmoothStep)) {
                    smoothMoves++;
                }
            }

            // 3. 散打 (Scatter): 高速不規則多點跳動（排除掃鍵、縱連與二鍵交互）
            if (!act.isSlide && nonSlideInGroup === 1) {
                if (prevNonSlide) {
                    const dtAll = act.time - prevNonSlide.time;
                    const stepAll = (act.outerPos > 0 && prevNonSlide.outerPos > 0) ? ringStep(prevNonSlide.outerPos, act.outerPos) : 99;
                    if (dtAll <= 0.175 && dtAll > 0.01 && stepAll !== 0 && !isSmoothStep) {
                        recentFastPos.push({ time: act.time, posKey: act.posKey });
                        while (recentFastPos.length > 0 && act.time - recentFastPos[0].time > 0.72) {
                            recentFastPos.shift();
                        }
                        if (recentFastPos.length >= 4) {
                            const uniq = new Set(recentFastPos.map((r) => r.posKey));
                            const prev2 = recentFastPos.length >= 3 ? recentFastPos[recentFastPos.length - 3].posKey : null;
                            if (!(uniq.size <= 2 || (prev2 === act.posKey && uniq.size <= 3)) && uniq.size >= 4) {
                                const distFromPrev = Math.hypot(act.sx - prevNonSlide.sx, act.sy - prevNonSlide.sy) / innerCirleBase;
                                if (distFromPrev >= 0.55) {
                                    scatterHits++;
                                    timestamps.scatter.push(act.time);
                                    if (dNorm >= 0.85 && dtHand <= 0.32) wideScatterHits++;
                                }
                            }
                        }
                    } else if (dtAll > 0.25) {
                        recentFastPos.length = 0;
                    }
                }
                prevNonSlide = act;
            }

            if (dNorm >= 0.15) {
                curSt.prevDx = dx;
                curSt.prevDy = dy;
                curSt.prevMoveTime = act.time;
            }
            curSt.x = act.ex;
            curSt.y = act.ey;
            curSt.time = Math.max(curSt.time, act.endTime);
            curSt.lockUntil = Math.max(curSt.lockUntil, act.lockUntil);
            curSt.posKey = act.posKey;
        }
        i = j;
    }

    handVels.sort((a, b) => a - b);
    const p90HandVel = handVels.length ? handVels[Math.floor(handVels.length * 0.90)] : 0;
    const lrTotal = Math.max(1, handRes.stats.left + handRes.stats.right);
    const baseSmooth = totalFlowMoves > 0 ? smoothMoves / totalFlowMoves : 1.0;
    const penaltyRate = totalFlowMoves > 0
        ? (hardCross * 1.4 + awkwardSameHand * 1.1 + softCross * 0.5 + handReversals * 0.3) / totalFlowMoves
        : 0;
    const flowSmoothness = clamp(Math.round((baseSmooth - penaltyRate * 0.32) * 100), 25, 100);
    const leftRatio = Math.round((handRes.stats.left / lrTotal) * 100);

    return {
        hardCross,
        softCross,
        deepCrossMid,
        scatterHits,
        wideScatterHits,
        awkwardSameHand,
        highVelMoves,
        lockedSingleHits,
        handReversals,
        p90HandVel,
        flowSmoothness,
        leftRatio,
        rightRatio: 100 - leftRatio,
        timestamps,
    };
}

// ============================================================================
// 4. 核心譜面配置偵測與難度推估引擎
// ============================================================================

function computeWindowPeaks(arr, winSec, weightFn) {
    if (!arr || arr.length === 0) {
        return { max: 0, p95: 0, p85: 0, mean: 0, maxTime: 0 };
    }
    const vals = [];
    let j = 0;
    let sum = 0;
    let maxVal = -1;
    let maxTime = arr[0].time || 0;

    for (let i = 0; i < arr.length; i++) {
        sum += weightFn(arr[i]);
        while (arr[i].time - arr[j].time > winSec) {
            sum -= weightFn(arr[j]);
            j++;
        }
        const rate = sum / winSec;
        vals.push(rate);
        if (rate > maxVal) {
            maxVal = rate;
            maxTime = Math.max(0, (arr[i].time + arr[j].time) * 0.5);
        }
    }
    vals.sort((a, b) => a - b);
    return {
        max: vals[vals.length - 1] || 0,
        p95: vals[Math.floor(vals.length * 0.95)] || 0,
        p85: vals[Math.floor(vals.length * 0.85)] || 0,
        mean: vals.reduce((a, b) => a + b, 0) / vals.length,
        maxTime,
    };
}

function findBurstPeakTime(timestamps, fallbackTime = 0, winSec = 3.0) {
    if (!timestamps || timestamps.length === 0) return fallbackTime;
    let j = 0;
    let bestCount = 0;
    let bestTime = timestamps[0];
    for (let i = 0; i < timestamps.length; i++) {
        while (timestamps[i] - timestamps[j] > winSec) {
            j++;
        }
        const count = i - j + 1;
        if (count > bestCount) {
            bestCount = count;
            bestTime = (timestamps[i] + timestamps[j]) * 0.5;
        }
    }
    return bestTime;
}

/**
 * 分析唯讀譜面快照，輸出七大配置分數、貢獻度、時間軸強度分佈與推估難度。
 * 絕不修改輸入的 `notes` 或 `maidata` 物件。
 *
 * @param {Array<Object>} notes
 * @param {number} [chartDuration=0]
 * @param {Object|null} [maidata=null]
 * @param {number|string} [difficulty=5]
 * @returns {Object}
 */
export function analyzeChartPatterns(notes, chartDuration = 0, maidata = null, difficulty = 5) {
    const diffNum = Number(difficulty) || 5;
    const declaredRaw = maidata ? (maidata[`lv_${diffNum}`] ?? '') : '';
    const declaredStr = typeof declaredRaw === 'string' ? declaredRaw.trim() : String(declaredRaw || '').trim();
    const declaredNum = parseDeclaredLevel(declaredStr);

    if (!Array.isArray(notes) || notes.length === 0) {
        return {
            hasData: false,
            isShortDraft: false,
            difficulty: diffNum,
            slotName: DIFFICULTY_SLOT_NAMES[diffNum] || `LV${diffNum}`,
            declaredStr,
            declaredNum,
            constant: 0,
            levelLabel: '-',
            tierColor: '#94a3b8',
            activeDur: 0,
            totalDuration: Math.max(0, Number(chartDuration) || 0),
            counts: { tap: 0, hold: 0, slide: 0, touch: 0, break: 0, totalObjects: 0 },
            metrics: { avgNps: 0, peak2Nps: 0, nps5P95: 0, nps12P85: 0 },
            handSummary: {
                flowSmoothness: 100,
                flowTier: 'smooth',
                flowDelta: 0,
                leftRatio: 50,
                rightRatio: 50,
                hardCross: 0,
                softCross: 0,
                scatterHits: 0,
                awkwardSameHand: 0,
                p90HandVel: 0,
            },
            categories: PATTERN_CLASSES.map((c) => ({
                ...c,
                score: 0,
                grade: '-',
                contribution: 0,
                sharePct: 0,
                peakTime: 0,
                details: {},
            })),
            archetypes: [],
            timelineBins: [],
        };
    }

    const sorted = notes.filter((n) => n && !n.isMine).sort((a, b) => a.time - b.time);
    if (sorted.length === 0) {
        return analyzeChartPatterns([], chartDuration, maidata, difficulty);
    }

    const firstTime = sorted[0].time;
    const lastHitTime = sorted[sorted.length - 1].time;
    const spanDur = Math.max(0, lastHitTime - firstTime);
    const activeDur = Math.max(15, spanDur);
    const durMin = Math.max(0.5, activeDur / 60);
    const isShortDraft = spanDur < 12 || sorted.length < 20;

    // 依擊打時間聚類成同時點事件
    const events = [];
    for (const n of sorted) {
        const last = events[events.length - 1];
        if (last && Math.abs(n.time - last.time) <= 0.004) {
            last.notes.push(n);
        } else {
            events.push({ time: n.time, notes: [n] });
        }
    }

    let tapCount = 0;
    let holdCount = 0;
    let touchCount = 0;
    let slideStartCount = 0;
    let breakCount = 0;
    let wifiCount = 0;
    let multiSlideEvents = 0;
    let simultaneousCount = 0;
    let fastSlides = 0;
    let chainSlides = 0;

    const hitStream = [];
    const outerHits = [];
    const slideEvents = [];

    // 用於各配置峰值時間戳與時間軸分箱統計
    const timestampsByType = {
        burst: [],
        sweep: [],
        jack: [],
        displacement: [],
        starMatrix: [],
        tech: [],
    };

    let maxEndNoteTime = lastHitTime;

    for (const ev of events) {
        let triggersInEv = 0;
        let slidesInEv = 0;
        const outerPosInEv = [];
        let hasTouch = false;
        let hasBreak = false;

        for (const n of ev.notes) {
            if (n.isBreak) {
                breakCount++;
                hasBreak = true;
            }
            if (n.type === 'slide') {
                const dur = n.slideDuration || 0;
                const segEnd = n.time + (n.slideDelay || 0) + dur;
                if (segEnd > maxEndNoteTime) maxEndNoteTime = segEnd;
                if (!n.firstSlide) {
                    chainSlides++;
                }
                if (n.firstSlide) {
                    slideStartCount++;
                    slidesInEv++;
                    if (dur > 0 && dur <= 0.36) {
                        fastSlides++;
                    }
                    slideEvents.push({
                        time: n.time,
                        start: n.time + (n.slideDelay || 0),
                        end: segEnd,
                        pos: n.pos,
                        endPos: n.slideEnd,
                        type: n.slideType,
                    });
                    timestampsByType.starMatrix.push(n.time);
                    if (n.slideType === 'w') wifiCount++;
                }
            } else if (n.type === 'touch') {
                touchCount++;
                triggersInEv++;
                hasTouch = true;
                timestampsByType.tech.push(n.time);
                const holdEnd = n.time + (n.holdDuration || 0);
                if (holdEnd > maxEndNoteTime) maxEndNoteTime = holdEnd;
            } else if (n.type === 'hold') {
                holdCount++;
                triggersInEv++;
                outerPosInEv.push(n.pos);
                const holdEnd = n.time + (n.holdDuration || 0);
                if (holdEnd > maxEndNoteTime) maxEndNoteTime = holdEnd;
            } else {
                tapCount++;
                triggersInEv++;
                outerPosInEv.push(n.pos);
            }
        }

        if (triggersInEv >= 2) {
            simultaneousCount++;
            timestampsByType.tech.push(ev.time);
        }
        if (hasBreak && !hasTouch) {
            timestampsByType.tech.push(ev.time);
        }
        if (slidesInEv >= 2) {
            multiSlideEvents++;
            timestampsByType.starMatrix.push(ev.time);
        }

        if (triggersInEv > 0) {
            hitStream.push({
                time: ev.time,
                triggers: triggersInEv,
                outerPos: outerPosInEv,
                hasTouch,
                slidesInEv,
            });
        }
        if (outerPosInEv.length > 0) {
            outerHits.push({ time: ev.time, positions: outerPosInEv });
        }
    }

    const totalHits = tapCount + holdCount + touchCount;
    const totalObjects = totalHits + slideStartCount;
    const avgNps = (totalHits + slideStartCount * 0.5) / activeDur;

    const nps2 = computeWindowPeaks(hitStream, 2.0, (e) => e.triggers + e.slidesInEv * 0.5);
    const nps5 = computeWindowPeaks(hitStream, 5.0, (e) => e.triggers + e.slidesInEv * 0.5);
    const nps12 = computeWindowPeaks(hitStream, 12.0, (e) => e.triggers + e.slidesInEv * 0.5);

    // 偵測：縱連 / 掃鍵 / 爆發交互 / 錯位雙押
    let jackHits = 0;
    let fastJackHits = 0;
    let maxJackRun = 0;
    let curJackRun = 1;

    let sweepHits = 0;
    let sweepCwHits = 0;
    let sweepCcwHits = 0;
    let maxSweepRun = 0;
    let curSweepRun = 1;
    let curSweepDir = 0;

    let burstHits = 0;
    let fastTrillHits = 0;

    let displacedChords = 0;
    let wideFastJumps = 0;
    let fastAsymChords = 0;
    let chordSingleShifts = 0;

    let prevSingleOuter = null;
    let prevOuter = null;
    let prevChordPositions = null;
    let prevChordTime = -1;

    for (let i = 0; i < outerHits.length; i++) {
        const cur = outerHits[i];
        const dtPrev = prevOuter ? cur.time - prevOuter.time : 99;
        if (cur.positions.length === 1) {
            const p = cur.positions[0];
            if (prevOuter && prevOuter.positions.length >= 2 && dtPrev <= 0.15 && dtPrev > 0.01) {
                chordSingleShifts++;
                timestampsByType.displacement.push(cur.time);
            }
            if (prevSingleOuter) {
                const dt = cur.time - prevSingleOuter.time;
                const step = ringStep(prevSingleOuter.pos, p);
                const dist = Math.abs(step);

                if (step === 0 && dt <= 0.175 && dt > 0.01) {
                    curJackRun++;
                    if (curJackRun >= 3 || dt <= 0.125) {
                        jackHits++;
                        timestampsByType.jack.push(cur.time);
                        if (dt <= 0.125) fastJackHits++;
                    }
                    if (curJackRun > maxJackRun) maxJackRun = curJackRun;
                } else {
                    curJackRun = 1;
                }

                if ((step === 1 || step === -1) && dt <= 0.145 && dt > 0.01) {
                    if (curSweepDir === step) {
                        curSweepRun++;
                    } else {
                        curSweepDir = step;
                        curSweepRun = 2;
                    }
                    if (curSweepRun >= 4 || (curSweepRun >= 3 && dt <= 0.105)) {
                        sweepHits++;
                        if (step === 1) sweepCwHits++;
                        else sweepCcwHits++;
                        timestampsByType.sweep.push(cur.time);
                    }
                    if (curSweepRun > maxSweepRun) maxSweepRun = curSweepRun;
                } else {
                    curSweepDir = 0;
                    curSweepRun = 1;
                }

                if (dt <= 0.135 && dt > 0.01) {
                    burstHits++;
                    timestampsByType.burst.push(cur.time);
                    if (dt <= 0.095) fastTrillHits++;
                    if (dist >= 3 && step !== 4 && dt <= 0.13) {
                        wideFastJumps++;
                        timestampsByType.displacement.push(cur.time);
                    }
                }
            }
            prevSingleOuter = { time: cur.time, pos: p };
        } else {
            curJackRun = 1;
            curSweepRun = 1;
            curSweepDir = 0;
            prevSingleOuter = null;

            if (cur.positions.length === 2 && dtPrev <= 0.28 && dtPrev > 0.01) {
                const [a, b] = cur.positions;
                if (((a + b) % 8) !== 1 && ringDist(a, b) !== 4) {
                    fastAsymChords++;
                    timestampsByType.displacement.push(cur.time);
                }
            }
            if (prevChordPositions && cur.time - prevChordTime <= 0.24 && cur.time - prevChordTime > 0.01) {
                const same = cur.positions.length === prevChordPositions.length &&
                    cur.positions.every((pos) => prevChordPositions.includes(pos));
                if (!same) {
                    displacedChords++;
                    timestampsByType.displacement.push(cur.time);
                }
            }
            prevChordPositions = cur.positions;
            prevChordTime = cur.time;
        }
        prevOuter = cur;
    }

    // 壓鍵複合 (Hold Overlap)
    const holds = sorted.filter((n) => n.type === 'hold' && (n.holdDuration || 0) > 0.08);
    let holdOverlapNotes = 0;
    for (const h of holds) {
        const hStart = h.time + 0.02;
        const hEnd = h.time + h.holdDuration - 0.02;
        if (hEnd <= hStart) continue;
        for (const ev of events) {
            if (ev.time > hStart && ev.time < hEnd) {
                holdOverlapNotes++;
                timestampsByType.tech.push(ev.time);
            }
        }
    }

    // 星星並發重疊與星中擊打
    let slideOverlapPairs = 0;
    for (let i = 0; i < slideEvents.length; i++) {
        for (let j = i + 1; j < slideEvents.length; j++) {
            if (slideEvents[j].start < slideEvents[i].end - 0.02) {
                slideOverlapPairs++;
                timestampsByType.starMatrix.push(slideEvents[j].time);
            } else {
                break;
            }
        }
    }

    let tapDuringSlide = 0;
    for (const se of slideEvents) {
        for (const ev of hitStream) {
            if (ev.time > se.start + 0.02 && ev.time < se.end - 0.02) {
                tapDuringSlide++;
                timestampsByType.starMatrix.push(ev.time);
            }
        }
    }

    // 結合手順解析引擎：反手、散打、手順動線與流暢度
    const hk = analyzeHandKinematics(notes);
    timestampsByType.crossHand = hk.timestamps.crossHand;
    timestampsByType.scatter = hk.timestamps.scatter;
    timestampsByType.handFlow = hk.timestamps.handFlow;

    // 計算十大配置 0~10 分數（防膨脹飽和曲線 + 合理基準死區）
    const scores = {
        density: clamp(
            0.45 * satScore(Math.max(0, avgNps - 1.2), 4.2, 1.3) +
            0.35 * satScore(Math.max(0, nps12.p85 - 2.0), 6.2, 1.25) +
            0.20 * satScore(Math.max(0, totalObjects - 160), 680, 1.2),
            0,
            10
        ),
        burst: clamp(
            0.38 * satScore(Math.max(0, nps2.max - 6.0), 9.5, 1.3) +
            0.37 * satScore(burstHits / durMin, 75, 1.15) +
            0.25 * satScore(fastTrillHits / durMin, 38, 1.1),
            0,
            10
        ),
        scatter: clamp(
            0.58 * satScore(hk.scatterHits / durMin, 38, 1.15) +
            0.42 * satScore(hk.wideScatterHits / durMin, 14, 1.15),
            0,
            10
        ),
        sweep: clamp(
            0.68 * satScore(sweepHits / durMin, 28, 1.15) +
            0.32 * satScore(Math.max(0, maxSweepRun - 3), 7.5, 1.25),
            0,
            10
        ),
        jack: clamp(
            0.45 * satScore(jackHits / durMin, 20, 1.15) +
            0.35 * satScore(fastJackHits / durMin, 10, 1.1) +
            0.20 * satScore(Math.max(0, maxJackRun - 2), 4.0, 1.2),
            0,
            10
        ),
        displacement: clamp(
            0.45 * satScore((displacedChords + chordSingleShifts * 0.55) / durMin, 24, 1.2) +
            0.30 * satScore(wideFastJumps / durMin, 16, 1.2) +
            0.25 * satScore(fastAsymChords / durMin, 22, 1.25),
            0,
            10
        ),
        crossHand: clamp(
            0.46 * satScore(hk.hardCross / durMin, 8.5, 1.18) +
            0.34 * satScore(hk.softCross / durMin, 13.0, 1.2) +
            0.20 * satScore(Math.max(0, hk.deepCrossMid / durMin - 2.5), 14.0, 1.2),
            0,
            10
        ),
        handFlow: clamp(
            0.34 * satScore(hk.awkwardSameHand / durMin, 18, 1.2) +
            0.26 * satScore(hk.highVelMoves / durMin, 28, 1.2) +
            0.22 * satScore(hk.lockedSingleHits / durMin, 22, 1.2) +
            0.18 * satScore(Math.max(0, hk.p90HandVel - 3.6), 4.2, 1.25),
            0,
            10
        ),
        starMatrix: clamp(
            0.18 * satScore(Math.max(0, slideStartCount / durMin - 16), 34, 1.2) +
            0.28 * satScore(slideOverlapPairs / durMin, 9.5, 1.15) +
            0.22 * satScore(multiSlideEvents / durMin, 7.0, 1.15) +
            0.16 * satScore(tapDuringSlide / durMin, 9.0, 1.15) +
            0.16 * satScore(Math.max(0, (fastSlides + chainSlides * 0.8) / durMin - 4), 18, 1.2),
            0,
            10
        ),
        tech: clamp(
            0.46 * satScore(holdOverlapNotes / durMin, 15, 1.15) +
            0.34 * satScore(Math.max(0, touchCount / durMin - 6), 26, 1.2) +
            0.20 * satScore(Math.max(0, simultaneousCount / durMin - 32), 48, 1.2),
            0,
            10
        ),
    };

    const scoreList = PATTERN_CLASSES.map((c) => scores[c.key]).sort((a, b) => b - a);
    const top1 = scoreList[0] || 0;
    const top2 = ((scoreList[0] || 0) + (scoreList[1] || 0)) * 0.5;

    const contribRaw = {};
    let weightedSum = 0;
    for (const c of PATTERN_CLASSES) {
        const val = scores[c.key] * MODEL_WEIGHTS[c.key];
        contribRaw[c.key] = val;
        weightedSum += val;
    }

    // 結合主導配置綜效、手順流暢度（不順手度）與基礎節奏密度因子
    const awkwardness = (100 - hk.flowSmoothness) / 10;
    const flowDelta = Math.round(((awkwardness - 4.5) * MODEL_WEIGHTS.awkwardness) * 10) / 10;
    const flowTier = hk.flowSmoothness >= 65 ? 'smooth' : (hk.flowSmoothness >= 42 ? 'moderate' : 'awkward');

    const synergy =
        top1 * MODEL_WEIGHTS.top1 +
        top2 * MODEL_WEIGHTS.top2 +
        awkwardness * MODEL_WEIGHTS.awkwardness +
        Math.sqrt(Math.max(0, avgNps)) * MODEL_WEIGHTS.sqrtAvgNps +
        Math.sqrt(Math.max(0, nps5.p95)) * MODEL_WEIGHTS.sqrtNps5P95 +
        Math.log1p(slideStartCount / durMin) * MODEL_WEIGHTS.logSlideRate +
        Math.sqrt(Math.max(0, hk.p90HandVel)) * MODEL_WEIGHTS.sqrtP90Vel;

    const rawScore = MODEL_BIAS + weightedSum + synergy;
    const constant = Math.round(interpolateCalibratedLevel(rawScore) * 10) / 10;
    const levelLabel = formatLevelLabel(constant);
    const tierColor = getLevelTierColor(constant);

    const sortedByScore = [...PATTERN_CLASSES].sort((a, b) => scores[b.key] - scores[a.key]);
    const topKey = sortedByScore[0].key;
    const secondKey = sortedByScore[1].key;

    const peakTimes = {
        density: nps12.maxTime || nps5.maxTime || firstTime,
        burst: findBurstPeakTime(timestampsByType.burst, nps2.maxTime || firstTime, 2.5),
        scatter: findBurstPeakTime(timestampsByType.scatter, firstTime, 2.5),
        sweep: findBurstPeakTime(timestampsByType.sweep, firstTime, 3.0),
        jack: findBurstPeakTime(timestampsByType.jack, firstTime, 2.5),
        displacement: findBurstPeakTime(timestampsByType.displacement, firstTime, 3.0),
        crossHand: findBurstPeakTime(timestampsByType.crossHand, firstTime, 3.0),
        handFlow: findBurstPeakTime(timestampsByType.handFlow, firstTime, 3.0),
        starMatrix: findBurstPeakTime(timestampsByType.starMatrix, firstTime, 4.0),
        tech: findBurstPeakTime(timestampsByType.tech, firstTime, 3.5),
    };

    const detailsByClass = {
        density: {
            p85: nps12.p85.toFixed(1),
            tap: tapCount,
            hold: holdCount,
            slide: slideStartCount,
            touch: touchCount,
        },
        burst: {
            peak2: nps2.max.toFixed(1),
            burst: burstHits,
            trill: fastTrillHits,
        },
        scatter: {
            hits: hk.scatterHits,
            wide: hk.wideScatterHits,
        },
        sweep: {
            hits: sweepHits,
            run: maxSweepRun,
            cw: sweepCwHits,
            ccw: sweepCcwHits,
        },
        jack: {
            hits: jackHits,
            fast: fastJackHits,
            run: maxJackRun,
        },
        displacement: {
            disp: displacedChords + chordSingleShifts,
            jump: wideFastJumps,
            asym: fastAsymChords,
        },
        crossHand: {
            hard: hk.hardCross,
            soft: hk.softCross,
            deep: hk.deepCrossMid,
        },
        handFlow: {
            awk: hk.awkwardSameHand,
            fast: hk.highVelMoves,
            p90vel: hk.p90HandVel.toFixed(1),
        },
        starMatrix: {
            slides: slideStartCount,
            overlap: slideOverlapPairs,
            multi: multiSlideEvents,
            tapSlide: tapDuringSlide,
        },
        tech: {
            holdOv: holdOverlapNotes,
            touch: touchCount,
            sim: simultaneousCount,
            brk: breakCount,
        },
    };

    const totalPatternVisual = PATTERN_CLASSES.reduce(
        (s, c) => s + scores[c.key] * (c.key === 'density' ? 1.25 : 1.0),
        0
    );
    const categories = PATTERN_CLASSES.map((c) => {
        const sc = scores[c.key];
        let effContrib = contribRaw[c.key];
        if (c.key === topKey) effContrib += top1 * MODEL_WEIGHTS.top1 + top2 * MODEL_WEIGHTS.top2 * 0.5;
        if (c.key === secondKey) effContrib += top2 * MODEL_WEIGHTS.top2 * 0.5;
        if (c.key === 'density') effContrib += Math.sqrt(Math.max(0, nps5.p95)) * MODEL_WEIGHTS.sqrtNps5P95;
        const visualShare = sc * (c.key === 'density' ? 1.25 : 1.0);
        const sharePct = totalPatternVisual <= 0.001
            ? (c.key === 'density' ? 100 : 0)
            : Math.round((visualShare / totalPatternVisual) * 100);
        return {
            ...c,
            score: Math.round(sc * 10) / 10,
            grade: getScoreGrade(sc),
            contribution: Math.round(effContrib * 100) / 100,
            sharePct,
            peakTime: peakTimes[c.key],
            details: detailsByClass[c.key],
        };
    });

    // 主導配置標籤（排除單純基礎物量，優先挑出顯著特色配置）
    const archetypes = [...categories]
        .filter((c) => c.score >= 2.0)
        .sort((a, b) => {
            const aBonus = a.key === 'density' ? -0.6 : 0;
            const bBonus = b.key === 'density' ? -0.6 : 0;
            return (b.score + bBonus) - (a.score + aBonus);
        })
        .slice(0, 3)
        .map((c) => c.key);

    // 建立 48 格全曲配置強度時間軸
    const totalDuration = Math.max(Number(chartDuration) || 0, maxEndNoteTime, lastHitTime + 1, 1);
    const binCount = 48;
    const binDur = totalDuration / binCount;
    const bins = Array.from({ length: binCount }, (_, idx) => ({
        index: idx,
        start: idx * binDur,
        end: (idx + 1) * binDur,
        hits: 0,
        byType: {
            density: 0,
            burst: 0,
            scatter: 0,
            sweep: 0,
            jack: 0,
            displacement: 0,
            crossHand: 0,
            handFlow: 0,
            starMatrix: 0,
            tech: 0,
        },
        nps: 0,
        dominantKey: 'density',
        color: '#38bdf8',
    }));

    for (const ev of hitStream) {
        const idx = clamp(Math.floor(ev.time / binDur), 0, binCount - 1);
        bins[idx].hits += ev.triggers + ev.slidesInEv * 0.5;
        bins[idx].byType.density += ev.triggers * 0.6;
    }
    for (const typeKey of ['burst', 'scatter', 'sweep', 'jack', 'displacement', 'crossHand', 'handFlow', 'starMatrix', 'tech']) {
        const weight = typeKey === 'sweep' || typeKey === 'jack' || typeKey === 'crossHand' ? 1.8 : 1.35;
        for (const t of timestampsByType[typeKey]) {
            const idx = clamp(Math.floor(t / binDur), 0, binCount - 1);
            bins[idx].byType[typeKey] += weight;
        }
    }

    let peakBinNps = 0.001;
    for (const b of bins) {
        b.nps = b.hits / Math.max(0.25, binDur);
        if (b.nps > peakBinNps) peakBinNps = b.nps;
        let dom = 'density';
        let domVal = -1;
        for (const c of PATTERN_CLASSES) {
            if (b.byType[c.key] > domVal) {
                domVal = b.byType[c.key];
                dom = c.key;
            }
        }
        const meta = PATTERN_CLASSES.find((c) => c.key === dom);
        b.dominantKey = dom;
        b.color = meta ? meta.color : '#38bdf8';
    }
    for (const b of bins) {
        b.norm = b.hits === 0 ? 0.05 : clamp(b.nps / peakBinNps, 0.12, 1.0);
    }

    return {
        hasData: true,
        isShortDraft,
        difficulty: diffNum,
        slotName: DIFFICULTY_SLOT_NAMES[diffNum] || `LV${diffNum}`,
        declaredStr,
        declaredNum,
        constant,
        levelLabel,
        tierColor,
        activeDur,
        totalDuration,
        counts: {
            tap: tapCount,
            hold: holdCount,
            slide: slideStartCount,
            touch: touchCount,
            break: breakCount,
            wifi: wifiCount,
            totalObjects,
        },
        metrics: {
            avgNps: Math.round(avgNps * 10) / 10,
            peak2Nps: Math.round(nps2.max * 10) / 10,
            nps5P95: Math.round(nps5.p95 * 10) / 10,
            nps12P85: Math.round(nps12.p85 * 10) / 10,
        },
        handSummary: {
            flowSmoothness: hk.flowSmoothness,
            flowTier,
            flowDelta,
            leftRatio: hk.leftRatio,
            rightRatio: hk.rightRatio,
            hardCross: hk.hardCross,
            softCross: hk.softCross,
            scatterHits: hk.scatterHits,
            awkwardSameHand: hk.awkwardSameHand,
            p90HandVel: Math.round(hk.p90HandVel * 10) / 10,
        },
        categories,
        archetypes,
        timelineBins: bins,
    };
}

// ============================================================================
// 5. Shadow DOM 視覺化面板樣式（無雷達圖：類圖 + 構成條 + 時間軸）
// ============================================================================

const SHADOW_STYLES = `
:host {
    display: block;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft JhengHei", "PingFang TC", sans-serif;
    color: #f1f5f9;
    user-select: none;
    -webkit-font-smoothing: antialiased;
}
* {
    box-sizing: border-box;
}
.pi-shell {
    position: fixed;
    z-index: 1;
    background: rgba(15, 23, 42, 0.92);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    border: 1px solid rgba(148, 163, 184, 0.24);
    border-radius: 14px;
    box-shadow: 0 14px 36px rgba(0, 0, 0, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.07);
    overflow: hidden;
    transition: opacity 0.16s ease, box-shadow 0.16s ease;
}
.pi-shell.is-hidden {
    display: none;
}
.pi-pill {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 11px;
    cursor: grab;
}
.pi-pill:active {
    cursor: grabbing;
}
.pi-pill-badge {
    font-size: 13px;
    font-weight: 800;
    padding: 2px 8px;
    border-radius: 999px;
    color: #fff;
    letter-spacing: 0.3px;
}
.pi-pill-tags {
    display: flex;
    gap: 4px;
    align-items: center;
}
.pi-pill-tag {
    font-size: 11px;
    padding: 2px 6px;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.08);
    color: #cbd5e1;
}
.pi-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 9px 12px;
    background: rgba(30, 41, 59, 0.85);
    border-bottom: 1px solid rgba(148, 163, 184, 0.16);
    cursor: grab;
    touch-action: none;
}
.pi-header:active {
    cursor: grabbing;
}
.pi-header-left {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
}
.pi-title {
    font-size: 12.5px;
    font-weight: 700;
    color: #f8fafc;
    white-space: nowrap;
}
.pi-slot-badge {
    font-size: 10px;
    font-weight: 700;
    padding: 1px 6px;
    border-radius: 5px;
    background: rgba(168, 85, 247, 0.22);
    border: 1px solid rgba(168, 85, 247, 0.45);
    color: #e9d5ff;
}
.pi-actions {
    display: flex;
    align-items: center;
    gap: 4px;
}
.pi-icon-btn {
    border: none;
    background: rgba(255, 255, 255, 0.07);
    color: #cbd5e1;
    width: 24px;
    height: 24px;
    border-radius: 6px;
    cursor: pointer;
    font-size: 12px;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: background 0.14s ease, color 0.14s ease;
}
.pi-icon-btn:hover {
    background: rgba(255, 255, 255, 0.16);
    color: #ffffff;
}
.pi-body {
    padding: 10px 12px 12px;
    max-height: calc(100vh - 120px);
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 10px;
}
.pi-body::-webkit-scrollbar {
    width: 5px;
}
.pi-body::-webkit-scrollbar-thumb {
    background: rgba(148, 163, 184, 0.35);
    border-radius: 999px;
}
.pi-verdict {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 9px 10px;
    border-radius: 10px;
    background: rgba(30, 41, 59, 0.62);
    border: 1px solid rgba(148, 163, 184, 0.14);
}
.pi-lv-ring {
    width: 64px;
    height: 64px;
    border-radius: 12px;
    border: 2px solid #a855f7;
    background: rgba(15, 23, 42, 0.72);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
}
.pi-lv-const {
    font-size: 21px;
    font-weight: 800;
    line-height: 1.05;
    letter-spacing: -0.5px;
}
.pi-lv-badge {
    font-size: 10px;
    font-weight: 700;
    color: #cbd5e1;
    margin-top: 2px;
}
.pi-verdict-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 5px;
}
.pi-verdict-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    font-size: 11px;
    color: #94a3b8;
}
.pi-declared-pill {
    font-size: 10.5px;
    padding: 1px 6px;
    border-radius: 5px;
    background: rgba(56, 189, 248, 0.14);
    border: 1px solid rgba(56, 189, 248, 0.3);
    color: #bae6fd;
    white-space: nowrap;
}
.pi-arch-row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
}
.pi-arch-chip {
    font-size: 10.5px;
    font-weight: 600;
    padding: 2px 7px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.12);
    color: #f8fafc;
}
.pi-stats-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    font-size: 10.5px;
    color: #94a3b8;
}
.pi-flow-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 6px 9px;
    border-radius: 8px;
    background: rgba(30, 41, 59, 0.56);
    border: 1px solid rgba(148, 163, 184, 0.14);
    font-size: 10.5px;
}
.pi-flow-pill {
    font-weight: 700;
    padding: 1.5px 7px;
    border-radius: 999px;
    background: rgba(45, 212, 191, 0.16);
    color: #5eead4;
    white-space: nowrap;
}
.pi-flow-meta {
    display: flex;
    align-items: center;
    gap: 8px;
    color: #cbd5e1;
    white-space: nowrap;
}
.pi-section-title {
    font-size: 10.5px;
    font-weight: 700;
    color: #94a3b8;
    letter-spacing: 0.4px;
    margin-bottom: 4px;
}
.pi-contrib-bar {
    height: 9px;
    border-radius: 999px;
    overflow: hidden;
    display: flex;
    background: rgba(15, 23, 42, 0.8);
    border: 1px solid rgba(148, 163, 184, 0.16);
}
.pi-contrib-seg {
    height: 100%;
    transition: width 0.2s ease;
}
.pi-contrib-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 10px;
    margin-top: 5px;
}
.pi-legend-item {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 10px;
    color: #cbd5e1;
}
.pi-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex-shrink: 0;
}
.pi-class-grid {
    display: flex;
    flex-direction: column;
    gap: 6px;
}
.pi-class-card {
    padding: 7px 9px;
    border-radius: 8px;
    background: rgba(30, 41, 59, 0.56);
    border: 1px solid rgba(148, 163, 184, 0.13);
    border-left-width: 3px;
    display: flex;
    flex-direction: column;
    gap: 5px;
}
.pi-class-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
}
.pi-class-name-wrap {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
}
.pi-class-name {
    font-size: 12px;
    font-weight: 700;
    color: #f8fafc;
}
.pi-class-right {
    display: flex;
    align-items: center;
    gap: 6px;
}
.pi-class-score {
    font-size: 12px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
}
.pi-grade-pill {
    font-size: 10px;
    font-weight: 800;
    padding: 1px 5px;
    border-radius: 4px;
    min-width: 20px;
    text-align: center;
    background: rgba(255, 255, 255, 0.1);
    color: #f8fafc;
}
.pi-meter {
    display: grid;
    grid-template-columns: repeat(10, 1fr);
    gap: 2.5px;
    height: 6px;
}
.pi-meter-cell {
    border-radius: 2px;
    background: rgba(148, 163, 184, 0.16);
}
.pi-class-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
}
.pi-class-attr {
    font-size: 10px;
    color: #94a3b8;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.pi-peak-btn {
    border: 1px solid rgba(148, 163, 184, 0.22);
    background: rgba(15, 23, 42, 0.65);
    color: #cbd5e1;
    font-size: 10px;
    padding: 1px 6px;
    border-radius: 5px;
    cursor: pointer;
    flex-shrink: 0;
    transition: background 0.12s ease, color 0.12s ease;
}
.pi-peak-btn:hover {
    background: rgba(56, 189, 248, 0.2);
    color: #ffffff;
}
.pi-timeline-box {
    padding: 7px 9px;
    border-radius: 8px;
    background: rgba(30, 41, 59, 0.56);
    border: 1px solid rgba(148, 163, 184, 0.13);
}
.pi-timeline-bars {
    position: relative;
    height: 38px;
    display: flex;
    align-items: flex-end;
    gap: 1.5px;
    cursor: pointer;
    padding-top: 4px;
}
.pi-tl-bar {
    flex: 1;
    min-width: 2px;
    border-radius: 2px 2px 0 0;
    opacity: 0.88;
    transition: opacity 0.1s ease;
}
.pi-tl-bar:hover {
    opacity: 1;
}
.pi-playhead {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    background: #ffffff;
    box-shadow: 0 0 6px rgba(255, 255, 255, 0.9);
    pointer-events: none;
    left: 0%;
}
.pi-timeline-axis {
    display: flex;
    justify-content: space-between;
    font-size: 9.5px;
    color: #64748b;
    margin-top: 3px;
}
.pi-empty {
    padding: 18px 10px;
    text-align: center;
    color: #94a3b8;
}
.pi-empty-title {
    font-size: 13px;
    font-weight: 700;
    color: #e2e8f0;
    margin-bottom: 4px;
}
.pi-empty-hint {
    font-size: 11px;
    line-height: 1.45;
}
`;

// ============================================================================
// 6. 擴充程式進入點與生命週期管理
// ============================================================================

function getLocale() {
    if (typeof navigator !== 'undefined' && navigator.language) {
        const lang = navigator.language.toLowerCase();
        if (lang.startsWith('zh-cn') || lang.startsWith('zh-sg') || lang.includes('hans')) return 'zh-CN';
        if (lang.startsWith('zh')) return 'zh-TW';
        if (lang.startsWith('ja')) return 'ja';
        if (lang.startsWith('en')) return 'en';
    }
    return 'zh-TW';
}

function interpolateTemplate(str, params = {}) {
    return String(str).replace(/\{(\w+)\}/g, (_, key) => (params[key] !== undefined ? String(params[key]) : `{${key}}`));
}

export function activate(ctx) {
    if (ctx.i18n && typeof ctx.i18n.registerTranslations === 'function') {
        ctx.i18n.registerTranslations(I18N_MESSAGES);
    }

    const fallbackLocale = getLocale();
    const tr = (key, params = {}) => {
        if (ctx.i18n && typeof ctx.i18n.t === 'function') {
            const val = ctx.i18n.t(key, params);
            if (val && val !== `ext.${ctx.extensionId}.${key}`) return val;
        }
        const dict = I18N_MESSAGES[fallbackLocale] || I18N_MESSAGES['zh-TW'];
        return interpolateTemplate(dict[key] ?? key, params);
    };

    const loadSettings = () => {
        const fromPopover = ctx.ui && typeof ctx.ui.getSettings === 'function'
            ? ctx.ui.getSettings(SETTINGS_SCHEMA)
            : {};
        const fromStorage = ctx.storage ? ctx.storage.get(EXT_SETTINGS_STORAGE_KEY, null) : null;
        return {
            ...DEFAULT_SETTINGS,
            ...(fromPopover || {}),
            ...(fromStorage && typeof fromStorage === 'object' ? fromStorage : {}),
        };
    };

    let extSettings = loadSettings();
    let widgetPos = (ctx.storage && ctx.storage.get(EXT_WIDGET_STATE_KEY, null)) || { x: null, y: 58 };
    let currentAnalysis = analyzeChartPatterns([], 0, null, 5);
    let playheadEl = null;
    let rafId = null;
    let isPlaying = false;
    let isDisposed = false;

    const widthMap = {
        compact: 316,
        normal: 360,
        wide: 412,
    };

    // 建立受控浮動元件與 Shadow DOM
    const widget = ctx.ui && typeof ctx.ui.createFloatingWidget === 'function'
        ? ctx.ui.createFloatingWidget({ id: 'pattern-indicator', position: 'floating' })
        : null;

    let shellEl = null;
    let shadowRoot = null;

    if (widget && widget.element && typeof widget.element.attachShadow === 'function') {
        shadowRoot = widget.element.attachShadow({ mode: 'open' });
        const styleEl = document.createElement('style');
        styleEl.textContent = SHADOW_STYLES;
        shellEl = document.createElement('div');
        shellEl.className = 'pi-shell';
        shadowRoot.append(styleEl, shellEl);
    }

    const getPanelWidth = () => {
        if (extSettings.collapsed) return 'auto';
        const px = widthMap[extSettings.panelWidth] || 360;
        if (typeof window !== 'undefined') {
            return `${Math.min(px, Math.max(260, window.innerWidth - 24))}px`;
        }
        return `${px}px`;
    };

    const applyShellPositionAndStyle = () => {
        if (!shellEl) return;
        shellEl.classList.toggle('is-hidden', !extSettings.visible);
        shellEl.style.opacity = String(clamp(Number(extSettings.opacity) || 0.94, 0.4, 1));
        shellEl.style.width = getPanelWidth();

        if (typeof window !== 'undefined' && widgetPos && typeof widgetPos.x === 'number' && typeof widgetPos.y === 'number') {
            const maxX = Math.max(8, window.innerWidth - 180);
            const maxY = Math.max(8, window.innerHeight - 60);
            const cx = clamp(widgetPos.x, 8, maxX);
            const cy = clamp(widgetPos.y, 8, maxY);
            shellEl.style.left = `${cx}px`;
            shellEl.style.top = `${cy}px`;
            shellEl.style.right = 'auto';
        } else {
            shellEl.style.left = 'auto';
            shellEl.style.right = '14px';
            shellEl.style.top = `${clamp(Number(widgetPos?.y) || 58, 8, 240)}px`;
        }
    };

    const attachDragBehavior = (handleEl) => {
        if (!handleEl || !shellEl || typeof window === 'undefined') return;
        let dragging = false;
        let startX = 0;
        let startY = 0;
        let origLeft = 0;
        let origTop = 0;

        const onMove = (ev) => {
            if (!dragging) return;
            const dx = ev.clientX - startX;
            const dy = ev.clientY - startY;
            const rect = shellEl.getBoundingClientRect();
            const maxX = Math.max(8, window.innerWidth - rect.width - 8);
            const maxY = Math.max(8, window.innerHeight - 44);
            widgetPos = {
                x: clamp(origLeft + dx, 8, maxX),
                y: clamp(origTop + dy, 8, maxY),
            };
            shellEl.style.left = `${widgetPos.x}px`;
            shellEl.style.top = `${widgetPos.y}px`;
            shellEl.style.right = 'auto';
        };

        const onUp = () => {
            if (!dragging) return;
            dragging = false;
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            if (ctx.storage) {
                ctx.storage.set(EXT_WIDGET_STATE_KEY, widgetPos);
            }
        };

        handleEl.addEventListener('pointerdown', (ev) => {
            if (ev.target && ev.target.closest && ev.target.closest('button')) return;
            dragging = true;
            const rect = shellEl.getBoundingClientRect();
            startX = ev.clientX;
            startY = ev.clientY;
            origLeft = rect.left;
            origTop = rect.top;
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
        });
    };

    const seekToTime = (sec) => {
        if (ctx.playback && typeof ctx.playback.seek === 'function') {
            ctx.playback.seek(sec);
            updatePlayhead();
        }
    };

    const updatePlayhead = () => {
        if (!playheadEl || !currentAnalysis.hasData || !ctx.playback) return;
        const st = ctx.playback.getState();
        const curTime = Number(st?.globalTime ?? st?.realTime ?? 0);
        const pct = clamp((curTime / Math.max(0.01, currentAnalysis.totalDuration)) * 100, 0, 100);
        playheadEl.style.left = `${pct.toFixed(2)}%`;
    };

    const stopPlaybackLoop = () => {
        if (rafId !== null && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
    };

    const startPlaybackLoop = () => {
        stopPlaybackLoop();
        if (!isPlaying || isDisposed || !extSettings.visible || extSettings.collapsed) return;
        if (typeof requestAnimationFrame !== 'function') return;
        const tick = () => {
            if (!isPlaying || isDisposed) {
                rafId = null;
                return;
            }
            updatePlayhead();
            rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
    };

    const makeEl = (tag, className, textContent = null) => {
        const el = document.createElement(tag);
        if (className) el.className = className;
        if (textContent !== null && textContent !== undefined) el.textContent = String(textContent);
        return el;
    };

    const saveSettings = (next) => {
        extSettings = { ...extSettings, ...next };
        if (ctx.storage) {
            ctx.storage.set(EXT_SETTINGS_STORAGE_KEY, extSettings);
        }
    };

    const renderWidget = () => {
        if (!shellEl) return;
        shellEl.textContent = '';
        playheadEl = null;
        applyShellPositionAndStyle();

        const data = currentAnalysis;

        // 精簡膠囊模式
        if (extSettings.collapsed) {
            const pill = makeEl('div', 'pi-pill');
            const badge = makeEl(
                'span',
                'pi-pill-badge',
                data.hasData ? `Lv.${data.levelLabel} (${data.constant.toFixed(1)})` : 'Lv.-'
            );
            badge.style.background = data.tierColor;

            const tagsWrap = makeEl('div', 'pi-pill-tags');
            if (data.hasData && data.archetypes.length > 0) {
                for (const key of data.archetypes.slice(0, 2)) {
                    tagsWrap.appendChild(makeEl('span', 'pi-pill-tag', tr(`class_${key}`)));
                }
            } else {
                tagsWrap.appendChild(makeEl('span', 'pi-pill-tag', tr('panelTitle')));
            }

            const expandBtn = makeEl('button', 'pi-icon-btn', '▾');
            expandBtn.type = 'button';
            expandBtn.title = tr('btnExpand');
            expandBtn.addEventListener('click', () => {
                saveSettings({ collapsed: false });
                renderWidget();
                startPlaybackLoop();
            });

            pill.append(badge, tagsWrap, expandBtn);
            attachDragBehavior(pill);
            shellEl.appendChild(pill);
            return;
        }

        // 展開完整分類類圖面板
        const header = makeEl('div', 'pi-header');
        const hLeft = makeEl('div', 'pi-header-left');
        hLeft.appendChild(makeEl('span', 'pi-title', tr('panelTitle')));
        if (data.hasData) {
            hLeft.appendChild(makeEl('span', 'pi-slot-badge', data.slotName));
        }

        const actions = makeEl('div', 'pi-actions');
        const btnSettings = makeEl('button', 'pi-icon-btn', '⚙');
        btnSettings.type = 'button';
        btnSettings.title = tr('btnSettings');
        btnSettings.addEventListener('click', () => openSettingsPopover(btnSettings));

        const btnCollapse = makeEl('button', 'pi-icon-btn', '−');
        btnCollapse.type = 'button';
        btnCollapse.title = tr('btnCollapse');
        btnCollapse.addEventListener('click', () => {
            saveSettings({ collapsed: true });
            stopPlaybackLoop();
            renderWidget();
        });

        const btnHide = makeEl('button', 'pi-icon-btn', '×');
        btnHide.type = 'button';
        btnHide.title = tr('btnHide');
        btnHide.addEventListener('click', () => {
            saveSettings({ visible: false });
            stopPlaybackLoop();
            applyShellPositionAndStyle();
        });

        actions.append(btnSettings, btnCollapse, btnHide);
        header.append(hLeft, actions);
        attachDragBehavior(header);

        const body = makeEl('div', 'pi-body');

        if (!data.hasData) {
            const empty = makeEl('div', 'pi-empty');
            empty.append(
                makeEl('div', 'pi-empty-title', tr('noChartTitle')),
                makeEl('div', 'pi-empty-hint', tr('noChartHint'))
            );
            body.appendChild(empty);
            shellEl.append(header, body);
            return;
        }

        // 1. 整體難度判斷區塊
        const verdict = makeEl('div', 'pi-verdict');
        const ring = makeEl('div', 'pi-lv-ring');
        ring.style.borderColor = data.tierColor;
        const constEl = makeEl('div', 'pi-lv-const', data.constant.toFixed(1));
        constEl.style.color = data.tierColor;
        ring.append(constEl, makeEl('div', 'pi-lv-badge', `Lv.${data.levelLabel}`));

        const vInfo = makeEl('div', 'pi-verdict-info');
        const vTop = makeEl('div', 'pi-verdict-top');
        vTop.appendChild(makeEl('span', '', tr('estLabel')));
        if (data.declaredStr) {
            const delta = data.declaredNum !== null ? (data.constant - data.declaredNum) : null;
            const deltaTxt = delta !== null ? ` (${delta >= 0 ? '+' : ''}${delta.toFixed(1)})` : '';
            vTop.appendChild(makeEl('span', 'pi-declared-pill', `${tr('declaredLabel')} ${data.declaredStr}${deltaTxt}`));
        }

        const archRow = makeEl('div', 'pi-arch-row');
        if (data.isShortDraft) {
            archRow.appendChild(makeEl('span', 'pi-arch-chip', tr('archShortDraft')));
        }
        if (data.archetypes.length === 0) {
            archRow.appendChild(makeEl('span', 'pi-arch-chip', tr('archBalanced')));
        } else {
            for (const key of data.archetypes) {
                const catMeta = PATTERN_CLASSES.find((c) => c.key === key);
                const chip = makeEl('span', 'pi-arch-chip', tr(`class_${key}`));
                if (catMeta) {
                    chip.style.borderColor = `${catMeta.color}66`;
                    chip.style.color = catMeta.color;
                }
                archRow.appendChild(chip);
            }
        }

        const statsRow = makeEl('div', 'pi-stats-row');
        statsRow.append(
            makeEl('span', '', tr('statObjects', { count: data.counts.totalObjects })),
            makeEl('span', '', tr('statAvgNps', { nps: data.metrics.avgNps })),
            makeEl('span', '', tr('statPeakNps', { nps: data.metrics.peak2Nps })),
            makeEl('span', '', tr('statDuration', { dur: formatTime(data.totalDuration) }))
        );

        vInfo.append(vTop, archRow, statsRow);
        verdict.append(ring, vInfo);
        body.appendChild(verdict);

        // 1.5 手順流暢度與左右手比例列
        if (data.handSummary) {
            const hs = data.handSummary;
            const flowRow = makeEl('div', 'pi-flow-row');
            const tierColors = {
                smooth: { bg: 'rgba(52, 211, 153, 0.16)', fg: '#6ee7b7', key: 'flowSmooth' },
                moderate: { bg: 'rgba(251, 191, 36, 0.16)', fg: '#fcd34d', key: 'flowModerate' },
                awkward: { bg: 'rgba(248, 113, 113, 0.18)', fg: '#fca5a5', key: 'flowAwkward' },
            };
            const tc = tierColors[hs.flowTier] || tierColors.moderate;
            const flowPill = makeEl(
                'span',
                'pi-flow-pill',
                `${tr('flowLabel')} ${hs.flowSmoothness}% · ${tr(tc.key)}`
            );
            flowPill.style.background = tc.bg;
            flowPill.style.color = tc.fg;

            const flowMeta = makeEl('div', 'pi-flow-meta');
            flowMeta.appendChild(makeEl('span', '', tr('handBalance', { left: hs.leftRatio, right: hs.rightRatio })));
            if (hs.flowDelta !== 0) {
                const deltaStr = `${hs.flowDelta > 0 ? '+' : ''}${hs.flowDelta.toFixed(1)}`;
                flowMeta.appendChild(makeEl('span', '', tr('flowAdjust', { delta: deltaStr })));
            }

            flowRow.append(flowPill, flowMeta);
            body.appendChild(flowRow);
        }

        // 2. 難度構成比例堆疊條
        const contribWrap = makeEl('div');
        contribWrap.appendChild(makeEl('div', 'pi-section-title', tr('contributionTitle')));
        const bar = makeEl('div', 'pi-contrib-bar');
        const legend = makeEl('div', 'pi-contrib-legend');
        const sortedCats = [...data.categories].sort((a, b) => b.sharePct - a.sharePct);

        for (const cat of sortedCats) {
            if (cat.sharePct <= 0) continue;
            const seg = makeEl('div', 'pi-contrib-seg');
            seg.style.width = `${cat.sharePct}%`;
            seg.style.background = cat.color;
            seg.title = `${tr(`class_${cat.key}`)}: ${cat.sharePct}%`;
            bar.appendChild(seg);

            if (cat.sharePct >= 6) {
                const item = makeEl('span', 'pi-legend-item');
                const dot = makeEl('span', 'pi-dot');
                dot.style.background = cat.color;
                item.append(dot, document.createTextNode(`${tr(`class_${cat.key}`)} ${cat.sharePct}%`));
                legend.appendChild(item);
            }
        }
        contribWrap.append(bar, legend);
        body.appendChild(contribWrap);

        // 3. 七大配置分類類圖卡片
        const taxWrap = makeEl('div');
        taxWrap.appendChild(makeEl('div', 'pi-section-title', tr('taxonomyTitle')));
        const grid = makeEl('div', 'pi-class-grid');

        for (const cat of data.categories) {
            const card = makeEl('div', 'pi-class-card');
            card.style.borderLeftColor = cat.color;

            const head = makeEl('div', 'pi-class-head');
            const nameWrap = makeEl('div', 'pi-class-name-wrap');
            const dot = makeEl('span', 'pi-dot');
            dot.style.background = cat.color;
            nameWrap.append(dot, makeEl('span', 'pi-class-name', tr(`class_${cat.key}`)));

            const right = makeEl('div', 'pi-class-right');
            const scoreEl = makeEl('span', 'pi-class-score', cat.score.toFixed(1));
            scoreEl.style.color = cat.score >= 3.5 ? cat.color : '#cbd5e1';
            const gradeEl = makeEl('span', 'pi-grade-pill', cat.grade);
            if (cat.grade === 'S+' || cat.grade === 'S') {
                gradeEl.style.background = `${cat.color}33`;
                gradeEl.style.color = cat.color;
            }
            right.append(scoreEl, gradeEl);
            head.append(nameWrap, right);

            // 10 格分段指示條
            const meter = makeEl('div', 'pi-meter');
            const litCells = Math.round(cat.score);
            for (let i = 0; i < 10; i++) {
                const cell = makeEl('div', 'pi-meter-cell');
                if (i < litCells) {
                    cell.style.background = cat.color;
                    cell.style.opacity = String(0.55 + (i / 10) * 0.45);
                }
                meter.appendChild(cell);
            }

            card.append(head, meter);

            if (extSettings.showClassDetails) {
                const foot = makeEl('div', 'pi-class-foot');
                const attrKey = `attr${cat.key.charAt(0).toUpperCase()}${cat.key.slice(1)}`;
                const attrEl = makeEl('span', 'pi-class-attr', tr(attrKey, cat.details));
                foot.appendChild(attrEl);

                if (cat.score >= 0.5 && ctx.playback && typeof ctx.playback.seek === 'function') {
                    const peakBtn = makeEl('button', 'pi-peak-btn', tr('peakJump', { time: formatTime(cat.peakTime) }));
                    peakBtn.type = 'button';
                    peakBtn.addEventListener('click', () => seekToTime(cat.peakTime));
                    foot.appendChild(peakBtn);
                }
                card.appendChild(foot);
            }

            grid.appendChild(card);
        }

        taxWrap.appendChild(grid);
        body.appendChild(taxWrap);

        // 4. 全曲配置強度時間軸
        if (extSettings.showTimeline && data.timelineBins.length > 0) {
            const tlBox = makeEl('div', 'pi-timeline-box');
            tlBox.appendChild(makeEl('div', 'pi-section-title', tr('timelineTitle')));

            const barsWrap = makeEl('div', 'pi-timeline-bars');
            for (const bin of data.timelineBins) {
                const barEl = makeEl('div', 'pi-tl-bar');
                barEl.style.height = `${Math.round(bin.norm * 100)}%`;
                barEl.style.background = bin.color;
                barEl.title = `${formatTime(bin.start)} · ${tr(`class_${bin.dominantKey}`)} (${bin.nps.toFixed(1)}/s)`;
                barEl.addEventListener('click', () => seekToTime((bin.start + bin.end) * 0.5));
                barsWrap.appendChild(barEl);
            }

            playheadEl = makeEl('div', 'pi-playhead');
            barsWrap.appendChild(playheadEl);

            const axis = makeEl('div', 'pi-timeline-axis');
            axis.append(
                makeEl('span', '', '0:00'),
                makeEl('span', '', formatTime(data.totalDuration * 0.5)),
                makeEl('span', '', formatTime(data.totalDuration))
            );

            tlBox.append(barsWrap, axis);
            body.appendChild(tlBox);
            updatePlayhead();
        }

        shellEl.append(header, body);
    };

    const refreshAnalysis = () => {
        const snap = ctx.chart ? ctx.chart.getSnapshot() : null;
        const notes = snap?.notes || [];
        const duration = snap?.duration || (ctx.playback ? ctx.playback.getDuration() : 0);
        currentAnalysis = analyzeChartPatterns(notes, duration, snap?.maidata || null, snap?.difficulty ?? 5);
        renderWidget();
    };

    const openSettingsPopover = (anchorEl = null) => {
        if (!ctx.ui || typeof ctx.ui.openPopover !== 'function') return;
        ctx.ui.openPopover({
            title: tr('popoverTitle'),
            schema: SETTINGS_SCHEMA,
            anchorEl,
            onChange: (_key, _val, allValues) => {
                saveSettings(allValues);
                renderWidget();
                if (isPlaying) startPlaybackLoop();
                else stopPlaybackLoop();
            },
        });
    };

    const togglePanel = () => {
        const nextVisible = !extSettings.visible;
        saveSettings({ visible: nextVisible });
        applyShellPositionAndStyle();
        if (nextVisible) startPlaybackLoop();
        else stopPlaybackLoop();
        if (ctx.ui && typeof ctx.ui.toast === 'function') {
            ctx.ui.toast({
                content: tr(nextVisible ? 'toastShown' : 'toastHidden'),
                type: 'info',
                timeout: 1500,
            });
        }
    };

    const toggleCollapse = () => {
        saveSettings({ visible: true, collapsed: !extSettings.collapsed });
        renderWidget();
        if (!extSettings.collapsed) startPlaybackLoop();
        else stopPlaybackLoop();
    };

    const showSummaryToast = () => {
        if (!currentAnalysis.hasData) {
            refreshAnalysis();
        }
        if (!currentAnalysis.hasData) {
            if (ctx.ui && typeof ctx.ui.toast === 'function') {
                ctx.ui.toast({ content: tr('toastNoChart'), type: 'warning', timeout: 2200 });
            }
            return;
        }
        const archText = currentAnalysis.archetypes.length > 0
            ? currentAnalysis.archetypes.map((k) => tr(`class_${k}`)).join('・')
            : tr('archBalanced');
        if (ctx.ui && typeof ctx.ui.toast === 'function') {
            ctx.ui.toast({
                content: tr('toastSummary', {
                    level: currentAnalysis.levelLabel,
                    constant: currentAnalysis.constant.toFixed(1),
                    archetypes: archText,
                    smooth: currentAnalysis.handSummary ? currentAnalysis.handSummary.flowSmoothness : 100,
                    nps: currentAnalysis.metrics.avgNps,
                }),
                type: 'info',
                timeout: 3600,
            });
        }
    };

    if (ctx.commands) {
        ctx.commands.register('togglePanel', togglePanel, { title: tr('menuTogglePanel') });
        ctx.commands.register('toggleCollapse', toggleCollapse, { title: tr('menuToggleCollapse') });
        ctx.commands.register('showSummary', showSummaryToast, { title: tr('menuShowSummary') });
        ctx.commands.register('openSettings', () => openSettingsPopover(), { title: tr('menuSettings') });
    }

    if (ctx.ui && typeof ctx.ui.registerMenuItem === 'function') {
        ctx.ui.registerMenuItem({
            id: 'toggle-panel',
            label: tr('menuTogglePanel'),
            labelKey: `ext.${ctx.extensionId}.menuTogglePanel`,
            commandId: `ext.${ctx.extensionId}.togglePanel`,
        });
        ctx.ui.registerMenuItem({
            id: 'toggle-collapse',
            label: tr('menuToggleCollapse'),
            labelKey: `ext.${ctx.extensionId}.menuToggleCollapse`,
            commandId: `ext.${ctx.extensionId}.toggleCollapse`,
        });
        ctx.ui.registerMenuItem({
            id: 'show-summary',
            label: tr('menuShowSummary'),
            labelKey: `ext.${ctx.extensionId}.menuShowSummary`,
            commandId: `ext.${ctx.extensionId}.showSummary`,
        });
        ctx.ui.registerMenuItem({
            id: 'open-settings',
            label: tr('menuSettings'),
            labelKey: `ext.${ctx.extensionId}.menuSettings`,
            onClick: ({ anchorEl } = {}) => openSettingsPopover(anchorEl),
        });
    }

    if (ctx.events) {
        let debounceTimer = null;
        const scheduleRefresh = () => {
            if (debounceTimer) clearTimeout(debounceTimer);
            debounceTimer = setTimeout(() => {
                debounceTimer = null;
                if (!isDisposed) refreshAnalysis();
            }, 60);
        };

        ctx.events.on('chart:decoded', scheduleRefresh);
        ctx.events.on('maidata:changed', scheduleRefresh);
        ctx.events.on('project:loaded', refreshAnalysis);
        ctx.events.on('playback:seek', updatePlayhead);
        ctx.events.on('playback:state-changed', (payload) => {
            isPlaying = Boolean(payload?.isPlaying);
            if (isPlaying) startPlaybackLoop();
            else {
                stopPlaybackLoop();
                updatePlayhead();
            }
        });
    }

    const onResize = () => applyShellPositionAndStyle();
    if (typeof window !== 'undefined') {
        window.addEventListener('resize', onResize);
    }

    // 首次啟用時立即分析並繪製介面
    refreshAnalysis();
    if (ctx.playback) {
        const st = ctx.playback.getState();
        isPlaying = Boolean(st?.isPlaying);
        if (isPlaying) startPlaybackLoop();
    }

    return () => {
        isDisposed = true;
        stopPlaybackLoop();
        if (typeof window !== 'undefined') {
            window.removeEventListener('resize', onResize);
        }
    };
}

export default activate;
