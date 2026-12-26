export type BotMessageIntent = {
  startParam: string;
  replyText: string;
};

const SPECIALTY_REPLY =
  "Нашел врачей по вашему запросу. Откройте Mini App для просмотра списка:";

const PROMO_REPLY = "Показываю актуальные медицинские акции в клиниках Минска:";

const CLINIC_REPLY =
  "Нашел клинику по вашему запросу. Откройте Mini App для просмотра карточки:";

const FALLBACK_REPLY =
  "Поищу это в каталоге врачей и клиник Минска. Откройте Mini App для просмотра результатов:";

const intentRules: Array<{
  pattern: RegExp;
  startParam: string;
  replyText: string;
}> = [
  {
    pattern: /(^|[\s,.!?;:])(акци[ияйю]|скидк[аиуой]?|промо|дешевле)(?=$|[\s,.!?;:])/iu,
    startParam: "tab_promotions",
    replyText: PROMO_REPLY,
  },
  {
    pattern: /(^|[\s,.!?;:])(педиатр|детск(?:ий|ая|ое|ие|ого|ому)?)(?=$|[\s,.!?;:])/iu,
    startParam: "specialty_pediatr",
    replyText: SPECIALTY_REPLY,
  },
  {
    pattern: /(^|[\s,.!?;:])(дерматолог|кожа|кожн(?:ый|ая|ое|ые|ого|ому)?)(?=$|[\s,.!?;:])/iu,
    startParam: "specialty_derm",
    replyText: SPECIALTY_REPLY,
  },
  {
    pattern: /(^|[\s,.!?;:])(кардиолог|сердце|сердечн(?:ый|ая|ое|ые|ого|ому)?)(?=$|[\s,.!?;:])/iu,
    startParam: "specialty_cardio",
    replyText: SPECIALTY_REPLY,
  },
  {
    pattern: /(^|[\s,.!?;:])(гинеколог|гинекология)(?=$|[\s,.!?;:])/iu,
    startParam: "specialty_gyn",
    replyText: SPECIALTY_REPLY,
  },
  {
    pattern: /(^|[\s,.!?;:])(стоматолог|зуб|зубы|зубн(?:ой|ая|ое|ые|ого|ому)?)(?=$|[\s,.!?;:])/iu,
    startParam: "specialty_dent",
    replyText: SPECIALTY_REPLY,
  },
  {
    pattern: /(^|[\s,.!?;:])(лодэ|л[оo]дэ|lode)(?=$|[\s,.!?;:])/iu,
    startParam: "clinic_lode",
    replyText: CLINIC_REPLY,
  },
  {
    pattern: /(^|[\s,.!?;:])(нордин|nordin)(?=$|[\s,.!?;:])/iu,
    startParam: "clinic_nordin",
    replyText: CLINIC_REPLY,
  },
  {
    pattern: /(^|[\s,.!?;:])(экомедсервис|экомед|ecomedservice|ems)(?=$|[\s,.!?;:])/iu,
    startParam: "clinic_ems",
    replyText: CLINIC_REPLY,
  },
  {
    pattern: /(^|[\s,.!?;:])(клиника|клиники|медцентр|медцентры|центр)(?=$|[\s,.!?;:])/iu,
    startParam: "tab_clinics",
    replyText: "Открою поиск по клиникам Минска в Mini App:",
  },
];

const translitMap: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "e",
  ж: "zh",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "h",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "sch",
  ъ: "",
  ы: "y",
  ь: "",
  э: "e",
  ю: "yu",
  я: "ya",
};

export function toSafeTranslit(value: string) {
  return value
    .trim()
    .toLocaleLowerCase("ru-RU")
    .split("")
    .map((character) => translitMap[character] ?? character)
    .join("")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_{2,}/g, "_")
    .slice(0, 52);
}

function normalizeText(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

export function parseMessageIntent(text: string): BotMessageIntent | null {
  const normalized = normalizeText(text);
  if (!normalized) {
    return null;
  }

  for (const rule of intentRules) {
    if (rule.pattern.test(normalized)) {
      return {
        startParam: rule.startParam,
        replyText: rule.replyText,
      };
    }
  }

  if (normalized.length >= 3 && normalized.length <= 20) {
    const safeQuery = toSafeTranslit(normalized);
    if (safeQuery) {
      return {
        startParam: `query_${safeQuery}`.slice(0, 64),
        replyText: FALLBACK_REPLY,
      };
    }
  }

  return null;
}
