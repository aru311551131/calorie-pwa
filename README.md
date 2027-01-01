# 每日營養紀錄 PWA

這是一個純前端 PWA，用來記錄每日食物、熱量與蛋白質，也可以用內建營養表依份量計算熱量與蛋白質。

## 功能

- 日曆選日期
- 記錄每日體重
- 新增每日食物紀錄：日期、食物名稱、蛋白質、熱量
- 自動加總選取日期的總熱量與總蛋白質
- 日曆格子顯示每天體重、熱量與蛋白質小計
- 匯出指定日期區間的每日體重、熱量與蛋白質 CSV
- 內建肉品生食重與雞蛋營養表
- 依份數快速試算營養素
- 新增自己的食物到營養表，並自由設定基準文字
- 每筆飲食可編輯、拖曳排序和選擇六種底色，營養表也支援排序
- Email + 密碼登入 Firebase，依帳號同步 Firestore
- 完整 JSON 備份與匯入
- 安裝到手機主畫面，已登入的裝置可使用快取並在恢復連線後同步

## Firebase 設定

1. 網頁版設定在 `firebase-config.js`，目前連接 `lolai-nutrition-app`。若自行部署，請換成自己專案的 Web App 公開設定。
2. 在 Authentication 開啟 Email/Password 登入。
3. 建立預設的 Firestore Standard 資料庫，選正式模式。將 `firestore.rules` 發布到該資料庫的 Rules。此規則檔適用於本 App 專用的新專案。
4. 用測試帳號確認登入、寫入與重開後的同步，再發布正式版。更新 PWA 資產或 Firebase 設定時要更新 `sw.js` 的快取版本。

## 搬移紀錄

切換前在舊版「輸出數據」下載最新的完整 JSON 備份。CSV 僅含每日統計。備份檔存放在私人裝置，請勿提交到 GitHub。

使用原本的 Email 在 Firebase 版建立帳號，先在日曆下方「匯入備份」選擇 JSON，確認信箱與筆數。匯入只接受空帳號，以單次交易完成。核對匯入結果後，其他裝置登入同一帳號即可。

## GitHub Pages 部署

1. 建立一個 GitHub repo。
2. 把這個資料夾裡的所有檔案放到 repo 根目錄。
3. 到 GitHub repo 的 `Settings` -> `Pages`。
4. `Build and deployment` 選 `Deploy from a branch`。
5. Branch 選 `main`，資料夾選 `/root`，按 Save。
6. GitHub 產生網址後，用 iPhone Safari 開啟。

## iPhone 安裝方式

1. 用 Safari 打開 GitHub Pages 網址。
2. 點分享按鈕。
3. 選「加入主畫面」。
4. 之後就可以像 app 一樣從主畫面開啟。

## 資料儲存

每個帳號使用 `users/{uid}/records`。日期文件保存體重和各筆飲食，`foods` 保存自訂食物與整張營養表的順序，`profile` 保存最後修改時選取的日期。
