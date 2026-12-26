# ひと息貯金 iOS課金 登録準備（未登録のため現在「ストアに接続できませんでした」）

原因: iOS版にRevenueCat iOSキー(appl_)が未設定で、App Store Connectに課金商品も未登録。
配線済み: ios-testflight.yml が secrets RC_API_KEY_IOS / ADMOB_IOS_* を読み store-config を生成する。

## 登録手順（無料、費用なし）
1. App Store Connect > ひと息貯金 > アプリ内課金 で下記9商品を作成（有料アプリ契約・銀行/税務登録が前提）
2. RevenueCat に iOSアプリ(jp.abc.hitoiki)を追加し、商品を entitlement `premium` に紐付け（応援は紐付けなし・消耗型）
3. RevenueCat iOS公開キー(appl_...)を GitHub secret `RC_API_KEY_IOS` に登録
4. AdMob iOSアプリ/ユニット発行後、ADMOB_IOS_* secrets登録（本番広告化。未登録間はテスト広告）

## 商品
| ID | 種別 | 価格 |
|---|---|---|
| hitoiki_monthly_100 | 自動更新サブスク | 月額100円 |
| hitoiki_lifetime_500 | 非消耗型（買い切り） | 600円 |
| hitoiki_support_100 / _300 / _500 / _1000 / _3000 / _5000 / _10000 | 消耗型（応援・自動継続なし） | 各金額 |
