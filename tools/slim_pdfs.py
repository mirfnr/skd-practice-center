"""Perkecil PDF untuk deploy web: hapus gambar raster LATAR (yang menutupi >=60% halaman), kompres ulang."""
import pymupdf, os, glob, sys, json
from concurrent.futures import ProcessPoolExecutor
SRC='E:/cpns/sources/pdf'; OUT='E:/cpns/sources/pdf_slim'
def slim(f):
    d=pymupdf.open(f); kept=0; removed=0
    for p in d:
        area=p.rect.width*p.rect.height
        for im in p.get_images(full=True):
            rects=p.get_image_rects(im[0])
            if rects and max(r.width*r.height for r in rects) >= 0.6*area:
                p.delete_image(im[0]); removed+=1
            else: kept+=1
    out=os.path.join(OUT,os.path.basename(f))
    d.save(out, garbage=4, deflate=True, deflate_images=True, deflate_fonts=True, use_objstms=1)
    return os.path.basename(f), os.path.getsize(f), os.path.getsize(out), removed, kept
if __name__=='__main__':
    os.makedirs(OUT,exist_ok=True)
    files=sorted(glob.glob(SRC+'/JadiASN-PDF-*.pdf'))
    with ProcessPoolExecutor(8) as ex: res=list(ex.map(slim,files))
    a=sum(r[1] for r in res); b=sum(r[2] for r in res)
    print(f'{len(res)} files: {a/1e6:.0f} MB -> {b/1e6:.0f} MB; removed {sum(r[3] for r in res)} bg images, kept {sum(r[4] for r in res)} other images')
    for r in sorted(res,key=lambda r:-r[2])[:5]: print(r[0][:50], round(r[2]/1e6,1),'MB kept',r[4])
    print('files with kept images:', [r[0][:20] for r in res if r[4]][:20])
