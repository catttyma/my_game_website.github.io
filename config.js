export const SAVE_KEY = 'city-dash-save-v1';

export const BASE_FOV = 60;
export const LANE_SPACING = 2.4;
export const SEGMENT_LENGTH = 40;
export const SEGMENT_COUNT = 12;
export const SCENE_DISTRICT_LENGTH = 680;
export const SECTION_LENGTH = 170;
export const TRAIN_ROOF_HEIGHT = 2.8;

export const RUN_SPEED = 12;
export const MAX_RUN_SPEED = 22;
export const RUN_ACCELERATION = 0.065;

export const DEATH_DURATION = 3.4;
export const INTRO_PAN_DURATION = 1.25;
export const COMBO_WINDOW = 2.6;

// 關卡生成與難度曲線
export const SPAWN_LOOKAHEAD = 175;          // 在玩家前方多遠生成物件（超出霧距，避免突然冒出）
export const DESPAWN_BEHIND = 14;            // 物件完全離開鏡頭後才移除
export const DIFFICULTY_RAMP_DISTANCE = 2600; // 跑到此距離時難度達到滿級
export const TRAIN_ACTIVATION_DISTANCE = 72;  // 行駛中的列車在此距離內才開始衝向玩家
export const TRAIN_SWEEP_RESERVE = 34;        // 行駛列車可能掃過的車道長度

// ── Denshattack 式玩法 ──
// 空中特技（滑板式招式名稱；同一招連續重複只拿一半分數且不加倍率）
export const TRICKS = {
    flip: { name: 'FRONT FLIP', axis: 'x', duration: 0.5, points: 50 },     // 空中再按 ↑
    spin: { name: '360 SPIN', axis: 'y', duration: 0.45, points: 60 },       // Z
    grab: { name: 'SUPERMAN', axis: 'grab', duration: 0.6, points: 90 },     // X
    cork: { name: 'CORKSCREW', axis: 'z', duration: 0.62, points: 120 }      // C
};

// 特技桿（Grind Rail）QTE：站上特技桿時依序輸入方向鍵完成滑板招式
// seq 使用 up / down / left / right；level 越高越晚出現
export const GRIND_TRICKS = [
    { name: '50-50 GRIND', seq: ['up', 'down'], points: 80, level: 0 },
    { name: 'BOARDSLIDE', seq: ['left', 'right'], points: 90, level: 0 },
    { name: '5-0 GRIND', seq: ['down', 'down'], points: 85, level: 0 },
    { name: 'NOSESLIDE', seq: ['up', 'up', 'right'], points: 120, level: 1 },
    { name: 'SMITH GRIND', seq: ['down', 'left', 'up'], points: 130, level: 1 },
    { name: 'CROOKED GRIND', seq: ['right', 'down', 'left'], points: 140, level: 1 },
    { name: 'TAILSLIDE', seq: ['down', 'right', 'down'], points: 135, level: 1 },
    { name: 'FEEBLE GRIND', seq: ['left', 'down', 'right', 'up'], points: 180, level: 2 },
    { name: 'BLUNTSLIDE', seq: ['up', 'left', 'up', 'right'], points: 190, level: 2 },
    { name: 'DARKSLIDE', seq: ['down', 'up', 'down', 'up'], points: 220, level: 2 }
];

export const GRIND_QTE = {
    firstDelay: 0.2,        // 站上特技桿後多久出第一題
    gapBetween: 0.35,       // 兩題之間的間隔
    bulletTime: 0.28,       // 判定中的子彈時間倍率
    leadEasy: 1.0,          // 外圈從出現到重疊的真實秒數（前期）
    leadHard: 0.72,         // 同上（後期）
    spacingEasy: 0.55,      // 相鄰圓環的間隔（前期）
    spacingHard: 0.38,      // 同上（後期）
    skillSpeedEasy: 4.6,    // 技能檢定指針轉速（弧度／秒，前期）
    skillSpeedHard: 6.8,    // 同上（後期）
    maxWobbles: 2           // 失衡幾次會摔下特技桿
};

// 鏡頭（第三人稱追尾）
export const CAMERA_FOLLOW = {
    back: 7.4,        // 鏡頭在角色後方距離
    height: 3.35,     // 鏡頭高度
    lookAhead: 9.5,   // 注視點在角色前方距離
    lookHeight: 1.45,
    lateralFollow: 0.72,
    jumpFollow: 0.38  // 跳躍時鏡頭只跟隨部分高度，保留跳躍感
};

export const JETPACK_TAKEOFF_DURATION = 0.65;
export const JETPACK_LANDING_DURATION = 0.7;
export const JETPACK_FLIGHT_HEIGHT = 9.4;

export const ITEM_COSTS = {
    jetpack: 30,
    shoes: 25,
    board: 40,
    magnet: 35,
    surfboard: 45
};

export const MISSION_TEMPLATES = [
    { id: 'distance', title: '跑過街區', description: '累積奔跑距離', target: 500, reward: 40, unit: '公尺' },
    { id: 'coins', title: '硬幣收藏家', description: '收集金幣', target: 20, reward: 30, unit: '枚' },
    { id: 'powerups', title: '裝備就緒', description: '使用任一道具', target: 3, reward: 35, unit: '次' }
];

// 角色服裝：每套都是真的立體服裝（實際模型在 outfits.js 產生），不是換顏色
export const CHARACTER_LOOKS = [
    { id: 'runner', name: '夜叉戰衣', cost: 0, desc: '原本的漆黑緊身戰衣。' },
    { id: 'ronin', name: '浪人羽織', cost: 150, desc: '藍染麻葉紋和服、灰條紋袴、大袖，頭戴斗笠。' },
    { id: 'miko', name: '巫女裝束', cost: 200, desc: '白衣緋袴的神社巫女，紅白髮帶。' },
    { id: 'shinobi', name: '影忍び', cost: 250, desc: '炭黑忍裝、綁腿手甲、面罩、鉢金與赤色長圍巾。' },
    { id: 'yukata', name: '夏祭浴衣', cost: 300, desc: '白底櫻花浴衣，背後紫色大蝴蝶結腰帶。' },
    { id: 'akazonae', name: '赤備え鎧武者', cost: 400, desc: '朱漆小札鎧：胴、大袖、草摺、籠手、臑當、金色鍬形兜。' }
];

// 滑板：真實滑板模型（楓木板、砂紙、鋁橋、軸承輪），差別在板底圖案與輪子顏色
export const BOARD_LOOKS = [
    { id: 'metro', name: '青海波', cost: 0, desc: '經典日之丸青海波板底，米白輪。' },
    { id: 'sunset', name: '夕暮富士', cost: 80, desc: '晚霞富士山板底，橘色輪。' },
    { id: 'neon', name: '霓虹疾風', cost: 120, desc: '螢光「疾風」字樣，紫色輪。' },
    { id: 'oni', name: '般若鬼面', cost: 160, desc: '赤色般若面板底，紅色輪。' },
    { id: 'sakura', name: '櫻吹雪', cost: 200, desc: '夜櫻花瓣板底，粉色輪。' }
];

export const SCENE_LOOKS = [
    {
        id: 'city',
        name: '晴天下町',
        description: '藍天積雲、櫻花盛開的下町商店街，遠方是富士山與紅白電波塔。',
        cost: 0,
        palette: {
            sky: 0xcfe9ff, fog: 0xcfe9ff, fogNear: 60, fogFar: 175, skyTop: 0x2f7fe0,
            fuji: 0x7f95c6, fujiSnow: 0xf8faff, orb: 0xfff6d0, cloud: 0xffffff, nightLevel: 0,
            ambientColor: 0xffffff, ambientIntensity: 0.85, sunColor: 0xfff3dc, sunIntensity: 1.45,
            ground: 0xc7d3a0, road: 0xf1ebe2, marking: 0xe9e5dd, edge: 0xffc933,
            rail: 0xc5ced3, sleeper: 0xffffff, trunk: 0x8a5a3c, planter: 0x2f8a5b,
            lamp: 0x263943, lampGlow: 0xffe6a1, lampIntensity: 0.8,
            windowGlow: 0xffd77b, windowIntensity: 0.35, window: 0x7db3c7,
            foliage: [0x3c985b, 0x70b74d, 0x2d7950],
            buildings: [0xd9785f, 0xe3b07c, 0x6f97ab, 0x9a8e82, 0x78967d],
            train: 0x278b98, trainTrim: 0xd7e9e9, trainFront: 0x164f5b
        }
    },
    {
        id: 'sunset',
        name: '夕暮古都',
        description: '橘紫晚霞下的古都：五重塔、楓紅、亮起的祭典燈籠。',
        cost: 120,
        palette: {
            sky: 0xffb48a, fog: 0xffb48a, fogNear: 45, fogFar: 150, skyTop: 0x5b5fae,
            fuji: 0x6b5d93, fujiSnow: 0xffe3d6, orb: 0xffd38a, cloud: 0xffc9b0, nightLevel: 0.45,
            ambientColor: 0xffd1ad, ambientIntensity: 0.82, sunColor: 0xffa66f, sunIntensity: 1.3,
            ground: 0xd9b48f, road: 0xf2d3bb, marking: 0xf0c9ab, edge: 0xffa24d,
            rail: 0xd6b3a2, sleeper: 0xffe0c8, trunk: 0x7a4a33, planter: 0x8a4c3c,
            lamp: 0x49343d, lampGlow: 0xffbc70, lampIntensity: 1.15,
            windowGlow: 0xffc46d, windowIntensity: 0.9, window: 0x9c7686,
            foliage: [0x53744c, 0x8b8b4b, 0x42644a],
            buildings: [0xd9765a, 0xe29a6a, 0x9d7380, 0xa88468, 0x7f8a64],
            train: 0xa6554f, trainTrim: 0xf2c293, trainFront: 0x713b45
        }
    },
    {
        id: 'neon',
        name: '夜之繁華街',
        description: '深藍夜空與明月下，直式霓虹招牌與紅燈籠點亮整條街。',
        cost: 180,
        palette: {
            sky: 0x2a2552, fog: 0x2a2552, fogNear: 40, fogFar: 130, skyTop: 0x070b24,
            fuji: 0x1c2246, fujiSnow: 0x8592bd, orb: 0xf6f1d8, cloud: 0x3d4272, nightLevel: 1,
            ambientColor: 0x7f8bd0, ambientIntensity: 0.48, sunColor: 0x9b83ff, sunIntensity: 1.05,
            ground: 0x5a6386, road: 0x8186aa, marking: 0x9a97c9, edge: 0xd25bff,
            rail: 0x9fb0e0, sleeper: 0x9da0c4, trunk: 0x5a4668, planter: 0x3b3f7a,
            lamp: 0x28365c, lampGlow: 0x62f5ff, lampIntensity: 2.1,
            windowGlow: 0xff55cf, windowIntensity: 1.7, window: 0x4b75aa,
            foliage: [0x286b68, 0x33785e, 0x264f66],
            buildings: [0x7d6bb0, 0x5d7fb5, 0x4b5d8c, 0x5a5f8f, 0x4c7d88],
            train: 0x4c3f91, trainTrim: 0x80e8f4, trainFront: 0x292d65
        }
    }
];

export const UPGRADE_DEFINITIONS = [
    { id: 'jetpack', name: '噴射背包時間', base: 60, description: '每級延長飛行 2 秒。' },
    { id: 'shoes', name: '彈跳鞋時間', base: 50, description: '每級延長效果 3 秒。' },
    { id: 'magnet', name: '彈跳鞋吸金範圍', base: 70, description: '彈跳鞋啟動時，每級增加 2 格同軌金幣吸引範圍。' }
];

// 神秘盲盒獎勵表（weight 為相對機率）
export const MYSTERY_REWARDS = [
    { id: 'coins-s', weight: 30, icon: '🪙', label: '金幣小袋', kind: 'coins', min: 15, max: 40, rarity: 'common' },
    { id: 'coins-l', weight: 14, icon: '💰', label: '金幣大袋', kind: 'coins', min: 60, max: 120, rarity: 'rare' },
    { id: 'item', weight: 24, icon: '🎒', label: '道具入庫', kind: 'item', rarity: 'common' },
    { id: 'instant', weight: 16, icon: '⚡', label: '立即發動', kind: 'instant', rarity: 'rare' },
    { id: 'score', weight: 13, icon: '⭐', label: '分數加成', kind: 'score', min: 400, max: 1500, rarity: 'rare' },
    { id: 'jackpot', weight: 3, icon: '👑', label: '頭獎！', kind: 'jackpot', coins: 300, rarity: 'legendary' }
];

export const ITEM_LABELS = {
    jetpack: { name: '噴射背包', icon: '🚀' },
    shoes: { name: '彈跳鞋', icon: '👟' },
    board: { name: '免死盾牌', icon: '🛡️' },
    magnet: { name: '磁鐵', icon: '🧲' },
    surfboard: { name: '衝浪滑板', icon: '🏄' }
};

// 成就徽章：stat 對應 run（單局）或 life（累積）數值
export const ACHIEVEMENTS = [
    { id: 'first_run', icon: '🏁', name: '初次出發', desc: '完成第一局遊戲', scope: 'life', stat: 'gamesPlayed', target: 1, reward: 20 },
    { id: 'dist_500', icon: '👟', name: '街區新手', desc: '單局跑 500 公尺', scope: 'run', stat: 'distance', target: 500, reward: 30 },
    { id: 'dist_1500', icon: '🏃', name: '城市飛人', desc: '單局跑 1,500 公尺', scope: 'run', stat: 'distance', target: 1500, reward: 60 },
    { id: 'dist_3000', icon: '🚇', name: '地鐵傳說', desc: '單局跑 3,000 公尺', scope: 'run', stat: 'distance', target: 3000, reward: 150 },
    { id: 'score_5000', icon: '⭐', name: '高分玩家', desc: '單局達到 5,000 分', scope: 'run', stat: 'score', target: 5000, reward: 40 },
    { id: 'score_20000', icon: '🌟', name: '分數狂人', desc: '單局達到 20,000 分', scope: 'run', stat: 'score', target: 20000, reward: 120 },
    { id: 'coins_run_50', icon: '🪙', name: '金幣獵人', desc: '單局收集 50 枚金幣', scope: 'run', stat: 'coins', target: 50, reward: 30 },
    { id: 'coins_total_1000', icon: '💰', name: '小富翁', desc: '累積收集 1,000 枚金幣', scope: 'life', stat: 'totalCoins', target: 1000, reward: 100 },
    { id: 'combo_x4', icon: '🔥', name: '連擊大師', desc: '單局一條連鎖串起 20 個動作', scope: 'run', stat: 'maxCombo', target: 20, reward: 50 },
    { id: 'combo_40', icon: '⚡', name: '連擊風暴', desc: '單局一條連鎖串起 40 個動作', scope: 'run', stat: 'maxCombo', target: 40, reward: 100 },
    { id: 'nearmiss_10', icon: '💨', name: '極限擦身', desc: '單局近身擦過 10 次', scope: 'run', stat: 'nearMiss', target: 10, reward: 50 },
    { id: 'stunt_10', icon: '🤸', name: '空中舞者', desc: '單局完成 10 次空中特技', scope: 'run', stat: 'stunts', target: 10, reward: 50 },
    { id: 'roof_5', icon: '🚃', name: '車頂跑者', desc: '單局登上列車車頂 5 次', scope: 'run', stat: 'roofLandings', target: 5, reward: 40 },
    { id: 'mystery_1', icon: '🎁', name: '好奇心', desc: '開啟第一個神秘盲盒', scope: 'life', stat: 'mysteryOpened', target: 1, reward: 15 },
    { id: 'mystery_25', icon: '📦', name: '開箱達人', desc: '累積開啟 25 個神秘盲盒', scope: 'life', stat: 'mysteryOpened', target: 25, reward: 80 },
    { id: 'jackpot', icon: '👑', name: '天選之人', desc: '從盲盒抽中頭獎', scope: 'life', stat: 'jackpots', target: 1, reward: 100 },
    { id: 'shield_save', icon: '🛡️', name: '死裡逃生', desc: '用免死盾牌擋下一次撞擊', scope: 'life', stat: 'shieldBlocks', target: 1, reward: 20 },
    { id: 'qte_10', icon: '🛹', name: '特技桿大師', desc: '單局在特技桿上完成 10 招', scope: 'run', stat: 'grindTricks', target: 10, reward: 60 },
    { id: 'grind_5', icon: '🛤️', name: '滑軌高手', desc: '單局滑上 5 段滑軌', scope: 'run', stat: 'grinds', target: 5, reward: 50 },
    { id: 'chain_x10', icon: '💥', name: '連鎖爆發', desc: '連鎖倍率達到 ×10', scope: 'run', stat: 'maxChainMult', target: 10, reward: 80 },
    { id: 'kills_50', icon: '⚔️', name: '百鬼斬', desc: '單局斬殺 50 隻小怪', scope: 'run', stat: 'kills', target: 50, reward: 60 },
    { id: 'kills_150', icon: '🗡️', name: '修羅', desc: '單局斬殺 150 隻小怪', scope: 'run', stat: 'kills', target: 150, reward: 150 },
    { id: 'boss_1', icon: '☠️', name: '弒神者', desc: '擊敗死神騎士', scope: 'run', stat: 'bosses', target: 1, reward: 120 },
    { id: 'boss_3', icon: '👹', name: '死神剋星', desc: '單局擊敗 3 次死神騎士', scope: 'run', stat: 'bosses', target: 3, reward: 300 },
    { id: 'parry_5', icon: '🔮', name: '回擊大師', desc: '單局把魂球砍回去 5 次', scope: 'run', stat: 'parries', target: 5, reward: 60 },
    { id: 'frenzy_1', icon: '🔥', name: '鬼神降臨', desc: '進入鬼神化狀態', scope: 'run', stat: 'frenzies', target: 1, reward: 40 },
    { id: 'games_20', icon: '🎖️', name: '不屈不撓', desc: '累積遊玩 20 局', scope: 'life', stat: 'gamesPlayed', target: 20, reward: 80 }
];

// 排行榜上的城市對手（讓本機排行榜一開始就有挑戰目標）
export const LEADERBOARD_RIVALS = [
    { name: '🤖 疾風阿凱', score: 12000, distance: 2600, coins: 140 },
    { name: '🤖 霓虹小鈴', score: 7500, distance: 1800, coins: 95 },
    { name: '🤖 地鐵老王', score: 4200, distance: 1100, coins: 60 },
    { name: '🤖 新手小橘', score: 1800, distance: 520, coins: 25 }
];

// 舊版固定段落（已改用 world.js 程序化生成，保留供參考）
export const SECTION_PATTERNS = [
    {
        obstacles: [{ offset: 38, lane: 1, type: 'low' }, { offset: 67, lane: 0, type: 'overhead' }],
        coinLines: [{ offset: 18, lane: 1 }, { offset: 48, lane: 2 }]
    },
    {
        obstacles: [{ offset: 42, lane: 2, type: 'overhead' }, { offset: 72, lane: 1, type: 'block' }],
        coinLines: [{ offset: 22, lane: 0 }, { offset: 54, lane: 2 }]
    },
    {
        obstacles: [{ offset: 36, lane: 0, type: 'block' }, { offset: 68, lane: 2, type: 'low' }],
        coinLines: [{ offset: 16, lane: 2 }, { offset: 48, lane: 1 }]
    },
    {
        obstacles: [
            { offset: 36, lane: 0, type: 'overhead' },
            { offset: 36, lane: 2, type: 'low' },
            { offset: 69, lane: 1, type: 'block' }
        ],
        coinLines: [{ offset: 20, lane: 1 }, { offset: 52, lane: 0 }]
    }
];