#!/usr/bin/env python3
"""Baca harga MIGA-i (bawah 100 g) dari laman rasmi Maybank2u ke data/miga.csv."""
import csv, html, os, re, sys, urllib.request, urllib.robotparser
from datetime import datetime, timedelta, timezone

URL = "https://www.maybank2u.com.my/maybank2u/malaysia/en/personal/rates/gold_and_silver.page"
UA = "gold-tracker/1.0 (+https://github.com/mfaridrahmat-bit/gold-tracker)"
OUT = "data/miga.csv"
HEAD = ["tarikh_harga", "masa_harga", "bank_jual", "bank_beli", "diambil_pada"]


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8", "replace")


def parse(page):
    text = re.sub(r"(?is)<(script|style).*?</\1>|<!--.*?-->", " ", page)
    text = " ".join(html.unescape(re.sub(r"<[^>]+>", " ", text)).split())
    m = re.search(
        r"Islamic Gold Account-i.{0,600}?below 100 grams\D{0,20}?([\d,]+\.\d+)\D{0,20}?([\d,]+\.\d+)"
        r".{0,200}?Effective on\s*:?\s*(\d{1,2} \w{3} \d{4}),?\s*(\d{1,2}:\d{2}(?::\d{2})?(?: ?[AP]M)?)",
        text, re.I)
    if not m:
        sys.exit("GAGAL: jadual MIGA-i tak dijumpai dalam halaman")
    sell, buy = (float(m.group(i).replace(",", "")) for i in (1, 2))
    date = datetime.strptime(m.group(3), "%d %b %Y").date()
    return date, m.group(4), sell, buy


def main():
    rules = urllib.robotparser.RobotFileParser()
    try:
        rules.parse(get(URL.split("/maybank2u/")[0] + "/robots.txt").splitlines())
    except Exception as e:
        sys.exit(f"GAGAL: robots.txt tak dapat dibaca ({e})")
    if not rules.can_fetch(UA, URL):
        sys.exit("GAGAL: robots.txt tak benarkan bacaan automatik")
    try:
        page = get(URL)
    except Exception as e:
        sys.exit(f"GAGAL: halaman tak dapat diambil ({e})")

    date, time, sell, buy = parse(page)
    now = datetime.now(timezone(timedelta(hours=8)))
    if not (sell > buy and 0.005 <= (sell - buy) / sell <= 0.12):
        sys.exit(f"GAGAL: harga pelik (jual {sell}, beli {buy})")
    if not 0 <= (now.date() - date).days <= 5:
        sys.exit(f"GAGAL: tarikh harga pelik ({date})")

    rows = {}
    if os.path.exists(OUT):
        with open(OUT, newline="") as f:
            rows = {r["tarikh_harga"]: r for r in csv.DictReader(f)}
    old = rows.get(date.isoformat())
    new = [date.isoformat(), time, f"{sell:.2f}", f"{buy:.2f}", now.strftime("%Y-%m-%d %H:%M")]
    print("OK:", dict(zip(HEAD, new)))
    if old and [old[k] for k in HEAD[1:4]] == new[1:4]:
        return
    rows[date.isoformat()] = dict(zip(HEAD, new))
    with open(OUT, "w", newline="") as f:
        w = csv.DictWriter(f, HEAD, lineterminator="\n")
        w.writeheader()
        w.writerows(rows[k] for k in sorted(rows))


if __name__ == "__main__":
    main()
