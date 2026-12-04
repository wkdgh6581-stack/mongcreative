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
  var STD_WIDTH = [500, 600, 700, 800, 900, 1000, 1100, 1200];   // 원단폭 그대로 쓰는 규격 폭(폭 재단 없음)

  /* ── 4. 인쇄비 ──────────────────────────────────────────── */
  var PRINT = {
    profit: 500,       // 인쇄비수익 = 100원 올림(면적 m² × 500)
    p2: 300,           // 인쇄비2   = 100원 올림(면적 m² × 300)
    ink: 500,          // 잉크비: 건(디자인)당 500원
    // 인쇄 작업비(면적 구간별 단가): 0.01m² 단위 계단표. 아래 면적(×100)에 도달할 때마다 100원씩 증가, 시작값 500원
    workStart: 500,
    workJumps: [84,101,117,134,156,173,189,212,228,245,267,284,301,323,339,356,378,395,412,434,451,467,489,506,523,545,562,578,601,617,634,656,673,689,712,728,745,767,784,801,823,839,856,878,895,912,934,951,967,989,1007,1026,1051,1069,1088,1113,1132,1151,1176,1194,1213,1238,1257,1276,1301,1319,1338,1363,1382,1401,1426,1444,1463,1488,1507,1526,1551,1569,1588,1613,1632,1651,1676,1694,1713,1738,1757,1776,1801,1819,1838,1863,1882,1901,1926,1944,1963,1988,2007,2026,2051,2069,2088,2113,2132,2151,2176,2194,2213,2238,2257,2276,2301,2319,2338,2363,2382,2401,2426,2444,2463,2488,2507,2526,2551,2569,2588,2613,2632,2651,2676,2694,2713,2738,2757,2776,2801,2819,2838,2863,2882,2901,2926,2944,2963,2988,3008,3029,3058,3079,3101,3129,3151,3172,3201,3222,3243,3272,3293,3315,3343,3365,3386,3415,3436,3458,3486,3508,3529,3558,3579,3601,3629,3651,3672,3701,3722,3743,3772,3793,3815,3843,3865,3886,3915,3936,3958,3986,4008,4029,4058,4079,4101,4129,4151,4172,4201,4222,4243,4272,4293,4315,4343,4365,4386,4415,4436,4458,4486,4508,4529,4558,4579,4601,4629,4651,4672,4701,4722,4743,4772,4793,4815,4843,4865,4886,4915,4936,4958,4986,5009,5034,5067,5092,5117,5151,5176,5201,5234,5259,5284,5317,5342,5367,5401,5426,5451,5484,5509,5534,5567,5592,5617,5651,5676,5701,5734,5759,5784,5817,5842,5867,5901,5926,5951,5984,6009,6034,6067,6092,6117,6151,6176,6201,6234,6259,6284,6317,6342,6367,6401,6426,6451,6484,6509,6534,6567,6592,6617,6651,6676,6701,6734,6759,6784,6817,6842,6867,6901,6926,6951,6984,7009,7034,7067,7092,7117,7151,7176,7201,7234,7259,7284,7317,7342,7367,7401,7426,7451,7484,7509,7534,7567,7592,7617,7651,7676,7701,7734,7759,7784,7817,7842,7867,7901,7926,7951,7984,8009,8034,8067,8092,8117,8151,8176,8201,8234,8259,8284,8317,8342,8367,8401,8426,8451,8484,8509,8534,8567,8592,8617,8651,8676,8701,8734,8759,8784,8817,8842,8867,8901,8926,8951,8984,9009,9034,9067,9092,9117,9151,9176,9201,9234,9259,9284,9317,9342,9367,9401,9426,9451,9484,9509,9534,9567,9592,9617,9651,9676,9701,9734,9759,9784,9817,9842,9867,9901,9926,9951,9984],
    workCap100: 41500, // 100m² 이상: max(41,500원, 100원 올림(m² × 300))
    workOver100: 300
  };

  /* ── 5. 재단비 ──────────────────────────────────────────── */
  var CUT = {
    slitPer: 1000, slitLen: 2500,        // 폭 재단(규격 폭이 아니거나 여러 줄 배치): 1,000원 × 올림(배치줄수×원단길이/2,500mm)
    // 1장: h(x) — x = max(길이방향, 폭방향) mm
    single: function (x) {
      if (x < 2150) return 400 + 100 * Math.floor((x - 400) / 250);
      if (x < 2700) return 1100;
      return Math.min(1900, 1200 + 100 * Math.floor((x - 2700) / 1000));
    },
    // 2장 이상: 100원 올림(u(x) × f(총수량))
    unit: function (x) {
      if (x < 2300) return Math.floor(Math.max(1000, 2 * x + 800) / 100) * 100;
      return Math.min(9300, 5400 + 100 * Math.floor((x - 2300) / 200));
    },
    factor: function (Q) {
      if (Q >= 300) return 7 * Math.floor(Q / 100) + 40;   // 300장 이상: 100장 단위
      if (Q >= 15) return Math.floor(Q / 5) + 1;             // 15~299장: 5장 단위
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

  /* 인쇄 작업비 F(면적) — 1건은 계단표 그대로, 여러 건은 건당 면적으로 단가를 정해 전체 면적에 적용 */
  var JUMPS = PRINT.workJumps;
  function workStep(mc) {               // mc = 면적×100(정수)
    if (mc >= 10000) return Math.max(PRINT.workCap100, c100(mc / 100 * PRINT.workOver100));
    var lo = 0, hi = JUMPS.length;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (JUMPS[mid] <= mc) lo = mid + 1; else hi = mid; }
    return PRINT.workStart + 100 * lo;
  }
  function workRaw(hb) {                // 계단표 경계로 추정한 연속 함수(건수 2 이상에서만 사용)
    var mc = hb * 100;
    if (mc >= 10000) return Math.max(PRINT.workCap100 / hb, PRINT.workOver100) * hb;
    if (mc < JUMPS[0]) return PRINT.workStart;
    var i = 0; while (i < JUMPS.length - 1 && JUMPS[i + 1] <= mc) i++;
    var x0 = JUMPS[i], y0 = PRINT.workStart + 100 * i;
    var x1 = JUMPS[i + 1] || 10000, y1 = i + 1 < JUMPS.length ? y0 + 100 : PRINT.workCap100;
    return y0 + (y1 - y0) * (mc - x0) / (x1 - x0);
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
    var mc = Math.round(w * h * Q / 10000), m = mc / 100;      // 면적 m²(소수 둘째 자리 반올림)
    var hb = Math.max(1, m / oc);

    // 원단
    var L = layout(w, h, Q);
    var raw = (L.len + FABRIC.margin) * L.R.w / 1e6 * L.R.u;
    var f1 = Math.max(FABRIC.min1, c100(raw));
    var f2 = FABRIC.fixed2[L.R.w] != null ? FABRIC.fixed2[L.R.w] : Math.max(FABRIC.min2, c100(raw));
    var rmat = f1 + f2;

    // 재단
    var slit = !(L.k === 1 && L.a === L.R.w && STD_WIDTH.indexOf(L.R.w) >= 0);
    var x = Math.max(L.a, L.b);
    var cutBase = Q === 1 ? CUT.single(x) : c100(CUT.unit(x) * CUT.factor(Q));
    var cutSlit = slit ? CUT.slitPer * Math.ceil(L.k * L.len / CUT.slitLen - 1e-9) : 0;
    var cut = cutBase + cutSlit;

    // 인쇄
    var ink = PRINT.ink * oc;
    var work = oc === 1 ? workStep(mc) : c100(m * workRaw(hb) / hb);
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
      approx: oc > 1 ? ['건수 2건 이상일 때 인쇄 작업비는 건당 면적 구간 단가를 보간해 계산 — 드물게 100원 차이 가능'] : [] };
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
