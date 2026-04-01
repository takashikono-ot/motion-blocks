# Balance Motion Blocks

体幹の左右移動、両手挙上、軽いスクワットで操作する、非接触型の落ちものパズル訓練アプリです。
ブラウザだけで動く最小プロトタイプとして、ゲーム本体、MediaPipe 連携、PWA の土台、研究ログ出力をまとめています。

## ファイル構成

- `index.html`: 画面レイアウト
- `styles.css`: 高視認 UI
- `main.js`: エントリポイント
- `src/main.js`: アプリ全体の制御
- `src/game.js`: ゲームロジック
- `src/vision.js`: MediaPipe と身体動作判定
- `src/ui.js`: Canvas 描画と HUD 更新
- `src/logger.js`: 研究ログ管理
- `src/pwa.js`: PWA 初期化
- `run.bat`: ローカルサーバー起動
- `start_localhost.vbs`: ダブルクリック用の起動ラッパー
- `server.mjs`: Node.js フォールバック用の簡易静的サーバー

## 起動方法

### いちばん簡単な方法

1. `start_localhost.vbs` をダブルクリックします。
2. サーバー用の黒い画面が開いたままなら成功です。
3. 数秒後にブラウザで [http://localhost:8000](http://localhost:8000) が開きます。

`.bat` が VS Code で開いてしまう環境でも、`start_localhost.vbs` なら `cmd` 経由で起動できます。
Python や Node.js がない PC でも、Windows 標準の PowerShell で起動できるようにしてあります。

### 手動で起動する方法

このフォルダでターミナルを開いて、次のどれかを実行します。

```powershell
py -m http.server 8000
```

```powershell
python -m http.server 8000
```

```powershell
node server.mjs
```

そのあと、ブラウザで [http://localhost:8000](http://localhost:8000) を開きます。

## 開けないとき

- `index.html` を直接ダブルクリックすると、`file://` で開かれて正常動作しません
- その場合は `start_localhost.vbs` を使ってください
- カメラと MediaPipe を使うため、初回はネット接続が必要です

## 操作方法

- 体幹を左に傾ける: 左移動
- 体幹を右に傾ける: 右移動
- 両手を上げる: 回転
- 軽くしゃがむ: 高速落下

`キーボード確認を有効化` をオンにすると、次のキーでも確認できます。

- `←`: 左移動
- `→`: 右移動
- `↑`: 回転
- `↓`: 高速落下

## 実装済みの内容

- 10 列 x 16 行の独自ブロック落ちものパズル
- 5 種類の独自ブロック形状
- 次ブロック表示
- スコア、ライン、レベル、セッション時間の管理
- レベルアップ時の下段ガベージ行追加
- Pose / Hand Landmarker を使った身体動作入力
- 入力維持時間とクールダウンによる誤入力抑制
- 立位 / 座位の切り替え
- JSON 形式の研究ログ出力
- PWA の基本対応

## 注意

- カメラ使用にはブラウザの許可が必要です。
- MediaPipe モデルは CDN から読み込みます。初回はネット接続が必要です。
- センサー閾値はプロトタイプ値なので、実利用前に現場で調整してください。
