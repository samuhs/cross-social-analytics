#!/usr/bin/env python3
"""Generate 100% synthetic demo CSVs and header-only templates with a fixed seed.

Usage:
    python3 scripts/generate_demo_data.py
"""

from __future__ import annotations

import csv
import random
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

SEED = 42
ROOT = Path(__file__).resolve().parents[1]
TEMPLATES_DIR = ROOT / "data" / "templates"
DEMO_DIR = ROOT / "data" / "demo"

PAGES_COLUMNS = [
    "date",
    "platform",
    "period_days",
    "views",
    "followers_total",
    "followers_net",
    "likes",
    "comments",
    "shares",
    "saves",
    "profile_visits",
    "unique_viewers",
    "watch_time_hours",
    "impressions",
    "ctr_pct",
]

VIDEOS_COLUMNS = [
    "content_id",
    "platform",
    "video_id",
    "title",
    "published_at",
    "collected_at",
    "views",
    "likes",
    "comments",
    "shares",
    "duration_sec",
    "saves",
    "reposts",
    "followers_gained",
    "unique_viewers",
    "avg_watch_time_sec",
    "completion_rate_pct",
    "retention_3s_pct",
    "retention_5s_pct",
    "retention_30s_pct",
    "stayed_to_watch_pct",
    "url",
]

TOPICS: list[tuple[str, str, str, int]] = [
    (
        "Why Your Docker Image Is 2GB (Fix in 30s)",
        "Shrink Docker Images with Multi-Stage Builds #shorts",
        "Cut Docker image size by 80% with multi-stage builds",
        42,
    ),
    (
        "Stop Using .iterrows() in Pandas",
        "Pandas Vectorization vs Loops: 100x Speedup",
        "Vectorize your Pandas loops for instant speedups",
        38,
    ),
    (
        "The SQL Index Mistake Everyone Makes",
        "Composite SQL Index Ordering Explained",
        "Why column order breaks your composite SQL index",
        51,
    ),
    (
        "Git Rebase vs Merge Without the Drama",
        "Git Rebase vs Merge Visualized in 45 Seconds",
        "Clean Git history: when to rebase vs merge",
        45,
    ),
    (
        "3 Python Type Hint Tricks You Missed",
        "Modern Python Typing: Protocol, Literal, Annotated",
        "Level up Python code with Protocol and Literal types",
        49,
    ),
    (
        "How Data Leakage Ruins ML Models",
        "Train-Test Split Leakage Explained with Scikit-Learn",
        "Avoid silent data leakage in ML pipelines",
        55,
    ),
    (
        "FastAPI Dependency Injection in 40 Seconds",
        "Clean FastAPI Services Using Depends()",
        "Why FastAPI Depends() makes testing effortless",
        41,
    ),
    (
        "Stop Guessing Hyperparameters Blindly",
        "Optuna vs Grid Search for ML Experiments",
        "Smarter hyperparameter tuning with Optuna",
        47,
    ),
    (
        "Postgres JSONB vs Normalized Tables",
        "When to Use PostgreSQL JSONB (And When Not To)",
        "PostgreSQL JSONB tradeoffs every backend dev should know",
        53,
    ),
    (
        "Why Median Beats Mean for Viral Metrics",
        "Skewed Social Metrics: Median and MAD Explained",
        "Stop averaging viral outliers: use median + MAD",
        44,
    ),
    (
        "Asyncio Gather vs TaskGroup in Python",
        "Structured Concurrency with Python asyncio.TaskGroup",
        "Safer async Python using TaskGroup instead of gather",
        46,
    ),
    (
        "One Curl Flag That Saves Hours Debugging",
        "Debug API Latency with curl --write-out",
        "Measure DNS, TLS, and TTFB right from curl",
        35,
    ),
    (
        "Why Time-Series Needs Out-of-Time Splits",
        "Never Use Random K-Fold on Time-Series Data",
        "Out-of-time validation stops temporal leakage",
        50,
    ),
    (
        "DuckDB Querying 10M Rows on a Laptop",
        "Local Analytics at Speed with DuckDB + Parquet",
        "Analyze 10 million Parquet rows locally in DuckDB",
        48,
    ),
    (
        "Pydantic v2 Validation Performance Boost",
        "Pydantic v2 Rust Core: Strict Mode & Custom Validators",
        "Fast schema validation with Pydantic v2 strict mode",
        43,
    ),
    (
        "Why Your Cache Hit Rate Is Lying",
        "Cache Stampede & TTL Jitter Explained",
        "Prevent cache stampedes with simple TTL jitter",
        52,
    ),
    (
        "Reading Flamegraphs Without Getting Lost",
        "Find Python CPU Bottlenecks with py-spy Flamegraphs",
        "Spot slow Python functions fast with flamegraphs",
        56,
    ),
    (
        "Bootstrap Confidence Intervals in 10 Lines",
        "Stop Reporting Bare Metric Means: Use Bootstrap CIs",
        "Quantify experiment uncertainty with bootstrap CIs",
        40,
    ),
    (
        "Zero-Downtime Database Migrations Checklist",
        "Expand-and-Contract Schema Migrations Explained",
        "Ship database migrations with zero downtime",
        54,
    ),
    (
        "Live Benchmark: uv vs pip Install Speed",
        "Python Packaging with uv in 2026 #shorts",
        "Switching our Python builds from pip to uv",
        37,
    ),
]


def _fmt(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, float):
        return f"{value:.2f}"
    return str(value)


def write_templates() -> None:
    TEMPLATES_DIR.mkdir(parents=True, exist_ok=True)
    with (TEMPLATES_DIR / "pages_template.csv").open("w", newline="", encoding="utf-8") as fh:
        csv.writer(fh, lineterminator="\n").writerow(PAGES_COLUMNS)
    with (TEMPLATES_DIR / "videos_template.csv").open("w", newline="", encoding="utf-8") as fh:
        csv.writer(fh, lineterminator="\n").writerow(VIDEOS_COLUMNS)


def generate_pages(rng: random.Random) -> list[dict[str, object]]:
    start = date(2026, 3, 2)
    rows: list[dict[str, object]] = []

    platform_specs = {
        "tiktok": {"base_views": 18000, "growth": 1400, "followers": 12400, "net_base": 240},
        "youtube": {"base_views": 14000, "growth": 900, "followers": 8900, "net_base": 165},
        "instagram": {"base_views": 9500, "growth": 180, "followers": 6300, "net_base": 85},
    }

    followers_running = {p: spec["followers"] for p, spec in platform_specs.items()}

    for week_idx in range(12):
        snap_date = start + timedelta(days=7 * week_idx)
        for platform, spec in platform_specs.items():
            noise = rng.uniform(0.88, 1.14)
            views = int((spec["base_views"] + spec["growth"] * week_idx) * noise)
            followers_net = int((spec["net_base"] + week_idx * 12) * rng.uniform(0.8, 1.25))
            followers_running[platform] += followers_net

            likes = int(views * rng.uniform(0.045, 0.075))
            comments = int(views * rng.uniform(0.003, 0.008))
            shares = int(views * rng.uniform(0.006, 0.016))

            # Realistic structural nulls per platform
            saves = None if platform == "youtube" else int(views * rng.uniform(0.012, 0.028))
            profile_visits = (
                None if platform == "youtube" else int(views * rng.uniform(0.015, 0.032))
            )
            unique_viewers = int(views * rng.uniform(0.76, 0.91))
            watch_time_hours = (
                None if platform == "instagram" else round(views * rng.uniform(0.004, 0.009), 2)
            )
            impressions = (
                int(views * rng.uniform(1.4, 2.2)) if platform == "youtube" else None
            )
            ctr_pct = round(rng.uniform(4.2, 8.8), 2) if platform == "youtube" else None

            rows.append(
                {
                    "date": snap_date.isoformat(),
                    "platform": platform,
                    "period_days": 7,
                    "views": views,
                    "followers_total": followers_running[platform],
                    "followers_net": followers_net,
                    "likes": likes,
                    "comments": comments,
                    "shares": shares,
                    "saves": saves,
                    "profile_visits": profile_visits,
                    "unique_viewers": unique_viewers,
                    "watch_time_hours": watch_time_hours,
                    "impressions": impressions,
                    "ctr_pct": ctr_pct,
                }
            )
    return rows


def generate_videos(rng: random.Random) -> list[dict[str, object]]:
    collected_at = datetime(2026, 5, 25, 18, 0, 0, tzinfo=UTC)
    base_publish = datetime(2026, 3, 5, 15, 0, 0, tzinfo=UTC)
    rows: list[dict[str, object]] = []

    platform_baselines = {
        "tiktok": 5200,
        "youtube": 4100,
        "instagram": 2800,
    }

    for idx, (tt_title, yt_title, ig_title, duration) in enumerate(TOPICS, start=1):
        content_id = f"CID-{idx:03d}"

        # Make the last content_id maturing (< 48h before collected_at)
        if idx == len(TOPICS):
            base_dt = collected_at - timedelta(hours=18)
        else:
            base_dt = base_publish + timedelta(days=(idx - 1) * 4)

        titles = {
            "tiktok": tt_title,
            "youtube": yt_title,
            "instagram": ig_title,
        }

        # Stagger publish dates realistically (Instagram up to +8 days later, except maturing video)
        if idx == len(TOPICS):
            offsets = {"tiktok": 0, "youtube": 0, "instagram": 0}
        else:
            offsets = {
                "tiktok": 0,
                "youtube": rng.choice([0, 1, 2]),
                "instagram": rng.randint(2, 8),
            }

        # Every content_id is on at least 2 platforms; most on all 3 (~56 rows)
        if idx in (4, 11, 16, 18):
            platforms = ["tiktok", "youtube"]
        else:
            platforms = ["tiktok", "youtube", "instagram"]

        for platform in platforms:
            pub_dt = base_dt + timedelta(days=offsets[platform])
            if pub_dt > collected_at - timedelta(hours=6):
                pub_dt = collected_at - timedelta(hours=18)

            # Growth drift over time + random variation
            trend_mult = 1.0 + 0.025 * idx if platform != "instagram" else 1.0 + 0.005 * idx
            views = int(platform_baselines[platform] * trend_mult * rng.uniform(0.75, 1.32))

            # Explicit scenario injections for realistic analytics showcase:
            # 1) CID-006 ("Data Leakage") -> strong viral outlier on TikTok (|M| >> 2.5)
            if content_id == "CID-006" and platform == "tiktok":
                views = 94500
            # 2) CID-014 ("DuckDB") -> strong divergence (6x+ better on YouTube vs Instagram)
            if content_id == "CID-014":
                if platform == "youtube":
                    views = 32400
                elif platform == "tiktok":
                    views = 5900
                elif platform == "instagram":
                    views = 1450
            # 3) CID-009 ("Postgres JSONB") -> strong divergence favoring TikTok over YouTube
            if content_id == "CID-009":
                if platform == "tiktok":
                    views = 26800
                elif platform == "youtube":
                    views = 1650
                elif platform == "instagram":
                    views = 2900
            # 4) Maturing video (CID-020) has moderate early views
            if content_id == "CID-020":
                views = int(rng.uniform(420, 980))

            like_rate = rng.uniform(0.048, 0.072)
            comment_rate = rng.uniform(0.003, 0.007)
            share_rate = rng.uniform(0.006, 0.014)

            # High-conversion leader on CID-010 ("Median vs Mean")
            if content_id == "CID-010" and platform == "tiktok":
                share_rate = 0.042
                like_rate = 0.115

            # Viral engagement outlier on CID-018 YouTube
            if content_id == "CID-018" and platform == "youtube":
                like_rate = 0.145
                comment_rate = 0.022
                share_rate = 0.036

            likes = int(views * like_rate)
            comments = int(views * comment_rate)
            shares = int(views * share_rate)

            dur_jitter = round(float(duration + rng.choice([-1, 0, 0, 1])), 1)
            unique_viewers = int(views * rng.uniform(0.78, 0.93))

            # Platform-specific structural nulls & realistic retention curves
            if platform == "tiktok":
                saves: int | None = int(views * rng.uniform(0.015, 0.034))
                reposts: int | None = int(views * rng.uniform(0.002, 0.008))
                followers_gained: int | None = int(views * rng.uniform(0.004, 0.012))
                if content_id == "CID-010":
                    followers_gained = int(views * 0.031)
                retention_3s: float | None = round(rng.uniform(62.0, 84.0), 2)
                retention_5s: float | None = round(retention_3s - rng.uniform(8.0, 16.0), 2)
                retention_30s: float | None = round(rng.uniform(18.0, 38.0), 2)
                completion_rate: float | None = round(rng.uniform(16.0, 36.0), 2)
                # Explicit hook-vs-depth contrast cases
                if content_id == "CID-002":  # Strong hook + steep drop-off
                    retention_3s = 86.5
                    retention_5s = round(retention_3s - rng.uniform(8.0, 14.0), 2)
                    completion_rate = 14.2
                elif content_id == "CID-013":  # Modest hook + deep watch
                    retention_3s = 49.0
                    retention_5s = round(retention_3s - rng.uniform(3.0, 6.0), 2)
                    retention_30s = min(retention_30s, round(retention_5s - 1.5, 2))
                    completion_rate = 44.8
                avg_watch: float | None = round(dur_jitter * (completion_rate / 100.0 + 0.28), 2)
                stayed_to_watch: float | None = None  # Structural null on TikTok
                url = f"https://www.tiktok.com/@demo_creator/video/7400{idx:04d}"
            elif platform == "youtube":
                saves = None  # Structural null on YouTube
                reposts = None
                followers_gained = int(views * rng.uniform(0.003, 0.010))
                if content_id == "CID-014":
                    followers_gained = int(views * 0.026)
                # YouTube Shorts retention_3s_pct > 100 due to instant replays
                if idx in (1, 6, 10, 14, 18):
                    retention_3s = round(rng.uniform(112.0, 136.0), 2)
                else:
                    retention_3s = round(rng.uniform(74.0, 99.0), 2)
                retention_5s = round(min(retention_3s - 10.0, rng.uniform(62.0, 95.0)), 2)
                retention_30s = round(rng.uniform(28.0, 56.0), 2)
                completion_rate = round(rng.uniform(32.0, 64.0), 2)
                if content_id == "CID-003":  # Strong hook + drop-off
                    retention_3s = 118.4
                    completion_rate = 18.5
                avg_watch = round(dur_jitter * (completion_rate / 100.0 + 0.25), 2)
                stayed_to_watch = round(rng.uniform(62.0, 84.0), 2)
                url = f"https://youtube.com/shorts/demoYT{idx:03d}"
            else:  # instagram
                saves = int(views * rng.uniform(0.018, 0.042))
                reposts = None
                followers_gained = int(views * rng.uniform(0.002, 0.009))
                # Structural nulls on Instagram
                avg_watch = None
                completion_rate = None
                retention_3s = None
                retention_5s = None
                retention_30s = None
                stayed_to_watch = None
                url = f"https://www.instagram.com/reel/demoIG{idx:03d}/"

            rows.append(
                {
                    "content_id": content_id,
                    "platform": platform,
                    "video_id": f"{platform[:2]}_{idx:03d}",
                    "title": titles[platform],
                    "published_at": pub_dt.isoformat(),
                    "collected_at": collected_at.isoformat(),
                    "views": views,
                    "likes": likes,
                    "comments": comments,
                    "shares": shares,
                    "duration_sec": dur_jitter,
                    "saves": saves,
                    "reposts": reposts,
                    "followers_gained": followers_gained,
                    "unique_viewers": unique_viewers,
                    "avg_watch_time_sec": avg_watch,
                    "completion_rate_pct": completion_rate,
                    "retention_3s_pct": retention_3s,
                    "retention_5s_pct": retention_5s,
                    "retention_30s_pct": retention_30s,
                    "stayed_to_watch_pct": stayed_to_watch,
                    "url": url,
                }
            )

    # Add 2 unmatched videos (content_id = None) so assisted matcher works out of the box
    unmatched_pub = datetime(2026, 5, 16, 16, 0, 0, tzinfo=UTC)
    rows.append(
        {
            "content_id": None,
            "platform": "instagram",
            "video_id": "ig_unmatched_01",
            "title": "Bootstrap Confidence Intervals in 10 Lines of Python",
            "published_at": (unmatched_pub + timedelta(days=2)).isoformat(),
            "collected_at": collected_at.isoformat(),
            "views": 3120,
            "likes": 195,
            "comments": 14,
            "shares": 38,
            "duration_sec": 41.0,
            "saves": 84,
            "reposts": None,
            "followers_gained": 19,
            "unique_viewers": 2690,
            "avg_watch_time_sec": None,
            "completion_rate_pct": None,
            "retention_3s_pct": None,
            "retention_5s_pct": None,
            "retention_30s_pct": None,
            "stayed_to_watch_pct": None,
            "url": "https://www.instagram.com/reel/demoIGunmatched01/",
        }
    )
    rows.append(
        {
            "content_id": None,
            "platform": "tiktok",
            "video_id": "tt_unmatched_02",
            "title": "Expand-and-Contract Database Migrations Zero Downtime",
            "published_at": (unmatched_pub + timedelta(days=1)).isoformat(),
            "collected_at": collected_at.isoformat(),
            "views": 6420,
            "likes": 388,
            "comments": 26,
            "shares": 71,
            "duration_sec": 54.0,
            "saves": 140,
            "reposts": 24,
            "followers_gained": 46,
            "unique_viewers": 5540,
            "avg_watch_time_sec": 31.2,
            "completion_rate_pct": 29.4,
            "retention_3s_pct": 74.1,
            "retention_5s_pct": 61.5,
            "retention_30s_pct": 33.0,
            "stayed_to_watch_pct": None,
            "url": "https://www.tiktok.com/@demo_creator/video/74009999",
        }
    )

    return rows


def main() -> None:
    rng = random.Random(SEED)
    write_templates()

    DEMO_DIR.mkdir(parents=True, exist_ok=True)
    pages = generate_pages(rng)
    videos = generate_videos(rng)

    with (DEMO_DIR / "demo_pages.csv").open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh, lineterminator="\n")
        writer.writerow(PAGES_COLUMNS)
        for row in pages:
            writer.writerow([_fmt(row[col]) for col in PAGES_COLUMNS])

    with (DEMO_DIR / "demo_videos.csv").open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh, lineterminator="\n")
        writer.writerow(VIDEOS_COLUMNS)
        for row in videos:
            writer.writerow([_fmt(row[col]) for col in VIDEOS_COLUMNS])

    print(
        f"Generated templates and demo CSVs: {len(pages)} page rows, {len(videos)} video rows"
    )


if __name__ == "__main__":
    main()
