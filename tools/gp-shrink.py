# 그랑프리 사진 줄이기: python3 tools/gp-shrink.py <항공사진·벽 사진 원본(jpg) 폴더>
# 지도마다 처음에 쓸 작은 항공사진(<지도>.aer.s.webp)과 메뉴가 뜬 뒤 바꿀 선명한 것(<지도>.aer.webp), 휴대폰용 반 크기 길·땅 사진(photo/s)을 만든다
import glob, os, sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
SRC, GP = sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), '../games/seorabeol-gp')
def aer(f):
    im, n = Image.open(f).convert('RGB'), os.path.basename(f)[:-4]
    im.save(f'{GP}/maps/{n}.webp', quality=78, method=5)
    im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(f'{GP}/maps/{n}.s.webp', quality=55, method=5)
def small(f): Image.open(f).convert('RGB').resize((512, 512), Image.LANCZOS).save(f'{GP}/photo/s/{os.path.basename(f)}', quality=80, method=5)
os.makedirs(f'{GP}/photo/s', exist_ok=True)
with ThreadPoolExecutor(4) as e:
    list(e.map(aer, glob.glob(f'{SRC}/*.aer.jpg'))); list(e.map(small, [f for f in glob.glob(f'{GP}/photo/*.webp') if 'sky_' not in f and 'facades' not in f]))
if os.path.exists(f'{SRC}/facades.jpg'): Image.open(f'{SRC}/facades.jpg').convert('RGB').save(f'{GP}/photo/facades.webp', quality=82, method=5)
