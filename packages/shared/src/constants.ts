/** Core constants ported from emu.nebula.GameConstants. */
export const GAME_VERSION = '2.3.0';
export const UTC_TIME_ZONE = 'UTC';
export const PROTO_BASE_TYPE_URL = 'type.googleapis.com/proto.';

export const INTRO_GUIDE_ID = 1;
export const DEFAULT_HONOR_ID = 111001;

// Item ids
export const GOLD_ITEM_ID = 1;
export const STELLANITE_DUST_ITEM_ID = 2;
export const PAID_STELLANITE_LUMINA_ITEM_ID = 3;
export const FREE_STELLANITE_LUMINA_ITEM_ID = 4;
export const ENERGY_BUY_ITEM_ID = STELLANITE_DUST_ITEM_ID;
export const EXP_ITEM_ID = 21;
export const WEEKLY_ENTRY_ITEM_ID = 28;
export const TOWER_EXPRESS_PASS_ID = 30;
export const JOINT_DRILL_TICKET_ID = 36;
export const DORM_FURNITURE_COIN_ID = 701;

// Energy
export const MAX_ENERGY = 240;
export const ENERGY_REGEN_TIME = 360;
export const ENERGY_BATTERY_MAX = 2400;
export const ENERGY_BATTERY_REGEN_TIME = 1080;
export const ENERGY_OBTAIN_LIMIT = 999;

// Characters
export const CHARACTER_MAX_GEMS_PER_SLOT = 4;
export const CHARACTER_MAX_GEM_PRESETS = 3;
export const CHARACTER_MAX_GEM_SLOTS = 3;
export const CHARACTER_MAX_OVERLOCK_COUNT = 2;

export const CHARACTER_TAG_VANGUARD = 101;
export const CHARACTER_TAG_VERSATILE = 102;
export const CHARACTER_TAG_SUPPORT = 103;

export const AFFINITY_HONOR_UNLOCK_LEVEL = 10;

// Client limits
export const MAX_FORMATIONS = 6;
export const MAX_SHOWCASE_IDS = 10;
export const MAX_MUSIC_LIST_SIZE = 20;
export const MAX_BUILDS = 100;
export const MAX_PRESETS = 50;
export const MAX_VITA_PROJECTS = 5;

export const MAX_GACHA_HISTORY_SAVE_RETRIES = 2;

export const MAX_FRIENDSHIPS = 50;
export const MAX_PENDING_FRIENDSHIPS = 30;

// Battle Pass
export const BATTLE_PASS_ID = 1;
export const BATTLE_PASS_UNLOCK_LEVEL = 3;

// Star Tower (Monolith)
export const TOWER_COIN_ITEM_ID = 11;
export const TOWER_EVENTS_IDS: readonly number[] = [
  101, 102, 104, 105, 106, 107, 108, 114, 115, 116, 126, 127, 128,
];
export const BUILD_MODIFIER_MIN_SCORE = 5800;
export const BUILD_POTENTIAL_MODIFIER_ITEM_ID = 35012;
export const BUILD_POTENTIAL_MODIFIER_ITEM_QTY = 1;
export const BUILD_POTENTIAL_MODIFIER_POINT_MAX = 5;
export const BUILD_NOTE_MODIFIER_ITEM_ID = 35013;
export const BUILD_NOTE_MODIFIER_ITEM_QTY = 1;
export const BUILD_NOTE_MODIFIER_POINT_MAX = 15;
export const DISC_SUB_NOTE_SKILL_MAX_LEVEL = 99;

// Star Tower Vita (auto decision)
export const VITA_ENERGY_ITEM_ID = 42;
export const VITA_ENERGY_MAX = 10_000;
export const VITA_ENERGY_PURCHASE_CURRENCY_ID = STELLANITE_DUST_ITEM_ID;
export const VITA_ENERGY_PURCHASE_PRICE = 10;
export const VITA_ENERGY_PURCHASE_VALUE = 3_000;
export const VITA_ENERGY_COST = 15;

// Trace Hunt
export const TRACE_HUNT_TOKEN_ID = 37;
export const TRACE_HUNT_REQUEST_ITEM_ID = 38;
export const TRACE_HUNT_PERMIT_ITEM_ID = 39;
export const TRACE_HUNT_MAX_DAILY_REQUESTS = 20;
export const TRACE_HUNT_MAX_DAILY_PERMITS = 4;
export const TRACE_HUNT_TRACE_IDS: readonly number[] = [21, 22, 23, 31, 41];
export const TRACE_HUNT_MAX_TRACE_PROGRESS = 10_000;
export const TRACE_HUNT_MAX_HUNT_PROGRESS = 10_000;

// Dorm
export const DORM_MAX_PRESET_NUM = 20;
export const DORM_DEFAULT_PRESET_NUM = 10;
export const DORM_MAX_ROOM_NUM = 4;
export const DORM_INVITATION_ROLE_NORMAL_NUM = 3;
export const DORM_INVITATION_ROLE_RAND_NUM = 1;
export const DORM_ROLE_INTERACTION_MAX_NUM = 5;
export const DORM_ROLE_INTERACTION_DROP_ID = 4002;
export const DORM_ROLE_FAVORABILITY = 300;
export const DORM_ROLE_AFFINITY_GIFT_MAX_NUM = 5;
export const DORM_ROLE_AFFINITY_GIFT_DAILY_NUM = 1;
export const DORM_NAME_RESET_TIME_LIMIT = 604_800;
export const DORM_LIKE_LIMIT = 3;
export const DORM_BLOCKS_CONVERT_PROP = 1;
export const DORM_DEFAULT_ROOM_ID = 701001;
export const DORM_MAX_NAME_LENGTH = 20;

// Joint Drill
export const JOINT_DRILL_RANK_LIST_LIMIT = 50;
export const JOINT_DRILL_MIN_RANK_DENOMINATOR = 100;
export const JOINT_DRILL_SEASON_ID_PREFIX = 510000;

// Infinity Tower
export const INFINITY_TOWER_SEASON_PREV_LEVEL_ID = 11090;
export const INFINITY_TOWER_SEASON_STAGE_TYPE_HARD = 2;
export const INFINITY_TOWER_SEASON_BUILD_TYPE_TRIAL = 2;

// Etc
export const REFRESH_TYPE_DAILY = 1;
export const REFRESH_TYPE_WEEKLY = 2;
export const REFRESH_TYPE_MONTHLY = 3;

export const CURRENCY_TYPE_CASH = 1;
export const CURRENCY_TYPE_ITEM = 2;
export const CURRENCY_TYPE_FREE = 3;
export const TAG_SKIN = 2;

export const VAMPIRE_SURVIVOR_BONUS_POWER: readonly (readonly number[])[] = [
  [100, 120],
  [200, 150],
  [300, 200],
];

export const UNLIMITED_STOCK = 2_147_483_647;
