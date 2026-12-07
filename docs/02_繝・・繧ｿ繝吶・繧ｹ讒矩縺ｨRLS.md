# 02 データベース構造・RLS・Storage の確認資料

作成日：2026-11-19

> 同梱の `db-structure/schema_rls_推定_20261105.sql` に、表・列・主キー・外部キーと RLS の規則52件があります。
> - これはバックアップ処理が自動で組み立てた**推定版**です。索引・CHECK 制約・関数・トリガー・バケット設定は含みません
> - 基本の表は Supabase Dashboard 上で直接作られたため、作成時の SQL はリポジトリに残っていません
> - 正確な定義は、所有者の立ち会いのもとで本番から**読み取り専用で**書き出して確認してください（5章）

## 1. Supabase プロジェクト
- プラン：Free（自動バックアップなし・Storage 1GB・一定期間アクセスが無いと一時停止）
- Project URL：ブラウザに配布される公開値です（`.env.example` 参照）。値は所有者から別途受け取ってください
- 認証設定（2026-10-16 確認）
  - Allow new users to sign up = **OFF**
  - Confirm email = ON
  - Secure email change = ON
  - Secure password change = OFF
  - Minimum password length = **6**
  - Require current password when updating = OFF

## 2. 表の一覧（public スキーマ・16表）
列の詳細は `db-structure/` の SQL を参照してください。

| 表 | 主な列 | 会員とのつながり | 備考 |
|---|---|---|---|
| `profiles` | `id`（= auth.users.id）, `role`（trainer/member）, `member_id` | `member_id → members.id` | ログイン権限 |
| `members` | `id`, `member_number`（一意）, `name`（略名）, `status`, `joined_date`, `age_at_join`, `birth_month`, `birth_day`, `goal` ほか | — | 古い個人情報の列（住所・電話・メール・生年月日・性別・緊急連絡先など）が**列として残っている**（削除は未実施） |
| `member_staff_notes` | `member_id`, `notes`, `referrer_member_id`（＋自重換算の列） | `member_id`、`referrer_member_id → members.id` | トレーナー専用 |
| `training_sessions` | `id`, `member_id`, `training_date`, `notes` | `member_id` | |
| `training_session_exercises` | `id`, `session_id`, `exercise_name`, `order_index`, `day_order`, `note` | 記録経由 | |
| `training_sets` | `id`, `exercise_id`, `set_number`, `weight`, `reps`, `memo`, `assist_stack_weight`, `assist_body_weight`（＋`bodyweight_conversion_kg`） | 記録経由 | |
| `training_session_staff_notes` | `session_id`, `notes` | 記録経由 | トレーナー専用 |
| `training_records` | 旧形式の記録 | `member_id` | 旧機能 |
| `gym_exercise_catalog` | `body_part`（9部位）, `exercise_name`, `sort_order`, `is_hidden` | — | 定義は `source/migrate_gym_exercises.sql` |
| `exercise_catalog` | 旧・会員別の種目一覧 | `member_id` | 読み取りのみ残存 |
| `body_measurements` | 体重・体脂肪率・骨格筋量などの測定値、測定日 | `member_id` | |
| `visit_records` | `member_id`, `visit_date` | `member_id` | |
| `visit_cards` | ご来店カードの回答 | `member_id` | トレーナー専用。更新日時のトリガーあり |
| `member_videos` | `id`, `member_id`, `storage_path`, `original_filename`, `is_public` | `member_id` | |
| `member_video_deletion_logs` | 自動削除の実行記録 | 外部キーなし | トレーナーのみ閲覧 |
| `reservations` | 予約（**機能は削除済み・表だけ残存**） | `member_id` | 整理候補 |

（　）内の列は、追加用の SQL があるものの、本番での実行状況を所有者に確認する必要があります（4章）。

## 3. RLS（行レベルセキュリティ）
2026-10-27 に本番の `pg_policies` を読み取り専用 SQL で書き出しました。**規則は52件**（public 50・storage 2）です。全文は `db-structure/` にあります。

### 3.1 要約
| 対象 | 読み取り | 書き込み（insert/update/delete） |
|---|---|---|
| `members`・`body_measurements`・`exercise_catalog`・`visit_records`・`training_records` | トレーナー：全件／会員：`profiles.member_id` と一致する行だけ | トレーナーだけ |
| `training_sessions`・`training_session_exercises`・`training_sets` | トレーナー：全件（規則名は「Allow all」だが、条件はトレーナー限定）／会員：本人の記録をたどった行だけ | トレーナーだけ |
| `member_staff_notes`・`training_session_staff_notes`・`visit_cards`・`member_video_deletion_logs` | トレーナーだけ | トレーナーだけ（削除記録は書き込みの規則なし） |
| `member_videos` | トレーナー：全件／会員：本人かつ `is_public = true` の行だけ | トレーナーだけ |
| `storage.objects`（`member-videos`・非公開バケット） | トレーナー：全件／会員：本人の公開動画だけ | トレーナーだけ |
| `gym_exercise_catalog` | ログイン中の全員 | insert/update はトレーナー。delete の規則はなし（誰も消せない） |
| `profiles` | 本人の行だけ | 規則なし（会員が自分の role を書き換えられない。作成は service role key だけ） |

- トレーナーの判定は、規則の中で `exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'trainer')` の形で行っています
- 全表で RLS が有効です。条件が `true` の規則は `gym_exercise_catalog` の読み取りだけ（設計どおり）です
- **2段階目の認証（AAL2）を条件にした規則はまだありません**。導入の計画は 04 A4 にあります

### 3.2 実測テスト（2026-10-22・読み取り専用）
- 会員本人の権限で16か所の行数を数え、**他の会員の行・スタッフ専用の行はすべて0件**でした
- 未ログイン（anon）でも全表0件でした
- **書き込みの実測はまだ行っていません**（規則の文字の点検のみ）

### 3.3 確認していただきたい点
- 一部の規則の対象ロールが `public`（anon を含む）になっています。条件で `auth.uid()` を確かめているため実害はない見込みですが、`authenticated` への統一を検討しています
- anon / authenticated に、表の GRANT が既定のまま残っています
- 会員は自分の `members` 行の**全列**を読めます（RLS は行単位のため）
- GraphQL エンドポイントが有効かどうかは未確認です

## 4. リポジトリにある SQL（すべて追加分）
| ファイル | 内容 | 本番への実行 |
|---|---|---|
| `migrate_gym_exercises.sql` | `gym_exercise_catalog` の作成・RLS・旧表からのコピー | 実行済み |
| `precheck_gym_exercises.sql` / `verify_gym_exercises.sql` | 上の事前・事後確認（SELECT のみ） | 実行済み |
| `precheck_member_login.sql` | 会員番号ログイン移行前の確認（SELECT のみ） | 実行済み |
| `migrate_member_birthday.sql` | `members.birth_month/birth_day` と CHECK 制約 | 実行済み（推定版の構造に列あり） |
| `migrate_member_referrer_link.sql` | `member_staff_notes.referrer_member_id` | 実行済み（推定版の構造に列あり） |
| `migrate_visit_card_referrer.sql` / `migrate_visit_card_trainer_contact.sql` | `visit_cards` の列追加 | 実行済み（推定版の構造に列あり） |
| `migrate_assist_chinning.sql` | `training_sets` の列追加 | 実行済み（推定版の構造に列あり） |
| `migrate_bodyweight_conversion.sql` | `member_staff_notes`・`training_sets` の列追加 | **要確認**（2026-11-05 の推定版には列なし） |
| `scripts/backup/export_schema_rls.sql` | 構造・RLS・Storage 設定を作り直し用 SQL として書き出す（SELECT のみ・`transaction_read_only`） | SQL Editor の警告で未使用 |

どの SQL にも、会員の実データ・鍵・パスワードは含まれていません（作業前の件数などの集計値のコメントは含みます）。

## 5. 完全なスキーマの入手方法（所有者と相談のうえ）
いずれも**読み取りのみ**です。実行は所有者の許可を得てから行ってください。
1. `pg_dump --schema-only`（DB のパスワードが必要）
2. Supabase CLI の `supabase db dump`（Docker が必要）
3. `scripts/backup/export_schema_rls.sql` を SQL Editor で実行する
4. Dashboard の Table Editor / Authentication → Policies で目視確認する

## 6. Storage
| バケット | 公開 | 用途 | パス規則 |
|---|---|---|---|
| `member-videos` | **非公開** | フォーム確認動画 | `<member_id>/<ランダムID>.<拡張子>` |

- アップロードはブラウザから Storage へ直接行います。アプリのサーバーを通りません
- 再生・保存には署名付き URL（10分）を使います
- ファイルサイズ・MIME の制限値は、本番で確認が必要です
- 写真の保存機能はありません（QR 読み取りの写真はブラウザ内で処理し、保存しません）
