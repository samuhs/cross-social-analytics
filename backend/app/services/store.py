"""In-memory dataset store preloaded with the synthetic demo dataset."""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

from app.models.schemas import DatasetSummary, PageRow, Platform, VideoRow
from app.services.analytics import PLATFORMS_ORDER
from app.services.csv_parser import parse_pages_csv, parse_videos_csv


@dataclass
class DatasetRecord:
    dataset_id: str
    name: str
    created_at: datetime
    pages: list[PageRow] = field(default_factory=list)
    videos: list[VideoRow] = field(default_factory=list)
    is_demo: bool = False

    def summary(self) -> DatasetSummary:
        present = {p.platform for p in self.pages} | {v.platform for v in self.videos}
        ordered: list[Platform] = [p for p in PLATFORMS_ORDER if p in present]
        return DatasetSummary(
            dataset_id=self.dataset_id,
            name=self.name,
            created_at=self.created_at,
            pages_row_count=len(self.pages),
            videos_row_count=len(self.videos),
            platforms=ordered,
            is_demo=self.is_demo,
        )


class DatasetStore:
    def __init__(self) -> None:
        self._datasets: dict[str, DatasetRecord] = {}

    def load_demo(self, demo_dir: Path) -> DatasetRecord:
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
        record = DatasetRecord(
            dataset_id="demo",
            name="Synthetic Demo Dataset",
            created_at=datetime.now(UTC),
            pages=pages,
            videos=videos,
            is_demo=True,
        )
        self._datasets["demo"] = record
        return record

    def create(
        self,
        pages: list[PageRow],
        videos: list[VideoRow],
        name: str | None = None,
    ) -> DatasetRecord:
        dataset_id = f"ds_{uuid.uuid4().hex[:10]}"
        record = DatasetRecord(
            dataset_id=dataset_id,
            name=name or f"Uploaded Dataset ({dataset_id})",
            created_at=datetime.now(UTC),
            pages=pages,
            videos=videos,
            is_demo=False,
        )
        self._datasets[dataset_id] = record
        return record

    def list_summaries(self) -> list[DatasetSummary]:
        records = sorted(
            self._datasets.values(),
            key=lambda r: (not r.is_demo, r.created_at),
        )
        return [r.summary() for r in records]

    def get(self, dataset_id: str) -> DatasetRecord | None:
        return self._datasets.get(dataset_id)

    def count(self) -> int:
        return len(self._datasets)
