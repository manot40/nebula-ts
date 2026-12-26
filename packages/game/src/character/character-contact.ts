import { create } from '@bufbuild/protobuf';
import { ChatSchema, ContactsSchema, type Chat, type Contacts } from '@nebula/proto/gen/Public_pb';
import { NetMsgId } from '@nebula/proto';
import { type ChatDef, type GameDoc } from '@nebula/model';
import { getCurrentServerTime } from '@nebula/shared';
import { PlayerChangeInfo } from '../player/player-change-info';
import { AchievementCondition } from '../achievement/achievement-condition';
import { docEntries, mapToDoc, num, numArray } from '../doc';

/** Ported from emu.nebula.game.character.CharacterChat. */
export class CharacterChat {
  id: number;
  process = 0;
  end = false;
  options: number[] | null = null;

  constructor(id: number) {
    this.id = id;
  }

  report(process: number, options: readonly number[], end: boolean): void {
    this.process = process;
    this.end = end;
    if (options.length > 0 && options.length <= 5) {
      this.options = [...options];
    }
  }

  toDocument(): GameDoc {
    const doc: GameDoc = {
      id: this.id,
      process: this.process,
      end: this.end,
    };
    if (this.options !== null) doc.options = [...this.options];
    return doc;
  }

  static fromDocument(doc: GameDoc): CharacterChat {
    const chat = new CharacterChat(num(doc.id));
    chat.process = num(doc.process);
    chat.end = doc.end === true;
    if (Array.isArray(doc.options)) {
      chat.options = numArray(doc.options);
    }
    return chat;
  }

  toProto(): Chat {
    return create(ChatSchema, {
      Id: this.id,
      Process: this.process,
      Options: this.options ? [...this.options] : [],
    });
  }
}

export interface ContactCharacterHost {
  readonly charId: number;
  readonly createTime: number;
  readonly chatsDef: readonly ChatDef[];
  save(): void;
  addItem(id: number, qty: number, change: PlayerChangeInfo): void;
  addNextPackage(msgId: number, chatId: number): void;
  trigger(condition: number, progress: number): void;
}

/** Ported from emu.nebula.game.character.CharacterContact. */
export class CharacterContact {
  top = false;
  datingTop = false;
  triggerTime = 0;
  chats = new Map<number, CharacterChat>();

  constructor(
    private readonly host: ContactCharacterHost,
    initStarter = true
  ) {
    this.triggerTime = host.createTime;
    if (initStarter) {
      for (const chatDef of host.chatsDef) {
        if (chatDef.PreChatId !== 0) continue;
        const chat = new CharacterChat(chatDef.Id);
        this.chats.set(chat.id, chat);
      }
    }
  }

  addNextChat(): void {
    const nextChatDef = this.host.chatsDef.find((def) => !this.chats.has(def.Id));
    if (!nextChatDef) return;
    const chat = new CharacterChat(nextChatDef.Id);
    this.chats.set(chat.id, chat);
    this.host.addNextPackage(NetMsgId.phone_chat_change_notify, chat.id);
  }

  getChatById(chatId: number): CharacterChat | undefined {
    return this.chats.get(chatId);
  }

  hasNew(): boolean {
    return this.chats.values().some((chat) => !chat.end);
  }

  report(
    chatDef: ChatDef,
    process: number,
    options: readonly number[],
    end: boolean
  ): PlayerChangeInfo | null {
    const chat = this.getChatById(chatDef.Id);
    if (!chat) return null;
    const change = new PlayerChangeInfo();
    if (chat.end) return change;

    chat.report(process, options, end);
    this.triggerTime = getCurrentServerTime();
    this.addNextChat();
    this.host.save();

    if (chat.end) {
      this.host.addItem(chatDef.Reward1, chatDef.RewardQty1, change);
    }
    this.host.trigger(AchievementCondition.ChatTotal, 1);
    return change.setSuccess(true);
  }

  toggleTop(): void {
    this.top = !this.top;
    this.host.save();
  }

  setDatingTop(top: boolean): void {
    this.datingTop = top;
    this.host.save();
  }

  toDocument(): GameDoc {
    return {
      top: this.top,
      datingTop: this.datingTop,
      triggerTime: this.triggerTime,
      chats: mapToDoc(this.chats, (v) => v.toDocument()),
    };
  }

  static fromDocument(doc: GameDoc, host: ContactCharacterHost): CharacterContact {
    const contact = new CharacterContact(host, false);
    contact.top = doc.top === true;
    contact.datingTop = doc.datingTop === true;
    contact.triggerTime = num(doc.triggerTime, host.createTime);
    for (const [key, value] of docEntries(doc.chats)) {
      const chat = CharacterChat.fromDocument(value);
      chat.id ||= key;
      contact.chats.set(chat.id, chat);
    }
    return contact;
  }

  toProto(): Contacts {
    return create(ContactsSchema, {
      CharId: this.host.charId,
      Top: this.top,
      TriggerTime: BigInt(this.triggerTime),
      Chats: [...this.chats.values()].map((c) => c.toProto()),
    });
  }
}
