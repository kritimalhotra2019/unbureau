#!/usr/bin/env python3
"""Reproduce the San Francisco matched-case checks with the Python standard library.

Run python3 reproduce-permit-cases.py RAW_DIRECTORY > permit-case-calculations.json
Supply the seven compressed public CSV extracts acquired on 9 December 2026.
Only aggregate results are printed. The script reads no personal or narrative fields
into its analysis tables. Use Python 3.9 or later.
"""
import argparse
import csv
import gzip
import hashlib
import json
from collections import Counter, defaultdict
from datetime import date, datetime
from pathlib import Path
from statistics import median

SNAPSHOT = date(2026, 12, 9)
SOURCES = [
    ("building_permits_filed_2024_2025", "permit_number primary_address_flag record_id filed_date issued_date first_construction_document_date site_permit status", "ac009ae2e5c979e6ab74ebf54b098e8e5c33a2a4ddef43759f243405ec1b9706"),
    ("issuance_metrics_filed_2024_2025", "bpa otc_ih", "6778a5458ad756ee9ccabbccc827048ba53fa8cc83ec6d65545b9205ba3093f9"),
    ("review_metrics_2024_2025", "bpa station", "5b74bd8f5bf141db412ea3c1e3c2e5c4310d07a106526cd5807f2766938cc277"),
    ("routing_cohort", "application_number addenda_number station arrive finish_date review_results", "96b3fb8888019c552a5a0d26ac55b22f4b666c89584c5cd1cb281574a29c559a"),
    ("completeness_check_metrics_full", "", "e0ff8640214e9dbf2dacbb4029ddbc0422c419662eb008654c60bf2668ad8e4c"),
    ("planning_review_metrics_full", "", "b39899b8fad5ae43e3d1f8d3478f4cb4c06419f76b7aa44fb09d9680bb5c1087"),
    ("permitsf_full", "", "aeac4c4cf9c2ad9e645c85e4cb3ea8b22ca22f1663d400f0dd97d539085bead5"),
]
DECISIONS = {"Approved", "Approved-Stipulated", "Issued Comments", "Denied", "In Progress"}


def load(root):
    tables, counts = [], {}
    for number, (stem, fields, expected) in enumerate(SOURCES, 76):
        path = root / (stem + ".csv.gz")
        if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
            raise ValueError(f"SF-{number:03d} differs from the assessed snapshot")
        keep = fields.split()
        rows = []
        count = 0
        with gzip.open(path, "rt", newline="", encoding="utf-8") as stream:
            for count, row in enumerate(csv.DictReader(stream), 1):
                if keep:
                    rows.append({key: row[key] for key in keep})
        tables.append(rows)
        counts[f"SF-{number:03d}"] = count
    return tables[:4], counts


def elapsed(start, end):
    if not start or not end:
        return None
    a, b = datetime.fromisoformat(start), datetime.fromisoformat(end)
    if a.year < 2000 or b < a or b.date() > SNAPSHOT:
        return None
    return (b.date() - a.date()).days


def site_intervals(in_house):
    sites = [r for r in in_house if r["site_permit"] == "Y"]
    before, after, total = [], [], []
    base = []
    for r in sites:
        filing = r["filed_date"]
        issued = r["issued_date"]
        document = r["first_construction_document_date"]
        a, b = elapsed(filing, issued), elapsed(issued, document)
        if a is not None:
            base.append(a)
        if a is not None and b is not None:
            before.append(a)
            after.append(b)
            total.append(elapsed(filing, document))
    return {
        "sources": ["SF-076", "SF-077", "SF-078"],
        "method": "Restrict to explicit Site flags. Compare both intervals within each permit with three ordered timestamps. Compute the total directly from filing to first construction document for each permit before taking the median.",
        "site_flagged": len(sites),
        "base_issued_with_valid_dates": len(base),
        "median_filing_to_issue_all_valid_days": median(base),
        "missing_base_issue": sum(not r["issued_date"] for r in sites),
        "base_issued_missing_first_document": sum(bool(r["issued_date"]) and not r["first_construction_document_date"] for r in sites),
        "all_three_dates": len(total),
        "matched_median_filing_to_issue_days": median(before),
        "matched_median_issue_to_first_document_days": median(after),
        "matched_median_filing_to_first_document_days": median(total),
        "longer_after_issue": sum(b > a for a, b in zip(before, after)),
        "equal_before_and_after": sum(b == a for a, b in zip(before, after)),
        "longer_before_issue": sum(b < a for a, b in zip(before, after)),
        "limit": "The matched subset favors projects that reached both milestones by the snapshot. The document date does not establish physical start or responsibility for elapsed days.",
    }


def comment_intervals(in_house, reviews, routing):
    stations = {r["station"] for r in reviews}
    visits = defaultdict(list)
    for r in routing:
        key = r["application_number"], r["station"]
        if (key[0] in in_house and key[1] in stations and r["addenda_number"] == "0"
                and r["review_results"] in DECISIONS):
            visits[key].append(r)
    by_permit = defaultdict(list)
    excluded = Counter()
    eligible = 0
    for (permit, station), records in visits.items():
        arrivals = sorted(r["arrive"] for r in records if r["arrive"])
        day_counts = Counter(x[:10] for x in arrivals)
        for r in records:
            if r["review_results"] != "Issued Comments":
                continue
            eligible += 1
            day = r["arrive"][:10]
            if not day or day_counts[day] != 1:
                excluded["ambiguous_or_missing_original_arrival"] += 1
                continue
            later = next((x for x in arrivals if x[:10] > day), None)
            days = elapsed(r["finish_date"], later)
            if days is None:
                excluded["no_next_arrival" if not later else "invalid_interval"] += 1
                continue
            by_permit[permit].append(days)
    all_days = [v for group in by_permit.values() for v in group]
    return {
        "sources": ["SF-076", "SF-077", "SF-078", "SF-079"],
        "method": "Use base visits at stations present in the review extract, restricted to substantive outcomes. From each comment finish, time to the next visit at that station on a later arrival date than the original visit. Exclude ambiguous order and invalid or absent dates. For equal weighting, take each permit’s median across its valid links and then the median across permits.",
        "eligible_comment_records": eligible,
        "excluded": dict(excluded),
        "usable_links": len(all_days),
        "permits_with_usable_links": len(by_permit),
        "median_per_comment_days": median(all_days),
        "median_of_permit_medians_days": median(median(group) for group in by_permit.values()),
        "limit": "A return to a station need not correspond to a particular drawing revision. Both estimates exclude permits without a usable link.",
    }


def assess(root):
    (register, issuance, reviews, routing), counts = load(root)
    unique = {}
    for r in sorted(register, key=lambda x: (x["primary_address_flag"] != "Y", x["record_id"])):
        unique.setdefault(r["permit_number"], r)
    evidence = {r["bpa"] for r in reviews} | {r["bpa"] for r in issuance if r["otc_ih"] == "In-House"}
    otc = {r["bpa"] for r in issuance if r["otc_ih"] == "OTC"}
    in_house = {k: r for k, r in unique.items() if k in evidence}
    no_issue = {k for k, r in unique.items() if not r["issued_date"]}
    active = {k for k in no_issue if unique[k]["status"] in {"filed", "approved", "plancheck"}}
    timed = [elapsed(r["filed_date"], r["issued_date"]) for r in in_house.values()]
    valid = [x for x in timed if x is not None]
    return {
        "snapshot": SNAPSHOT.isoformat(),
        "verified_rows_by_source": counts,
        "total_rows": sum(counts.values()),
        "method": "Verify compressed-file SHA-256 values. Select one row per permit, preferring the primary address. Any published review or In-House issuance label qualifies for in-house analysis. OTC requires an issuance label. Check timestamp order before subtracting calendar dates.",
        "filed_permits": len(unique),
        "identified_in_house": len(in_house),
        "timed_in_house": len(valid),
        "median_filing_to_issue_in_house_days": median(valid),
        "no_issue_date": len(no_issue),
        "no_issue_date_unconfirmed_route": len(no_issue - evidence - otc),
        "filed_plancheck_or_approved_without_issue": len(active),
        "unconfirmed_route_among_those_statuses": len(active - evidence - otc),
        "site_permits": site_intervals(in_house.values()),
        "comment_links": comment_intervals(in_house, reviews, routing),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("raw_directory", type=Path)
    print(json.dumps(assess(parser.parse_args().raw_directory), indent=2, ensure_ascii=False))
