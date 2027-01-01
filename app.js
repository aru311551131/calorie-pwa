import { cancelDrag, sortHandle } from "./sorting.js";
import { firebaseConfig } from "./firebase-config.js";
import { packRecords, unpackRecords, parseBackup } from "./records.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, sendPasswordResetEmail, signOut,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection,
  doc, onSnapshot, writeBatch, deleteField, runTransaction, getDocsFromServer,
  query, limit, waitForPendingWrites, terminate, clearIndexedDbPersistence,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const app = firebaseConfig && initializeApp(firebaseConfig);
const auth = app && getAuth(app);
const db = app && initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});
const entryColors = [...document.querySelector("#entryTemplate").content.querySelectorAll("option")].map(option => option.value);
const defaultEntryColor = "white";

const defaultFoods = [
  { id: "raw-skinless-chicken-breast", name: "雞胸（去皮）", calories: 110, protein: 23, basis: "100g 生食重", builtIn: true },
  { id: "raw-skin-on-chicken-breast", name: "雞胸（含皮）", calories: 165, protein: 21, basis: "100g 生食重", builtIn: true },
  { id: "raw-skinless-chicken-leg", name: "雞腿（去皮）", calories: 140, protein: 20, basis: "100g 生食重", builtIn: true },
  { id: "raw-skin-on-chicken-leg", name: "雞腿（含皮）", calories: 210, protein: 18, basis: "100g 生食重", builtIn: true },
  { id: "raw-pork-loin", name: "豬里肌", calories: 140, protein: 22, basis: "100g 生食重", builtIn: true },
  { id: "raw-beef-loin", name: "牛里肌", calories: 150, protein: 22, basis: "100g 生食重", builtIn: true },
  { id: "egg-per-piece", name: "雞蛋（1顆）", calories: 70, protein: 6, basis: "1顆", builtIn: true },
];

let state = createDefaultState();
let selectedDate = state.lastSelectedDate;
let visibleMonth = startOfMonth(parseDateInput(selectedDate));
let currentUser = null;
let currentView = "home";
let editingId = null;
let cloudReady = false;
let stopListening = null;
let hasPendingWrites = false;

const els = {
  appShell: document.querySelector("#appShell"),
  workspace: document.querySelector("#workspace"),
  calendarPane: document.querySelector("#calendarPane"),
  dayPane: document.querySelector("#dayPane"),
  exportPane: document.querySelector("#exportPane"),
  foodPane: document.querySelector("#foodPane"),
  monthLabel: document.querySelector("#monthLabel"),
  calendarGrid: document.querySelector("#calendarGrid"),
  prevMonth: document.querySelector("#prevMonth"),
  nextMonth: document.querySelector("#nextMonth"),
  todayButton: document.querySelector("#todayButton"),
  backToCalendarButton: document.querySelector("#backToCalendarButton"),
  dayTitle: document.querySelector("#dayTitle"),
  dailyWeight: document.querySelector("#dailyWeight"),
  dailyCalories: document.querySelector("#dailyCalories"),
  dailyProtein: document.querySelector("#dailyProtein"),
  weightForm: document.querySelector("#weightForm"),
  weightInput: document.querySelector("#weightInput"),
  clearWeightButton: document.querySelector("#clearWeightButton"),
  entryForm: document.querySelector("#entryForm"),
  entryDate: document.querySelector("#entryDate"),
  entryName: document.querySelector("#entryName"),
  entryProtein: document.querySelector("#entryProtein"),
  entryCalories: document.querySelector("#entryCalories"),
  entryList: document.querySelector("#entryList"),
  entrySubmit: document.querySelector("#entrySubmit"),
  cancelEdit: document.querySelector("#cancelEdit"),
  backupButton: document.querySelector("#backupButton"),
  backupStatus: document.querySelector("#backupStatus"),
  entryTemplate: document.querySelector("#entryTemplate"),
  foodSearch: document.querySelector("#foodSearch"),
  foodSelect: document.querySelector("#foodSelect"),
  servingLabel: document.querySelector("#servingLabel"),
  servingAmount: document.querySelector("#servingAmount"),
  calcCalories: document.querySelector("#calcCalories"),
  calcProtein: document.querySelector("#calcProtein"),
  foodTableBody: document.querySelector("#foodTableBody"),
  foodForm: document.querySelector("#foodForm"),
  foodName: document.querySelector("#foodName"),
  foodBasis: document.querySelector("#foodBasis"),
  foodCalories: document.querySelector("#foodCalories"),
  foodProtein: document.querySelector("#foodProtein"),
  exportForm: document.querySelector("#exportForm"),
  exportStartDate: document.querySelector("#exportStartDate"),
  exportEndDate: document.querySelector("#exportEndDate"),
  resetButton: document.querySelector("#resetButton"),
  updateButton: document.querySelector("#updateButton"),
  authForm: document.querySelector("#authForm"),
  authEmail: document.querySelector("#authEmail"),
  authPassword: document.querySelector("#authPassword"),
  authStatus: document.querySelector("#authStatus"),
  signUpButton: document.querySelector("#signUpButton"),
  resetPasswordButton: document.querySelector("#resetPasswordButton"),
  importButton: document.querySelector("#importButton"),
  backupFile: document.querySelector("#backupFile"),
  manualSyncButton: document.querySelector("#manualSyncButton"),
  signOutButton: document.querySelector("#signOutButton"),
};

init();

function init() {
  els.entryDate.value = selectedDate;
  els.exportStartDate.value = toDateInputValue(startOfMonth(parseDateInput(selectedDate)));
  els.exportEndDate.value = selectedDate;
  bindEvents();
  render();
  registerServiceWorker();
  initCloudAuth();
}

function bindEvents() {
  els.prevMonth.addEventListener("click", () => {
    visibleMonth = addMonths(visibleMonth, -1);
    renderCalendar();
  });

  els.nextMonth.addEventListener("click", () => {
    visibleMonth = addMonths(visibleMonth, 1);
    renderCalendar();
  });

  els.todayButton.addEventListener("click", () => {
    setSelectedDate(toDateInputValue(new Date()));
    render();
  });

  els.cancelEdit.addEventListener("click", resetEntryForm);
  els.backToCalendarButton.addEventListener("click", () => {
    resetEntryForm();
    showCalendarView();
  });

  els.entryDate.addEventListener("change", (event) => {
    if (!event.target.value) return;
    setSelectedDate(event.target.value);
    render();
  });

  els.entryForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const original = state.entries.find(item => item.id === editingId);
    if (editingId && !original) {
      resetEntryForm();
      window.alert("這筆紀錄已被刪除。");
      return;
    }
    const date = els.entryDate.value;
    const entry = {
      id: original?.id ?? createId(),
      date,
      name: els.entryName.value.trim(),
      protein: roundOne(toNumber(els.entryProtein.value)),
      calories: Math.round(toNumber(els.entryCalories.value)),
      sortOrder: original?.sortOrder ?? getNextEntrySortOrder(date),
      color: original?.color ?? defaultEntryColor,
    };
    if (!entry.name || !isDateInputValue(date)) return;
    const fields = original
      ? { name: entry.name, protein: entry.protein, calories: entry.calories }
      : entry;
    saveChange(date, { entries: { [entry.id]: fields } });
    resetEntryForm();
    els.entryName.focus();
  });

  els.foodSearch.addEventListener("input", renderFoodTable);
  els.foodSelect.addEventListener("change", () => {
    setDefaultServingAmount(getSelectedFood());
    updateCalculator();
  });
  els.servingAmount.addEventListener("input", updateCalculator);

  els.weightForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const weight = roundWeight(toDecimalNumber(els.weightInput.value));
    if (weight <= 0) return;
    saveChange(selectedDate, { weight });
  });

  els.clearWeightButton.addEventListener("click", () => {
    saveChange(selectedDate, { weight: deleteField() });
  });

  els.foodForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const food = {
      id: createId(),
      name: els.foodName.value.trim(),
      calories: Math.round(toNumber(els.foodCalories.value)),
      protein: roundOne(toNumber(els.foodProtein.value)),
      basis: normalizeBasis(els.foodBasis.value),
      builtIn: false,
    };

    if (!food.name || !food.basis) return;
    saveChange("foods", {
      items: { [food.id]: food },
      order: [...state.foods.map(item => item.id), food.id],
    });
    els.foodForm.reset();
  });

  els.exportForm.addEventListener("submit", (event) => {
    event.preventDefault();
    exportRange(els.exportStartDate.value, els.exportEndDate.value);
  });

  els.backupButton.addEventListener("click", exportBackup);
  els.importButton.addEventListener("click", () => els.backupFile.click());
  els.backupFile.addEventListener("change", () => importBackup(els.backupFile.files[0]));
  els.resetButton.addEventListener("click", clearOfflineCache);
  els.updateButton.addEventListener("click", refreshAppVersion);
  els.authForm.addEventListener("submit", event => {
    event.preventDefault();
    authenticate("login");
  });
  els.signUpButton.addEventListener("click", () => authenticate("signup"));
  els.resetPasswordButton.addEventListener("click", () => authenticate("reset"));
  els.manualSyncButton.addEventListener("click", syncCloudState);
  els.signOutButton.addEventListener("click", async () => {
    if (hasPendingWrites && !window.confirm("仍有未同步的修改，確定登出？")) return;
    try {
      await signOut(auth);
    } catch (error) {
      setAuthStatus(cloudError(error));
    }
  });
}

function render() {
  renderCalendar();
  renderDay();
  renderFoodTools();
  updateAppView();
}

function showCalendarView() {
  currentView = "calendar";
  render();
}

function showDayView(dateValue = selectedDate) {
  setSelectedDate(dateValue);
  currentView = "day";
  render();
}

function updateAppView() {
  const isLoggedIn = Boolean(currentUser) && cloudReady;
  if (!isLoggedIn) currentView = "home";
  else if (currentView === "home") currentView = "calendar";
  const activeView = currentView;
  const isCalendarView = activeView === "calendar";
  const isDayView = activeView === "day";

  document.body.dataset.view = activeView;
  els.appShell.dataset.view = activeView;
  els.workspace.dataset.view = activeView;
  els.workspace.hidden = !isLoggedIn;
  els.calendarPane.hidden = !isCalendarView;
  els.exportPane.hidden = !isCalendarView;
  els.dayPane.hidden = !isDayView;
  els.foodPane.hidden = !isDayView;
}

function renderCalendar() {
  const year = visibleMonth.getFullYear();
  const month = visibleMonth.getMonth();
  const monthStart = new Date(year, month, 1);
  const monthEnd = new Date(year, month + 1, 0);
  const startOffset = (monthStart.getDay() + 6) % 7;
  const gridStart = addDays(monthStart, -startOffset);
  const todayValue = toDateInputValue(new Date());

  els.monthLabel.textContent = `${year} 年 ${month + 1} 月`;
  els.calendarGrid.innerHTML = "";

  for (let index = 0; index < 42; index += 1) {
    const date = addDays(gridStart, index);
    const value = toDateInputValue(date);
    const totals = getTotalsForDate(value);
    const weight = getWeightForDate(value);
    const calendarTotals = getCalendarTotalsDisplay(totals, weight);
    const compactTotals = getCompactCalendarTotalsDisplay(totals, weight);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "day-button";
    button.setAttribute("aria-label", `${value}，體重 ${formatWeight(weight)} kg，${calendarTotals.calories}，蛋白質 ${calendarTotals.protein}`);
    if (date < monthStart || date > monthEnd) button.classList.add("is-muted");
    if (value === selectedDate) button.classList.add("is-selected");
    if (value === todayValue) button.classList.add("is-today");

    button.innerHTML = `
      <span class="day-number">${date.getDate()}</span>
      <span class="day-totals">
        <span>${formatCalendarWeight(weight)}</span>
        <span>${compactTotals.calories}</span>
        <span>${compactTotals.protein}</span>
      </span>
      ${totals.count || weight ? '<span class="day-dot" aria-hidden="true"></span>' : ""}
    `;

    button.addEventListener("click", () => {
      showDayView(value);
    });

    els.calendarGrid.append(button);
  }
}

function resetEntryForm() {
  editingId = null;
  els.entryForm.reset();
  els.entryDate.value = selectedDate;
  els.entryDate.disabled = false;
  els.cancelEdit.hidden = true;
  els.entrySubmit.textContent = "加入紀錄";
}

function editEntry(entry) {
  editingId = entry.id;
  els.entryDate.disabled = true;
  els.entryName.value = entry.name;
  els.entryProtein.value = entry.protein;
  els.entryCalories.value = entry.calories;
  els.cancelEdit.hidden = false;
  els.entrySubmit.textContent = "儲存修改";
  els.entryName.focus({ preventScroll: true });
  els.entryForm.scrollIntoView({ block: "center" });
}

function renderDay() {
  cancelDrag(els.entryList);
  const date = parseDateInput(selectedDate);
  const totals = getTotalsForDate(selectedDate);
  const weight = getWeightForDate(selectedDate);
  const entries = state.entries
    .filter((entry) => entry.date === selectedDate)
    .sort(compareEntryOrder);

  els.dayTitle.textContent = formatDateTitle(date);
  els.dailyWeight.textContent = formatWeight(weight);
  els.dailyCalories.textContent = totals.calories;
  els.dailyProtein.textContent = formatAmount(totals.protein);
  els.entryDate.value = selectedDate;
  if (document.activeElement !== els.weightInput) {
    els.weightInput.value = weight ? formatWeight(weight, "") : "";
  }
  els.entryList.innerHTML = "";

  if (!entries.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "這天還沒有紀錄。";
    els.entryList.append(empty);
    return;
  }

  entries.forEach((entry) => {
    const node = els.entryTemplate.content.firstElementChild.cloneNode(true);
    node.dataset.entryId = entry.id;
    node.dataset.color = normalizeEntryColor(entry.color);
    node.querySelector("h3").textContent = entry.name;
    node.querySelector("p").textContent = `${entry.calories} kcal · ${formatAmount(entry.protein)} g 蛋白質`;
    node.prepend(sortHandle(node, entry, saveEntryOrder));
    const picker = node.querySelector(".entry-color");
    picker.value = node.dataset.color;
    picker.setAttribute("aria-label", entry.name + " 顏色");
    picker.addEventListener("change", () => {
      const color = normalizeEntryColor(picker.value);
      saveChange(entry.date, { entries: { [entry.id]: { color } } });
    });
    node.querySelector(".edit-entry").addEventListener("click", () => editEntry(entry));
    node.querySelector("[data-entry-delete]").addEventListener("click", () => {
      if (!window.confirm("刪除「" + entry.name + "」這筆紀錄？")) return;
      if (editingId === entry.id) resetEntryForm();
      saveChange(entry.date, { entries: { [entry.id]: deleteField() } });
    });
    els.entryList.append(node);
  });
}

function saveEntryOrder(ids) {
  const entries = Object.fromEntries(ids.map((id, sortOrder) => [id, { sortOrder }]));
  saveChange(selectedDate, { entries });
}

function saveFoodOrder(ids) {
  // When searching, only swap the visible items within their original slots.
  const visible = new Set(ids);
  let next = 0;
  const order = state.foods.map(food => visible.has(food.id) ? ids[next++] : food.id);
  saveChange("foods", { order });
}

function renderFoodTools() {
  renderFoodSelect();
  renderFoodTable();
  updateCalculator();
}

function renderFoodSelect() {
  const current = els.foodSelect.value;
  els.foodSelect.innerHTML = "";
  state.foods.forEach((food) => {
    const option = document.createElement("option");
    option.value = food.id;
    option.textContent = food.name;
    els.foodSelect.append(option);
  });

  if (state.foods.some((food) => food.id === current)) {
    els.foodSelect.value = current;
  }
  setDefaultServingAmount(false);
}

function renderFoodTable() {
  cancelDrag(els.foodTableBody);
  const query = els.foodSearch.value.trim().toLocaleLowerCase();
  els.foodTableBody.innerHTML = "";

  state.foods
    .filter((food) => food.name.toLocaleLowerCase().includes(query))
    .forEach((food) => {
      const row = document.createElement("tr");
      row.innerHTML = `
        <td class="order-column"></td>
        <td>${escapeHtml(food.name)}</td>
        <td>${escapeHtml(getBaseLabel(food))}</td>
        <td>${food.calories} kcal</td>
        <td>${formatAmount(food.protein)} g</td>
        <td></td>
      `;

      row.firstElementChild.append(sortHandle(row, food, saveFoodOrder));
      const actionCell = row.lastElementChild;
      const chooseButton = document.createElement("button");
      chooseButton.type = "button";
      chooseButton.className = "text-button";
      chooseButton.textContent = "計算";
      chooseButton.addEventListener("click", () => {
        els.foodSelect.value = food.id;
        setDefaultServingAmount();
        updateCalculator();
        els.servingAmount.focus();
      });
      actionCell.append(chooseButton);

      if (!food.builtIn) {
        const removeButton = document.createElement("button");
        removeButton.type = "button";
        removeButton.className = "text-button danger";
        removeButton.textContent = "移除";
        removeButton.addEventListener("click", () => {
          if (!window.confirm("移除自訂食物「" + food.name + "」？")) return;
          const order = state.foods.filter(item => item.id !== food.id).map(item => item.id);
          saveChange("foods", { items: { [food.id]: deleteField() }, order });
        });
        actionCell.append(removeButton);
      }

      els.foodTableBody.append(row);
    });
}

function updateCalculator() {
  const food = getSelectedFood();
  const servings = toNumber(els.servingAmount.value);
  els.servingLabel.textContent = "份數";
  els.servingAmount.step = "0.1";
  if (!food || servings <= 0) {
    els.calcCalories.textContent = "0 kcal";
    els.calcProtein.textContent = "0 g 蛋白質";
    return;
  }

  els.calcCalories.textContent = `${Math.round(food.calories * servings)} kcal`;
  els.calcProtein.textContent = `${formatAmount(food.protein * servings)} g 蛋白質`;
}

function getSelectedFood() {
  return state.foods.find((food) => food.id === els.foodSelect.value) || state.foods[0];
}

function getTotalsForDate(dateValue) {
  return state.entries.reduce(
    (totals, entry) => {
      if (entry.date !== dateValue) return totals;
      totals.calories += Number(entry.calories) || 0;
      totals.protein += Number(entry.protein) || 0;
      totals.count += 1;
      return totals;
    },
    { calories: 0, protein: 0, count: 0 },
  );
}

function getNextEntrySortOrder(dateValue) {
  const orders = state.entries
    .filter((entry) => entry.date === dateValue)
    .map((entry) => Number(entry.sortOrder))
    .filter(Number.isFinite);

  if (!orders.length) return 0;
  return Math.max(...orders) + 1;
}

function compareEntryOrder(a, b) {
  const orderA = Number.isFinite(Number(a.sortOrder)) ? Number(a.sortOrder) : Number.MAX_SAFE_INTEGER;
  const orderB = Number.isFinite(Number(b.sortOrder)) ? Number(b.sortOrder) : Number.MAX_SAFE_INTEGER;
  if (orderA !== orderB) return orderA - orderB;
  return String(a.id || "").localeCompare(String(b.id || ""));
}

function normalizeEntryColor(value) {
  return entryColors.includes(value) ? value : defaultEntryColor;
}

function getCalendarTotalsDisplay(totals, weight) {
  if (weight && totals.count === 0) {
    return {
      calories: "XXXX kcal",
      protein: "XXX g P",
    };
  }
  return {
    calories: `${totals.calories} kcal`,
    protein: `${formatAmount(totals.protein)} g P`,
  };
}

function getCompactCalendarTotalsDisplay(totals, weight) {
  if (weight && totals.count === 0) {
    return {
      calories: "XXXX",
      protein: "XXXP",
    };
  }
  return {
    calories: `${totals.calories}k`,
    protein: `${formatCompactProtein(totals.protein)}P`,
  };
}

function formatCalendarWeight(value) {
  return `${formatWeight(value)}kg`;
}

function formatCompactProtein(value) {
  const protein = roundOne(value);
  if (Number.isInteger(protein)) return String(protein);
  return protein.toLocaleString("zh-Hant-TW", {
    maximumFractionDigits: 1,
  });
}

function getWeightForDate(dateValue) {
  const weight = Number(state.weights?.[dateValue]);
  return Number.isFinite(weight) && weight > 0 ? weight : null;
}

function setSelectedDate(dateValue) {
  if (!isDateInputValue(dateValue)) return;
  selectedDate = dateValue;
  state.lastSelectedDate = dateValue;
  visibleMonth = startOfMonth(parseDateInput(dateValue));
  els.entryDate.value = dateValue;
}

function setAuthStatus(message) {
  els.authStatus.textContent = message;
}

function cloudError(error) {
  const messages = {
    "auth/email-already-in-use": "此信箱已有帳號，請登入或按「設定／忘記密碼」。",
    "auth/invalid-email": "請確認信箱格式。",
    "auth/invalid-credential": "請確認信箱及密碼。舊版帳號首次登入請先按「設定／忘記密碼」。",
    "auth/weak-password": "請使用至少 6 碼的密碼。",
    "auth/network-request-failed": "請確認網路連線。",
    "auth/too-many-requests": "嘗試次數過多，請稍後再試。",
    "permission-denied": "無法存取資料，請檢查 Firestore 權限。",
    "unavailable": "目前無法連線，請稍後再試。",
  };
  return messages[error.code] || error.message || "請稍後再試。";
}

async function authenticate(action) {
  if (!auth) return;
  const email = els.authEmail.value.trim();
  const password = els.authPassword.value;
  if (!els.authEmail.reportValidity()) return;
  if (action !== "reset" && !els.authPassword.reportValidity()) return;
  els.authForm.inert = true;
  try {
    if (action === "reset") {
      await sendPasswordResetEmail(auth, email);
      setAuthStatus("若此信箱已註冊，請開啟信中的連結設定密碼，再回來登入。");
    } else {
      setAuthStatus("登入中...");
      const login = action === "signup" ? createUserWithEmailAndPassword : signInWithEmailAndPassword;
      await login(auth, email, password);
    }
  } catch (error) {
    setAuthStatus(cloudError(error));
  } finally {
    els.authForm.inert = false;
  }
}

function initCloudAuth() {
  if (!auth) {
    els.authForm.inert = true;
    setAuthStatus("尚未設定 Firebase 專案。");
    return;
  }
  onAuthStateChanged(auth, user => {
    stopListening?.();
    currentUser = user;
    cloudReady = false;
    hasPendingWrites = false;
    state = createDefaultState();
    currentView = "home";
    resetEntryForm();
    els.foodForm.reset();
    els.foodSearch.value = "";
    els.authPassword.value = "";
    els.backupStatus.textContent = "";
    els.authForm.hidden = Boolean(user);
    els.signOutButton.hidden = !user;
    els.manualSyncButton.hidden = !user;
    els.resetButton.hidden = Boolean(user);
    els.workspace.inert = false;
    render();
    if (!user) {
      setAuthStatus("請用信箱和密碼登入。");
      return;
    }
    els.authEmail.value = user.email;
    listenToRecords();
  }, error => setAuthStatus(cloudError(error)));
}

function userRecords() {
  return collection(db, "users", currentUser.uid, "records");
}

function listenToRecords() {
  stopListening?.();
  const user = currentUser;
  setAuthStatus("讀取雲端紀錄中...");
  stopListening = onSnapshot(userRecords(), { includeMetadataChanges: true }, snapshot => {
    if (user !== currentUser) return;
    const { fromCache, hasPendingWrites: pending } = snapshot.metadata;
    hasPendingWrites = pending;
    if (!cloudReady && fromCache && snapshot.empty) {
      setAuthStatus("等待連線以讀取帳號資料...");
      return;
    }
    const changed = new Set(snapshot.docChanges().map(change => change.doc.id));
    if (!cloudReady || changed.size) {
      const records = snapshot.docs.map(item => [item.id, item.data()]);
      state = normalizeStoredState(unpackRecords(records));
      if (!cloudReady) {
        setSelectedDate(state.lastSelectedDate);
        els.exportStartDate.value = toDateInputValue(startOfMonth(visibleMonth));
        els.exportEndDate.value = selectedDate;
        cloudReady = true;
        render();
      } else {
        state.lastSelectedDate = selectedDate;
        if (changed.has("foods")) renderFoodTools();
        if (changed.has(selectedDate)) renderDay();
        if ([...changed].some(isDateInputValue)) renderCalendar();
      }
    }
    const status = pending ? "等待同步" : fromCache ? "離線快取" : "已同步";
    setAuthStatus(status + "：" + user.email);
  }, error => {
    if (user !== currentUser) return;
    cloudReady = false;
    updateAppView();
    setAuthStatus(cloudError(error));
  });
}

async function saveChange(recordId, fields) {
  if (!currentUser || !cloudReady) return;
  const user = currentUser;
  try {
    const records = userRecords();
    const batch = writeBatch(db);
    // Only touch the edited fields. The profile also guards concurrent imports.
    batch.set(doc(records, recordId), fields, { merge: true });
    batch.set(doc(records, "profile"), { lastSelectedDate: selectedDate });
    hasPendingWrites = true;
    setAuthStatus("等待同步...");
    await batch.commit();
  } catch (error) {
    if (user === currentUser) {
      setAuthStatus("儲存失敗：" + cloudError(error));
      hasPendingWrites = false;
    }
  }
}

async function syncCloudState() {
  if (!currentUser) return;
  if (!cloudReady) {
    listenToRecords();
    return;
  }
  const user = currentUser;
  els.manualSyncButton.disabled = true;
  try {
    if (!navigator.onLine) throw new Error("離線中，連線後會自動同步。");
    await waitForPendingWrites(db);
    if (user !== currentUser) return;
    await getDocsFromServer(userRecords());
    if (user === currentUser && !hasPendingWrites) setAuthStatus("已同步：" + user.email);
  } catch (error) {
    if (user === currentUser) setAuthStatus(cloudError(error));
  } finally {
    els.manualSyncButton.disabled = false;
  }
}

async function clearOfflineCache() {
  if (!db || currentUser || !window.confirm("清除這台裝置的離線快取？尚未同步的修改將會遺失。")) return;
  try {
    await terminate(db);
    await clearIndexedDbPersistence(db);
  } catch {
    window.alert("請先關閉其他分頁，再試一次。");
  } finally {
    location.reload();
  }
}

async function importBackup(file) {
  if (!file || !currentUser || !cloudReady) return;
  const user = currentUser;
  const records = userRecords();
  els.backupStatus.textContent = "";
  els.workspace.inert = true;
  try {
    const builtIns = defaultFoods.map(food => food.id);
    const raw = parseBackup(await file.text(), isDateInputValue, builtIns, entryColors);
    const data = serializeState(normalizeStoredState(raw));
    if (user !== currentUser) return;
    const existing = await getDocsFromServer(query(records, limit(1)));
    const message = "此帳號已有雲端紀錄，為避免覆蓋，已停止匯入。";
    if (!existing.empty) throw new Error(message);
    if (user !== currentUser || !window.confirm("匯入至 " + user.email + "？\n" + backupSummary(data))) return;
    els.backupStatus.textContent = "匯入中...";
    const packed = packRecords(data);
    const profile = doc(records, "profile");
    await runTransaction(db, async transaction => {
      if ((await transaction.get(profile)).exists()) throw new Error(message);
      if (currentUser !== user) throw new Error("登入帳號已變更。");
      for (const [id, fields] of packed) transaction.set(doc(records, id), fields);
    });
    if (user !== currentUser) return;
    setSelectedDate(data.lastSelectedDate);
    els.exportStartDate.value = toDateInputValue(startOfMonth(visibleMonth));
    els.exportEndDate.value = selectedDate;
    render();
    els.backupStatus.textContent = "已匯入：" + backupSummary(data);
  } catch (error) {
    if (user === currentUser) {
      els.backupStatus.textContent = error instanceof SyntaxError ? "無法讀取 JSON 備份。" : cloudError(error);
    }
  } finally {
    els.workspace.inert = false;
    els.backupFile.value = "";
  }
}

function serializeState(source) {
  return {
    entries: normalizeEntries(source.entries),
    foods: getCustomFoods(source.foods),
    foodOrder: source.foods.map(food => food.id),
    weights: normalizeWeights(source.weights),
    lastSelectedDate: isDateInputValue(source.lastSelectedDate) ? source.lastSelectedDate : selectedDate,
  };
}

async function refreshAppVersion() {
  const originalText = els.updateButton.querySelector(".button-text").textContent;
  if (hasPendingWrites && !window.confirm("仍有未同步的修改，確定更新版本？")) return;
  els.updateButton.disabled = true;
  els.updateButton.querySelector(".button-text").textContent = "更新中";

  try {
    if ("serviceWorker" in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      const scope = new URL("./", location.href).href;
      await Promise.all(registrations.filter(reg => reg.scope === scope).map(reg => reg.unregister()));
    }
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.filter(key => key.startsWith("daily-nutrition-pwa-")).map(key => caches.delete(key)));
    }
  } finally {
    els.updateButton.querySelector(".button-text").textContent = originalText;
    const url = new URL(window.location.href);
    url.searchParams.set("refresh", Date.now().toString());
    window.location.replace(url.toString());
  }
}

function exportBackup() {
  if (!currentUser || !cloudReady) return;
  const data = serializeState(state);
  const backup = {
    format: "calorie-pwa",
    version: 1,
    source: "firebase",
    userId: currentUser.uid,
    exportedAt: new Date().toISOString(),
    data,
  };
  const name = "nutrition-backup-" + toDateInputValue(new Date()) + ".json";
  downloadTextFile(name, JSON.stringify(backup), "application/json;charset=utf-8");
  els.backupStatus.textContent = backupSummary(data);
}

function backupSummary(data) {
  return "飲食 " + data.entries.length + " 筆、體重 " + Object.keys(data.weights).length + " 筆、自訂食物 " + data.foods.length + " 項";
}

function exportRange(startValue, endValue) {
  if (!isDateInputValue(startValue) || !isDateInputValue(endValue)) return;

  const start = parseDateInput(startValue);
  const end = parseDateInput(endValue);
  if (start > end) {
    window.alert("開始日期不能晚於結束日期。");
    return;
  }

  const rows = [["日期", "體重kg", "熱量kcal", "蛋白質g"]];
  for (let date = new Date(start); date <= end; date = addDays(date, 1)) {
    const dateValue = toDateInputValue(date);
    const totals = getTotalsForDate(dateValue);
    rows.push([
      dateValue,
      formatWeight(getWeightForDate(dateValue), ""),
      String(totals.calories),
      formatAmount(totals.protein),
    ]);
  }

  const csv = `\uFEFF${rows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n")}`;
  const filename = `nutrition-${startValue}-to-${endValue}.csv`;
  downloadTextFile(filename, csv, "text/csv;charset=utf-8");
}

function escapeCsvCell(value) {
  const text = String(value ?? "");
  if (!/[",\r\n]/.test(text)) return text;
  return `"${text.replaceAll('"', '""')}"`;
}

function downloadTextFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function createDefaultState() {
  return {
    entries: [],
    foods: [...defaultFoods],
    weights: {},
    lastSelectedDate: toDateInputValue(new Date()),
  };
}

function normalizeStoredState(stored) {
  if (!stored || typeof stored !== "object") return createDefaultState();
  const entries = normalizeEntries(stored.entries);
  return {
    entries,
    foods: mergeFoods(Array.isArray(stored.foods) ? stored.foods : [], stored.foodOrder),
    weights: normalizeWeights(stored.weights),
    lastSelectedDate: getStoredSelectedDate({ ...stored, entries }),
  };
}

function normalizeEntries(entries) {
  if (!Array.isArray(entries)) return [];
  const normalized = entries
    .map((entry, index) => ({
      id: entry.id || createId(),
      date: entry.date,
      name: String(entry.name || "").trim(),
      protein: roundOne(entry.protein),
      calories: Math.round(toNumber(entry.calories)),
      sortOrder: toEntrySortOrder(entry.sortOrder, index),
      color: normalizeEntryColor(entry.color),
    }))
    .filter((entry) => isDateInputValue(entry.date) && entry.name);

  return normalized;
}

function toEntrySortOrder(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function getStoredSelectedDate(stored) {
  if (isDateInputValue(stored.lastSelectedDate)) return stored.lastSelectedDate;
  const entryDates = stored.entries.map((entry) => entry.date).filter(isDateInputValue);
  if (entryDates.length) return entryDates.sort()[entryDates.length - 1];
  return toDateInputValue(new Date());
}

function mergeFoods(savedFoods, foodOrder) {
  const byId = new Map(defaultFoods.map((food) => [food.id, food]));
  savedFoods
    .filter((food) => !food.builtIn)
    .map(normalizeCustomFood)
    .forEach((food) => byId.set(food.id, food));
  const sorted = [];
  if (Array.isArray(foodOrder)) {
    for (const id of foodOrder) {
      if (byId.has(id)) sorted.push(byId.get(id));
      byId.delete(id);
    }
  }
  return sorted.concat([...byId.values()]);
}

function getCustomFoods(foods) {
  if (!Array.isArray(foods)) return [];
  return foods.filter((food) => !food.builtIn).map(normalizeCustomFood);
}

function normalizeCustomFood(food) {
  return {
    id: food.id || createId(),
    name: food.name || "自訂食物",
    calories: Math.round(toNumber(food.calories)),
    protein: roundOne(toNumber(food.protein)),
    basis: normalizeBasis(food.basis || getLegacyBasis(food.unit)),
    builtIn: false,
  };
}

function normalizeWeights(weights) {
  if (!weights || typeof weights !== "object") return {};
  return Object.entries(weights).reduce((normalized, [date, weight]) => {
    const value = roundWeight(weight);
    if (isDateInputValue(date) && value > 0) normalized[date] = value;
    return normalized;
  }, {});
}

function getBaseLabel(food) {
  return `每 ${normalizeBasis(food?.basis || getLegacyBasis(food?.unit))}`;
}

function setDefaultServingAmount(force = true) {
  if (!force && els.servingAmount.value) return;
  els.servingAmount.value = "1";
}

function normalizeBasis(value) {
  return String(value || "").trim().replace(/\s+/g, " ");
}

function getLegacyBasis(unit) {
  if (unit === "piece") return "1顆";
  if (unit === "serving") return "1份";
  return "100g 生食重";
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

function toDateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateInput(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function isDateInputValue(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = parseDateInput(value);
  return toDateInputValue(date) === value;
}

function startOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date, months) {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function formatDateTitle(date) {
  return new Intl.DateTimeFormat("zh-Hant-TW", {
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(date);
}

function formatAmount(value) {
  return roundOne(value).toLocaleString("zh-Hant-TW", {
    maximumFractionDigits: 1,
  });
}

function formatWeight(value, emptyValue = "--") {
  if (!value) return emptyValue;
  return roundWeight(value).toLocaleString("zh-Hant-TW", {
    maximumFractionDigits: 2,
  });
}

function roundWeight(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function roundOne(value) {
  return Math.round((Number(value) || 0) * 10) / 10;
}

function toNumber(value) {
  return Number.parseFloat(value) || 0;
}

function toDecimalNumber(value) {
  return Number.parseFloat(String(value).trim().replace(",", ".")) || 0;
}

function createId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
