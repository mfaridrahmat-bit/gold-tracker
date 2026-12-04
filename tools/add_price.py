"""Add or update one day's gold prices in data/prices.csv, then print a summary.

Usage:
  python3 tools/add_price.py --date 2026-12-07 --spot999 491.94 --spot916 450.97 \
      [--kijang-sell-oz 15890 --kijang-buy-oz 15260] [--note "..."]

  --spot999 / --spot916   RM per gram, from meltvalue.com/my (spot, no premium)
  --kijang-sell-oz/buy-oz RM per 1 oz Kijang Emas, from BNM; stored per gram (/31.1035)

Omitted fields keep whatever the row already had. Values that fail the sanity
checks stop the script without writing anything.
"""
import argparse, csv, datetime, os, sys

OZ = 31.1035
PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data', 'prices.csv')
COLS = ['date', 'spot_999', 'spot_916', 'kijang_sell_g', 'kijang_buy_g',
        'retail_999_sell', 'retail_999_buy', 'retail_916_sell', 'retail_916_buy', 'note']


def load():
    with open(PATH, newline='') as f:
        return {r['date']: r for r in csv.DictReader(f)}


def save(rows):
    with open(PATH, 'w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=COLS)
        w.writeheader()
        for d in sorted(rows):
            w.writerow({c: rows[d].get(c, '') for c in COLS})


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def change(rows, date, days):
    """Change in spot_999 vs the latest row on or before date - days."""
    cur = num(rows[date]['spot_999'])
    target = (datetime.date.fromisoformat(date) - datetime.timedelta(days=days)).isoformat()
    past = [d for d in rows if d <= target and num(rows[d]['spot_999']) is not None]
    if cur is None or not past:
        return 'n/a'
    ref_d = max(past)
    ref = num(rows[ref_d]['spot_999'])
    diff = cur - ref
    arrow = '▲' if diff > 0 else '▼' if diff < 0 else '■'
    return f'{arrow} RM{abs(diff):.2f} ({diff / ref * 100:+.2f}%) vs {ref_d}'


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--date', required=True)
    p.add_argument('--spot999', type=float)
    p.add_argument('--spot916', type=float)
    p.add_argument('--kijang-sell-oz', type=float)
    p.add_argument('--kijang-buy-oz', type=float)
    p.add_argument('--note', default='')
    a = p.parse_args()
    datetime.date.fromisoformat(a.date)

    errs = []
    for name, v in (('spot999', a.spot999), ('spot916', a.spot916)):
        if v is not None and not 200 <= v <= 1500:
            errs.append(f'{name}={v} outside RM200-1500/g')
    if a.spot999 and a.spot916 and not 0.88 < a.spot916 / a.spot999 < 0.95:
        errs.append(f'916/999 ratio {a.spot916 / a.spot999:.3f} not ~0.917')
    ks = a.kijang_sell_oz / OZ if a.kijang_sell_oz else None
    kb = a.kijang_buy_oz / OZ if a.kijang_buy_oz else None
    if ks and a.spot999 and not 0.9 < ks / a.spot999 < 1.25:
        errs.append(f'Kijang sell RM{ks:.2f}/g is far from spot RM{a.spot999}/g (oz price entered?)')
    if ks and kb and kb > ks:
        errs.append('Kijang buy is above sell')
    if errs:
        sys.exit('Not written: ' + '; '.join(errs))

    rows = load()
    row = rows.setdefault(a.date, {c: '' for c in COLS} | {'date': a.date})
    if a.spot999 is not None: row['spot_999'] = f'{a.spot999:.2f}'
    if a.spot916 is not None: row['spot_916'] = f'{a.spot916:.2f}'
    if ks: row['kijang_sell_g'] = f'{ks:.2f}'
    if kb: row['kijang_buy_g'] = f'{kb:.2f}'
    if a.note: row['note'] = a.note
    save(rows)

    print(f"Emas {a.date}")
    print(f"- 999 spot: RM{row['spot_999'] or 'n/a'}/g | 916 spot: RM{row['spot_916'] or 'n/a'}/g")
    print(f"- Kijang Emas: jual RM{row['kijang_sell_g'] or 'n/a'}/g | beli RM{row['kijang_buy_g'] or 'n/a'}/g")
    for label, d in (('1 hari', 1), ('7 hari', 7), ('30 hari', 30)):
        print(f'- {label}: {change(rows, a.date, d)}')


if __name__ == '__main__':
    main()
