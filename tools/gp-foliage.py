#!/usr/bin/env python3
"""그랑프리 식물 그림 만들기: ambientCG(CC0) 잎·솔잎·풀·나무껍질 사진을 가지 모양으로 엮어 한 장으로 묶음
   사용: gp-foliage.py <ambientCG를 풀어 둔 폴더> <photo 폴더>
   칸(512): 넓은잎 | 솔가지 | 하트잎(은행·단풍 자리) | 꽃    /    껍질 | 풀 | (빈 칸) | 마른 풀
   색은 평균으로 나눈 회색빛이라 게임에서 계절 색을 곱해 씀"""
import sys, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
SRC, OUT = sys.argv[1], sys.argv[2]; random.seed(7); C = 512; S = 2  # 두 배로 그려 줄임
def load(n):
    c = Image.open(f'{SRC}/{n}/{n}_1K-JPG_Color.jpg').convert('RGB'); a = Image.open(f'{SRC}/{n}/{n}_1K-JPG_Opacity.jpg').convert('L'); c.putalpha(a); return c
def grey(im, gain=.78, keep=.45):  # 밝기를 평균으로 맞추고 색기는 조금만 남김
    a = np.asarray(im).astype(float); w = a[..., 3] > 128; rgb = a[..., :3]; m = rgb[w].mean(0); q = rgb / m; l = q.mean(-1, keepdims=True); o = (l + (q - l) * keep) * gain * 255; a[..., :3] = o.clip(0, 255); return Image.fromarray(a.astype('uint8'))
def parts(im, mn=900):  # 사진 한 장에서 잎을 하나씩 떼어 냄(이어진 덩어리 찾기)
    a = np.asarray(im.getchannel('A').resize((256, 256 * im.height // im.width))) > 128; seen = np.zeros_like(a); k = im.width / 256; L = []
    for y, x in zip(*np.nonzero(a)):
        if seen[y, x]: continue
        st = [(y, x)]; seen[y, x] = 1; P = []
        while st:
            q = st.pop(); P.append(q)
            for d in ((0, 1), (1, 0), (0, -1), (-1, 0)):
                r = (q[0] + d[0], q[1] + d[1])
                if 0 <= r[0] < a.shape[0] and 0 <= r[1] < a.shape[1] and a[r] and not seen[r]: seen[r] = 1; st.append(r)
        if len(P) * k * k < mn: continue
        ys, xs = zip(*P); L.append(im.crop((int(min(xs) * k), int(min(ys) * k), int(max(xs) * k + k), int(max(ys) * k + k))))
    return L
def put(cv, leaf, x, y, ang, ln, shade, sq=1.0):  # 잎자루가 (x, y), ang 방향으로 뻗음
    w = max(3, int(leaf.width * ln / leaf.height * sq)); l = leaf.resize((w, max(3, int(ln))), Image.LANCZOS)
    pad = Image.new('RGBA', (2 * int(ln) + 4,) * 2); pad.paste(l, (pad.width // 2 - w // 2, pad.height // 2 - l.height)); pad = pad.rotate(-math.degrees(ang), Image.BICUBIC)
    a = np.asarray(pad).astype(float); a[..., :3] *= shade; pad = Image.fromarray(a.clip(0, 255).astype('uint8')); X, Y = int(x - pad.width / 2), int(y - pad.height / 2); cv.alpha_composite(pad.crop((max(0, -X), max(0, -Y), pad.width, pad.height)), (max(0, X), max(0, Y)))  # 밖으로 나간 쪽은 잘라 내고 자리는 그대로
def cluster(leaves, n_tw, per, ln, R=.47):
    cv = Image.new('RGBA', (C * S, C * S)); d = ImageDraw.Draw(cv); M = C * S / 2; tw = []
    for i in range(n_tw):
        a = i / n_tw * 6.283 * 2.4 + random.uniform(-.5, .5); r0 = .3 * (i / n_tw) ** .6 * random.uniform(.5, 1); l = random.uniform(.55, 1.) * (R - r0) * C * S; x, y = M + math.cos(a) * r0 * C * S, M + math.sin(a) * r0 * C * S; P = [(x, y)]; b = a
        for _ in range(8): b += random.uniform(-.16, .16); x += math.cos(b) * l / 9; y += math.sin(b) * l / 9; P.append((x, y))
        tw.append((P, a)); d.line(P, fill=(96, 84, 74, 255), width=5)
    jobs = []
    for P, a in tw:
        for k in range(per):
            t = random.uniform(.08, 1) ** .8 * (len(P) - 1); i = min(len(P) - 2, int(t)); f = t - i; x = P[i][0] + (P[i + 1][0] - P[i][0]) * f; y = P[i][1] + (P[i + 1][1] - P[i][1]) * f
            g = math.atan2(P[i + 1][1] - P[i][1], P[i + 1][0] - P[i][0]); jobs.append((x, y, g + random.choice((-1, 1)) * random.uniform(.25, 1.25)))
    random.shuffle(jobs)
    for i, (x, y, g) in enumerate(jobs):
        L = ln * S * random.uniform(.7, 1.15); m = C * S - 6; ex, ey = x + math.cos(g) * L, y + math.sin(g) * L
        if min(ex, ey) < 6 or max(ex, ey) > m: continue
        put(cv, random.choice(leaves), x, y, g + math.pi / 2, L, .5 + .6 * i / len(jobs) + random.uniform(-.06, .06), random.uniform(.55, 1))
    return cv.resize((C, C), Image.LANCZOS)
def pine():
    cv = Image.new('RGBA', (C * S, C * S)); d = ImageDraw.Draw(cv); M = C * S / 2; J = []
    for i in range(30):
        a = random.uniform(0, 6.283); r = math.sqrt(random.random()) * .41 * C * S; x, y = M + math.cos(a) * r, M + math.sin(a) * r * .8; d.line([(M, M), (x, y)], fill=(92, 78, 66, 255), width=6)
        for k in range(3): J.append((x + random.gauss(0, 30), y + random.gauss(0, 22), random.uniform(0, 6.283)))
    random.shuffle(J)
    for i, (x, y, a) in enumerate(J):
        v0 = .26 + .74 * i / len(J)
        for _ in range(44):
            b = a + random.gauss(0, 1.0); l = random.uniform(44, 84); v = int(255 * min(1, v0 * random.uniform(.75, 1.2))); e = (x + math.cos(b) * l, y + math.sin(b) * l + l * .08); d.line([(x, y), ((x + e[0]) / 2, (y + e[1]) / 2 - 3), e], fill=(v, v, int(v * .95), 255), width=3)
    return cv.resize((C, C), Image.LANCZOS)
def blossom():  # 벚꽃: 다섯 잎 꽃이 뭉친 가지
    cv = Image.new('RGBA', (C * S, C * S)); d = ImageDraw.Draw(cv); M = C * S / 2; J = []
    for i in range(30):
        a = i * 2.4; q0 = .3 * (i / 30) ** .5 * C * S; x, y, b = M + math.cos(a) * q0, M + math.sin(a) * q0, a + random.uniform(-1, 1)
        for k in range(5):
            b += random.uniform(-.4, .4); X, Y = x + math.cos(b) * 38, y + math.sin(b) * 38; d.line([(x, y), (X, Y)], fill=(88, 70, 64, 255), width=6); x, y = X, Y
            for _ in range(10): J.append((x + random.gauss(0, 26), y + random.gauss(0, 26)))
    random.shuffle(J)
    for i, (x, y) in enumerate(J):
        v0 = .66 + .36 * i / len(J); r = random.uniform(8, 12.5); t = random.uniform(0, 6.28); sq = random.uniform(.55, 1)
        if min(x, y) < 34 or max(x, y) > C * S - 34: continue
        for k in range(5):
            q = t + k * 1.2566; v = min(1, v0 * random.uniform(.92, 1.06)); cx, cy = x + math.cos(q) * r * .8, y + math.sin(q) * r * .8 * sq; d.ellipse([cx - r * .62, cy - r * .62 * sq, cx + r * .62, cy + r * .62 * sq], fill=tuple(int(255 * v * c) for c in (1, .97, .97)) + (255,))
        d.ellipse([x - 4, y - 4, x + 4, y + 4], fill=(int(200 * v0), int(120 * v0), int(130 * v0), 255))
    return cv.resize((C, C), Image.LANCZOS)
def grass(blades, n, hmin, hmax, gain):
    cv = Image.new('RGBA', (C * S, C * S)); J = []
    for _ in range(n): u = max(-1, min(1, random.gauss(0, .48))); J.append(((.5 + u * .34) * C * S, random.uniform(hmin, hmax) * (1 - .62 * u * u) * C * S, u * .42 + random.gauss(0, .13)))  # 가운데가 높고 옆으로 눕는 포기
    for i, (x, h, a) in enumerate(J): put(cv, random.choice(blades), x, C * S - 2, a, h * (1 - .25 * abs(a)), gain * (.55 + .5 * i / n), .9)
    a = np.asarray(cv).astype(float); a[..., :3] *= np.linspace(1.08, .35, C * S)[:, None, None] ** .8; return Image.fromarray(a.clip(0, 255).astype('uint8')).resize((C, C), Image.LANCZOS)
b1 = parts(grey(load('LeafSet001'))); b4 = parts(grey(load('LeafSet004'))); gr = [l for l in parts(grey(load('Foliage001'), .8, .7)) if l.height > l.width * 3]; print(len(b1), len(b4), len(gr))
o = Image.new('RGBA', (C * 4, C * 2))
o.paste(cluster(b1, 30, 17, 37), (0, 0)); o.paste(pine(), (C, 0)); o.paste(cluster(b4, 28, 15, 36), (C * 2, 0)); o.paste(blossom(), (C * 3, 0))
bk = Image.open(f'{SRC}/Bark012/Bark012_1K-JPG_Color.jpg').convert('RGBA'); o.paste(grey(bk, .7, .6).resize((C, C), Image.LANCZOS), (0, C))
o.paste(grass(gr, 95, .35, .95, 1.), (C, C)); o.paste(grass(gr, 46, .25, .8, 1.1), (C * 3, C))
# 투명한 곳의 색을 잎 색으로 번지게 채움(축소본 테두리가 검어지지 않게)
a = np.asarray(o).astype(float); al = a[..., 3:] / 255; f = a[..., :3] * al; W = al * 255
B = lambda x, r: np.stack([np.asarray(Image.fromarray(x[..., k].clip(0, 255).astype('uint8')).filter(ImageFilter.BoxBlur(r))).astype(float) for k in range(x.shape[-1])], -1)
n = 255 * B(f, 12) / np.maximum(B(W, 12), 1); n = np.where(B(W, 12) > 4, n, 120); a[..., :3] = a[..., :3] * al + n * (1 - al); o = Image.fromarray(a.clip(0, 255).astype('uint8'))
o.save(f'{OUT}/foliage.webp', quality=72, method=6, exact=True); o.resize((C * 2, C), Image.LANCZOS).save(f'{OUT}/s/foliage.webp', quality=72, method=6, exact=True)
