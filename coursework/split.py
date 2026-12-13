import json, subprocess, sys
from pathlib import Path
from pypdf import PdfReader, PdfWriter
HERE = Path(__file__).parent
pages = json.loads((HERE / "toc_pages.json").read_text())
first_app = min(v for k, v in pages.items() if k.startswith("Додаток"))
src = HERE / "out" / "Курсова_Шеремета_ФеІ-23.pdf"
base = HERE / "out" / "2026_ФеІ-23_Шеремета_А_І"
r = PdfReader(str(src))
for name, rng in (("текст", range(0, first_app - 1)), ("додаток", range(first_app - 1, len(r.pages)))):
    w = PdfWriter()
    for i in rng:
        w.add_page(r.pages[i])
    w.write(f"{base}_{name}.pdf")
    print(name, len(rng))
