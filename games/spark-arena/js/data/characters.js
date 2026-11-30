// 번개 광장 캐릭터 — 코드 없이 데이터만. 새 캐릭터는 이 배열에 하나 더 넣으면 끝.
// attack/super의 효과는 rules.js의 해석기(runEffect) 하나가 전부 처리함.
//
// attack: { shape: 'line'|'spread'|'pierce'|'lob'|'melee', range(칸), dmg, speed(칸/초), reload(탄 1칸 채우는 초),
//           count(탄 수), angle(부채꼴 각도°), splash(곡사 폭발 반지름), knock(밀어내기 칸) }
// super.effects: [{ op: 'shoot', ...attack } | { op: 'dash', dist, speed, dmg, radius, breakBoxes } | { op: 'heal', radius, amount } | { op: 'shield', radius, mul, dur } | { op: 'blink', dist, dmg?, radius?, slow? }]
// 탄·폭발에 slow(초)를 넣으면 맞은 적이 그동안 40% 느려짐
// super.cost: 게이지를 다 채우는 데 필요한 '준 피해' 합
// trait: { op: 'dmgTaken', mul } | { op: 'reload', mul } | { op: 'farDamage', bonus } | { op: 'regen', mul } | { op: 'move', mul } | { op: 'lifesteal', pct } | { op: 'charge', mul }

export const ROLES = {
  assault: { name: '돌격', color: '#e8590c' },
  sniper: { name: '저격', color: '#1c7ed6' },
  thrower: { name: '투척', color: '#2f9e44' },
  support: { name: '지원', color: '#0ca678' },
  assassin: { name: '암살', color: '#ae3ec9' },
  tank: { name: '탱커', color: '#868e96' },
};

export const CHARACTERS = [
  {
    id: 'lid',
    name: '솥뚜껑 너구리',
    emoji: '🦝',
    role: 'tank',
    desc: '부엌 솥뚜껑을 방패 삼아 맨 앞에서 버텨요. 가까이 붙으면 아주 아파요.',
    hp: 5200,
    speed: 2.35,
    look: { body: 0x8a6a4a, belly: 0xe9dcc7, item: 0x9aa3ad, kind: 'raccoon' },
    attack: { shape: 'spread', count: 5, angle: 46, range: 3.3, dmg: 340, speed: 13, reload: 1.5 },
    super: {
      name: '뚜껑 돌진',
      desc: '앞으로 5칸 돌진해 부딪힌 적에게 큰 피해를 주고 상자를 부숴요.',
      cost: 3200,
      effects: [{ op: 'dash', dist: 5, speed: 13, dmg: 1260, radius: 1.1, knock: 1.6, breakBoxes: true }],
    },
    trait: { name: '튼튼한 뚜껑', desc: '받는 피해가 15% 줄어요.', op: 'dmgTaken', mul: 0.85 },
  },
  {
    id: 'frog',
    name: '물총 개구리',
    emoji: '🐸',
    role: 'assault',
    desc: '물총을 세 줄기로 쏴요. 빠르게 재장전하며 앞에서 싸워요.',
    hp: 3050,
    speed: 2.85,
    look: { body: 0x5cb85c, belly: 0xd8f0b0, item: 0x3bc9db, kind: 'frog' },
    attack: { shape: 'spread', count: 3, angle: 16, range: 6, dmg: 350, speed: 15, reload: 1.15 },
    super: {
      name: '물대포',
      desc: '적을 꿰뚫는 큰 물줄기를 쏴서 멀리 밀어내요.',
      cost: 3600,
      effects: [{ op: 'shoot', shape: 'pierce', range: 7.5, dmg: 910, speed: 12, width: 0.55, knock: 2.2 }],
    },
    trait: { name: '촉촉한 손', desc: '재장전이 15% 빨라요.', op: 'reload', mul: 0.85 },
  },
  {
    id: 'plane',
    name: '종이비행기 소녀',
    emoji: '✈️',
    role: 'sniper',
    desc: '멀리서 종이비행기를 날려 적을 꿰뚫어요. 몸은 약하니 거리를 지켜요.',
    hp: 2050,
    speed: 2.7,
    look: { body: 0xffc9a8, belly: 0xff8fab, item: 0xf8f9fa, kind: 'girl' },
    attack: { shape: 'pierce', range: 9.5, dmg: 830, speed: 16, reload: 1.9, width: 0.2 },
    super: {
      name: '비행기 편대',
      desc: '꿰뚫는 비행기 5대를 부채꼴로 한꺼번에 날려요.',
      cost: 3000,
      effects: [{ op: 'shoot', shape: 'pierce', count: 5, angle: 36, range: 10, dmg: 710, speed: 17, width: 0.2 }],
    },
    trait: { name: '먼 바람', desc: '멀리 있는 적일수록 피해가 최대 30% 커져요.', op: 'farDamage', bonus: 0.3 },
  },
  {
    id: 'pot',
    name: '화분 골렘',
    emoji: '🪴',
    role: 'thrower',
    desc: '벽 너머로 씨앗 폭탄을 던져요. 숨은 적을 몰아내는 데 좋아요.',
    hp: 2950,
    speed: 2.45,
    look: { body: 0xc8693a, belly: 0x6bbf59, item: 0x8d5524, kind: 'golem' },
    attack: { shape: 'lob', range: 7, dmg: 860, speed: 9, reload: 1.7, splash: 1.15 },
    super: {
      name: '덩굴 폭탄',
      desc: '아주 큰 화분을 던져 넓은 곳을 터뜨리고 적을 밀어내요.',
      cost: 3400,
      effects: [{ op: 'shoot', shape: 'lob', range: 7.5, dmg: 1360, speed: 8, splash: 2.2, knock: 1.4, breakBoxes: true }],
    },
    trait: { name: '광합성', desc: '쉬고 있을 때 체력이 60% 더 빨리 차요.', op: 'regen', mul: 1.6 },
  },
  {
    id: 'bell',
    name: '종지기 곰',
    emoji: '🐻',
    role: 'tank',
    desc: '큰 종을 휘둘러 가까운 적을 넓게 때려요.',
    hp: 6650,
    speed: 2.3,
    look: {
      kind: 'bear',
      body: 0x9c6b3f,
      belly: 0xe8d2b0,
      item: 0xe0a83a
    },
    attack: {
      shape: 'spread',
      count: 4,
      angle: 60,
      range: 2.6,
      dmg: 450,
      speed: 13,
      reload: 1.4
    },
    super: {
      name: '종소리 착지',
      desc: '4칸 앞으로 뛰어올라 내려앉으며 주변 적을 때리고 느리게 만들어요.',
      cost: 3300,
      effects: [
        {
          op: 'blink',
          dist: 4,
          dmg: 1380,
          radius: 1.6,
          slow: 1.5
        }
      ]
    },
    trait: {
      name: '곰의 낮잠',
      desc: '쉬고 있을 때 체력이 50% 더 빨리 차요.',
      op: 'regen',
      mul: 1.5
    }
  },
  {
    id: 'snail',
    name: '철갑 달팽이',
    emoji: '🐌',
    role: 'tank',
    desc: '느리지만 단단한 껍데기로 친구들을 지켜 줘요.',
    hp: 7300,
    speed: 2.15,
    look: {
      kind: 'mole',
      body: 0xd9a066,
      belly: 0xf4e3c3,
      item: 0x7d6a9c
    },
    attack: {
      shape: 'line',
      range: 4.5,
      dmg: 830,
      speed: 12,
      reload: 1.6
    },
    super: {
      name: '껍데기 성벽',
      desc: '주변 친구들이 3.5초 동안 받는 피해가 절반으로 줄어요.',
      cost: 3000,
      effects: [
        {
          op: 'shield',
          radius: 3,
          mul: 0.5,
          dur: 3.5
        }
      ]
    },
    trait: {
      name: '두꺼운 껍데기',
      desc: '받는 피해가 12% 줄어요.',
      op: 'dmgTaken',
      mul: 0.88
    }
  },
  {
    id: 'boar',
    name: '배달 멧돼지',
    emoji: '🐗',
    role: 'tank',
    desc: '짐 상자로 들이받아요. 한 방이 묵직해요.',
    hp: 6450,
    speed: 2.5,
    look: {
      kind: 'bear',
      body: 0x6b4f3a,
      belly: 0xc9a27e,
      item: 0xc48a4a
    },
    attack: {
      shape: 'melee',
      range: 1.8,
      lunge: 2.8,
      dmg: 1360,
      speed: 14,
      reload: 1.3
    },
    super: {
      name: '급행 배달',
      desc: '7칸을 내달리며 부딪힌 적을 멀리 날리고 상자를 부숴요.',
      cost: 3400,
      effects: [
        {
          op: 'dash',
          dist: 7,
          speed: 14,
          dmg: 1110,
          radius: 1,
          knock: 2.4,
          breakBoxes: true
        }
      ]
    },
    trait: {
      name: '튼튼한 다리',
      desc: '8% 더 빨리 걸어요.',
      op: 'move',
      mul: 1.08
    }
  },
  {
    id: 'fox',
    name: '폭죽 여우',
    emoji: '🦊',
    role: 'assault',
    desc: '폭죽을 두 발씩 쏘아요. 필살기는 터지는 큰 폭죽이에요.',
    hp: 3000,
    speed: 2.8,
    look: {
      kind: 'fox',
      body: 0xf08c3a,
      belly: 0xfff1e0,
      item: 0xe03131
    },
    attack: {
      shape: 'spread',
      count: 2,
      angle: 10,
      range: 6.5,
      dmg: 440,
      speed: 16,
      reload: 1.1
    },
    super: {
      name: '축제 폭죽',
      desc: '큰 폭죽을 던져 넓게 터뜨려요.',
      cost: 3400,
      effects: [
        {
          op: 'shoot',
          shape: 'lob',
          range: 7,
          dmg: 1160,
          speed: 9,
          splash: 1.8
        }
      ]
    },
    trait: {
      name: '신나는 박자',
      desc: '필살기 게이지가 20% 빨리 차요.',
      op: 'charge',
      mul: 1.2
    }
  },
  {
    id: 'robot',
    name: '수리 로봇',
    emoji: '🤖',
    role: 'assault',
    desc: '빠른 나사못을 쏘는 튼튼한 로봇이에요.',
    hp: 4300,
    speed: 2.6,
    look: {
      kind: 'robot',
      body: 0x9aa8b8,
      belly: 0xdee6ee,
      item: 0xf59f00
    },
    attack: {
      shape: 'line',
      range: 6,
      dmg: 690,
      speed: 18,
      reload: 1
    },
    super: {
      name: '나사 소나기',
      desc: '나사못 9개를 넓은 부채꼴로 흩뿌려요.',
      cost: 3600,
      effects: [
        {
          op: 'shoot',
          shape: 'spread',
          count: 9,
          angle: 80,
          range: 5,
          dmg: 410,
          speed: 14
        }
      ]
    },
    trait: {
      name: '철판 몸',
      desc: '받는 피해가 8% 줄어요.',
      op: 'dmgTaken',
      mul: 0.92
    }
  },
  {
    id: 'penguin',
    name: '얼음 펭귄',
    emoji: '🐧',
    role: 'assault',
    desc: '얼음 조각을 맞은 적은 잠깐 느려져요.',
    hp: 4350,
    speed: 2.75,
    look: {
      kind: 'bird',
      body: 0x2b3a4a,
      belly: 0xf8f9fa,
      item: 0x74c0fc
    },
    attack: {
      shape: 'line',
      range: 6.5,
      dmg: 760,
      speed: 15,
      reload: 1.25,
      slow: 1
    },
    super: {
      name: '눈보라',
      desc: '적을 꿰뚫는 굵은 눈보라로 오래 느리게 만들어요.',
      cost: 3300,
      effects: [
        {
          op: 'shoot',
          shape: 'pierce',
          range: 8,
          dmg: 1140,
          speed: 12,
          width: 0.6,
          slow: 2.5
        }
      ]
    },
    trait: {
      name: '차가운 손',
      desc: '재장전이 10% 빨라요.',
      op: 'reload',
      mul: 0.9
    }
  },
  {
    id: 'owl',
    name: '별빛 부엉이',
    emoji: '🦉',
    role: 'sniper',
    desc: '아주 멀리까지 별빛 화살을 쏴요.',
    hp: 2050,
    speed: 2.65,
    look: {
      kind: 'bird',
      body: 0x7a5c3e,
      belly: 0xe9d8b4,
      item: 0xffe066
    },
    attack: {
      shape: 'pierce',
      range: 10,
      dmg: 940,
      speed: 18,
      reload: 2.1,
      width: 0.18
    },
    super: {
      name: '유성',
      desc: '굵고 빠른 별빛을 쏴서 일직선의 적을 모두 꿰뚫어요.',
      cost: 3200,
      effects: [
        {
          op: 'shoot',
          shape: 'pierce',
          range: 11,
          dmg: 1300,
          speed: 22,
          width: 0.3
        }
      ]
    },
    trait: {
      name: '밤눈',
      desc: '멀리 있는 적일수록 피해가 최대 35% 커져요.',
      op: 'farDamage',
      bonus: 0.35
    }
  },
  {
    id: 'squirrel',
    name: '솔방울 다람쥐',
    emoji: '🐿️',
    role: 'sniper',
    desc: '빠른 솔방울을 던지고 재빨리 자리를 옮겨요.',
    hp: 2750,
    speed: 2.8,
    look: {
      kind: 'cat',
      body: 0xb5651d,
      belly: 0xf5deb3,
      item: 0x8b5a2b
    },
    attack: {
      shape: 'line',
      range: 9,
      dmg: 910,
      speed: 20,
      reload: 1.5
    },
    super: {
      name: '솔방울 세 발',
      desc: '꿰뚫는 솔방울 3개를 좁게 던져요.',
      cost: 3200,
      effects: [
        {
          op: 'shoot',
          shape: 'pierce',
          count: 3,
          angle: 14,
          range: 10,
          dmg: 1010,
          speed: 19,
          width: 0.2
        }
      ]
    },
    trait: {
      name: '날쌘 꼬리',
      desc: '6% 더 빨리 걸어요.',
      op: 'move',
      mul: 1.06
    }
  },
  {
    id: 'lizard',
    name: '사진기 카멜레온',
    emoji: '🦎',
    role: 'sniper',
    desc: '찰칵! 맞은 적은 눈이 부셔 잠깐 느려져요.',
    hp: 2900,
    speed: 2.6,
    look: {
      kind: 'frog',
      body: 0x82c91e,
      belly: 0xe9fac8,
      item: 0x343a40
    },
    attack: {
      shape: 'line',
      range: 8.5,
      dmg: 830,
      speed: 17,
      reload: 1.3,
      slow: 0.6
    },
    super: {
      name: '플래시',
      desc: '넓은 빛줄기로 꿰뚫은 적을 3초 동안 느리게 만들어요.',
      cost: 3100,
      effects: [
        {
          op: 'shoot',
          shape: 'pierce',
          range: 11,
          dmg: 730,
          speed: 16,
          width: 1,
          slow: 3
        }
      ]
    },
    trait: {
      name: '초점 맞추기',
      desc: '필살기 게이지가 15% 빨리 차요.',
      op: 'charge',
      mul: 1.15
    }
  },
  {
    id: 'mole',
    name: '두더지 광부',
    emoji: '⛏️',
    role: 'thrower',
    desc: '곡괭이로 돌덩이를 던져요. 필살기는 상자를 부숴요.',
    hp: 2950,
    speed: 2.5,
    look: {
      kind: 'mole',
      body: 0x5c4a3d,
      belly: 0xd9b99b,
      item: 0xffd43b,
      hat: 0xfab005
    },
    attack: {
      shape: 'lob',
      range: 6.5,
      dmg: 720,
      speed: 9,
      reload: 1.5,
      splash: 1.3
    },
    super: {
      name: '발파',
      desc: '다이너마이트를 던져 상자를 부수고 적을 밀어내요.',
      cost: 3200,
      effects: [
        {
          op: 'shoot',
          shape: 'lob',
          range: 8,
          dmg: 980,
          speed: 9,
          splash: 1.6,
          knock: 1,
          breakBoxes: true
        }
      ]
    },
    trait: {
      name: '안전모',
      desc: '받는 피해가 8% 줄어요.',
      op: 'dmgTaken',
      mul: 0.92
    }
  },
  {
    id: 'baker',
    name: '빵 굽는 고양이',
    emoji: '🥐',
    role: 'thrower',
    desc: '끈적한 반죽을 던져 적을 느리게 만들어요.',
    hp: 2700,
    speed: 2.55,
    look: {
      kind: 'cat',
      body: 0xf4f1de,
      belly: 0xffffff,
      item: 0xd4a373,
      hat: 0xffffff
    },
    attack: {
      shape: 'lob',
      range: 7.5,
      dmg: 810,
      speed: 10,
      reload: 1.6,
      splash: 1,
      slow: 1.2
    },
    super: {
      name: '반죽 폭탄',
      desc: '아주 넓게 반죽을 터뜨려 3초 동안 느리게 만들어요.',
      cost: 3300,
      effects: [
        {
          op: 'shoot',
          shape: 'lob',
          range: 7.5,
          dmg: 910,
          speed: 9,
          splash: 2.4,
          slow: 3
        }
      ]
    },
    trait: {
      name: '따끈한 빵',
      desc: '쉬고 있을 때 체력이 30% 더 빨리 차요.',
      op: 'regen',
      mul: 1.3
    }
  },
  {
    id: 'octo',
    name: '문어 화가',
    emoji: '🐙',
    role: 'thrower',
    desc: '물감 방울을 던지고, 필살기로 적 사이에 뛰어들어요.',
    hp: 3150,
    speed: 2.5,
    look: {
      kind: 'ghost',
      body: 0xe64980,
      belly: 0xffdeeb,
      item: 0x845ef7
    },
    attack: {
      shape: 'lob',
      range: 7,
      dmg: 1020,
      speed: 9,
      reload: 1.8,
      splash: 1.1
    },
    super: {
      name: '먹물 폭발',
      desc: '4칸 앞으로 순간 이동해 주변 적에게 피해를 주고 느리게 만들어요.',
      cost: 3400,
      effects: [
        {
          op: 'blink',
          dist: 4,
          dmg: 1330,
          radius: 1.8,
          slow: 2
        }
      ]
    },
    trait: {
      name: '여덟 손',
      desc: '재장전이 12% 빨라요.',
      op: 'reload',
      mul: 0.88
    }
  },
  {
    id: 'bunny',
    name: '약초 토끼',
    emoji: '🐰',
    role: 'support',
    desc: '약초 씨앗을 쏘고, 필살기로 주변 친구를 크게 치료해요.',
    hp: 4550,
    speed: 2.7,
    look: {
      kind: 'bunny',
      body: 0xf8f0e3,
      belly: 0xffc9c9,
      item: 0x51cf66
    },
    attack: {
      shape: 'line',
      range: 7,
      dmg: 640,
      speed: 15,
      reload: 1.1
    },
    super: {
      name: '약초 바구니',
      desc: '주변 친구들의 체력을 2000 채워 줘요.',
      cost: 2800,
      effects: [
        {
          op: 'heal',
          radius: 3.5,
          amount: 2000
        }
      ]
    },
    trait: {
      name: '풀밭 낮잠',
      desc: '쉬고 있을 때 체력이 50% 더 빨리 차요.',
      op: 'regen',
      mul: 1.5
    }
  },
  {
    id: 'turtle',
    name: '북치기 거북',
    emoji: '🐢',
    role: 'support',
    desc: '북을 울려 친구들에게 보호막을 씌워 줘요.',
    hp: 4400,
    speed: 2.4,
    look: {
      kind: 'bear',
      body: 0x5c940d,
      belly: 0xd8f5a2,
      item: 0xc92a2a
    },
    attack: {
      shape: 'spread',
      count: 3,
      angle: 30,
      range: 5,
      dmg: 440,
      speed: 13,
      reload: 1.3
    },
    super: {
      name: '든든한 북소리',
      desc: '넓은 곳의 친구들이 4초 동안 받는 피해가 45% 줄어요.',
      cost: 3000,
      effects: [
        {
          op: 'shield',
          radius: 4,
          mul: 0.55,
          dur: 4
        }
      ]
    },
    trait: {
      name: '등껍질',
      desc: '받는 피해가 10% 줄어요.',
      op: 'dmgTaken',
      mul: 0.9
    }
  },
  {
    id: 'bee',
    name: '꿀벌 우체부',
    emoji: '🐝',
    role: 'support',
    desc: '침을 맞은 적은 느려져요. 필살기는 꿀로 치료하고 지켜 줘요.',
    hp: 3300,
    speed: 2.9,
    look: {
      kind: 'bird',
      body: 0xfcc419,
      belly: 0x212529,
      item: 0xffffff
    },
    attack: {
      shape: 'line',
      range: 7.5,
      dmg: 560,
      speed: 17,
      reload: 1.1,
      slow: 0.5
    },
    super: {
      name: '꿀 배달',
      desc: '주변 친구들의 체력을 1200 채우고 2.5초 동안 피해를 30% 줄여요.',
      cost: 3200,
      effects: [
        {
          op: 'heal',
          radius: 4,
          amount: 1200
        },
        {
          op: 'shield',
          radius: 4,
          mul: 0.7,
          dur: 2.5
        }
      ]
    },
    trait: {
      name: '바쁜 날개',
      desc: '6% 더 빨리 날아다녀요.',
      op: 'move',
      mul: 1.06
    }
  },
  {
    id: 'lamp',
    name: '등불 유령',
    emoji: '🏮',
    role: 'support',
    desc: '등불 빛으로 적을 꿰뚫고 느리게 만들어 친구를 도와요.',
    hp: 3400,
    speed: 2.65,
    look: {
      kind: 'ghost',
      body: 0xe7f5ff,
      belly: 0xffffff,
      item: 0xff922b
    },
    attack: {
      shape: 'pierce',
      range: 7.5,
      dmg: 650,
      speed: 13,
      reload: 1.4,
      width: 0.3,
      slow: 0.8
    },
    super: {
      name: '안개 등불',
      desc: '넓은 곳을 안개로 덮어 적을 3.5초 동안 느리게 만들어요.',
      cost: 3000,
      effects: [
        {
          op: 'shoot',
          shape: 'lob',
          range: 8,
          dmg: 590,
          speed: 9,
          splash: 2.6,
          slow: 3.5
        }
      ]
    },
    trait: {
      name: '은은한 빛',
      desc: '필살기 게이지가 20% 빨리 차요.',
      op: 'charge',
      mul: 1.2
    }
  },
  {
    id: 'shadow',
    name: '그림자 고양이',
    emoji: '🐈‍⬛',
    role: 'assassin',
    desc: '수풀에서 기다렸다가 발톱으로 크게 할퀴어요.',
    hp: 4400,
    speed: 3.05,
    look: {
      kind: 'cat',
      body: 0x343a40,
      belly: 0x868e96,
      item: 0xbe4bdb
    },
    attack: {
      shape: 'melee',
      range: 1.6,
      lunge: 3.0,
      dmg: 1370,
      speed: 14,
      reload: 1.1
    },
    super: {
      name: '그림자 뛰기',
      desc: '5칸을 순간 이동해 내려앉은 곳의 적을 크게 할퀴어요.',
      cost: 3000,
      effects: [
        {
          op: 'blink',
          dist: 5,
          dmg: 1730,
          radius: 1.4
        }
      ]
    },
    trait: {
      name: '고양이 걸음',
      desc: '8% 더 빨리 걸어요.',
      op: 'move',
      mul: 1.08
    }
  },
  {
    id: 'crane',
    name: '종이접기 학',
    emoji: '🕊️',
    role: 'assassin',
    desc: '종이 표창 세 장을 빠르게 던지고 돌진해요.',
    hp: 3500,
    speed: 3,
    look: {
      kind: 'bird',
      body: 0xf8f9fa,
      belly: 0xe9ecef,
      item: 0xe03131
    },
    attack: {
      shape: 'spread',
      count: 3,
      angle: 22,
      range: 4.5,
      dmg: 480,
      speed: 17,
      reload: 0.95
    },
    super: {
      name: '바람 가르기',
      desc: '6칸을 빠르게 돌진하며 부딪힌 적에게 피해를 줘요.',
      cost: 3100,
      effects: [
        {
          op: 'dash',
          dist: 6,
          speed: 16,
          dmg: 1140,
          radius: 1
        }
      ]
    },
    trait: {
      name: '종이 붙이기',
      desc: '준 피해의 20%만큼 체력을 되찾아요.',
      op: 'lifesteal',
      pct: 0.2
    }
  },
  {
    id: 'bat',
    name: '박쥐 배달부',
    emoji: '🦇',
    role: 'assassin',
    desc: '어둠 속에서 날아와 물고, 맞은 적을 느리게 만들어요.',
    hp: 4650,
    speed: 3,
    look: {
      kind: 'bat',
      body: 0x5f3dc4,
      belly: 0xb197fc,
      item: 0xffd43b
    },
    attack: {
      shape: 'melee',
      range: 1.9,
      lunge: 2.9,
      dmg: 1130,
      speed: 14,
      reload: 0.95,
      slow: 0.5
    },
    super: {
      name: '초음파',
      desc: '6칸을 순간 이동해 넓게 울려 적을 느리게 만들어요.',
      cost: 3000,
      effects: [
        {
          op: 'blink',
          dist: 6,
          dmg: 1130,
          radius: 2,
          slow: 2.5
        }
      ]
    },
    trait: {
      name: '밤의 식사',
      desc: '준 피해의 25%만큼 체력을 되찾아요.',
      op: 'lifesteal',
      pct: 0.25
    }
  },
  {
    id: 'crab',
    name: '가위 게',
    emoji: '🦀',
    role: 'assassin',
    desc: '양손 가위로 두 번 자르고, 옆걸음으로 돌진해요.',
    hp: 4900,
    speed: 2.9,
    look: {
      kind: 'robot',
      body: 0xf03e3e,
      belly: 0xffc9c9,
      item: 0xffe8cc
    },
    attack: {
      shape: 'melee',
      count: 2,
      angle: 40,
      range: 2,
      lunge: 3,
      dmg: 740,
      speed: 14,
      reload: 1
    },
    super: {
      name: '옆걸음 돌진',
      desc: '5칸을 돌진해 부딪힌 적에게 큰 피해를 주고 밀어내요.',
      cost: 3200,
      effects: [
        {
          op: 'dash',
          dist: 5,
          speed: 15,
          dmg: 1730,
          radius: 1.1,
          knock: 1
        }
      ]
    },
    trait: {
      name: '바쁜 집게',
      desc: '재장전이 15% 빨라요.',
      op: 'reload',
      mul: 0.85
    }
  },
];

export const charById = (id) => CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
