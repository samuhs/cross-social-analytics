# Import & Mapping Guide (`v0.2` / `v0.2.1`)

`cross-social-analytics` supports importing raw **CSV** files and **JSON** exports (including weekly multi-platform **Coletor de Métricas** payloads) through the 3-step **Import & Map** UI modal or directly via `POST /api/v1/datasets/import/preview` and `POST /api/v1/datasets/import/commit` (see [`docs/api-contract.md`](api-contract.md), sections 3 and 11–13).

For the strict canonical `videos.csv` and `pages.csv` column definitions, see [`docs/csv-guide.md`](csv-guide.md).

---

## 1. Supported File Formats

1. **Standardized or arbitrary-header CSV (`.csv`):**
   - Any UTF-8 CSV with PT or EN headers. Unrecognized columns can be mapped interactively in Step 2 of **Import & Map** (or passed via the `column_mapping` JSON string form field) or set to `ignore`.
   - Optional companion `pages_file` (`.csv`) can be uploaded alongside the primary video file.
2. **Flat or nested JSON (`.json`):**
   - Flat list of video objects (`[...]`) or object containing `"videos": [...]` and optional `"pages": [...]`.
   - Top-level or nested platform blocks (`"tiktok": [...]`, `"youtube": [...]`, `"instagram": [...]` or `"plataformas": { ... }`).
3. **Coletor de Métricas weekly JSON format (`.json`):**
   - Top-level `coletado_em`, top-level `resumo_semanal` (safely ignored without error in v0.2; planned for import in v0.3), and `"videos"` as a **per-platform dict**:

```json
{
  "coletado_em": "2026-12-03 ~15:00 BRT",
  "resumo_semanal": {
    "tiktok": { "views": 20500, "seguidores": 4100 },
    "youtube": { "views": 12200, "inscritos": 2900 },
    "instagram": { "views": 9600, "seguidores": 3200 }
  },
  "videos": {
    "tiktok": [
      {
        "video_id": "tt_synth_001",
        "titulo": "Guia pratico de SQLite local para dashboards",
        "publicado_em": "2026-12-01T14:00:00-03:00",
        "coletado_em": "2026-12-03",
        "views": "12,4 mil",
        "likes": 940,
        "comentarios": 52,
        "compartilhamentos": 118,
        "espectadores_unicos": 9120,
        "tempo_medio_assistido": "24,5s",
        "duracao_s": "45s",
        "retencao_3s_pct": "68,2%"
      }
    ],
    "youtube": [
      {
        "video_id": "yt_synth_001",
        "titulo": "Guia pratico de SQLite local para dashboards #shorts",
        "publicado_brt": "2026-12-01 14:30 BRT",
        "visualizacoes": 8400,
        "curtidas": 620,
        "comentarios": 31,
        "compartilhamentos": 44,
        "tempo_assistido_h": "42,5 h",
        "publico_espectadores": 6850,
        "duracao": "0:45"
      }
    ],
    "instagram": [
      {
        "post_id": "180999000111",
        "titulo_legenda": "Guia pratico de SQLite local para dashboards",
        "publicado_em": "2026-12-01T15:00:00-03:00",
        "reproducoes": 5800,
        "curtidas": 490,
        "comentarios": 26,
        "compartilhamentos": 72,
        "contas_engajadas": 640,
        "url": "https://www.instagram.com/reel/SynthReel01/"
      }
    ]
  }
}
```

Complete 100% synthetic 2-week reference fixtures live in the repository at:
- [`backend/tests/fixtures/coletor_semana1.json`](../backend/tests/fixtures/coletor_semana1.json)
- [`backend/tests/fixtures/coletor_semana2.json`](../backend/tests/fixtures/coletor_semana2.json)

---

## 2. PT/EN Column Aliases & Value Normalizers

Column headers are normalized case-insensitively and without accents before alias matching.

### Key Alias Mappings

| Canonical Field | Accepted PT / EN Aliases | Notes |
|---|---|---|
| `platform` | `platform`, `plataforma`, `rede` | Also injected automatically from per-platform dict keys (`tiktok`, `youtube`, `instagram`, `tt`, `yt`, `ig`) |
| `video_id` | `shortcode` > `video_id` > `post_id` > `id` | Priority order when multiple columns appear; see Instagram shortcode rule below |
| `title` | `title`, `titulo`, `titulo_legenda`, `legenda_inicio`, `legenda`, `caption` | Required |
| `published_at` | `published_at`, `publicado_em`, `publicado_brt`, `publicado_utc`, `date` | Required |
| `collected_at` | `collected_at`, `coletado_em`, `data_coleta` | Falls back to top-level `coletado_em` or `default_collected_at` form param |
| `views` | `views`, `visualizacoes`, `reproducoes`, `plays` | Required integer |
| `likes` | `likes`, `curtidas` | Required integer |
| `comments` | `comments`, `comentarios` | Required integer |
| `shares` | `shares`, `compartilhamentos` | Required integer |
| `saves` | `saves`, `salvamentos` | Nullable integer |
| `followers_gained` | `followers_gained`, `seguidores_ganhos`, `inscritos_ganhos`, `novos_seguidores` | Nullable integer |
| `unique_viewers` | `unique_viewers` > `espectadores_unicos` > `espectadores` > `alcance` / `reach` | Priority ensures `espectadores_unicos` beats `espectadores` when both exist |
| `audience_viewers` | `audience_viewers`, `publico_espectadores` | New nullable integer column (v0.2.1) |
| `engaged_accounts` | `engaged_accounts`, `contas_engajadas` | New nullable integer column (v0.2.1) |
| `duration_sec` | `duration_sec`, `duracao_s`, `duracao`, `duration` | Nullable float (seconds) |
| `avg_watch_time_sec` | `avg_watch_time_sec`, `tempo_medio_assistido_s`, `tempo_medio_assistido`, `tempo_medio` | Nullable float (seconds) |
| `watch_time_hours` | `watch_time_hours`, `tempo_assistido_h`, `tempo_assistido_horas` | New nullable float column (hours, v0.2.1) |
| `completion_rate_pct` | `completion_rate_pct`, `assistiu_ate_o_fim_pct`, `porcentagem_media_vista_pct` | Nullable float (%) |
| `retention_3s_pct` | `retention_3s_pct`, `retencao_3s_pct`, `retencao_3s_relativa_pct`, `retencao_3s` | Nullable float (unclamped `> 100%` supported for replays) |
| `stayed_to_watch_pct` | `stayed_to_watch_pct`, `continuou_assistindo_pct` | Nullable float (`0..100`) |
| `url` | `url`, `link`, `permalink` | Nullable string |

### Null-Safe Value Normalizers

- **Numbers & shorthand:** `"9.292"` → `9292`, `"+1"` → `1`, `"9,3 mil"` / `"12,4 mil"` → `9300` / `12400` (with an amber approximate-shorthand warning).
- **Durations & hours:** `"0:56"` → `56.0`, `"24,5s"` → `24.5`, `"42,5 h"` / `"18,2h"` → `42.5` / `18.2`.
- **Percentages:** `"26,4%"` → `26.4`, `"135,4%"` → `135.4` (never clamped at `100%`).
- **Annotated timestamps:** `"2026-12-03 ~15:00 BRT"` → `2026-12-03T18:00:00Z`.
- **Unparseable ranges & missing cells:** Blank cells, `"N/A"`, `"—"`, or ranges like `"134-135"` are preserved as `null` (with a warning for unparseable strings) and **never coerced to `0`**.

---

## 3. Normalization & Deduplication Rules (`v0.2.1`)

### Canonical Instagram `video_id` = Shortcode
Instagram exports can drift between numeric `post_id`s in one week and shortcodes in another. Whenever `platform == "instagram"` and `url` matches `/reel/<code>/`, `/reels/<code>/`, `/p/<code>/`, or `/tv/<code>/`, the extracted shortcode becomes the canonical `video_id`. If the URL is absent or does not match, the ingestor falls back to `shortcode` > `video_id` > `post_id`. This ensures week 1 (`post_id: "180999000111"`) and week 2 (`shortcode: "SynthReel01"`) sharing `https://www.instagram.com/reel/SynthReel01/` deduplicate into **one** video with **two** snapshots.

### Date-Only `collected_at` Inheritance
When a video row carries a date-only `collected_at` / `coletado_em` (`YYYY-MM-DD`):
- If the file's top-level `coletado_em` (or `default_collected_at`) has the **same calendar date**, the row inherits the top-level date, time, and timezone (preventing same-day videos from failing `collected_at < published_at`).
- Otherwise, it stays `YYYY-MM-DDT00:00:00Z` without shifting the calendar day.

### Multi-Snapshot Deduplication & Non-Destructive Upserts
- Video snapshots are persisted in SQLite (`video_snapshots`) under the unique key:
  `(dataset_id, platform, video_id, collected_at)`.
- Re-importing the exact same `(dataset_id, platform, video_id, collected_at)` uses `ON CONFLICT DO UPDATE SET col = COALESCE(excluded.col, existing.col)` so partial re-imports **never overwrite existing non-null metrics with `null`**.
- All standard analytics views (`/overview`, `/cross-platform`, `/trends`, `/outliers`, `/insights`, `/match-suggestions`) deduplicate strictly by `(platform, video_id)` keeping **`max(collected_at)`** and **never sum views across snapshots**.
- Longitudinal growth across snapshots (`>= 2` collections of the same video) is surfaced exclusively in `/snapshots/evolution` (the **Evolution** tab).

### Empty-Import Guard (`HTTP 422`)
- If `POST /api/v1/datasets/import/preview` recognizes `0` valid rows (e.g., an unrecognized JSON shape or unmapped required columns), it emits a clear warning; the **Import & Map** UI displays a crimson blocking banner (`"Nenhuma linha reconhecida no arquivo — verifique o formato/mapeamento"`) and disables **Commit Import**.
- Calling `POST /api/v1/datasets/import/commit` with `0` valid rows returns **HTTP `422`** with a descriptive `detail` message and creates **no** empty dataset.

### Dynamic `age_days` and `maturing` (Known v0.2 Limitation)
- On deduplicated analytics endpoints (`/overview`, `/cross-platform`, `/trends`, `/outliers`, `/insights`), `age_days` and `maturing` (`age_days < 2.0`, `< 48h`) are computed dynamically relative to the dataset's latest snapshot timestamp (`max(collected_at)` across the dataset).
- **Known limitation in v0.2:** If a video was captured *only* in an earlier week when it was `< 2 days` old and is never re-collected in later weeks, advancing `max(collected_at)` causes that frozen immature snapshot to be treated as mature — biasing mature median baselines (measured bias of approximately **+3.6%** on the median).
- **Planned fix in v0.3:** Introduce a **collection-time maturity cutoff** (`< 2 days` at the moment the snapshot was captured) so frozen immature snapshots are not folded into mature medians. See the v0.3 plan in [`docs/roadmap.md`](roadmap.md) and [`ADR-09` in `docs/product-decisions.md`](product-decisions.md#adr-09-dynamic-maturing-in-v021-and-collection-time-maturity-cutoff-deferred-to-v03).
- Historical points inside `/snapshots/evolution` already preserve their snapshot-time `age_days` and `maturing` flags so early observations remain marked as hollow amber rings on the evolution curve.

---

## 4. Two-Week Append Workflow (Step by Step)

1. Open **Import Data** in the dashboard (`http://localhost:3000`).
2. **Week 1:** Select your week-1 file (for example, [`coletor_semana1.json`](../backend/tests/fixtures/coletor_semana1.json)), choose **Create new dataset**, give it a name, click **Preview & Map**, review inferred column mappings and warnings, and click **Commit Import**.
3. **Week 2:** Open **Import Data** again, select **Append to existing dataset**, pick the dataset created in Week 1, upload your week-2 file (for example, [`coletor_semana2.json`](../backend/tests/fixtures/coletor_semana2.json)), preview, and commit.
4. Open the **Evolution** tab to inspect `prev_views → latest_views`, signed `delta_views`, `delta_days`, and per-video curves across snapshots.
5. Open **Insights & Matcher** to **Confirm** or **Reject** cross-platform pairs; confirmed links (`CID-xxx`) and rejections persist in SQLite (`GET /api/v1/datasets/{id}/matches`) and immediately update **Cross-Platform** and **Overview**.
