import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ElementType, ItemType, type GameData } from '@nebula/model';
import { GAME_VERSION } from '@nebula/shared';

const ELEMENT_NAMES = new Map<number, string>([
  [ElementType.INHERIT.value, 'INHERIT'],
  [ElementType.AQUA.value, 'AQUA'],
  [ElementType.FIRE.value, 'FIRE'],
  [ElementType.EARTH.value, 'EARTH'],
  [ElementType.WIND.value, 'WIND'],
  [ElementType.LIGHT.value, 'LIGHT'],
  [ElementType.DARK.value, 'DARK'],
  [ElementType.NONE.value, 'NONE'],
]);

function formatElement(type: ElementType | undefined): string {
  if (!type) return 'NONE';
  return ELEMENT_NAMES.get(type.value) ?? String(type.value);
}

function formatHeaderTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

async function loadLanguageMap(
  resourceDir: string,
  language: string,
  tableName: string
): Promise<Record<string, string>> {
  const filePath = path.join(resourceDir, 'language', language, tableName);
  try {
    const raw = await readFile(filePath, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string') out[k] = v;
      }
      return out;
    }
  } catch {
    // Missing language file falls back to raw keys (matches Handbook.java).
  }
  return {};
}

/** Ported from emu.nebula.util.Handbook. */
export async function generateHandbook(
  gameData: GameData,
  resourceDir: string,
  language: string,
  outputPath = './Nebula Handbook.txt'
): Promise<void> {
  const lines: string[] = [
    `# Nebula ${GAME_VERSION} Handbook`,
    `# Created ${formatHeaderTime(new Date())}`,
    '',
    '',
    '# Characters',
  ];

  const charIds = [...gameData.characterDataTable.keys()].sort((a, b) => a - b);
  const charLang = await loadLanguageMap(resourceDir, language, 'Character.json');
  for (const id of charIds) {
    const data = gameData.characterDataTable.get(id);
    if (!data) continue;
    const name = charLang[data.Name] ?? data.Name;
    lines.push(`${data.Id} : ${name} (${formatElement(data.elementType)})`);
  }

  lines.push('', '', '# Items');
  const itemIds = [...gameData.itemDataTable.keys()].sort((a, b) => a - b);
  const itemLang = await loadLanguageMap(resourceDir, language, 'Item.json');
  for (const id of itemIds) {
    const data = gameData.itemDataTable.get(id);
    if (!data) continue;
    const name = itemLang[data.Title] ?? data.Title;
    const typeName = ItemType[data.Type] ?? String(data.Type);
    let line = `${data.Id} : ${name} [${typeName}]`;

    if (data.Type === ItemType.Disc) {
      const discData = gameData.discDataTable.get(id);
      if (discData) {
        line += ` (${formatElement(discData.elementType)})`;
      }
    }

    if (data.Type === ItemType.CharacterSkin) {
      const skinData = gameData.characterSkinDataTable.get(id);
      if (skinData && name !== '???') {
        skinData.released = Object.prototype.hasOwnProperty.call(itemLang, data.Title);
      }
    }

    lines.push(line);
  }

  lines.push('', '', '# Potentials');
  const potentialIds = [...gameData.potentialDataTable.keys()].sort((a, b) => a - b);
  const potentialLang = await loadLanguageMap(resourceDir, language, 'Potential.json');
  for (const id of potentialIds) {
    const data = gameData.potentialDataTable.get(id);
    if (!data) continue;
    const charData = gameData.characterDataTable.get(data.CharId);
    const charName = charData ? (charLang[charData.Name] ?? charData.Name) : String(data.CharId);
    const itemData = gameData.itemDataTable.get(id);
    const itemName = itemData ? (itemLang[itemData.Title] ?? itemData.Title) : String(id);
    const desc = potentialLang[data.BriefDesc] ?? data.BriefDesc;
    lines.push(`${data.Id} : [${charName}] ${itemName} - ${desc}`);
  }

  await writeFile(outputPath, `${lines.join('\n')}\n`, 'utf8');
}
