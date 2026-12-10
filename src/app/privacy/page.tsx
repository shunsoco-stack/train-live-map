import type { Metadata } from "next";
import { LegalPageShell } from "@/components/LegalPageShell";

export const metadata: Metadata = {
  title: "プライバシーポリシー｜Train Live Map",
  description: "Train Live Map JR東日本・関東版のプライバシーポリシー",
};

export default function PrivacyPage() {
  return (
    <LegalPageShell title="プライバシーポリシー" lead="Train Live Map（JR東日本・関東版）で扱う情報と、その利用目的を説明します。最終更新日: 2026年11月20日">
      <section><h2>1. 収集・保存する情報</h2><ul><li>端末内のlocalStorage: 表示路線、お気に入り、案内の確認状態、投稿用ランダムID、最後に列車情報を取得した時刻</li><li>Push通知を有効にした場合: ブラウザが発行するendpoint・暗号鍵・選択路線・最終更新時刻</li><li>「みんなの運行情報」: 投稿内容、投稿時刻、端末内ランダムIDと接続元を復元不能な識別子に変換した値</li><li>ホスティング事業者が記録するアクセスログ: IPアドレス、User-Agent、アクセス日時など</li></ul></section>
      <section><h2>2. 利用目的</h2><p>表示設定の保存、不正な連続投稿の防止、利用者投稿の集計、選択路線へのPush通知、障害調査、サービスの安全な運用に利用します。元のIPアドレスをコミュニティ投稿データとして保存しません。</p></section>
      <section><h2>3. 現在地情報</h2><p>現在地ボタンで取得した位置は、端末上で地図を移動し現在位置を示すためだけに使います。現在地の緯度・経度を当アプリのサーバーへ送信・保存しません。</p></section>
      <section><h2>4. 第三者サービス</h2><p>公共交通データは公共交通オープンデータセンター（ODPT）から取得します。Web版の本番トップ（地図パネル末尾）では、忍者ツールズ株式会社の広告配信サービス「忍者AdMax」を利用します。忍者AdMaxおよびその提携事業者は、広告の配信、効果測定、不正防止などのため、Cookie等によりアクセス日時、閲覧したページのURL、リファラー、IPアドレス、ブラウザ・端末に関する情報などを取得する場合があります。オプトアウトの方法は<a href="https://corp.ninja.co.jp/privacy/cookie/" target="_blank" rel="noopener noreferrer">忍者ツールズの「Cookie等の技術や広告用IDの利用について」</a>を、個人情報の取扱いは<a href="https://corp.ninja.co.jp/privacy/" target="_blank" rel="noopener noreferrer">忍者ツールズのプライバシーポリシー</a>をご確認ください。</p></section>
      <section><h2>5. 保存期間と削除</h2><p>Push購読情報は最終更新から最大180日保持し、通知解除時に削除します。投稿は直近情報の集計に必要な期間だけ保持します。端末内データはブラウザのサイトデータ削除機能から消去できます。</p></section>
      <section><h2>6. 安全管理</h2><p>通信はHTTPSを前提とし、秘密情報はサーバー環境変数で管理します。不正利用防止のため、投稿・Push購読変更には同一オリジン検証、入力検証、回数制限を適用します。</p></section>
      <section><h2>iOSアプリについて</h2><p>iOS版の初回公開ではPush通知を提供しません。通知権限の要求、APNs端末トークンの登録・送信は行いません。バージョン1.1.0には広告SDKを含みません。</p><p>表示路線とお気に入りは端末のUserDefaultsへ保存します。投稿用ランダムIDはKeychainで保護し、利用者投稿の送信時だけサーバーへ送信します。サーバーでは識別子をHMAC化し、不正な連続投稿の防止と投稿の集計に使用します。</p><p>APIのホスティング先Vercelでは、IPアドレス、User-Agent、要求パス、HTTP状態、時刻、処理時間、メモリ利用などの技術的ログが、障害調査と安全なサービス運営のために処理・保存されます。現在のHobbyプランのRuntime Logsは1時間保持されます。外部へのログ転送（Drains）とWeb Analyticsは有効にしていません。この保持時間はVercelの安全対策ログ全体の保持期限を示すものではありません。広告目的のトラッキングには使用しません。</p><p>背景地図はOpenFreeMapを使用します。地図タイルの要求時に、地図提供者にはIPアドレスと表示対象の地図領域が伝わります。端末の現在地座標を当アプリのAPIへ送信・保存しません。OpenFreeMapは通常のアクセスログにIPを保存しませんが、エラー時やセキュリティ上の調査時には一時的に保存する場合があります。詳細は<a href="https://openfreemap.org/privacy/">OpenFreeMapのプライバシーポリシー</a>をご確認ください。</p></section>
      <section>
        <h2>iOS版1.2.0の広告（Google AdMob）</h2>
        <p>iOS版1.2.0では、画面下部（地図の下）にGoogle AdMobのバナー広告を表示します。広告を表示する前に、Googleの同意管理機能（UMP）で地域に応じた選択肢を表示し、その後にApp Tracking Transparency（ATT）で、他社のアプリやWebサイトをまたいだトラッキングの許可を確認します。</p>
        <p>トラッキングを許可した場合、Googleは広告識別子（IDFA）を利用し、関連性の高い（パーソナライズされた）広告を表示することがあります。許可しない場合はIDFAを利用せず、パーソナライズしない広告を表示します。どちらを選んでもアプリの機能はすべて利用できます。</p>
        <p>Googleは広告の配信、効果測定、不正防止のため、IPアドレスから推定したおおよその地域、端末識別子（許可時はIDFAを含む）、広告の表示やタップなどの操作、クラッシュや性能などの診断情報を処理する場合があります。端末の現在地座標、選択した路線、投稿用IDを広告のリクエストに含めません。</p>
        <p>選択はいつでも変更できます。トラッキングの許可は、iPhoneの「設定」→「プライバシーとセキュリティ」→「トラッキング」で切り替えられます。同意の変更が必要な地域では、アプリの「このアプリについて」→「広告のプライバシー設定」から見直せます。Googleによる情報の取り扱いは<a href="https://policies.google.com/technologies/partner-sites?hl=ja">Googleの説明</a>を、広告のカスタマイズの設定は<a href="https://adssettings.google.com/">Googleの広告設定</a>をご確認ください。</p>
      </section>
      <section><h2>7. お問い合わせ</h2><p>本アプリに関するお問い合わせは <a href="mailto:train-live-map-support@gmail.com">train-live-map-support@gmail.com</a> までお願いします。鉄道事業者やODPTへ本アプリについて直接問い合わせないでください。</p></section>
    </LegalPageShell>
  );
}
