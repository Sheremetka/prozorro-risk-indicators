set -e
cd /home/claude/kurs
F="out/Курсова_Шеремета_ФеІ-23"
for pass in 1 2; do
  python3 build.py >/dev/null
  rm -f "$F.pdf"; (cd out && timeout 180 soffice --headless --convert-to pdf "$(basename "$F").docx" >/dev/null 2>&1)
  python3 toc.py "$F.pdf" | head -1
done
pdfinfo "$F.pdf" | grep Pages
cd out && rm -f page-*.jpg sheet*.jpg && pdftoppm -jpeg -r 45 "$(basename "$F").pdf" page
python3 -c "
from PIL import Image
import glob
fs=sorted(glob.glob('page-*.jpg')); ims=[Image.open(f) for f in fs]; w,h=ims[0].size
for s in range(0,len(ims),12):
    grp=ims[s:s+12]; rows=(len(grp)+5)//6
    sh=Image.new('RGB',(6*w,rows*h),'white')
    for k,im in enumerate(grp): sh.paste(im,((k%6)*w,(k//6)*h))
    sh.save(f'sheet{s//12+1}.jpg')
"
