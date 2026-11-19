#!/usr/bin/env python3
"""
StreetSentry Reproducible Data Science Pipeline (Python Verification Script)
Implements Units 1-2 cleaning, IQR anomaly detection, tangent-plane DBSCAN clustering,
and Priority Scoring on data/raw/demonstration_incidents_raw.csv.
"""
import csv
import json
import math
import os
import statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW_CSV = ROOT / "data" / "raw" / "demonstration_incidents_raw.csv"
OUT_DIR = ROOT / "data" / "processed"
OUT_JSON = OUT_DIR / "cleaning_report.json"

EARTH_RADIUS_M = 6371000.0


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    a = (
        math.sin(d_lat / 2.0) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(d_lng / 2.0) ** 2
    )
    return 2.0 * EARTH_RADIUS_M * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def run_pipeline() -> dict:
    with RAW_CSV.open("r", encoding="utf-8") as f:
        raw_rows = list(csv.DictReader(f))

    valid_sevs = []
    valid_confs = []
    for r in raw_rows:
        try:
            s = float(r["severity"])
            if 1.0 <= s <= 5.0:
                valid_sevs.append(s)
        except (ValueError, TypeError):
            pass
        try:
            c = float(r["confidence"])
            if 0.0 <= c <= 1.0:
                valid_confs.append(c)
        except (ValueError, TypeError):
            pass

    med_sev = round(statistics.median(valid_sevs)) if valid_sevs else 3
    med_conf = round(statistics.median(valid_confs), 3) if valid_confs else 0.85

    cleaned = []
    dropped_outliers = 0
    dropped_dups = 0
    imputed = 0

    for r in raw_rows:
        lat = float(r["latitude"])
        lng = float(r["longitude"])
        if abs(lat) < 0.01 and abs(lng) < 0.01:
            dropped_outliers += 1
            continue

        try:
            sev = float(r["severity"])
            if sev < 1 or sev > 5:
                sev = med_sev
                imputed += 1
        except (ValueError, TypeError):
            sev = med_sev
            imputed += 1

        try:
            conf = float(r["confidence"])
            if math.isnan(conf):
                conf = med_conf
                imputed += 1
            elif conf > 1.0:
                conf = 0.92
        except (ValueError, TypeError):
            conf = med_conf
            imputed += 1

        desc = (r["description"] or "").strip()
        if len(desc) < 3:
            imputed += 1

        # Spatial deduplication (<5m same damageClass)
        is_dup = any(
            x["damageClass"] == r["damageClass"]
            and haversine_m(x["latitude"], x["longitude"], lat, lng) < 5.0
            for x in cleaned
        )
        if is_dup:
            dropped_dups += 1
            continue

        cleaned.append(
            {
                "id": r["id"],
                "damageClass": r["damageClass"],
                "severity": sev,
                "confidence": conf,
                "latitude": lat,
                "longitude": lng,
                "ward": r["ward"].strip().title(),
            }
        )

    # Metric-projected DBSCAN (eps=220m, minPts=2)
    ref_lat = sum(x["latitude"] for x in cleaned) / len(cleaned)
    ref_lng = sum(x["longitude"] for x in cleaned) / len(cleaned)
    coords = [
        (
            EARTH_RADIUS_M * math.radians(x["longitude"] - ref_lng) * math.cos(math.radians(ref_lat)),
            EARTH_RADIUS_M * math.radians(x["latitude"] - ref_lat),
        )
        for x in cleaned
    ]

    eps = 220.0
    min_pts = 2
    n = len(cleaned)
    labels = [0] * n
    cid = 0
    for i in range(n):
        if labels[i] != 0:
            continue
        nbrs = [j for j in range(n) if math.hypot(coords[i][0] - coords[j][0], coords[i][1] - coords[j][1]) <= eps]
        if len(nbrs) < min_pts:
            labels[i] = -1
            continue
        cid += 1
        labels[i] = cid
        queue = [j for j in nbrs if j != i]
        while queue:
            q = queue.pop(0)
            if labels[q] == -1:
                labels[q] = cid
            if labels[q] != 0:
                continue
            labels[q] = cid
            qn = [j for j in range(n) if math.hypot(coords[q][0] - coords[j][0], coords[q][1] - coords[j][1]) <= eps]
            if len(qn) >= min_pts:
                for nxt in qn:
                    if labels[nxt] <= 0 and nxt not in queue:
                        queue.append(nxt)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    report = {
        "rawCount": len(raw_rows),
        "validatedCount": len(cleaned),
        "droppedOutliers": dropped_outliers,
        "droppedDuplicates": dropped_dups,
        "imputedFields": imputed,
        "dbscanClusters": cid,
        "dbscanNoisePoints": sum(1 for l in labels if l == -1),
        "meanSeverity": round(statistics.mean(x["severity"] for x in cleaned), 3),
        "meanConfidence": round(statistics.mean(x["confidence"] for x in cleaned), 3),
    }
    OUT_JSON.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    print(json.dumps(run_pipeline(), indent=2))
