# 截圖縫合 Screenshot Stitcher

上傳同一個 post 拆開嚟嘅幾張截圖，自動偵測重疊部分，接埋做一張完整記錄圖。全部喺瀏覽器本機處理，唔會上傳去任何伺服器。

## 本機試跑

```bash
npm install
npm run dev
```

開瀏覽器去 `http://localhost:5173`

## Build

```bash
npm run build
```

會喺 `dist/` 產出靜態檔案。

## 部署（推薦：Vercel，純前端最快）

1. 將呢個 project 推上一個新嘅 GitHub repo：
   ```bash
   git init
   git add .
   git commit -m "init"
   git remote add origin <你嘅 repo URL>
   git push -u origin main
   ```
2. 去 [vercel.com](https://vercel.com) → New Project → 揀呢個 repo
3. Framework 揀 **Vite**，其他保持default，撳 Deploy
4. 幾十秒後會有一個 `xxx.vercel.app` 網址，之後每次 push 去 GitHub 都會自動重新部署

## 部署（如果想同 HKGTA 嗰套一樣用 Railway）

Railway 對純前端靜態網站需要加一個簡單 static server。做法：

1. 喺 `package.json` 加一句 `"start": "npx serve dist -l $PORT"`
2. Railway 建立 project → Deploy from GitHub repo
3. Build Command 設做 `npm run build`，Start Command 設做 `npm run start`
4. Railway 會自動 assign domain

## 檔案結構

```
screenshot-stitcher/
├── index.html
├── package.json
├── vite.config.js
├── tailwind.config.js
├── postcss.config.js
└── src/
    ├── main.jsx
    ├── App.jsx      ← 主要邏輯（偵測重疊 + 合併）
    └── index.css
```
