import type {
  CrossPlatformResponse,
  DatasetListResponse,
  DeleteDatasetResponse,
  Granularity,
  HealthResponse,
  ImportCommitResponse,
  ImportPreviewResponse,
  InsightsResponse,
  MatchConfirmationRequest,
  MatchConfirmationResponse,
  MatchesResponse,
  MatchSuggestionsRequest,
  MatchSuggestionsResponse,
  OutliersResponse,
  OverviewResponse,
  Platform,
  SnapshotEvolutionResponse,
  TrendsResponse,
  UploadResponse,
} from "./types";

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

export function resolveApiBaseUrl(): string {
  const envUrl = import.meta.env.VITE_API_BASE_URL as string | undefined;
  if (envUrl !== undefined) {
    return envUrl.replace(/\/+$/, "");
  }
  return import.meta.env.DEV ? "http://localhost:8000" : "";
}

function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      qs.set(key, String(value));
    }
  }
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : "";
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const base = resolveApiBaseUrl();
  const res = await fetch(`${base}${path}`, init);
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const parsed = (await res.json()) as { detail?: string };
      if (parsed.detail) {
        detail = parsed.detail;
      }
    } catch {
      // keep status fallback
    }
    throw new ApiError(res.status, detail);
  }
  return (await res.json()) as T;
}

function encodePlatforms(platforms?: Platform[]): string | undefined {
  if (!platforms || platforms.length === 0 || platforms.length === 3) {
    return undefined;
  }
  return platforms.join(",");
}

function buildImportFormData(payload: {
  file: File;
  pagesFile?: File | null;
  columnMapping?: Record<string, string> | null;
  defaultCollectedAt?: string;
  datasetId?: string;
  name?: string;
}): FormData {
  const form = new FormData();
  form.append("file", payload.file);
  if (payload.pagesFile) {
    form.append("pages_file", payload.pagesFile);
  }
  if (payload.columnMapping && Object.keys(payload.columnMapping).length > 0) {
    form.append("column_mapping", JSON.stringify(payload.columnMapping));
  }
  if (payload.defaultCollectedAt && payload.defaultCollectedAt.trim()) {
    form.append("default_collected_at", payload.defaultCollectedAt.trim());
  }
  if (payload.datasetId && payload.datasetId.trim()) {
    form.append("dataset_id", payload.datasetId.trim());
  }
  if (payload.name && payload.name.trim()) {
    form.append("name", payload.name.trim());
  }
  return form;
}

export const apiClient = {
  getHealth(): Promise<HealthResponse> {
    return requestJson<HealthResponse>("/health");
  },

  getTemplateUrl(kind: "pages" | "videos"): string {
    return `${resolveApiBaseUrl()}/api/v1/templates/${kind}`;
  },

  listDatasets(): Promise<DatasetListResponse> {
    return requestJson<DatasetListResponse>("/api/v1/datasets");
  },

  deleteDataset(datasetId: string): Promise<DeleteDatasetResponse> {
    return requestJson<DeleteDatasetResponse>(`/api/v1/datasets/${datasetId}`, {
      method: "DELETE",
    });
  },

  uploadDataset(payload: {
    pagesCsv?: File | null;
    videosCsv?: File | null;
    name?: string;
  }): Promise<UploadResponse> {
    const form = new FormData();
    if (payload.pagesCsv) {
      form.append("pages_csv", payload.pagesCsv);
    }
    if (payload.videosCsv) {
      form.append("videos_csv", payload.videosCsv);
    }
    if (payload.name && payload.name.trim()) {
      form.append("name", payload.name.trim());
    }
    return requestJson<UploadResponse>("/api/v1/datasets/upload", {
      method: "POST",
      body: form,
    });
  },

  previewImport(payload: {
    file: File;
    pagesFile?: File | null;
    columnMapping?: Record<string, string> | null;
    defaultCollectedAt?: string;
    datasetId?: string;
  }): Promise<ImportPreviewResponse> {
    return requestJson<ImportPreviewResponse>("/api/v1/datasets/import/preview", {
      method: "POST",
      body: buildImportFormData(payload),
    });
  },

  commitImport(payload: {
    file: File;
    pagesFile?: File | null;
    columnMapping?: Record<string, string> | null;
    defaultCollectedAt?: string;
    datasetId?: string;
    name?: string;
  }): Promise<ImportCommitResponse> {
    return requestJson<ImportCommitResponse>("/api/v1/datasets/import/commit", {
      method: "POST",
      body: buildImportFormData(payload),
    });
  },

  getSnapshotEvolution(datasetId: string): Promise<SnapshotEvolutionResponse> {
    return requestJson<SnapshotEvolutionResponse>(
      `/api/v1/datasets/${datasetId}/snapshots/evolution`,
    );
  },

  getOverview(
    datasetId: string,
    opts?: { platforms?: Platform[]; dateFrom?: string; dateTo?: string },
  ): Promise<OverviewResponse> {
    const query = buildQuery({
      platforms: encodePlatforms(opts?.platforms),
      date_from: opts?.dateFrom,
      date_to: opts?.dateTo,
    });
    return requestJson<OverviewResponse>(`/api/v1/datasets/${datasetId}/overview${query}`);
  },

  getCrossPlatform(
    datasetId: string,
    opts?: {
      platforms?: Platform[];
      dateFrom?: string;
      dateTo?: string;
      minPlatforms?: number;
    },
  ): Promise<CrossPlatformResponse> {
    const query = buildQuery({
      platforms: encodePlatforms(opts?.platforms),
      date_from: opts?.dateFrom,
      date_to: opts?.dateTo,
      min_platforms: opts?.minPlatforms,
    });
    return requestJson<CrossPlatformResponse>(
      `/api/v1/datasets/${datasetId}/cross-platform${query}`,
    );
  },

  getTrends(
    datasetId: string,
    opts?: {
      platforms?: Platform[];
      metric?: string;
      granularity?: Granularity;
    },
  ): Promise<TrendsResponse> {
    const query = buildQuery({
      platforms: encodePlatforms(opts?.platforms),
      metric: opts?.metric,
      granularity: opts?.granularity,
    });
    return requestJson<TrendsResponse>(`/api/v1/datasets/${datasetId}/trends${query}`);
  },

  getOutliers(
    datasetId: string,
    opts?: { platforms?: Platform[] },
  ): Promise<OutliersResponse> {
    const query = buildQuery({
      platforms: encodePlatforms(opts?.platforms),
    });
    return requestJson<OutliersResponse>(`/api/v1/datasets/${datasetId}/outliers${query}`);
  },

  getInsights(
    datasetId: string,
    opts?: { platforms?: Platform[] },
  ): Promise<InsightsResponse> {
    const query = buildQuery({
      platforms: encodePlatforms(opts?.platforms),
    });
    return requestJson<InsightsResponse>(`/api/v1/datasets/${datasetId}/insights${query}`);
  },

  postMatchSuggestions(
    datasetId: string,
    body?: Partial<MatchSuggestionsRequest>,
  ): Promise<MatchSuggestionsResponse> {
    return requestJson<MatchSuggestionsResponse>(
      `/api/v1/datasets/${datasetId}/match-suggestions`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          max_date_delta_days: body?.max_date_delta_days ?? 14,
          max_duration_delta_sec: body?.max_duration_delta_sec ?? 3.0,
          min_confidence: body?.min_confidence ?? 0.45,
        }),
      },
    );
  },

  getMatches(datasetId: string): Promise<MatchesResponse> {
    return requestJson<MatchesResponse>(`/api/v1/datasets/${datasetId}/matches`);
  },

  confirmOrRejectMatch(
    datasetId: string,
    body: MatchConfirmationRequest,
  ): Promise<MatchConfirmationResponse> {
    return requestJson<MatchConfirmationResponse>(
      `/api/v1/datasets/${datasetId}/match-confirmations`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
  },
};
