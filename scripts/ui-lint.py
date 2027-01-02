import re
import sys
from pathlib import Path

RULES = [
    ("禁止 box-shadow 阴影/发光", r"box-shadow\s*:\s*(?!none\b)"),
    ("禁止 backdrop-filter 磨砂玻璃", r"backdrop-filter\s*:"),
    ("禁止大圆角或胶囊圆角 (>=4px / 50% / 999px)", r"border-radius\s*:\s*(?:[4-9]px|\d{2,}px|50%|999px)"),
    ("禁止紫蓝/高饱和 AI 配色", r"#(?:0f172a|111722|1e293b|38bdf8|60a5fa|7cc0ff|ff8075|f59e0b|e2ae55|22c55e|10b981|f43f5e)\b"),
    ("禁止居中窄弹窗宽度 (400-960px)", r"(?:max-width|width)\s*:\s*(?:min\(\s*(?:[4-8]\d\d|9[0-5]\d)px|(?:[4-8]\d\d|9[0-5]\d)px)"),
    ("禁止局促内部滚动限高", r"max-height\s*:\s*(?:[1-5]\d\dpx|[2-6]\d(?:vh|dvh|%))"),
    ("禁止装饰性渐变", r"(?:linear|radial)-gradient\s*\("),
    ("禁止 JS 内联注入 <style>", r"<style[\s>]"),
]

# V4.9 令牌收口门禁：CSS / HTML / JS 中禁止裸十六进制色值（唯一色源是 css/tokens.css，JS 侧镜像为 js/engine/palette.js）
HEX_RULE_NAME = "禁止裸十六进制色值（须引用 tokens.css 令牌）"
HEX_RULE = (HEX_RULE_NAME, r"#[0-9a-fA-F]{3,8}\b")
# 唯一豁免：theme-color 元标签只能写十六进制，无法用 var()；全屏 L0 遮罩层允许使用令牌化 backdrop-filter
ALLOW_LINE = re.compile(r'<meta\s+name="theme-color"', re.I)
ALLOW_BACKDROP = re.compile(r'(?:-webkit-)?backdrop-filter\s*:\s*var\(--fs-l0-filter\)', re.I)
SHEET_SUFFIXES = (".css", ".html", ".htm", ".js")
TOKEN_FILES = ("tokens.css", "palette.js")

ROOT = Path(__file__).resolve().parent.parent


def default_targets():
    """未传文件参数时默认全扫：css/*.css、css/screens/*.css、index.html、js/**/*.js（避免空跑假绿）。"""
    out = []
    css_dir = ROOT / "css"
    if css_dir.is_dir():
        out.extend(sorted(css_dir.glob("*.css")))
        screens = css_dir / "screens"
        if screens.is_dir():
            out.extend(sorted(screens.glob("*.css")))
    index = ROOT / "index.html"
    if index.is_file():
        out.append(index)
    js_dir = ROOT / "js"
    if js_dir.is_dir():
        out.extend(sorted(p for p in js_dir.rglob("*.js") if p.is_file()))
    return out


args = sys.argv[1:]
if args:
    targets = [Path(a) for a in args]
else:
    targets = default_targets()
    if not targets:
        print("[FAIL] 未传文件参数且默认扫描目录为空，拒绝空跑")
        sys.exit(1)

failed = False
scanned = 0
for p in targets:
    if not p.is_file():
        continue
    if p.name in TOKEN_FILES:
        continue  # 令牌真源（CSS 变量 / JS 画布色板）本身允许声明裸色值
    scanned += 1
    text = p.read_text(encoding="utf-8", errors="ignore")
    rules = list(RULES)
    if p.suffix.lower() in SHEET_SUFFIXES:
        rules.append(HEX_RULE)
    for idx, line in enumerate(text.splitlines(), 1):
        for name, pat in rules:
            if name == HEX_RULE_NAME and ALLOW_LINE.search(line):
                continue
            if "backdrop-filter" in name and ALLOW_BACKDROP.search(line):
                continue
            if re.search(pat, line, re.I):
                print(f"[FAIL] {p}:{idx} | {name} -> {line.strip()[:100]}")
                failed = True

if failed:
    sys.exit(1)
if scanned == 0:
    print("[FAIL] 未扫描到任何文件（参数路径均不存在），拒绝空跑假绿")
    sys.exit(1)
print(f"[PASS] 静态反 AI 味检查全部通过（{scanned} 个文件）")
