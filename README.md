# Harga Emas Malaysia

Dashboard harga emas harian: spot 999/916, Kijang Emas BNM dan trend.
Laman statik (HTML/CSS/JS tanpa library), data dalam `data/prices.csv`.

## Data

| Lajur | Maksud | Sumber |
|---|---|---|
| `spot_999`, `spot_916` | Harga spot RM/gram, tanpa premium | meltvalue.com/my |
| `kijang_sell_g`, `kijang_buy_g` | Kijang Emas BNM, 1 oz ÷ 31.1035 | bnm.gov.my |
| `retail_*` | Purata harga kedai (log lama 22 Okt hingga 3 Dis 2026 sahaja) | pelbagai |

Data dikemas kini setiap hari bekerja oleh tugasan berjadual Claude, yang
menjalankan:

```sh
python3 tools/add_price.py --date YYYY-MM-DD --spot999 N --spot916 N \
  --kijang-sell-oz N --kijang-buy-oz N --note "..."
```

Skrip menolak nilai yang tidak munasabah (contohnya harga oz dimasukkan sebagai
harga gram) dan mencetak ringkasan perubahan 1/7/30 hari.

Bukan nasihat kewangan.
