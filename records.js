export function packRecords(data) {
  const records = new Map();
  records.set("profile", { lastSelectedDate: data.lastSelectedDate });
  if (data.foods.length || data.foodOrder) {
    records.set("foods", {
      items: Object.fromEntries(data.foods.map(food => [food.id, food])),
      order: data.foodOrder || [],
    });
  }
  for (const [date, weight] of Object.entries(data.weights)) records.set(date, { weight });
  for (const entry of data.entries) {
    if (!records.has(entry.date)) records.set(entry.date, {});
    const day = records.get(entry.date);
    day.entries ??= {};
    day.entries[entry.id] = entry;
  }
  return records;
}

export function unpackRecords(records) {
  const data = { entries: [], foods: [], weights: {}, lastSelectedDate: null };
  for (const [id, record] of records) {
    if (id === "profile") {
      data.lastSelectedDate = record.lastSelectedDate;
    } else if (id === "foods") {
      data.foods = Object.values(record.items || {});
      data.foodOrder = record.order;
    } else {
      if (record.weight) data.weights[id] = record.weight;
      // A concurrent delete followed by a color/order patch can leave only metadata.
      for (const entry of Object.values(record.entries || {})) {
        if (entry.id && entry.date === id) data.entries.push(entry);
      }
    }
  }
  return data;
}

export function parseBackup(text, isDate, builtInIds, colors) {
  const backup = JSON.parse(text);
  const data = backup?.data;
  if (backup?.format !== "calorie-pwa" || backup.version !== 1 ||
      !Array.isArray(data?.entries) || !Array.isArray(data.foods) ||
      !data.weights || typeof data.weights !== "object" || Array.isArray(data.weights) ||
      !isDate(data.lastSelectedDate)) {
    throw new Error("請選擇每日營養紀錄的完整 JSON 備份。");
  }
  const ids = new Set(builtInIds);
  const validAmount = value => Number.isFinite(value) && value >= 0;
  function validateItem(item) {
    if (typeof item?.id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(item.id) ||
        /^__.*__$/.test(item.id) || ids.has(item.id) ||
        typeof item.name !== "string" || !item.name.trim() ||
        !validAmount(item.calories) || !validAmount(item.protein)) {
      throw new Error("備份中含有無效或重複的食物紀錄。");
    }
    ids.add(item.id);
  }
  for (const entry of data.entries) {
    validateItem(entry);
    if (!isDate(entry.date) || !Number.isInteger(entry.sortOrder) || entry.sortOrder < 0 ||
        !colors.includes(entry.color)) {
      throw new Error("備份中的日期、排序或顏色無效。");
    }
  }
  for (const food of data.foods) {
    validateItem(food);
    if (typeof food.basis !== "string" || !food.basis.trim() || food.builtIn) {
      throw new Error("備份中的自訂食物基準無效。");
    }
  }
  for (const [date, weight] of Object.entries(data.weights)) {
    if (!isDate(date) || !Number.isFinite(weight) || weight <= 0) {
      throw new Error("備份中含有無效的體重紀錄。");
    }
  }
  if (data.foodOrder !== undefined) {
    const foodIds = new Set([...builtInIds, ...data.foods.map(food => food.id)]);
    if (!Array.isArray(data.foodOrder) || data.foodOrder.some(id => !foodIds.has(id)) ||
        new Set(data.foodOrder).size !== data.foodOrder.length) {
      throw new Error("備份中的食物順序無效。");
    }
  }
  if (!data.entries.length && !data.foods.length && !Object.keys(data.weights).length) {
    throw new Error("這份備份沒有紀錄。");
  }
  return data;
}
