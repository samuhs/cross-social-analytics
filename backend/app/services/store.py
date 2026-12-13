"""SQLite-backed dataset store with multi-snapshot dedup and persisted matcher links."""

from __future__ import annotations

import re
import sqlite3
import uuid
from collections import defaultdict
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from pathlib import Path

from app.models.schemas import (
    ConfirmedLinkItem,
    DatasetSummary,
    PageRow,
    Platform,
    RejectedPairItem,
    SnapshotEvolutionItem,
    SnapshotEvolutionResponse,
    SnapshotHistoryPoint,
    VideoRef,
    VideoRow,
)
from app.services.analytics import PLATFORMS_ORDER
from app.services.csv_parser import (
    compute_video_derived_fields,
    parse_pages_csv,
    parse_videos_csv,
)

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS datasets (
    dataset_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS video_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dataset_id TEXT NOT NULL,
    content_id TEXT,
    platform TEXT NOT NULL,
    video_id TEXT NOT NULL,
    title TEXT NOT NULL,
    published_at TEXT NOT NULL,
    collected_at TEXT NOT NULL,
    views INTEGER NOT NULL,
    likes INTEGER NOT NULL,
    comments INTEGER NOT NULL,
    shares INTEGER NOT NULL,
    duration_sec REAL,
    saves INTEGER,
    reposts INTEGER,
    followers_gained INTEGER,
    unique_viewers INTEGER,
    avg_watch_time_sec REAL,
    completion_rate_pct REAL,
    retention_3s_pct REAL,
    retention_5s_pct REAL,
    retention_30s_pct REAL,
    stayed_to_watch_pct REAL,
    watch_time_hours REAL,
    audience_viewers INTEGER,
    engaged_accounts INTEGER,
    url TEXT,
    UNIQUE(dataset_id, platform, video_id, collected_at),
    FOREIGN KEY(dataset_id) REFERENCES datasets(dataset_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_video_snapshots_ds_vid
    ON video_snapshots(dataset_id, platform, video_id, collected_at);

CREATE TABLE IF NOT EXISTS page_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dataset_id TEXT NOT NULL,
    date TEXT NOT NULL,
    platform TEXT NOT NULL,
    period_days INTEGER NOT NULL,
    views INTEGER NOT NULL,
    followers_total INTEGER NOT NULL,
    followers_net INTEGER,
    likes INTEGER,
    comments INTEGER,
    shares INTEGER,
    saves INTEGER,
    profile_visits INTEGER,
    unique_viewers INTEGER,
    watch_time_hours REAL,
    impressions INTEGER,
    ctr_pct REAL,
    UNIQUE(dataset_id, platform, date),
    FOREIGN KEY(dataset_id) REFERENCES datasets(dataset_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS content_links (
    dataset_id TEXT NOT NULL,
    platform TEXT NOT NULL,
    video_id TEXT NOT NULL,
    content_id TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(dataset_id, platform, video_id),
    FOREIGN KEY(dataset_id) REFERENCES datasets(dataset_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS match_rejections (
    dataset_id TEXT NOT NULL,
    a_platform TEXT NOT NULL,
    a_video_id TEXT NOT NULL,
    b_platform TEXT NOT NULL,
    b_video_id TEXT NOT NULL,
    rejected_at TEXT NOT NULL,
    UNIQUE(dataset_id, a_platform, a_video_id, b_platform, b_video_id),
    FOREIGN KEY(dataset_id) REFERENCES datasets(dataset_id) ON DELETE CASCADE
);
"""


VIDEO_MIGRATION_COLUMNS: tuple[tuple[str, str], ...] = (
    ("watch_time_hours", "REAL"),
    ("audience_viewers", "INTEGER"),
    ("engaged_accounts", "INTEGER"),
)


class MissingVideosError(ValueError):
    """Raised when confirm_match references videos absent from the dataset."""

    def __init__(self, missing: list[str]) -> None:
        self.missing = missing
        super().__init__(
            f"Cannot confirm match: video(s) not found in dataset: {', '.join(missing)}"
        )


def _parse_utc_dt(raw: str) -> datetime:
    dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def canonical_pair(a: VideoRef, b: VideoRef) -> tuple[Platform, str, Platform, str]:
    pair = sorted([(a.platform, a.video_id), (b.platform, b.video_id)])
    return pair[0][0], pair[0][1], pair[1][0], pair[1][1]


@dataclass
class DatasetRecord:
    dataset_id: str
    name: str
    created_at: datetime
    updated_at: datetime
    pages: list[PageRow] = field(default_factory=list)
    videos: list[VideoRow] = field(default_factory=list)
    raw_observations: int = 0
    snapshot_dates: list[str] = field(default_factory=list)
    is_demo: bool = False

    def summary(self) -> DatasetSummary:
        present = {p.platform for p in self.pages} | {v.platform for v in self.videos}
        ordered: list[Platform] = [p for p in PLATFORMS_ORDER if p in present]
        unique_vids = len(self.videos)
        return DatasetSummary(
            dataset_id=self.dataset_id,
            name=self.name,
            created_at=self.created_at,
            updated_at=self.updated_at,
            pages_row_count=len(self.pages),
            videos_row_count=unique_vids,
            unique_videos=unique_vids,
            raw_observations=self.raw_observations or unique_vids,
            snapshot_dates=self.snapshot_dates,
            platforms=ordered,
            is_demo=self.is_demo,
        )


@dataclass
class UpsertStats:
    snapshots_upserted: int
    overlap_videos_updated: int
    pages_upserted: int
    unique_videos: int


class DatasetStore:
    def __init__(self, db_path: Path | str | None = None) -> None:
        if db_path is None:
            self._db_target = ":memory:"
            self._memory_conn: sqlite3.Connection | None = sqlite3.connect(
                ":memory:", check_same_thread=False
            )
            self._memory_conn.row_factory = sqlite3.Row
            self._memory_conn.execute("PRAGMA foreign_keys = ON;")
        else:
            path = Path(db_path)
            path.parent.mkdir(parents=True, exist_ok=True)
            self._db_target = str(path)
            self._memory_conn = None
        self._init_schema()

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        if self._memory_conn is not None:
            try:
                yield self._memory_conn
                self._memory_conn.commit()
            except Exception:
                self._memory_conn.rollback()
                raise
            return

        conn = sqlite3.connect(self._db_target, timeout=15.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("PRAGMA journal_mode = WAL;")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.executescript(SCHEMA_SQL)
            existing_cols = {
                row["name"] for row in conn.execute("PRAGMA table_info(video_snapshots)").fetchall()
            }
            for col_name, col_type in VIDEO_MIGRATION_COLUMNS:
                if col_name not in existing_cols:
                    conn.execute(f"ALTER TABLE video_snapshots ADD COLUMN {col_name} {col_type}")

    def _row_to_video(
        self,
        row: sqlite3.Row,
        links: dict[tuple[str, str], str],
        reference_at: datetime | None = None,
    ) -> VideoRow:
        pub_dt = _parse_utc_dt(row["published_at"])
        col_dt = _parse_utc_dt(row["collected_at"])
        content_id = links.get((row["platform"], row["video_id"]), row["content_id"])
        derived = compute_video_derived_fields(
            views=row["views"],
            likes=row["likes"],
            comments=row["comments"],
            shares=row["shares"],
            followers_gained=row["followers_gained"],
            published_at=pub_dt,
            collected_at=col_dt,
            reference_at=reference_at,
        )
        return VideoRow(
            content_id=content_id,
            platform=row["platform"],
            video_id=row["video_id"],
            title=row["title"],
            published_at=pub_dt,
            collected_at=col_dt,
            views=row["views"],
            likes=row["likes"],
            comments=row["comments"],
            shares=row["shares"],
            duration_sec=row["duration_sec"],
            saves=row["saves"],
            reposts=row["reposts"],
            followers_gained=row["followers_gained"],
            unique_viewers=row["unique_viewers"],
            avg_watch_time_sec=row["avg_watch_time_sec"],
            completion_rate_pct=row["completion_rate_pct"],
            retention_3s_pct=row["retention_3s_pct"],
            retention_5s_pct=row["retention_5s_pct"],
            retention_30s_pct=row["retention_30s_pct"],
            stayed_to_watch_pct=row["stayed_to_watch_pct"],
            watch_time_hours=row["watch_time_hours"],
            audience_viewers=row["audience_viewers"],
            engaged_accounts=row["engaged_accounts"],
            url=row["url"],
            **derived,
        )

    def _row_to_page(self, row: sqlite3.Row) -> PageRow:
        return PageRow(
            date=date.fromisoformat(row["date"]),
            platform=row["platform"],
            period_days=row["period_days"],
            views=row["views"],
            followers_total=row["followers_total"],
            followers_net=row["followers_net"],
            likes=row["likes"],
            comments=row["comments"],
            shares=row["shares"],
            saves=row["saves"],
            profile_visits=row["profile_visits"],
            unique_viewers=row["unique_viewers"],
            watch_time_hours=row["watch_time_hours"],
            impressions=row["impressions"],
            ctr_pct=row["ctr_pct"],
        )

    def _load_links_map(
        self, conn: sqlite3.Connection, dataset_id: str
    ) -> dict[tuple[str, str], str]:
        rows = conn.execute(
            "SELECT platform, video_id, content_id FROM content_links WHERE dataset_id = ?",
            (dataset_id,),
        ).fetchall()
        return {(r["platform"], r["video_id"]): r["content_id"] for r in rows}

    def _upsert_snapshots_tx(
        self,
        conn: sqlite3.Connection,
        dataset_id: str,
        pages: list[PageRow],
        videos: list[VideoRow],
    ) -> UpsertStats:
        existing_video_keys = {
            (r["platform"], r["video_id"])
            for r in conn.execute(
                "SELECT DISTINCT platform, video_id FROM video_snapshots WHERE dataset_id = ?",
                (dataset_id,),
            ).fetchall()
        }

        overlap_keys: set[tuple[str, str]] = set()
        for vid in videos:
            key = (vid.platform, vid.video_id)
            if key in existing_video_keys:
                overlap_keys.add(key)
            conn.execute(
                """
                INSERT INTO video_snapshots (
                    dataset_id, content_id, platform, video_id, title,
                    published_at, collected_at, views, likes, comments, shares,
                    duration_sec, saves, reposts, followers_gained, unique_viewers,
                    avg_watch_time_sec, completion_rate_pct, retention_3s_pct,
                    retention_5s_pct, retention_30s_pct, stayed_to_watch_pct,
                    watch_time_hours, audience_viewers, engaged_accounts, url
                ) VALUES (
                    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?
                )
                ON CONFLICT(dataset_id, platform, video_id, collected_at) DO UPDATE SET
                    content_id = COALESCE(excluded.content_id, video_snapshots.content_id),
                    title = COALESCE(excluded.title, video_snapshots.title),
                    published_at = COALESCE(excluded.published_at, video_snapshots.published_at),
                    views = COALESCE(excluded.views, video_snapshots.views),
                    likes = COALESCE(excluded.likes, video_snapshots.likes),
                    comments = COALESCE(excluded.comments, video_snapshots.comments),
                    shares = COALESCE(excluded.shares, video_snapshots.shares),
                    duration_sec = COALESCE(excluded.duration_sec, video_snapshots.duration_sec),
                    saves = COALESCE(excluded.saves, video_snapshots.saves),
                    reposts = COALESCE(excluded.reposts, video_snapshots.reposts),
                    followers_gained = COALESCE(
                        excluded.followers_gained, video_snapshots.followers_gained
                    ),
                    unique_viewers = COALESCE(
                        excluded.unique_viewers, video_snapshots.unique_viewers
                    ),
                    avg_watch_time_sec = COALESCE(
                        excluded.avg_watch_time_sec, video_snapshots.avg_watch_time_sec
                    ),
                    completion_rate_pct = COALESCE(
                        excluded.completion_rate_pct, video_snapshots.completion_rate_pct
                    ),
                    retention_3s_pct = COALESCE(
                        excluded.retention_3s_pct, video_snapshots.retention_3s_pct
                    ),
                    retention_5s_pct = COALESCE(
                        excluded.retention_5s_pct, video_snapshots.retention_5s_pct
                    ),
                    retention_30s_pct = COALESCE(
                        excluded.retention_30s_pct, video_snapshots.retention_30s_pct
                    ),
                    stayed_to_watch_pct = COALESCE(
                        excluded.stayed_to_watch_pct, video_snapshots.stayed_to_watch_pct
                    ),
                    watch_time_hours = COALESCE(
                        excluded.watch_time_hours, video_snapshots.watch_time_hours
                    ),
                    audience_viewers = COALESCE(
                        excluded.audience_viewers, video_snapshots.audience_viewers
                    ),
                    engaged_accounts = COALESCE(
                        excluded.engaged_accounts, video_snapshots.engaged_accounts
                    ),
                    url = COALESCE(excluded.url, video_snapshots.url)
                """,
                (
                    dataset_id,
                    vid.content_id,
                    vid.platform,
                    vid.video_id,
                    vid.title,
                    vid.published_at.astimezone(UTC).isoformat(),
                    vid.collected_at.astimezone(UTC).isoformat(),
                    vid.views,
                    vid.likes,
                    vid.comments,
                    vid.shares,
                    vid.duration_sec,
                    vid.saves,
                    vid.reposts,
                    vid.followers_gained,
                    vid.unique_viewers,
                    vid.avg_watch_time_sec,
                    vid.completion_rate_pct,
                    vid.retention_3s_pct,
                    vid.retention_5s_pct,
                    vid.retention_30s_pct,
                    vid.stayed_to_watch_pct,
                    vid.watch_time_hours,
                    vid.audience_viewers,
                    vid.engaged_accounts,
                    vid.url,
                ),
            )

        for pg in pages:
            conn.execute(
                """
                INSERT INTO page_snapshots (
                    dataset_id, date, platform, period_days, views, followers_total,
                    followers_net, likes, comments, shares, saves, profile_visits,
                    unique_viewers, watch_time_hours, impressions, ctr_pct
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(dataset_id, platform, date) DO UPDATE SET
                    period_days = COALESCE(excluded.period_days, page_snapshots.period_days),
                    views = COALESCE(excluded.views, page_snapshots.views),
                    followers_total = COALESCE(
                        excluded.followers_total, page_snapshots.followers_total
                    ),
                    followers_net = COALESCE(excluded.followers_net, page_snapshots.followers_net),
                    likes = COALESCE(excluded.likes, page_snapshots.likes),
                    comments = COALESCE(excluded.comments, page_snapshots.comments),
                    shares = COALESCE(excluded.shares, page_snapshots.shares),
                    saves = COALESCE(excluded.saves, page_snapshots.saves),
                    profile_visits = COALESCE(
                        excluded.profile_visits, page_snapshots.profile_visits
                    ),
                    unique_viewers = COALESCE(
                        excluded.unique_viewers, page_snapshots.unique_viewers
                    ),
                    watch_time_hours = COALESCE(
                        excluded.watch_time_hours, page_snapshots.watch_time_hours
                    ),
                    impressions = COALESCE(excluded.impressions, page_snapshots.impressions),
                    ctr_pct = COALESCE(excluded.ctr_pct, page_snapshots.ctr_pct)
                """,
                (
                    dataset_id,
                    pg.date.isoformat(),
                    pg.platform,
                    pg.period_days,
                    pg.views,
                    pg.followers_total,
                    pg.followers_net,
                    pg.likes,
                    pg.comments,
                    pg.shares,
                    pg.saves,
                    pg.profile_visits,
                    pg.unique_viewers,
                    pg.watch_time_hours,
                    pg.impressions,
                    pg.ctr_pct,
                ),
            )

        now_iso = datetime.now(UTC).isoformat()
        conn.execute(
            "UPDATE datasets SET updated_at = ? WHERE dataset_id = ?",
            (now_iso, dataset_id),
        )

        unique_count = conn.execute(
            """
            SELECT COUNT(*) FROM (
                SELECT DISTINCT platform, video_id FROM video_snapshots WHERE dataset_id = ?
            )
            """,
            (dataset_id,),
        ).fetchone()[0]

        return UpsertStats(
            snapshots_upserted=len(videos),
            overlap_videos_updated=len(overlap_keys),
            pages_upserted=len(pages),
            unique_videos=int(unique_count),
        )

    def load_demo(self, demo_dir: Path) -> DatasetRecord:
        with self._connect() as conn:
            existing = conn.execute(
                "SELECT dataset_id FROM datasets WHERE dataset_id = 'demo'"
            ).fetchone()
            snap_count = conn.execute(
                "SELECT COUNT(*) FROM video_snapshots WHERE dataset_id = 'demo'"
            ).fetchone()[0]
            if existing is not None and snap_count > 0:
                record = self._build_record(conn, "demo")
                assert record is not None
                return record

        pages_path = demo_dir / "demo_pages.csv"
        videos_path = demo_dir / "demo_videos.csv"
        pages = (
            parse_pages_csv(pages_path.read_text(encoding="utf-8"), "demo_pages.csv").rows
            if pages_path.is_file()
            else []
        )
        videos = (
            parse_videos_csv(videos_path.read_text(encoding="utf-8"), "demo_videos.csv").rows
            if videos_path.is_file()
            else []
        )
        now_iso = datetime.now(UTC).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO datasets (dataset_id, name, is_demo, created_at, updated_at)
                VALUES ('demo', 'Synthetic Demo Dataset', 1, ?, ?)
                ON CONFLICT(dataset_id) DO NOTHING
                """,
                (now_iso, now_iso),
            )
            self._upsert_snapshots_tx(conn, "demo", pages, videos)
            record = self._build_record(conn, "demo")
            assert record is not None
            return record

    def create(
        self,
        pages: list[PageRow],
        videos: list[VideoRow],
        name: str | None = None,
    ) -> DatasetRecord:
        dataset_id = f"ds_{uuid.uuid4().hex[:10]}"
        now_iso = datetime.now(UTC).isoformat()
        resolved_name = name or f"Uploaded Dataset ({dataset_id})"
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO datasets (dataset_id, name, is_demo, created_at, updated_at)
                VALUES (?, ?, 0, ?, ?)
                """,
                (dataset_id, resolved_name, now_iso, now_iso),
            )
            self._upsert_snapshots_tx(conn, dataset_id, pages, videos)
            record = self._build_record(conn, dataset_id)
            assert record is not None
            return record

    def upsert_into_dataset(
        self,
        dataset_id: str,
        pages: list[PageRow],
        videos: list[VideoRow],
    ) -> tuple[DatasetRecord | None, UpsertStats | None]:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT dataset_id FROM datasets WHERE dataset_id = ?",
                (dataset_id,),
            ).fetchone()
            if row is None:
                return None, None
            stats = self._upsert_snapshots_tx(conn, dataset_id, pages, videos)
            record = self._build_record(conn, dataset_id)
            return record, stats

    def delete(self, dataset_id: str) -> str:
        """Delete a dataset by id. Returns 'deleted', 'demo_protected', or 'not_found'."""
        if dataset_id == "demo":
            return "demo_protected"
        with self._connect() as conn:
            row = conn.execute(
                "SELECT is_demo FROM datasets WHERE dataset_id = ?",
                (dataset_id,),
            ).fetchone()
            if row is None:
                return "not_found"
            if bool(row["is_demo"]):
                return "demo_protected"
            conn.execute("DELETE FROM datasets WHERE dataset_id = ?", (dataset_id,))
            return "deleted"

    def _build_record(self, conn: sqlite3.Connection, dataset_id: str) -> DatasetRecord | None:
        ds = conn.execute(
            """
            SELECT dataset_id, name, is_demo, created_at, updated_at
            FROM datasets WHERE dataset_id = ?
            """,
            (dataset_id,),
        ).fetchone()
        if ds is None:
            return None

        links = self._load_links_map(conn, dataset_id)
        all_vid_rows = conn.execute(
            "SELECT * FROM video_snapshots WHERE dataset_id = ?",
            (dataset_id,),
        ).fetchall()

        # Deduplicate strictly by (platform, video_id) keeping max(collected_at),
        # and evaluate age_days/maturing dynamically against max(collected_at) of the dataset
        latest_by_key: dict[tuple[str, str], tuple[datetime, sqlite3.Row]] = {}
        snapshot_date_set: set[str] = set()
        dataset_max_collected: datetime | None = None
        for row in all_vid_rows:
            col_dt = _parse_utc_dt(row["collected_at"])
            snapshot_date_set.add(col_dt.date().isoformat())
            if dataset_max_collected is None or col_dt > dataset_max_collected:
                dataset_max_collected = col_dt
            key = (row["platform"], row["video_id"])
            prev = latest_by_key.get(key)
            if prev is None or col_dt > prev[0]:
                latest_by_key[key] = (col_dt, row)

        latest_videos = [
            self._row_to_video(pair[1], links, reference_at=dataset_max_collected)
            for pair in latest_by_key.values()
        ]
        page_rows = [
            self._row_to_page(r)
            for r in conn.execute(
                "SELECT * FROM page_snapshots WHERE dataset_id = ? ORDER BY date, platform",
                (dataset_id,),
            ).fetchall()
        ]
        for pg in page_rows:
            snapshot_date_set.add(pg.date.isoformat())

        return DatasetRecord(
            dataset_id=ds["dataset_id"],
            name=ds["name"],
            created_at=_parse_utc_dt(ds["created_at"]),
            updated_at=_parse_utc_dt(ds["updated_at"]),
            pages=page_rows,
            videos=latest_videos,
            raw_observations=len(all_vid_rows),
            snapshot_dates=sorted(snapshot_date_set),
            is_demo=bool(ds["is_demo"]),
        )

    def get(self, dataset_id: str) -> DatasetRecord | None:
        with self._connect() as conn:
            return self._build_record(conn, dataset_id)

    def list_summaries(self) -> list[DatasetSummary]:
        with self._connect() as conn:
            ds_ids = [
                r["dataset_id"]
                for r in conn.execute(
                    "SELECT dataset_id FROM datasets ORDER BY is_demo DESC, created_at ASC"
                ).fetchall()
            ]
            summaries: list[DatasetSummary] = []
            for ds_id in ds_ids:
                rec = self._build_record(conn, ds_id)
                if rec is not None:
                    summaries.append(rec.summary())
            return summaries

    def count(self) -> int:
        with self._connect() as conn:
            return int(conn.execute("SELECT COUNT(*) FROM datasets").fetchone()[0])

    def get_snapshot_evolution(self, dataset_id: str) -> SnapshotEvolutionResponse | None:
        with self._connect() as conn:
            exists = conn.execute(
                "SELECT 1 FROM datasets WHERE dataset_id = ?", (dataset_id,)
            ).fetchone()
            if exists is None:
                return None

            links = self._load_links_map(conn, dataset_id)
            rows = conn.execute(
                "SELECT * FROM video_snapshots WHERE dataset_id = ?",
                (dataset_id,),
            ).fetchall()

        grouped: dict[tuple[str, str], list[VideoRow]] = defaultdict(list)
        for row in rows:
            vid = self._row_to_video(row, links)
            grouped[(vid.platform, vid.video_id)].append(vid)

        items: list[SnapshotEvolutionItem] = []
        for snapshots in grouped.values():
            if len(snapshots) < 2:
                continue
            ordered = sorted(snapshots, key=lambda v: v.collected_at)
            prev_snap = ordered[-2]
            latest_snap = ordered[-1]
            delta_days = round(
                (latest_snap.collected_at - prev_snap.collected_at).total_seconds() / 86400.0,
                4,
            )
            items.append(
                SnapshotEvolutionItem(
                    platform=latest_snap.platform,
                    video_id=latest_snap.video_id,
                    title=latest_snap.title,
                    content_id=latest_snap.content_id,
                    snapshot_count=len(ordered),
                    prev_collected_at=prev_snap.collected_at,
                    latest_collected_at=latest_snap.collected_at,
                    prev_views=prev_snap.views,
                    latest_views=latest_snap.views,
                    delta_views=latest_snap.views - prev_snap.views,
                    delta_days=delta_days,
                    history=[
                        SnapshotHistoryPoint(
                            collected_at=s.collected_at,
                            views=s.views,
                            likes=s.likes,
                            comments=s.comments,
                            shares=s.shares,
                            age_days=s.age_days,
                            maturing=s.maturing,
                        )
                        for s in ordered
                    ],
                )
            )

        items.sort(key=lambda it: (it.delta_views, it.latest_views), reverse=True)
        return SnapshotEvolutionResponse(
            dataset_id=dataset_id,
            total_tracked_videos=len(items),
            items=items,
        )

    def get_matches(
        self, dataset_id: str
    ) -> tuple[list[ConfirmedLinkItem], list[RejectedPairItem]] | None:
        with self._connect() as conn:
            exists = conn.execute(
                "SELECT 1 FROM datasets WHERE dataset_id = ?", (dataset_id,)
            ).fetchone()
            if exists is None:
                return None

            link_rows = conn.execute(
                """
                SELECT platform, video_id, content_id, updated_at
                FROM content_links
                WHERE dataset_id = ?
                ORDER BY content_id, platform, video_id
                """,
                (dataset_id,),
            ).fetchall()
            rej_rows = conn.execute(
                """
                SELECT a_platform, a_video_id, b_platform, b_video_id, rejected_at
                FROM match_rejections
                WHERE dataset_id = ?
                ORDER BY rejected_at DESC
                """,
                (dataset_id,),
            ).fetchall()

        confirmed = [
            ConfirmedLinkItem(
                platform=r["platform"],
                video_id=r["video_id"],
                content_id=r["content_id"],
                updated_at=_parse_utc_dt(r["updated_at"]),
            )
            for r in link_rows
        ]
        rejected = [
            RejectedPairItem(
                a_platform=r["a_platform"],
                a_video_id=r["a_video_id"],
                b_platform=r["b_platform"],
                b_video_id=r["b_video_id"],
                rejected_at=_parse_utc_dt(r["rejected_at"]),
            )
            for r in rej_rows
        ]
        return confirmed, rejected

    def get_rejected_pair_keys(self, dataset_id: str) -> set[tuple[str, str]]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT a_platform, a_video_id, b_platform, b_video_id
                FROM match_rejections
                WHERE dataset_id = ?
                """,
                (dataset_id,),
            ).fetchall()
        keys: set[tuple[str, str]] = set()
        for r in rows:
            pair = tuple(
                sorted(
                    [
                        f"{r['a_platform']}:{r['a_video_id']}",
                        f"{r['b_platform']}:{r['b_video_id']}",
                    ]
                )
            )
            keys.add((pair[0], pair[1]))
        return keys

    def _next_content_id(self, conn: sqlite3.Connection, dataset_id: str) -> str:
        existing_ids: set[str] = set()
        for table in ("video_snapshots", "content_links"):
            for r in conn.execute(
                f"SELECT DISTINCT content_id FROM {table} "
                "WHERE dataset_id = ? AND content_id IS NOT NULL",
                (dataset_id,),
            ).fetchall():
                existing_ids.add(str(r["content_id"]))

        max_num = 0
        for cid in existing_ids:
            m = re.match(r"^CID-(\d+)$", cid)
            if m:
                max_num = max(max_num, int(m.group(1)))
        candidate_num = max_num + 1
        while f"CID-{candidate_num:03d}" in existing_ids:
            candidate_num += 1
        return f"CID-{candidate_num:03d}"

    def confirm_match(
        self,
        dataset_id: str,
        videos: list[VideoRef],
        content_id: str | None = None,
    ) -> tuple[str, list[ConfirmedLinkItem]] | None:
        now_dt = datetime.now(UTC)
        now_iso = now_dt.isoformat()
        with self._connect() as conn:
            exists = conn.execute(
                "SELECT 1 FROM datasets WHERE dataset_id = ?", (dataset_id,)
            ).fetchone()
            if exists is None:
                return None

            existing_videos = {
                (r["platform"], r["video_id"])
                for r in conn.execute(
                    "SELECT DISTINCT platform, video_id FROM video_snapshots WHERE dataset_id = ?",
                    (dataset_id,),
                ).fetchall()
            }
            missing = [
                f"{ref.platform}:{ref.video_id}"
                for ref in videos
                if (ref.platform, ref.video_id) not in existing_videos
            ]
            if missing:
                raise MissingVideosError(missing)

            resolved_cid = (
                content_id.strip()
                if content_id and content_id.strip()
                else self._next_content_id(conn, dataset_id)
            )
            results: list[ConfirmedLinkItem] = []
            for ref in videos:
                conn.execute(
                    """
                    INSERT INTO content_links (
                        dataset_id, platform, video_id, content_id, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT(dataset_id, platform, video_id) DO UPDATE SET
                        content_id = excluded.content_id,
                        updated_at = excluded.updated_at
                    """,
                    (dataset_id, ref.platform, ref.video_id, resolved_cid, now_iso),
                )
                results.append(
                    ConfirmedLinkItem(
                        platform=ref.platform,
                        video_id=ref.video_id,
                        content_id=resolved_cid,
                        updated_at=now_dt,
                    )
                )
            conn.execute(
                "UPDATE datasets SET updated_at = ? WHERE dataset_id = ?",
                (now_iso, dataset_id),
            )
            return resolved_cid, results

    def reject_match(
        self,
        dataset_id: str,
        source: VideoRef,
        target: VideoRef,
    ) -> RejectedPairItem | None:
        now_dt = datetime.now(UTC)
        now_iso = now_dt.isoformat()
        a_plat, a_vid, b_plat, b_vid = canonical_pair(source, target)
        with self._connect() as conn:
            exists = conn.execute(
                "SELECT 1 FROM datasets WHERE dataset_id = ?", (dataset_id,)
            ).fetchone()
            if exists is None:
                return None
            conn.execute(
                """
                INSERT INTO match_rejections (
                    dataset_id, a_platform, a_video_id, b_platform, b_video_id, rejected_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(dataset_id, a_platform, a_video_id, b_platform, b_video_id)
                DO UPDATE SET rejected_at = excluded.rejected_at
                """,
                (dataset_id, a_plat, a_vid, b_plat, b_vid, now_iso),
            )
            conn.execute(
                "UPDATE datasets SET updated_at = ? WHERE dataset_id = ?",
                (now_iso, dataset_id),
            )
            return RejectedPairItem(
                a_platform=a_plat,
                a_video_id=a_vid,
                b_platform=b_plat,
                b_video_id=b_vid,
                rejected_at=now_dt,
            )
