import json, subprocess, re, sys
from pathlib import Path
pdf = sys.argv[1]
entries = json.loads(Path("out/toc_entries.json").read_text())
n = int(re.search(r"Pages:\s+(\d+)", subprocess.run(["pdfinfo", pdf], capture_output=True, text=True).stdout).group(1))
pages = []
for p in range(1, n + 1):
    t = subprocess.run(["pdftotext", "-f", str(p), "-l", str(p), "-layout", pdf, "-"], capture_output=True, text=True).stdout
    pages.append(re.sub(r"\s+", " ", t))
toc_end = max(i for i, t in enumerate(pages) if "ЗМІСТ" in t) + 1
norm = lambda s: re.sub(r"[`*]", "", re.sub(r"\s+", " ", s)).strip()
res, start = {}, toc_end
for lvl, text in entries:
    key = norm(re.sub(r"^(Додаток [А-Я])\.", r"\1", text) if text.startswith("Додаток") else (text.upper() if lvl == 1 else text))[:60]
    for i in range(start, n):
        if key in pages[i]:
            res[text] = i + 1; start = i; break
    else:
        print("NOT FOUND", text)
Path("toc_pages.json").write_text(json.dumps(res, ensure_ascii=False, indent=0))
print(len(res), "of", len(entries)); print(list(res.items())[:6])
