#!/usr/bin/env python3
"""Read-only Search Console data for site-audit.mjs and for the report. Optional: the crawl works without it.

Usage:
  python gsc-report.py sites
  python gsc-report.py pages   <property> [--days 90] [--country pol] [--out pages.json]
  python gsc-report.py queries <property> [--days 90] [--country pol] [--page <url>] [--out queries.json]
  python gsc-report.py inspect <property> <urls.txt> [--limit 100] [--out inspect.json]

<property> is `sc-domain:example.com`, or the exact address of a URL-prefix property with its final slash.
Feed the output of `pages` to `site-audit.mjs --search`.

- pages, queries: clicks, impressions, CTR and position of the last full days. Without --country the
  figures mix every market: an average position over all countries describes none of them.
  Rare queries are left out by Google, so take totals from `pages`, not from `queries`.
- inspect: what Google has in its index for each URL: verdict, coverage, its own canonical, last crawl.
  Google allows 2,000 inspections a day per property, so pass a sample. It is not a live test.

Access: a service account key file, given with --key or in GOOGLE_APPLICATION_CREDENTIALS, whose e-mail
address was added to the property as a user. Without one, Application Default Credentials are used.
The scope is webmasters.readonly, so nothing can be changed. Needs `pip install google-auth requests`.

Exit 0 = done; 1 = some URLs could not be inspected; 2 = wrong call, no access or no data.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import sys
import time
from urllib.parse import quote

SCOPE = "https://www.googleapis.com/auth/webmasters.readonly"
API = "https://www.googleapis.com/webmasters/v3/sites"
INSPECT = "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect"
ROWS = 25_000  # the most one request returns
DELAY = 3  # days until the figures are final
TIMEOUT = 60


def fail(message: str) -> None:
    print(f"[gsc-report] {message}", file=sys.stderr)
    raise SystemExit(2)


def open_session(key: str | None):
    try:
        import google.auth
        from google.auth.transport.requests import AuthorizedSession
        from google.oauth2 import service_account
    except ImportError:
        fail("google-auth is missing: pip install google-auth requests")
    try:
        if key:
            credentials = service_account.Credentials.from_service_account_file(key, scopes=[SCOPE])
        else:
            credentials, _ = google.auth.default(scopes=[SCOPE])
    except Exception as error:  # the message may quote the key file, so only its type is printed
        fail(f"no usable credentials ({type(error).__name__}): pass --key or set GOOGLE_APPLICATION_CREDENTIALS")
    return AuthorizedSession(credentials)


def send(call, *args, **kwargs):
    """The answer, or None after a network or sign-in error; the message goes to stderr."""
    try:
        return call(*args, timeout=TIMEOUT, **kwargs)
    except Exception as error:  # requests and google-auth raise unrelated classes
        print(f"[gsc-report] no answer from Google ({type(error).__name__})", file=sys.stderr)
        return None


def read(response) -> dict:
    """The JSON of an answer, or an exit with Google's own explanation."""
    if response is None:
        fail("check the connection and the key")
    if response.status_code == 200:
        return response.json()
    try:
        message = response.json()["error"]["message"]
    except (ValueError, KeyError, TypeError):
        message = response.text[:200]
    fail(f"HTTP {response.status_code}: {message}")


def date_range(days: int, today: dt.date) -> tuple[str, str]:
    end = today - dt.timedelta(days=DELAY)
    return (end - dt.timedelta(days=days - 1)).isoformat(), end.isoformat()


def build_query(dimension: str, start: str, end: str, country: str | None, page: str | None) -> dict:
    filters = []
    if country:
        filters.append({"dimension": "country", "operator": "equals", "expression": country.lower()})
    if page:
        filters.append({"dimension": "page", "operator": "equals", "expression": page})
    body = {"startDate": start, "endDate": end, "dimensions": [dimension], "rowLimit": ROWS}
    if filters:
        body["dimensionFilterGroups"] = [{"filters": filters}]
    return body


def fetch_rows(session, prop: str, dimension: str, body: dict) -> list[dict]:
    url = f"{API}/{quote(prop, safe='')}/searchAnalytics/query"
    rows: list[dict] = []
    while True:
        part = read(send(session.post, url, json={**body, "startRow": len(rows)})).get("rows", [])
        rows += [
            {dimension: row["keys"][0], "clicks": row["clicks"], "impressions": row["impressions"],
             "ctr": round(row["ctr"], 4), "position": round(row["position"], 1)}
            for row in part
        ]
        if len(part) < ROWS:
            return rows


def summarise_inspection(url: str, answer: dict) -> dict:
    result = answer.get("inspectionResult", {}).get("indexStatusResult", {})
    canonical = result.get("googleCanonical")
    declared = result.get("userCanonical")
    return {
        "url": url,
        "verdict": result.get("verdict"),
        "coverage": result.get("coverageState"),
        "lastCrawl": result.get("lastCrawlTime"),
        "googleCanonical": canonical,
        "declaredCanonical": declared,
        "canonicalDiffers": bool(canonical and declared and canonical != declared),
        "robots": result.get("robotsTxtState"),
        "fetch": result.get("pageFetchState"),
    }


REFUSED_IN_A_ROW = 5


def inspect(session, prop: str, urls: list[str], pause: float = 0.2) -> tuple[list[dict], int]:
    rows, failed, refused = [], 0, 0
    for url in urls:
        response = send(session.post, INSPECT, json={"inspectionUrl": url, "siteUrl": prop})
        if response is None:
            failed += 1
            print(f"[gsc-report] {url}: not inspected", file=sys.stderr)
        elif response.status_code == 200:
            rows.append(summarise_inspection(url, response.json()))
            refused = 0
        elif response.status_code == 403 and refused < REFUSED_IN_A_ROW - 1 and url != urls[-1]:
            # One address outside the property gets 403 as well: only a series means no access.
            refused += 1
            failed += 1
            print(f"[gsc-report] {url}: HTTP 403, outside this property?", file=sys.stderr)
        elif response.status_code in (401, 403, 429):
            # No access or no quota left: every further request would end the same way.
            if not rows:
                read(response)
            print(f"[gsc-report] stopped after {len(rows)} URLs: HTTP {response.status_code}", file=sys.stderr)
            return rows, len(urls) - len(rows)
        else:
            failed += 1
            print(f"[gsc-report] {url}: HTTP {response.status_code}", file=sys.stderr)
        time.sleep(pause)
    return rows, failed


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="gsc-report.py", description="Read-only Search Console data.")
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--key", default=os.environ.get("GOOGLE_APPLICATION_CREDENTIALS"), help="service account key file")
    common.add_argument("--out", help="write the JSON to this file instead of the screen")
    modes = parser.add_subparsers(dest="mode", required=True)
    modes.add_parser("sites", parents=[common], help="the properties this account may read")
    for mode in ("pages", "queries"):
        sub = modes.add_parser(mode, parents=[common])
        sub.add_argument("property")
        sub.add_argument("--days", type=int, default=90)
        sub.add_argument("--country", help="three letters, ISO 3166-1 alpha-3: pol, deu, usa")
        if mode == "queries":
            sub.add_argument("--page", help="only queries of this exact URL")
    sub = modes.add_parser("inspect", parents=[common])
    sub.add_argument("property")
    sub.add_argument("urls", help="a text file, one URL per line")
    sub.add_argument("--limit", type=int, default=100)
    args = parser.parse_args(argv)
    if getattr(args, "country", None) and not re.fullmatch(r"[A-Za-z]{3}", args.country):
        parser.error("--country takes three letters, for example pol, not pl")
    if not 1 <= getattr(args, "days", 1) <= 480:
        parser.error("--days must be 1-480: Search Console keeps 16 months")
    if not 1 <= getattr(args, "limit", 1) <= 2000:
        parser.error("--limit must be 1-2000, the daily quota of a property")
    return args


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    urls: list[str] = []
    if args.mode == "inspect":
        try:
            with open(args.urls, encoding="utf-8-sig") as file:
                urls = [line.strip() for line in file if line.strip().startswith("http")]
        except OSError as error:
            fail(f"cannot read {args.urls}: {error.strerror}")
        if not urls:
            fail(f"{args.urls} holds no URLs")
        if len(urls) > args.limit:
            print(f"[gsc-report] {len(urls)} URLs, the first {args.limit} are inspected", file=sys.stderr)
    session = open_session(args.key)
    failed = 0
    if args.mode == "sites":
        entries = read(send(session.get, API)).get("siteEntry", [])
        data: dict = {"rows": [{"property": entry["siteUrl"], "permission": entry["permissionLevel"]} for entry in entries]}
    elif args.mode == "inspect":
        rows, failed = inspect(session, args.property, urls[: args.limit])
        data = {"property": args.property, "rows": rows}
    else:
        dimension = "page" if args.mode == "pages" else "query"
        start, end = date_range(args.days, dt.date.today())
        body = build_query(dimension, start, end, args.country, getattr(args, "page", None))
        data = {"property": args.property, "from": start, "to": end, "country": args.country or "all countries",
                "rows": fetch_rows(session, args.property, dimension, body)}
    if not data["rows"]:
        fail("no data: check the property name with `sites`, the country and the dates")
    text = json.dumps(data, ensure_ascii=False, indent=1)
    if args.out:
        with open(args.out, "w", encoding="utf-8") as file:
            file.write(text)
        print(f"[gsc-report] {len(data['rows'])} rows saved to {args.out}")
    else:
        if hasattr(sys.stdout, "reconfigure"):
            sys.stdout.reconfigure(encoding="utf-8")
        print(text)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
