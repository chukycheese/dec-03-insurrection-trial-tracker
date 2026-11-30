#!/usr/bin/env python3
"""PWA 아이콘(홈 화면 추가용) 생성기.

public/favicon.svg 의 도형(먹색 #16202B 바탕 + 금빛 저울 #E8C07A)을 그대로 옮겨
public/ 에 PNG 아이콘을 만든다. 좌표는 favicon.svg 의 32×32 viewBox 를 그대로 쓰므로
비율·색감이 파비콘과 같다.

  icon-192.png / icon-512.png                 purpose="any"      (파비콘처럼 둥근 모서리, 네 귀퉁이 투명)
  icon-maskable-192.png / icon-maskable-512.png   purpose="maskable" (바탕을 꽉 채움 — OS 가 모양을 깎는다)

maskable 쪽은 모서리를 깎지 않은 정사각 바탕이어야 한다(둥근 아이콘을 또 깎으면 네 귀퉁이가 비어 보인다).
저울 도형은 가로 60% 안쪽에 있어 마스크 안전 영역(지름 80% 원)에 들어간다.

  python3 scripts/build-pwa-icons.py

필요 패키지: pymupdf(SVG 래스터화), Pillow(고해상도 렌더 다운샘플).
결과 PNG 만 저장소에 커밋하며, 이 스크립트는 아이콘을 다시 만들 때만 쓴다(CI 는 PNG 를 검사만 한다).
"""

from pathlib import Path

import pymupdf
from PIL import Image

PUBLIC = Path(__file__).resolve().parent.parent / "public"
INK = "#16202B"      # 바탕 (favicon.svg 의 rect fill)
GOLD = "#E8C07A"     # 저울 (favicon.svg 의 stroke/fill)
RADIUS = 7           # favicon.svg 의 rx (32 기준) — "any" 아이콘의 모서리 반경

# favicon.svg 의 도형을 32×32 좌표 그대로 옮긴 것. 우물(pan)은 아래로 볼록한 반원을 채운다.
GLYPH = f"""
  <g fill="none" stroke="{GOLD}" stroke-width="2.6" stroke-linecap="round">
    <path d="M7.6 10.4h16.8"/>
    <path d="M16 10.4v14"/>
    <path d="M11.4 24.8h9.2"/>
  </g>
  <g fill="none" stroke="{GOLD}" stroke-width="1.5" stroke-linecap="round">
    <path d="M9.6 11.4v2.6"/>
    <path d="M22.4 11.4v2.6"/>
  </g>
  <path d="M6.4 13.8h6.4a3.2 3.2 0 0 1-6.4 0z" fill="{GOLD}"/>
  <path d="M19.2 13.8h6.4a3.2 3.2 0 0 1-6.4 0z" fill="{GOLD}"/>
"""


def svg(rounded: bool) -> str:
    """아이콘 한 장의 SVG. rounded=False 면 바탕이 네 귀퉁이까지 꽉 찬다(maskable)."""
    rx = f' rx="{RADIUS}"' if rounded else ""
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">'
        f'<rect width="32" height="32"{rx} fill="{INK}"/>{GLYPH}</svg>'
    )


def render(size: int, rounded: bool) -> Image.Image:
    """4배로 그린 뒤 LANCZOS 로 줄여 모서리·곡선 계단을 없앤다."""
    super_scale = 4
    doc = pymupdf.open(stream=svg(rounded).encode("utf-8"), filetype="svg")
    pix = doc[0].get_pixmap(matrix=pymupdf.Matrix(size * super_scale / 32, size * super_scale / 32), alpha=True)
    big = Image.frombytes("RGBA", (pix.width, pix.height), pix.samples)
    return big.resize((size, size), Image.LANCZOS)


def main() -> None:
    targets = [
        ("icon-192.png", 192, True),
        ("icon-512.png", 512, True),
        ("icon-maskable-192.png", 192, False),
        ("icon-maskable-512.png", 512, False),
    ]
    for name, size, rounded in targets:
        path = PUBLIC / name
        render(size, rounded).save(path, "PNG", optimize=True)
        print(f"  {name} 생성 ({size}×{size}, {path.stat().st_size:,}바이트)")


if __name__ == "__main__":
    main()
