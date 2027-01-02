#!/usr/bin/env python3
"""그랑프리 벽 표면 만들기: ambientCG(CC0) 재질에서 밝기 무늬와 울퉁불퉁함(노멀)을 뽑아 한 층씩 저장
   사용: gp-walls.py <ambientCG 1K-JPG를 풀어 둔 폴더> <photo 폴더>
   한 장에 회색 칸 셋이 세로로: 밝기(평균을 절반으로) | 기울기 x | 기울기 y. 색은 게임에서 건물 색을 곱해 씀. 맨 끝 leak은 빗물 얼룩 한 칸"""
import sys, os
import numpy as np
from PIL import Image
SRC, OUT = sys.argv[1], sys.argv[2]
L = [('paint', 'PaintedPlaster017', 1.6, 1.), ('granite', 'Granite003A', 1., 1.), ('wood', 'WoodSiding001', .8, .7), ('steel', 'CorrugatedSteel007A', 1.2, .8), ('concrete', 'Concrete034', 1.5, .8), ('giwa', 'RoofingTiles013A', .8, 1.)]  # 이름, 원본, 무늬 세기, 기울기 세기
def img(n, k, m):
    a = np.asarray(Image.open(f'{SRC}/{n}/{n}_1K-JPG_{k}.jpg').convert(m)).astype(float) / 255; return np.concatenate([a] * (a.shape[1] // a.shape[0]), 0)  # 가로로 긴 사진은 위아래로 이어 정사각으로
def save(a, name):
    for d, s, q in (('', 1024, 48), ('s/', 512, 58)):
        im = Image.fromarray((a.clip(0, 1) * 255).round().astype('uint8')); im = im.resize((s, im.height * s // im.width), Image.LANCZOS); im.save(f'{OUT}/{d}{name}.webp', quality=q, method=6); print(d + name, os.path.getsize(f'{OUT}/{d}{name}.webp') // 1024, 'KB')
for name, n, gain, nk in L:
    c = (img(n, 'Color', 'RGB') ** 2.2).mean(-1); c = (c / c.mean()).clip(.02, 4) ** gain
    if os.path.exists(f'{SRC}/{n}/{n}_1K-JPG_AmbientOcclusion.jpg'): c = c * img(n, 'AmbientOcclusion', 'L')
    N = img(n, 'NormalGL', 'RGB'); save(np.vstack([c / c.mean() * .5, .5 + (N[..., 0] - .5) * nk, .5 + (N[..., 1] - .5) * nk]), 'w_' + name)
o = img('Leaking004', 'Opacity', 'L'); o = np.maximum(o, np.roll(o, 512, 1) * np.abs(np.linspace(-1, 1, 1024))[None] ** 6); save(o, 'w_leak')  # 옆으로 이어지게
