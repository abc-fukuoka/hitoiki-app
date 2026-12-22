# 招待コード管理・公開手順

1. ZIPを解凍し、そのルート（public と invite-admin の親）で `python3 -m http.server 8080 --bind 127.0.0.1` を実行。
2. 管理者のブラウザで http://127.0.0.1:8080/invite-admin/index.html を開く。Web Crypto のため localhost またはHTTPSで利用する。
3. 「会社サイトから読み込む」か、最新の公開JSONをファイルで読み込む。初回のみ空一覧から開始できる。
4. 対象アプリの正式パッケージIDを入力（複数はカンマ/改行区切り）。ひと息貯金＝jp.abc.hitoiki、PhotoClean＝jp.abc.phototidy。旅ぽけ・MatomeSave は各プロジェクトで正式IDを確認する。
5. 一生無料／日数／月数／指定日から選び発行。表示されたコードを対象者へ渡す。平文は一覧に残らず再表示不可。
6. 「invite-codes.json を書き出す」で保存し、会社サイト GitHub Pages 公開元のルートに管理者がアップロード・コミットする。公開前に他の管理者による更新がないか確認する。
7. https://abc-fukuoka.github.io/invite-codes.json が更新されたことを確認したうえでアプリに入力する。
8. 停止は「停止」を押し、再度書き出し・公開。停止解除は「再有効化」。期限切れコードは新規発行する。

管理ページにGitHubトークン等を入れない設計。発行・停止はローカルで操作できるが、公開は既存のGitHub権限を持つ管理者の作業。公開JSONを変更してもアプリ更新は不要。

## 期限
- 一生無料：停止されない限り期限なし。
- 日数：発行時刻から指定日数（24時間単位）。
- 月数：日本時間の暦月加算（月末に存在しない日は移動先の月末）。
- 指定日：日本時間の当日23:59:59まで有効。翌日0時が排他的終了時刻。
- 発行時を起点とする。初回適用からの利用期間ではない。共通コードは全端末で同じ期限。

## スキーマ
サンプル2種類を同梱。invite-codes.example.json は空一覧であり、実コードを発行して公開する。schema-exampleは無効な説明用データ。

| 項目 | 仕様 |
|---|---|
| schemaVersion | 1 |
| algorithm | SHA-256 |
| codes | コードの配列 |
| id | 重複しない管理ID（氏名など個人情報を含めない） |
| hash | 正規化したコードのSHA-256、小文字16進64文字 |
| enabled | true＝有効、false＝停止 |
| apps | 対象アプリの正式パッケージIDの配列 |
| type | lifetime または fixed |
| issuedAt | UTC ISO 8601（ミリ秒付き） |
| expiresAt | lifetime は null、fixed はUTCの排他的終了時刻 |

コード書式：MUSE- + 暗号学的乱数128ビット（32桁大文字16進数）。入力の前後の空白・英字大小を正規化して照合する。公開JSONに平文・氏名・購入情報を記載しない。上限1000件かつUTF-8で256 KiB。共通コードを複数端末またはアプリで使用できる。個別テスターには発行を分ける。静的JSONでは一回限り使用・端末数制限は行わない。

## 保護とアプリ動作
- 固定HTTPS URLからオンライン取得し、アプリでSHA-256を照合。HTTP応答時刻と経過時間で期限を確認。
- Android Keystore AES-GCMでコードそのものを暗号化保存。招待権限を購入情報・記録・バックアップ・WebViewストレージに書かない。
- 起動・復帰・再接続・手動再確認、保存済コードに対する約45秒間隔の再確認。最長60秒の検証リース。停止の反映は公開/CDN更新と次の確認に依存。
- 期限切れ、停止、通信不能、不正JSONは招待権限なし。既存購入権限は独立して維持。完全オフライン中は一生無料コードも確認できないため招待特典を適用しない。再接続後に確認する。
- 通常データ初期化で購入同様コードは維持。「招待コードを解除」で削除。機種変更・アプリデータ消去・鍵消失時は再入力。
- root化・実行時フック・改造APKに対する完全耐性は静的JSONのみでは保証不可。端末数制限等は認証サーバーが必要。
- ブラウザ単体・旧手動ブリッジでは安全な保存・時刻を保証できないため招待非対応。Capacitor Android専用。

## 他アプリへの移植
同一JSON、コード書式、SHA-256、期限・停止判定、保存・オンライン再確認契約を使用。public/invite.js の既定APPを対象アプリの正式IDに変更し、購入権限と招待を分離。Nativeパッケージ・プラグイン登録・Keystore領域を各アプリに合わせる。Flutterの場合も同じ契約で実装する。

## ビルド・検査
添付元に native/package.json、Capacitor設定、生成済みAndroidプロジェクト、署名鍵・本番SDK設定がないため、既存のビルド環境に取り込む。
- bash scripts/build-bundle.sh：製品webバンドルを再生成。
- node scripts/prepare-android.mjs --release：既存Capacitor環境・本番環境変数で実行。新プラグイン登録、versionCode 13を適用。
- 既存パイプラインで cap sync・Gradle・署名、Android実機で確認。
- npm install 済み環境で npx playwright install chromium 後、npm test。別配置のPlaywright/Chromiumは PLAYWRIGHT_MODULE、CHROMIUM_PATH を指定。
