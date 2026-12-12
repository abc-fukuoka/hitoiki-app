# ひと息貯金 1.00 実機確認・ストア準備

現在のビルドは既存のHTTPS試用版を開きます。利用者のログインは不要です。管理者機能はブラウザから利用します。ブラウザで使っていた個人記録は、設定のバックアップとデータ復元で移します。購入の復元は既存の設定画面にあります。

## Android
試用APKは端末のファイルアプリから開くか、接続中の端末へ `adb install -r Hitoiki-Android-1.00-Test.apk` でインストールします。Android SDK Platform 36、Build Tools 36.0.0、JDK、`zip` を用意すると再ビルドできます。

- APK: `ANDROID_HOME` と `HITOIKI_DEBUG_KEYSTORE` を設定し、`native/android-preview/build.sh /absolute/path/test.apk` を実行します。
- AAB: Google MavenのAAPT2を `HITOIKI_AAPT2`、公式のbundletool-all.jarを `HITOIKI_BUNDLETOOL_JAR` で指定し、同じコマンドで出力先を `/absolute/path/candidate.aab` にします。配布時にPlay Consoleのアプリとアップロードキーを確定し、正式配布用の署名を行います。

### Google Play のリリース署名

正式表示バージョンは 1.00、既定の内部コードは 5、アプリ ID は `site.hitoiki.devicepreview` です。Play Console に既に 5 以上のコードを登録済みなら、`HITOIKI_VERSION_CODE` に登録済みの最大値より大きい番号を指定して再ビルドします。公開用ビルドで接続先を切り替えるには `HITOIKI_APP_HOST` に本番の HTTPS ホスト名を指定します。既定の接続先は試用サイトです。

1. Play Console の「アプリの完全性」でアップロード鍵の証明書を確認します。登録済みなら、その SHA-256 指紋に一致する手元の鍵を使います。
2. 初回アップロードで、既存の鍵がない場合は、Android Studio の鍵作成画面か JDK のコマンドで、所有者の端末上にアップロード鍵を作成します。
3. オーナーの端末上で AAB を署名し、表示された証明書の指紋を確認します。パスワードは JDK のプロンプトに入力します。
4. `署名済みAAB → 内部テスト → クローズドテスト（該当時） → 製品版` の順で検証します。

```sh
# 初回のアップロード鍵がないときだけ実行します。
keytool -genkeypair -keystore hitoiki-upload.p12 -storetype PKCS12 -alias hitoiki-upload -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=Hitoiki Upload"

# Bash が使える場合はこちら。既存の鍵は最後の引数に既存のエイリアスを指定します。
./sign-aab.sh Hitoiki-1.00-v5-Release-Unsigned.aab Hitoiki-1.00-v5-Release-Signed.aab hitoiki-upload.p12 hitoiki-upload

# Windows では JDK の jarsigner をそのまま使えます。
jarsigner -keystore hitoiki-upload.p12 -signedjar Hitoiki-1.00-v5-Release-Signed.aab Hitoiki-1.00-v5-Release-Unsigned.aab hitoiki-upload
jarsigner -verify Hitoiki-1.00-v5-Release-Signed.aab
keytool -printcert -jarfile Hitoiki-1.00-v5-Release-Signed.aab
```

アップロード鍵のファイルは暗号化された保管場所と予備の2か所に保存します。パスワードは鍵のファイルとは別にパスワードマネージャーへ保存し、鍵のエイリアスと証明書の SHA-256 も控えます。Git・配布ファイル・チャットに秘密鍵やパスワードを入れないでください。Google が管理する配布用のアプリ署名鍵と、AAB を提出するためのアップロード鍵は別です。旧 APK を上書きするには、旧 APK と同じ端末向け署名が必要です。

## iPhone
MacにXcode 26以降とCocoaPodsを用意します。展開したフォルダーの `native` で `npm ci`、`npm run prepare:ios`、`npm run sync` を実行します。Xcodeで `native/ios/App/App.xcworkspace` を開き、「Signing & Capabilities」で署名チームを選択します。

iPhoneを接続して端末を選びRunすると直接試せます。TestFlight配布は、App Store Connectで対象のアプリを作成してから、Xcodeの「Product → Archive」「Distribute App → App Store Connect」でアップロードし、TestFlightの内部テストに追加します。

## 提出判定
両OSでインストール、文字の見切れ、再起動後の保存、ファイルへのバックアップ・復元、共有、達成通知、リンク遷移を確認します。ストア提出用に正式なアプリID、署名、本番APIを確定します。現在の試用サーバーを開く構成は実機確認用です。正式配布では同じ画面を同梱する構成とし、公開用APIと接続してから再度ビルドします。

オーナー用Web認証はアカウントの登録と二段階認証設定が必要です。試用枠が満員の状態でも、認証済みオーナーが広告を登録・編集できるテストは通過しています。広告・課金の本番接続とストア提出は、実機確認とオーナー承認の後に行います。
