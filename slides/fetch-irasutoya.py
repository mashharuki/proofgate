#!/usr/bin/env python3
"""いらすとやの素材を取得します（slides/assets/irasutoya/ に保存。リポジトリには含めません）。
Fetches the illustrations used by the deck from irasutoya.com into slides/assets/irasutoya/ (git-ignored).

規約（https://www.irasutoya.com/p/terms.html、よくあるご質問）: 素材は1つの制作物につき20点まで（重複は1点）。
素材そのものの再配布はできないので、PNG は git に入れません。このデッキは図の一部として組み込みます。
The terms allow up to 20 illustrations per work for a competition with prizes (counted as commercial use); the
files themselves must not be redistributed, so they are not committed. The deck embeds them as part of its figures.

使い方 / Usage: python3 slides/fetch-irasutoya.py [--check]
"""
from __future__ import annotations

import html
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "assets" / "irasutoya"

# name: (検索語, 記事のタイトル)。タイトルが完全に一致するエントリを取ります。
# name: (search word, exact title of the entry)
ITEMS: dict[str, tuple[str, str]] = {
    "syorui-yamadumi": ("書類", "山積みの書類のイラスト"),
    "sekkeisyo": ("設計図", "設計書のイラスト"),
    "kenkyu-man": ("実験", "研究・科学実験のイラスト（男性）"),
    "syorui-yomu": ("書類", "真面目に書類を読んでいる人のイラスト（男性）"),
    "programming-man": ("プログラマー", "プログラミングをする人のイラスト（男性）"),
    "tenbin": ("天秤", "天秤のイラスト"),
    "yubisashi": ("チェックリスト", "指差し確認のイラスト（男性会社員）"),
    "saikoro": ("サイコロ", "サイコロ3つセットのイラスト（カラー）"),
    "tsumiki": ("積み木", "積み木のイラスト（おもちゃ）"),
    "saiten": ("採点", "テストの採点をしている先生のイラスト（男性）"),
}

SIZE = "s360"  # 取得する大きさ / downloaded width


def curl(args: list[str]) -> bytes:
    return subprocess.run(["curl", "-sL", "-A", "Mozilla/5.0", *args], check=True, capture_output=True).stdout


def find(query: str, title: str) -> str:
    page = curl(["--get", "--data-urlencode", f"q={query}", "https://www.irasutoya.com/search"]).decode("utf-8", "ignore")
    for match in re.finditer(r'bp_thumbnail_resize\("([^"]+)","([^"]+)"\)', page):
        if html.unescape(match.group(2)) == title:
            return re.sub(r"/s\d+(-c)?/", f"/{SIZE}/", match.group(1))
    raise SystemExit(f"not found: {query!r} / {title!r}")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    if "--check" in sys.argv:
        missing = [name for name in ITEMS if not (OUT / f"{name}.png").exists()]
        print("missing:", missing if missing else "none")
        raise SystemExit(1 if missing else 0)
    for name, (query, title) in ITEMS.items():
        target = OUT / f"{name}.png"
        if target.exists():
            continue
        url = find(query, title)
        target.write_bytes(curl([url]))
        print(f"{name}: {title} ({target.stat().st_size} bytes)")
    print(f"{len(ITEMS)} illustrations in {OUT}")


if __name__ == "__main__":
    main()
