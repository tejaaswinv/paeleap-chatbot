// Explicit commands keep durable records independent of free-text transcripts.
const preferences = {
  diet: { label: ["diet", "饮食"], values: { vegetarian: "素食", vegan: "纯素" } },
  transit: { label: ["transit", "交通"], values: { metro: "地铁", walking: "步行", rail: "火车", taxi: "出租车" } },
  pace: { label: ["pace", "节奏"], values: { relaxed: "悠闲", balanced: "适中", packed: "紧凑" } },
  budget: { label: ["budget", "预算"], values: { low: "节省", medium: "适中", high: "宽裕" } }
};

const fields = Object.keys(preferences);
const fieldFor = value => fields.find(field => preferences[field].label.includes(value));
const valueFor = (field, value) => Object.entries(preferences[field].values)
  .find(([key, zh]) => key === value || zh === value)?.[0];

export function preferenceCommand(message) {
  const text = message.normalize("NFKC").trim().toLowerCase().replace(/[.!?。！？]+$/u, "").trim();
  if (/^(?:what are my saved (?:travel )?preferences|show my (?:saved )?(?:travel )?preferences|查看我的旅行偏好)$/.test(text)) {
    return { action: "read" };
  }
  if (/^(?:forget (?:all )?my (?:saved )?(?:travel )?preferences|忘记我的旅行偏好)$/.test(text)) {
    return { action: "delete" };
  }
  const targetedRead = /^(?:what is my saved |查看我保存的)(diet|transit|pace|budget|饮食|交通|节奏|预算)$/.exec(text);
  if (targetedRead) return { action: "read", field: fieldFor(targetedRead[1]) };
  const targetedDelete = /^(?:forget my (?:saved )?|忘记我的)(diet|transit|pace|budget|饮食|交通|节奏|预算)$/.exec(text);
  if (targetedDelete) return { action: "delete", field: fieldFor(targetedDelete[1]) };
  const save = /^(?:remember my (diet|transit|pace|budget)(?: is |\s*:\s*)|记住我的(饮食|交通|节奏|预算)\s*(?:是|为|:)\s*)([^\n]+)$/.exec(text);
  if (!save) return null;
  const field = fieldFor(save[1] || save[2]);
  const value = valueFor(field, save[3].trim());
  return value ? { action: "save", field, value } : { action: "help", field };
}

function display(field, value, language) {
  const definition = preferences[field];
  return language === "zh" ? `${definition.label[1]}：${definition.values[value]}`
    : `${definition.label[0]}: ${value}`;
}

export function preferenceReply(command, language, { enabled, records = null } = {}) {
  const zh = language === "zh";
  if (!enabled) return zh ? "此环境未启用跨会话偏好保存。" : "Cross-session preferences are unavailable in this environment.";
  if (command.action === "help") {
    const choices = Object.keys(preferences[command.field].values).map(value => zh
      ? preferences[command.field].values[value] : value).join(zh ? "、" : ", ");
    return zh ? `可用选项为${choices}。请选择一项。` : `Choose one of these values to save this preference: ${choices}.`;
  }
  if (records === null) return zh ? "暂时无法访问已保存的偏好，请稍后重试。"
    : "Saved preferences are temporarily unavailable. Please try again.";
  if (command.action === "save") {
    const item = display(command.field, command.value, language);
    return zh ? `已保存${item}，将在 30 天后过期。` : `Saved ${item} for 30 days.`;
  }
  if (command.action === "delete") return zh ? "已删除所选的旅行偏好。" : "Cleared the selected saved preferences.";

  // Stable order favours diet and modes of transport when presenting a profile.
  const items = new Map(records.filter(row => fields.includes(row?.field) &&
    Object.hasOwn(preferences[row.field].values, row.value) &&
    (!command.field || command.field === row.field)).map(row => [row.field, row.value]));
  if (!items.size) return zh ? "没有找到已保存的偏好。" : "There are no matching saved preferences.";
  const list = fields.filter(field => items.has(field)).map(field => "- " + display(field, items.get(field), language)).join("\n");
  return (zh ? "你已保存的旅行偏好\n" : "Your saved travel preferences\n") + list;
}
