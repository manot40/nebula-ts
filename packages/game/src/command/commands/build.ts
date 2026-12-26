import { ItemSubType, type GameData } from '@nebula/model';
import { NetMsgId } from '@nebula/proto';
import { StarTowerBuildInfoSchema } from '@nebula/proto/gen/PublicStarTower_pb';
import { isNumeric, parseSafeInt } from '@nebula/shared';
import type { GameCharacter } from '../../character/game-character';
import type { GameDisc } from '../../character/game-disc';
import type { Player } from '../../player/player';
import { StarTowerBuild } from '../../tower/star-tower-build';
import type { CommandHandler } from '../command-manager';

export class StarTowerBuildData {
  readonly player: Player;
  readonly gameData: GameData;
  readonly build: StarTowerBuild;
  readonly characters: GameCharacter[] = [];
  readonly discs: GameDisc[] = [];

  constructor(player: Player, gameData: GameData) {
    this.player = player;
    this.gameData = gameData;
    this.build = new StarTowerBuild(player.starTowerManager);
  }

  parseItem(id: number, count: number): void {
    const itemData = this.gameData.itemDataTable.get(id);
    if (!itemData) return;

    const qty = Math.max(count, 1);
    switch (itemData.Stype) {
      case ItemSubType.Char: {
        const ch = this.player.characters.getCharacterById(id);
        if (!ch || !ch.data.Available) break;
        this.addCharacter(ch);
        break;
      }
      case ItemSubType.Disc: {
        const disc = this.player.characters.getDiscById(id);
        if (!disc || !disc.data.Available) break;
        this.addDisc(disc);
        break;
      }
      case ItemSubType.Potential:
      case ItemSubType.SpecificPotential: {
        const potentialData = this.gameData.potentialDataTable.get(id);
        if (!potentialData) break;
        const level = Math.min(qty, potentialData.MaxLevel);
        this.build.potentials.add(id, level);
        break;
      }
      case ItemSubType.SubNoteSkill: {
        this.build.subNoteSkills.add(id, qty);
        break;
      }
      default:
        break;
    }
  }

  parseItems(items: ReadonlyMap<number, number>): void {
    for (const [id, count] of items.entries()) {
      this.parseItem(id, count);
    }
  }

  addCharacter(character: GameCharacter): void {
    if (!this.characters.includes(character)) {
      this.characters.push(character);
    }
  }

  addDisc(disc: GameDisc): void {
    if (!this.discs.includes(disc)) {
      this.discs.push(disc);
    }
  }

  toBuild(): StarTowerBuild {
    this.build.charIds = this.characters.map((c) => c.charId);
    this.build.discIds = this.discs.map((d) => d.discId);

    this.build.charPots.clear();
    for (const charId of this.build.charIds) {
      this.build.charPots.set(charId, 0);
    }

    for (const id of [...this.build.potentials.keys()]) {
      const data = this.gameData.potentialDataTable.get(id);
      if (!data || !this.build.charPots.has(data.CharId)) {
        this.build.potentials.delete(id);
        continue;
      }
      this.build.charPots.add(data.CharId, 1);
    }

    this.build.refreshSecondarySkills();
    this.build.calculateScore();
    return this.build;
  }
}

/** Ported from emu.nebula.command.commands.BuildCommand. */
export const buildCommand: CommandHandler = {
  label: 'build',
  aliases: ['b', 'record', 'r'],
  permission: 'player.build',
  requireTarget: true,
  desc: '!build [character ids...] [disc ids...] [potential ids...] [sub-note skill ids...] = Creates a record for the targeted player. Requires exactly 3 characters and 3-6 discs. Potential levels can be set with id:level, and a preset code can be used instead of item ids.',
  execute(args, ctx) {
    const target = args.target!;
    const builder = new StarTowerBuildData(target, ctx.gameData);

    for (const arg of args.list) {
      const id = parseSafeInt(arg);
      if (id !== 0) {
        builder.parseItem(id, 1);
      } else if (!isNumeric(arg)) {
        const items = args.parsePresetCode(arg, ctx.gameData);
        if (items !== null) builder.parseItems(items);
      }
    }

    if (args.map !== null) {
      builder.parseItems(args.map);
    }

    if (builder.characters.length !== 3) {
      return 'Record must have 3 different characters';
    }
    if (builder.discs.length < 3 || builder.discs.length > 6) {
      return 'Record must have 3-6 different discs';
    }

    const build = builder.toBuild();
    target.starTowerManager.addBuild(build);
    target.addNextPackage(NetMsgId.st_import_build_notify, StarTowerBuildInfoSchema, build.toProto());

    let result = `Created record for ${target.name}`;
    if (args.sender === null) {
      result += ' (This command may take time to update on the client)';
    }
    return result;
  },
};
