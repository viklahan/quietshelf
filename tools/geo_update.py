"""Fetch this month's free city file, so About can say roughly where visitors are.

    python tools/geo_update.py

DB-IP City Lite (https://db-ip.com, CC BY 4.0): about 60 MB down, 125 MB on disk, no
account. A new one appears monthly. The old file stays unless the new one opens.
"""
from __future__ import annotations

import datetime
import gzip
import os
import shutil
import sys
import urllib.error
import urllib.request
from pathlib import Path

import maxminddb

TARGET = Path(__file__).resolve().parent.parent / "data" / "geo" / "city.mmdb"
URL = "https://download.db-ip.com/free/dbip-city-lite-{:%Y-%m}.mmdb.gz"


def main() -> int:
    this_month = datetime.date.today().replace(day=1)
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    fresh = TARGET.with_suffix(".new")
    try:
        for month in (this_month, this_month - datetime.timedelta(days=1)):
            try:
                ask = urllib.request.Request(URL.format(month), headers={"User-Agent": "geo-update/1.0"})
                with urllib.request.urlopen(ask, timeout=60) as r, gzip.open(r) as z, fresh.open("wb") as out:
                    shutil.copyfileobj(z, out)
            except urllib.error.HTTPError as exc:
                print(f"{month:%Y-%m}: not available ({exc.code})")
                continue
            with maxminddb.open_database(str(fresh)) as db:
                if not db.get("8.8.8.8"):
                    raise ValueError("the new file knows no places")
            os.replace(fresh, TARGET)
            print(f"{month:%Y-%m} is in place: {TARGET}")
            return 0
    except (OSError, EOFError, ValueError, maxminddb.InvalidDatabaseError) as exc:
        print(f"Update failed, keeping the old file: {exc}")
    finally:
        fresh.unlink(missing_ok=True)
    return 1


if __name__ == "__main__":
    sys.exit(main())
