import { describe, expect, test } from 'bun:test';
import {
  CharacterDef,
  DemonAdvanceDef,
  DictionaryEntryDef,
  DictionaryTabDef,
  DiscDef,
  GameData,
  GuideGroupDef,
  ItemDef,
  ItemType,
  TitleDef,
  WorldClassDef,
  type GameDoc,
  type GameDocId,
  type GameStore,
} from '@nebula/model';
import {
  ENERGY_BATTERY_MAX,
  ENERGY_BATTERY_REGEN_TIME,
  ENERGY_OBTAIN_LIMIT,
  ENERGY_REGEN_TIME,
  INTRO_GUIDE_ID,
  ItemParamMap,
  MAX_ENERGY,
  STELLANITE_DUST_ITEM_ID,
  loadConfig,
} from '@nebula/shared';
import { Player, PlayerModule, PlayerProgress, type PlayerAccount } from '../src/index';

function createMemStore(): GameStore & { docs: Map<string, Map<string, GameDoc>> } {
  let seq = 10000;
  const docs = new Map<string, Map<string, GameDoc>>();
  const col = (name: string) => {
    let m = docs.get(name);
    if (!m) {
      m = new Map();
      docs.set(name, m);
    }
    return m;
  };
  const setPath = (target: GameDoc, key: string, value: unknown) => {
    const parts = key.split('.');
    let cur = target;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i]!;
      if (typeof cur[p] !== 'object' || cur[p] === null || Array.isArray(cur[p])) {
        cur[p] = {};
      }
      cur = cur[p] as GameDoc;
    }
    cur[parts[parts.length - 1]!] = structuredClone(value);
  };
  return {
    docs,
    async findOne(name, filter) {
      for (const d of col(name).values()) {
        if (Object.entries(filter).every(([k, v]) => d[k] === v)) return structuredClone(d);
      }
      return null;
    },
    async findMany(name, filter, limit) {
      const out: GameDoc[] = [];
      for (const d of col(name).values()) {
        if (Object.entries(filter).every(([k, v]) => d[k] === v)) {
          out.push(structuredClone(d));
          if (limit !== undefined && out.length >= limit) break;
        }
      }
      return out;
    },
    async replaceOne(name, id: GameDocId, doc) {
      col(name).set(String(id), { ...structuredClone(doc), _id: id });
    },
    async updateFields(name, id: GameDocId, fields) {
      const m = col(name);
      const doc = m.get(String(id)) ?? { _id: id };
      for (const [k, v] of Object.entries(fields)) setPath(doc, k, v);
      m.set(String(id), doc);
    },
    async unsetField(name, id: GameDocId, field) {
      const doc = col(name).get(String(id));
      if (!doc) return;
      const parts = field.split('.');
      let cur: GameDoc = doc;
      for (let i = 0; i < parts.length - 1; i++) {
        const next = cur[parts[i]!];
        if (typeof next !== 'object' || next === null) return;
        cur = next as GameDoc;
      }
      delete cur[parts[parts.length - 1]!];
    },
    async addToSet(name, id: GameDocId, field, value) {
      const m = col(name);
      const doc = m.get(String(id)) ?? { _id: id };
      const arr = Array.isArray(doc[field]) ? (doc[field] as unknown[]) : [];
      for (const item of Array.isArray(value) ? value : [value]) {
        if (!arr.includes(item)) arr.push(item);
      }
      doc[field] = arr;
      m.set(String(id), doc);
    },
    async deleteOne(name, id: GameDocId) {
      return col(name).delete(String(id));
    },
    async deleteMany(name, filter) {
      const m = col(name);
      let count = 0;
      for (const [k, d] of m.entries()) {
        if (Object.entries(filter).every(([fk, fv]) => d[fk] === fv)) {
          m.delete(k);
          count++;
        }
      }
      return count;
    },
    async getNextObjectId() {
      return ++seq;
    },
    async deletePlayer(uid) {
      col('players').delete(String(uid));
    },
    async searchPlayersByName(name, excludeUid, limit) {
      const re = new RegExp(name.replace(/([\\.^$|?*+()[\]{}])/g, '\\$1'), 'i');
      const out: GameDoc[] = [];
      for (const d of col('players').values()) {
        if (d._id !== excludeUid && typeof d.name === 'string' && re.test(d.name)) {
          out.push(structuredClone(d));
          if (out.length >= limit) break;
        }
      }
      return out;
    },
  };
}

function makeGameData(): GameData {
  const gd = new GameData();
  for (const id of [103, 112, 113]) {
    const c = new CharacterDef();
    c.Id = id;
    c.Available = true;
    c.DefaultSkinId = id * 100 + 1;
    gd.characterDataTable.add(c);
  }
  for (const id of [211001, 211005, 211007, 211008]) {
    const d = new DiscDef();
    d.Id = id;
    d.Available = true;
    gd.discDataTable.add(d);
  }
  const dust = new ItemDef();
  dust.Id = STELLANITE_DUST_ITEM_ID;
  dust.itemType = ItemType.Res;
  gd.itemDataTable.add(dust);

  const g2 = new GuideGroupDef();
  g2.Id = 2;
  gd.guideGroupDataTable.add(g2);

  const w2 = new WorldClassDef();
  w2.Id = 2;
  w2.Exp = 100;
  gd.worldClassDataTable.add(w2);

  const da1 = new DemonAdvanceDef();
  da1.Id = 1;
  da1.LevelRange = [1, 2];
  da1.rewards = ItemParamMap.of(STELLANITE_DUST_ITEM_ID, 50);
  gd.demonAdvanceDataTable.add(da1);
  const da2 = new DemonAdvanceDef();
  da2.Id = 2;
  da2.LevelRange = [2, 10];
  gd.demonAdvanceDataTable.add(da2);

  const tab = new DictionaryTabDef();
  tab.Id = 1;
  const e1 = new DictionaryEntryDef();
  e1.Id = 101;
  e1.Tab = 1;
  e1.Index = 1;
  e1.ItemId = STELLANITE_DUST_ITEM_ID;
  e1.Qty = 10;
  const e2 = new DictionaryEntryDef();
  e2.Id = 102;
  e2.Tab = 1;
  e2.Index = 2;
  e2.ItemId = STELLANITE_DUST_ITEM_ID;
  e2.Qty = 20;
  tab.entries = [e1, e2];
  gd.dictionaryTabDataTable.add(tab);

  const t1 = new TitleDef();
  t1.Id = 1;
  const t2 = new TitleDef();
  t2.Id = 2;
  gd.titleDataTable.add(t1);
  gd.titleDataTable.add(t2);
  return gd;
}

describe('Player, PlayerProgress, and PlayerModule', () => {
  test('creates player with Java defaults, starters, and skipIntro newbieInfo', async () => {
    const store = createMemStore();
    const gd = makeGameData();
    const config = loadConfig(
      {
        NEBULA_DB_ACCOUNT_URL: 'mongodb://localhost:27017/nebula',
        NEBULA_DB_GAME_URL: 'mongodb://localhost:27017/nebula',
      },
      { game: { skipIntro: true } }
    );
    const account: PlayerAccount = { uid: 'acc-1', reservedPlayerUid: 0 };

    const module = new PlayerModule({
      gameStore: store,
      gameData: gd,
      config,
      getAccountByUid: async (uid) => (uid === 'acc-1' ? account : null),
    });

    const p = await module.createPlayer(account, 'Nova', true);
    expect(p).toBeInstanceOf(Player);
    expect(p!.uid).toBe(10001);
    expect(p!.headIcon).toBe(101);
    expect(p!.skinId).toBe(10301);
    expect(p!.energy).toBe(MAX_ENERGY);
    expect(p!.boards).toEqual([410301]);
    expect(p!.characters.hasCharacter(103)).toBe(true);
    expect(p!.characters.hasCharacter(112)).toBe(true);
    expect(p!.characters.hasCharacter(113)).toBe(true);
    expect(p!.characters.hasDisc(211001)).toBe(true);
    expect(p!.characters.hasDisc(211008)).toBe(true);
    expect(p!.newbieInfo.get(INTRO_GUIDE_ID)).toBe(-1);
    expect(p!.newbieInfo.get(2)).toBe(-1);
    expect(p!.progress).toBeInstanceOf(PlayerProgress);

    await p!.afterResponse();
    // Duplicate create fails
    expect(await module.createPlayer(account, 'Other', false)).toBeNull();

    // Reload from store
    module.removeFromCache(p!);
    const loaded = await module.loadPlayer(account);
    expect(loaded?.name).toBe('Nova');
    expect(loaded?.characters.characters.size).toBe(3);
    expect(loaded?.characters.discs.size).toBe(4);
  });

  test('energy regen, battery extraction, addExp, worldClass advance, dictionary claim', async () => {
    const store = createMemStore();
    const gd = makeGameData();
    const config = loadConfig(
      {
        NEBULA_DB_ACCOUNT_URL: 'mongodb://localhost:27017/nebula',
        NEBULA_DB_GAME_URL: 'mongodb://localhost:27017/nebula',
      },
      {}
    );
    const account: PlayerAccount = { uid: 'acc-2', reservedPlayerUid: 0 };
    const module = new PlayerModule({
      gameStore: store,
      gameData: gd,
      config,
      getAccountByUid: async () => null,
    });
    const p = (await module.createPlayer(account, 'Tester', false))!;

    // Energy regen uses Math.trunc
    const now = Math.floor(Date.now() / 1000);
    p.energy = 200;
    p.energyLastUpdate = now - ENERGY_REGEN_TIME * 2 - 10;
    expect(p.getEnergy()).toBe(202);

    // Battery regen
    p.energy = MAX_ENERGY;
    p.energyBattery = 0;
    p.energyLastUpdate = now - ENERGY_BATTERY_REGEN_TIME * 3 - 5;
    p.getEnergy();
    expect(p.energyBattery).toBe(3);

    // Extract battery checks bounds & ENERGY_OBTAIN_LIMIT
    p.setEnergyBattery(ENERGY_BATTERY_MAX);
    expect(p.extractEnergyBattery(0)).toBeNull();
    expect(p.extractEnergyBattery(ENERGY_BATTERY_MAX + 1)).toBeNull();
    expect(p.extractEnergyBattery(ENERGY_OBTAIN_LIMIT - MAX_ENERGY + 1)).toBeNull();
    expect(p.extractEnergyBattery(100)).not.toBeNull();
    expect(p.energy).toBe(MAX_ENERGY + 100);
    expect(p.energyBattery).toBe(ENERGY_BATTERY_MAX - 100);

    // Level up and world class advance
    p.addExp(120);
    expect(p.level).toBe(2);
    expect(p.exp).toBe(20);
    expect(p.levelRewards.isSet(2)).toBe(true);
    expect(p.advanceWorldClass()).not.toBeNull();
    expect(p.worldClassStage).toBe(2);
    expect(p.inventory.getResourceCount(STELLANITE_DUST_ITEM_ID)).toBe(50);
    expect(p.advanceWorldClass()).toBeNull();

    // Dictionary claim single + batch + duplicate reject
    expect(p.claimDictionaryReward(1, 1)).not.toBeNull();
    expect(p.claimDictionaryReward(1, 1)).toBeNull();
    expect(p.claimDictionaryReward(1, 0)).not.toBeNull();
    expect(p.claimDictionaryReward(1, 0)).toBeNull();
    expect(p.inventory.getResourceCount(STELLANITE_DUST_ITEM_ID)).toBe(80);
  });

  test('profile edits, toProto(), searchPlayersByName, and deletePlayer', async () => {
    const store = createMemStore();
    const gd = makeGameData();
    const config = loadConfig(
      {
        NEBULA_DB_ACCOUNT_URL: 'mongodb://localhost:27017/nebula',
        NEBULA_DB_GAME_URL: 'mongodb://localhost:27017/nebula',
      },
      {}
    );
    const module = new PlayerModule({
      gameStore: store,
      gameData: gd,
      config,
      getAccountByUid: async () => null,
    });
    const p1 = (await module.createPlayer({ uid: 'a1', reservedPlayerUid: 0 }, 'Alice', false))!;
    const p2 = (await module.createPlayer({ uid: 'a2', reservedPlayerUid: 0 }, 'Alicia', true))!;

    expect(p1.editName('')).toBe(false);
    expect(p1.editName('Alice2')).toBe(true);
    p1.editGender();
    expect(p1.gender).toBe(true);
    expect(p1.editSignature('hello')).toBe(true);
    expect(p1.editTitle(1, 2)).toBe(true);
    expect(p1.editTitle(999, 2)).toBe(false);
    expect(p1.setShowChars([103, 0, 0])).toBe(true);
    expect(p1.setBoard([410301, 410302])).toBe(true);
    expect(p1.setMusicList([1, 2])).toBe(true);

    p1.levelRewards.setBit(2);
    const proto = p1.toProto();
    expect(proto.Acc?.NickName).toBe('Alice2');
    expect(proto.Acc?.Chars.length).toBe(3);
    expect(proto.Chars.length).toBe(3);
    expect(proto.Discs.length).toBe(4);
    expect(proto.Dictionaries.length).toBe(1);
    expect(proto.Handbook.length).toBe(3);
    expect(proto.State?.WorldClassReward?.Flag).toEqual(p1.levelRewards.toBigEndianByteArray());

    const found = await module.searchPlayersByName('alic', p1.uid, 5);
    expect(found.map((x) => x.uid)).toEqual([p2.uid]);

    // Cannot delete online cached player
    expect(await module.deletePlayer(p2.uid)).toBe(false);
    module.removeFromCache(p2);
    expect(await module.deletePlayer(p2.uid)).toBe(true);
  });
});
