/*!
 * Mong 현수막(일반 현수막) 가격 계산 모듈 — banner-pricing.js
 * ------------------------------------------------------------------
 * 기준: 애드피아몰 '일반 현수막'(goods2019/55) 견적 API 실측값 (2026-12-04 수집)
 *       소재 현수막 150denier(BAN150W00) · 수성잉크 4색(LPI20)
 * 원칙: 같은 옵션이면 애드피아몰과 같은 공급가가 나오도록 계산식·단가표를 재현했다.
 *       Mong 마진은 아래 MARGIN에서 조정한다(초기값 0% = 애드피아몰과 동일 가격).
 * 이 파일 하나가 화면 표시 금액, 장바구니, 주문서 금액을 모두 계산한다(공통 함수 bannerQuote).
 *
 * ▣ 판매가·마진 바꾸는 법
 *   1) 전체 마진:            MARGIN.global = 10      → 모든 금액 항목 +10%
 *   2) 상품(현수막) 마진:     MARGIN.product = 5      → global 대신 이 값을 사용 (null이면 global 사용)
 *   3) 항목별 마진:           MARGIN.items.eyelet = 20 등 (null이면 위 값 사용)
 *   4) 마진 적용 후 정리:      MARGIN.round = {unit:100, how:'ceil'}  (ceil 올림 / round 반올림 / floor 내림)
 *   단가 자체를 바꾸려면 아래 각 표(ROLLS, CUT, PRINT, EYELET, NAMU, ROPE, QBANG, DESIGN)를 수정한다.
 */
(function (root) {
  'use strict';

  /* ── 1. 판매가 정책 ─────────────────────────────────────────── */
  var MARGIN = {
    global: 0,            // 전체 마진율(%) — 초기 0%
    product: null,        // 현수막 상품 마진율(%) — null이면 global 사용
    items: {              // 항목별 마진율(%) — null이면 product/global 사용
      material: null, printing: null, eyelet: null, namu: null, rope: null, qbang: null, design: null
    },
    round: { unit: 100, how: 'ceil' }   // 마진 적용 후 금액 정리(애드피아몰 금액은 모두 100원 단위)
  };
  var VAT_RATE = 0.10;    // 부가세 10% — 공급가액 합계에 한 번만 적용, 원 단위 절사
  var MIN_ORDER = 0;      // 최소 주문금액: 애드피아몰은 별도 최소주문금액 없음(아래 각 항목의 최소값으로 최저가 형성)

  /* ── 2. 규격 ──────────────────────────────────────────────── */
  var SIZE = { min: 30, maxShort: 1800, maxLong: 49100 };   // 재단사이즈 30×30 ~ 1,800×49,100mm (가로·세로 방향 무관)
  var QTY_LIST = [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,25,30,35,40,45,50,60,70,80,90,100,150,200,300,400,500,1000,2000,5000];
  var COUNT_MAX = 50;     // 건수(디자인 종류) 1~50
  var SMALL_SIZE = [      // 작업사이즈(디자인 파일) 축소 — 가격에는 영향 없음(실측 확인)
    { code: 'SST01', label: '디자인 100%', r: 1 }, { code: 'SST50', label: '디자인 50%축소', r: 0.5 },
    { code: 'SST20', label: '디자인 20%축소', r: 0.2 }, { code: 'SST10', label: '디자인 10%축소', r: 0.1 }
  ];
  var MATERIAL = { code: 'BAN150W00', name: '현수막 150denier' };
  var INK = { code: 'LPI20', name: '수성잉크 4색' };

  /* ── 3. 원단(소재비) ───────────────────────────────────────── */
  // 원단 폭별 m²당 원가(실측 역산). 원단비 = 100원 올림((원단길이+100mm) × 원단폭 × 단가)
  // 용지대1 최소 1,000원 · 용지대2 최소 500원(900폭 원단은 용지대2 500원 고정) · 소재비 = 용지대1 + 용지대2
  var ROLLS = [
    { w: 500,  u: 801.6031 }, { w: 600,  u: 768.2031 }, { w: 700,  u: 772.9746 }, { w: 800,  u: 776.5529 },
    { w: 900,  u: 779.3364 }, { w: 1000, u: 781.5632 }, { w: 1100, u: 783.3849 }, { w: 1200, u: 768.2032 },
    { w: 1270, u: 773.2000 }, { w: 1520, u: 777.8715 }, { w: 1800, u: 768.2030 }
  ];
  var FABRIC = { margin: 100, min1: 1000, min2: 500, fixed2: { 900: 500 } };
  var STD_WIDTH = [500, 600, 700, 800, 900, 1000, 1100, 1200, 1270, 1520];   // 가로 또는 세로가 이 값이면 폭 재단비 없음(1800은 해당 없음)

  /* ── 4. 인쇄비 ──────────────────────────────────────────── */
  var PRINT = {
    profit: 500,       // 인쇄비수익 = 100원 올림(면적 m² × 500)
    p2: 300,           // 인쇄비2   = 100원 올림(면적 m² × 300)
    ink: 500,          // 잉크비: 건(디자인)당 500원
    // 인쇄 작업비: 건당 면적(해배당 면적 hb, m²)의 구간 단가 P(hb)를 구한 뒤 전체 면적 비율만큼 곱하고 100원 올림
    //   hb ≤ 1      : P = 600 × hb
    //   1 < hb ≤ 10 : P = 60   + 30 × 올림(18 × hb)   (1/18m²마다 30원 = m²당 540원)
    //   10 < hb ≤ 30: P = 660  + 30 × 올림(16 × hb)   (m²당 480원)
    //   30 < hb ≤ 50: P = 2460 + 30 × 올림(14 × hb)   (m²당 420원)
    //   50 < hb ≤100: P = 5460 + 30 × 올림(12 × hb)   (m²당 360원)
    //   hb > 100    : P = max(41,460, 300 × hb)
    //   작업비 = max(500, 100원 올림(P × 반올림4자리(전체면적 ÷ hb)))
    workTiers: [ { upto: 10, step: 18, add: 60 }, { upto: 30, step: 16, add: 660 }, { upto: 50, step: 14, add: 2460 }, { upto: 100, step: 12, add: 5460 } ],
    workMin: 500, workOver100: 300, workFloor100: 41460
  };

  /* ── 5. 재단비 ──────────────────────────────────────────── */
  var CUT = {
    slitPer: 1000, slitLen: 2500,        // 폭 재단(가로·세로 모두 규격 폭이 아닐 때): 1,000원 × 올림(총수량 × 긴 변 / 2,500mm)
    // 1장: h(x) — x = max(길이방향, 폭방향) mm
    single: function (x) {
      if (x < 2150) return 400 + 100 * Math.floor((x - 400) / 250);
      if (x < 2700) return 1100;
      return Math.min(1900, 1200 + 100 * Math.floor((x - 2700) / 1000));
    },
    // 2장 이상: 100원 올림(u(x) × f(총수량 = 수량 × 건수))
    unit: function (x) {
      if (x < 2300) return Math.floor(Math.max(1000, 2 * x + 800) / 100) * 100;
      return Math.min(9300, 5400 + 100 * Math.floor((x - 2300) / 200));
    },
    factor: function (Q) {
      if (Q >= 300) return Math.min(530, 7 * Math.floor(Q / 100) + 40);   // 300장 이상: 100장 단위(7,000장 이상 530 고정)
      if (Q >= 50) return 2 * Math.floor(Q / 10) + 1;        // 50~299장: 10장 단위
      if (Q >= 15) return Math.floor(Q / 5) + 1;             // 15~49장: 5장 단위
      return 0.4 * Math.min(Q, 10) - 0.3;                     // 2~10장: 0.4×수량−0.3, 11~14장은 10장과 같음
    }
  };

  /* ── 6. 후가공 ──────────────────────────────────────────── */
  var EYELET = {
    type: { code: 'ELT20', name: '아일렛+삼각접착' },
    nums: [1,2,3,4,5,6,7,8,10,12,14],    // + 직접입력
    maxDirect: 120,                        // 직접입력 실측 확인 범위(그 이상은 견적 확인)
    min: 2000, base: 1000, perHole: 250,   // 장당 = max(2,000, 1,000 + 250 × 짝수올림(개수))
    qtyDisc: 0.005, qtyDiscFloor: 0.7,     // 수량할인: × max(0.7, 1 − 0.005 × 건당수량), 합계 100원 올림
    minSide: 100,                          // 재단사이즈 100mm 미만이면 아일렛 불가
    positions: [['TL','좌상'],['TM','상단 중앙'],['TR','우상'],['ML','좌측 중앙'],['MR','우측 중앙'],['BL','좌하'],['BM','하단 중앙'],['BR','우하']]
  };
  var NAMU = {   // 각목마감 — 짧은 변이 800·900·1000mm일 때만, 아일렛과 함께 선택 불가
    widths: [800, 900, 1000],
    types: { NAM11: { name: '각목포함', price: 3000 }, NAM14: { name: '미싱만', price: 1000 } }   // 장당
  };
  var ROPE = {   // 로프 — 인쇄 수량과 무관, 필요한 전체 수량 선택. [길이 m] → 개수 1~20 금액
    types: { ROP03: 'PP로프 3mm', ROP05: 'PP로프 5mm' },
    lengths: [3,10,20,30,40,50,60,70,80,90,100], maxNum: 20,
    price: {
    ROP03:{
      3:[700,900,1100,1300,1600,1800,2000,2200,2500,2700,2900,3100,3400,3600,3800,4000,4300,4500,4700,4900],
      10:[1200,1900,2700,3400,4200,4900,5700,6400,7200,7900,8700,9400,10200,10900,11700,12400,13200,13900,14700,15400],
      20:[1900,3400,4900,6400,7900,9400,10900,12400,13900,15400,16900,18400,19900,21400,22900,24400,25900,27400,28900,30400],
      30:[2700,4900,7200,9400,11700,13900,16200,18400,20700,22900,25200,27400,29700,31900,34200,36400,38700,40900,43200,45400],
      40:[3400,6400,9400,12400,15400,18400,21400,24400,27400,30400,33400,36400,39400,42400,45400,48400,51400,54400,57400,60400],
      50:[4200,7900,11700,15400,19200,22900,26700,30400,34200,37900,41700,45400,49200,52900,56700,60400,64200,67900,71700,75400],
      60:[4900,9400,13900,18400,22900,27400,31900,36400,40900,45400,49900,54400,58900,63400,67900,72400,76900,81400,85900,90400],
      70:[5700,10900,16200,21400,26700,31900,37200,42400,47700,52900,58200,63400,68700,73900,79200,84400,89700,94900,100200,105400],
      80:[6400,12400,18400,24400,30400,36400,42400,48400,54400,60400,66400,72400,78400,84400,90400,96400,102400,108400,114400,120400],
      90:[7200,13900,20700,27400,34200,40900,47700,54400,61200,67900,74700,81400,88200,94900,101700,108400,115200,121900,128700,135400],
      100:[7900,15400,22900,30400,37900,45400,52900,60400,67900,75400,82900,90400,97900,105400,112900,120400,127900,135400,142900,150400]
    },
    ROP05:{
      3:[900,1400,1900,2400,2900,3400,3900,4400,4900,5400,5900,6400,6900,7400,7900,8400,8900,9400,9900,10300],
      10:[2100,3700,5400,7000,8700,10300,12000,13600,15300,16900,18600,20200,21900,23500,25200,26800,28500,30100,31800,33400],
      20:[3700,7000,10300,13600,16900,20200,23500,26800,30100,33400,36700,40000,43300,46600,49900,53200,56500,59800,63100,66400],
      30:[5400,10300,15300,20200,25200,30100,35100,40000,45000,49900,54900,59800,64800,69700,74700,79600,84600,89500,94500,99400],
      40:[7000,13600,20200,26800,33400,40000,46600,53200,59800,66400,73000,79600,86200,92800,99400,106000,112600,119200,125800,132400],
      50:[8700,16900,25200,33400,41700,49900,58200,66400,74700,82900,91200,99400,107700,115900,124200,132400,140700,148900,157200,165400],
      60:[10300,20200,30100,40000,49900,59800,69700,79600,89500,99400,109300,119200,129100,139000,148900,158800,168700,178600,188500,198400],
      70:[12000,23500,35100,46600,58200,69700,81300,92800,104400,115900,127500,139000,150600,162100,173700,185200,196800,208300,219900,231400],
      80:[13600,26800,40000,53200,66400,79600,92800,106000,119200,132400,145600,158800,172000,185200,198400,211600,224800,238000,251200,264400],
      90:[15300,30100,45000,59800,74700,89500,104400,119200,134100,148900,163800,178600,193500,208300,223200,238000,252900,267700,282600,297400],
      100:[16900,33400,49900,66400,82900,99400,115900,132400,148900,165400,181900,198400,214900,231400,247900,264400,280900,297400,313900,330400]
    }
    }
  };
  var QBANG = {  // 큐방(40mm) — 인쇄 수량과 무관, 전체 수량 선택
    type: { code: 'QBA10', name: '40mm' },
    price: { 4:800, 8:1400, 10:1500, 12:1800, 16:2400, 20:2500, 24:3000, 28:3500, 30:3500, 32:3800, 36:4200, 40:4500, 44:5000, 48:5400, 50:5500, 100:9000, 200:16000, 300:23100, 500:35000, 700:45500, 1000:60000, 1200:72000, 1500:90000 }
  };
  var DESIGN = { // 디자인의뢰 — 인쇄 주문과 따로(단독) 주문
    front: { DST11: ['간단한수정', 7000], DST12: ['심플디자인', 30000], DST13: ['고급디자인', 50000] },   // × 장
    add:   { DST21: ['간단한수정', 6300], DST22: ['컨셉변경', 9000] },                                    // × 종류
    opt:   { DST32: ['마크/로고 따기', 20000], DST38: ['추가수정', 5000], DST39: ['텍스트 변경', 1000], DST36: ['디자인의뢰문의', 100], DST37: ['디자인 신청 후 재주문', 100] }
  };
  var SHIP = { carrier: 'CJ대한통운', base: 3500, note: '기본 1박스 기준. 부피·무게가 큰 주문은 박스 수에 따라 달라질 수 있어 주문 확인 후 안내' };
  var RELEASE = { days: 2, note: '결제·파일 확인 완료일 기준 영업일 2일 후 출고(주말·공휴일 제외)' };

  /* ── 공통 유틸 ─────────────────────────────────────────── */
  var c100 = function (v) { return Math.ceil(v / 100 - 1e-9) * 100; };
  var won = function (n) { return (Math.round(n) || 0).toLocaleString('ko-KR') + '원'; };
  function pct(key) {
    var it = MARGIN.items[key];
    if (it != null && it !== '') return +it;
    if (MARGIN.product != null && MARGIN.product !== '') return +MARGIN.product;
    return +MARGIN.global || 0;
  }
  function sell(cost, key) {           // 원가 → 판매가(마진·정리)
    var m = pct(key); if (!cost) return 0; if (!m) return cost;
    var v = cost * (1 + m / 100), u = MARGIN.round.unit || 1, h = MARGIN.round.how;
    return (h === 'floor' ? Math.floor(v / u - 1e-9) : h === 'round' ? Math.round(v / u) : Math.ceil(v / u - 1e-9)) * u;
  }

  /* 인쇄 작업비 구간 단가 P(hb) */
  function workUnit(hb) {
    if (hb <= 1) return 600 * hb;
    var T = PRINT.workTiers;
    for (var t = 0; t < T.length; t++) if (hb <= T[t].upto) return T[t].add + 30 * Math.ceil(T[t].step * hb - 1e-9);
    return Math.max(PRINT.workFloor100, PRINT.workOver100 * hb);
  }

  /* 원단 배치: 가장 적은 원단 면적(원단폭×길이) → 같으면 좁은 원단 */
  function layout(w, h, Q) {
    var best = null, ors = [[h, w], [w, h]];
    for (var o = 0; o < ors.length; o++) {
      var a = ors[o][0], b = ors[o][1];
      if (a > ROLLS[ROLLS.length - 1].w) continue;
      for (var k = 1; k <= Q && k * a <= ROLLS[ROLLS.length - 1].w; k++) {
        var R = null; for (var r = 0; r < ROLLS.length; r++) if (ROLLS[r].w >= k * a) { R = ROLLS[r]; break; }
        if (!R) break;
        var rows = Math.ceil(Q / k), len = rows * b, area = R.w * len;
        if (!best || area < best.area || (area === best.area && R.w < best.R.w)) best = { a: a, b: b, k: k, R: R, rows: rows, len: len, area: area };
      }
    }
    return best;
  }

  /* ── 검증 ─────────────────────────────────────────────── */
  function validate(i) {
    var e = [], w = +i.w, h = +i.h;
    if (!(w > 0) || !(h > 0)) e.push({ f: 'size', m: '가로·세로 재단 사이즈를 입력해 주세요.' });
    else {
      if (w % 1 || h % 1) e.push({ f: 'size', m: '사이즈는 mm 단위 정수로 입력해 주세요.' });
      if (Math.min(w, h) < SIZE.min) e.push({ f: 'size', m: '최소 사이즈는 30 × 30mm예요.' });
      if (Math.min(w, h) > SIZE.maxShort) e.push({ f: 'size', m: '짧은 변은 최대 1,800mm까지 제작할 수 있어요.' });
      if (Math.max(w, h) > SIZE.maxLong) e.push({ f: 'size', m: '긴 변은 최대 49,100mm까지 제작할 수 있어요.' });
    }
    var q = +i.qty, oc = +i.count || 1;
    if (!(q >= 1) || q % 1) e.push({ f: 'qty', m: '수량을 1장 이상 정수로 입력해 주세요.' });
    if (!(oc >= 1 && oc <= COUNT_MAX) || oc % 1) e.push({ f: 'count', m: '건수는 1~50건이에요.' });
    var ey = i.eyelet, nm = i.namu;
    if (ey && nm) e.push({ f: 'eyelet', m: '각목마감과 아일렛은 함께 선택할 수 없어요.' });
    if (ey && w > 0 && h > 0 && Math.min(w, h) < EYELET.minSide) e.push({ f: 'eyelet', m: '재단사이즈가 100mm 미만이면 아일렛 작업이 어려워요.' });
    if (ey && !(+ey.num >= 1) ) e.push({ f: 'eyelet', m: '아일렛 개수를 선택해 주세요.' });
    if (ey && +ey.num > EYELET.maxDirect) e.push({ f: 'eyelet', m: '아일렛 ' + EYELET.maxDirect + '개 초과는 견적 문의로 안내드려요.', quote: true });
    if (ey && ey.pos === 'manual' && ey.marks && ey.marks.length && ey.marks.length !== +ey.num && ey.num <= 8) e.push({ f: 'eyelet', m: '선택한 위치 수(' + ey.marks.length + '곳)와 아일렛 개수(' + ey.num + '개)가 달라요.' });
    if (nm) {
      if (!NAMU.types[nm.type]) e.push({ f: 'namu', m: '각목마감 종류를 선택해 주세요.' });
      if (w > 0 && h > 0 && NAMU.widths.indexOf(Math.min(w, h)) < 0) e.push({ f: 'namu', m: '각목마감은 짧은 변이 800·900·1,000mm일 때만 제작할 수 있어요.' });
      if (nm.type === 'NAM14' && i.rope) e.push({ f: 'rope', m: '미싱만 선택 시 로프는 함께 선택할 수 없어요.' });
    }
    if (i.rope) {
      if (!ROPE.types[i.rope.type]) e.push({ f: 'rope', m: '로프 종류를 선택해 주세요.' });
      if (ROPE.lengths.indexOf(+i.rope.len) < 0) e.push({ f: 'rope', m: '로프 길이를 선택해 주세요.' });
      if (!(+i.rope.num >= 1 && +i.rope.num <= ROPE.maxNum)) e.push({ f: 'rope', m: '로프 개수를 선택해 주세요.' });
    }
    if (i.qbang && QBANG.price[+i.qbang.num] == null) e.push({ f: 'qbang', m: '큐방 수량을 선택해 주세요.' });
    return e;
  }

  /* ── 본 계산 (화면·장바구니·주문 공통) ─────────────────────── */
  function bannerQuote(input) {
    var i = input || {}, errors = validate(i);
    var out = { ok: !errors.length, errors: errors, input: i, lines: [], detail: {} };
    if (errors.length) return out;
    var w = +i.w, h = +i.h, q = +i.qty, oc = +i.count || 1, Q = q * oc;
    var mc = Math.round(w * h * Q / 10000), m = mc / 100;      // 전체 면적 m²(소수 둘째 자리 반올림)
    var hb = Math.max(1, w * h * q / 1e6);                      // 해배당 면적(건당, 반올림 전)

    // 원단
    var L = layout(w, h, Q);
    var raw = (L.len + FABRIC.margin) * L.R.w / 1e6 * L.R.u;
    var f1 = Math.max(FABRIC.min1, c100(raw));
    var f2 = FABRIC.fixed2[L.R.w] != null ? FABRIC.fixed2[L.R.w] : Math.max(FABRIC.min2, c100(raw));
    var rmat = f1 + f2;

    // 재단
    var slit = STD_WIDTH.indexOf(w) < 0 && STD_WIDTH.indexOf(h) < 0;
    var x = Math.max(L.a, L.b);
    var cutBase = Q === 1 ? CUT.single(x) : c100(CUT.unit(x) * CUT.factor(Q));
    var cutSlit = slit ? CUT.slitPer * Math.ceil(Q * x / CUT.slitLen - 1e-9) : 0;
    var cut = cutBase + cutSlit;

    // 인쇄
    var ink = PRINT.ink * oc;
    var ratio = Math.round(m / hb * 10000) / 10000;              // 전체면적 ÷ 건당면적(소수 4자리)
    var work = Math.max(PRINT.workMin, c100(workUnit(hb) * ratio));
    var profit = c100(m * PRINT.profit), p2 = c100(m * PRINT.p2);
    var printing = profit + p2 + cut + ink + work;

    // 1장 기준 기본 제작금액(같은 사이즈·1장·1건)
    var base1 = i._noBase ? 0 : bannerQuote({ w: w, h: h, qty: 1, count: 1, _noBase: true }).cost.make;

    // 후가공·부속
    var eyelet = 0, namu = 0, rope = 0, qbang = 0;
    if (i.eyelet) {
      var n = +i.eyelet.num, p0 = Math.max(EYELET.min, EYELET.base + EYELET.perHole * 2 * Math.ceil(n / 2));
      eyelet = c100(Q * p0 * Math.max(EYELET.qtyDiscFloor, 1 - EYELET.qtyDisc * q));
    }
    if (i.namu) namu = NAMU.types[i.namu.type].price * Q;
    if (i.rope) rope = ROPE.price[i.rope.type][+i.rope.len][+i.rope.num - 1];
    if (i.qbang) qbang = QBANG.price[+i.qbang.num];

    var cost = { material: rmat, printing: printing, make: rmat + printing, eyelet: eyelet, namu: namu, rope: rope, qbang: qbang };
    cost.options = eyelet + namu + rope + qbang;
    cost.supply = cost.make + cost.options;

    var S = {
      material: sell(rmat, 'material'), printing: sell(printing, 'printing'),
      eyelet: sell(eyelet, 'eyelet'), namu: sell(namu, 'namu'), rope: sell(rope, 'rope'), qbang: sell(qbang, 'qbang')
    };
    S.make = S.material + S.printing;
    S.base1 = i._noBase ? 0 : sell(base1, 'printing');
    S.options = S.eyelet + S.namu + S.rope + S.qbang;
    S.supply = Math.max(MIN_ORDER, S.make + S.options);
    S.vat = Math.floor(S.supply * VAT_RATE);
    S.total = S.supply + S.vat;

    out.cost = cost; out.sale = S;
    out.detail = { area: m, perCountArea: hb, layout: { rollWidth: L.R.w, lanes: L.k, rows: L.rows, length: L.len, slit: slit },
      fabric1: f1, fabric2: f2, cut: cut, cutBase: cutBase, cutSlit: cutSlit, ink: ink, work: work, profit: profit, print2: p2, Q: Q,
      approx: [] };
    return out;
  }

  function designQuote(d) {
    d = d || {}; var lines = [], sum = 0;
    if (d.front && DESIGN.front[d.front]) { var c = Math.max(1, +d.frontCount || 1), a = DESIGN.front[d.front][1] * c; lines.push(['디자인난이도 · ' + DESIGN.front[d.front][0] + ' × ' + c + '장', a]); sum += a; }
    if (d.add && DESIGN.add[d.add]) { var c2 = Math.max(1, +d.addCount || 1), a2 = DESIGN.add[d.add][1] * c2; lines.push(['추가편집 · ' + DESIGN.add[d.add][0] + ' × ' + c2 + '종류', a2]); sum += a2; }
    (d.opts || []).forEach(function (o) { if (DESIGN.opt[o.k]) { var c3 = Math.max(1, +o.count || 1), a3 = DESIGN.opt[o.k][1] * c3; lines.push(['옵션 · ' + DESIGN.opt[o.k][0] + ' × ' + c3, a3]); sum += a3; } });
    var supply = sell(sum, 'design'), vat = Math.floor(supply * VAT_RATE);
    return { ok: sum > 0, lines: lines, cost: sum, supply: supply, vat: vat, total: supply + vat, errors: sum > 0 ? [] : [{ f: 'design', m: '디자인난이도 또는 옵션을 선택해 주세요.' }] };
  }

  var API = {
    MARGIN: MARGIN, VAT_RATE: VAT_RATE, MIN_ORDER: MIN_ORDER, SIZE: SIZE, QTY_LIST: QTY_LIST, COUNT_MAX: COUNT_MAX,
    SMALL_SIZE: SMALL_SIZE, MATERIAL: MATERIAL, INK: INK, ROLLS: ROLLS, FABRIC: FABRIC, STD_WIDTH: STD_WIDTH,
    PRINT: PRINT, CUT: CUT, EYELET: EYELET, NAMU: NAMU, ROPE: ROPE, QBANG: QBANG, DESIGN: DESIGN, SHIP: SHIP, RELEASE: RELEASE,
    quote: bannerQuote, designQuote: designQuote, validate: validate, layout: layout, won: won,
    SOURCE: { site: '애드피아몰 일반 현수막(goods2019/55)', checked: '2026-12-04', method: '견적 API 실측 약 9,000회 + 화면 옵션·제약 조건 확인' }
  };
  root.BANNER = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
