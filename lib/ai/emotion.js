const signals = {
  en: {
    fear: /\b(?:worried|anxious|afraid|scared|nervous|overwhelmed)\b/i,
    anger: /\b(?:frustrated|angry|annoyed|upset with)\b/i,
    sadness: /\b(?:sad|disappointed|upset about|homesick)\b/i,
    joy: /\b(?:excited|delighted|thrilled|happy)\b/i
  },
  zh: {
    fear: /担心|擔心|焦虑|焦慮|害怕|紧张|緊張/,
    anger: /生气|生氣|恼火|惱火|烦躁|煩躁/,
    sadness: /难过|難過|失望|伤心|傷心|想家/,
    joy: /开心|開心|兴奋|興奮|期待/
  }
};

export function ruleEmotion(message, language) {
  const checks = signals[language] || signals.en;
  const text = message.normalize("NFKC")
    .replace(/\b(?:not|never)\s+(?:(?:at all|really|very|that)\s+)?\p{L}+/giu, "")
    .replace(/(?:不|并不|並不)(?:太|怎么|怎麼)?(?:担心|擔心|焦虑|焦慮|害怕|紧张|緊張|生气|生氣|难过|難過|开心|開心)/gu, "");
  for (const [emotion, pattern] of Object.entries(checks)) {
    if (pattern.test(text)) return emotion;
  }
  return "neutral";
}

const openings = {
  en: {
    fear: "Let's take this one step at a time.",
    anger: "That sounds frustrating. Let's focus on what you can do next.",
    sadness: "That sounds disappointing. Here are some practical next steps."
  },
  zh: {
    fear: "我们一步一步来。",
    anger: "遇到这种情况确实容易着急。我们先看看接下来能做什么。",
    sadness: "遇到这种情况可能会有些失落。我们先看看有哪些可行的安排。"
  }
};

export function emotionOpening(emotion, language) {
  return openings[language]?.[emotion] ?? "";
}

// A short, standalone feeling introduces the question but carries no travel
// details. Strip only the explicit phrases below for FAQ lookup. The full turn
// still goes through policy checks and is retained as the user's message.
export function questionAfterEmotion(message, language) {
  const en = /^(?:i(?:'m| am) (?:a bit |a little )?(?:worried|anxious|nervous|frustrated|upset|disappointed|sad))[.!]\s+/i;
  const zh = /^我(?:有点|有點|很|非常)?(?:担心|擔心|焦虑|焦慮|紧张|緊張|烦躁|煩躁|失望|难过|難過)[。！]\s*/;
  const original = message.trim();
  return original.replace(language === "zh" ? zh : en, "") || original;
}
