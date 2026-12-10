/*!
 * Mong 롤스티커 가격 데이터·계산 모듈 — roll-sticker-pricing.js
 * ------------------------------------------------------------------
 * 출처: 와우프레스 롤스티커 주문 페이지 https://wowpress.co.kr/ordr/prod/dets?ProdNo=40006
 *       규격×용지×풀림방향×수량 단가(인쇄비)를 주문 화면 견적(jobqty9/jobcost9)으로 실측 — 확인일 2026-12-10 (비회원 일반 판매가)
 * 제외: 자유형(비규격·사이즈 직접 입력). 자유형에서만 고를 수 있던 용지(유광·무광 아트지, 리무벌아트지, 투명·은광·은무 데드롱),
 *       3,000~10,000매 수량, '단면 칼라+백색' 인쇄는 기본 규격에서 선택할 수 없어 온라인 주문 대상에서 뺐다(문의로 접수).
 * 가격 계산(와우프레스와 동일):
 *   인쇄비   = 단가표[규격][용지][수량] × 건수          (풀림방향은 가격에 영향 없음 — 8가지 모두 실측 동일)
 *   부자재비 = 롤스티커 디스펜서 19,000원 × 디스펜서 수량 (건수와 무관)
 *   공급가   = 인쇄비 + 부자재비 (+ 후가공비: 이 상품은 후가공 없음)
 *   부가세   = 공급가 × 10% (원 미만 절사) · 결제금액 = 공급가 + 부가세 · 택배비는 별도(주문서에서 합산)
 *
 * ▣ 가격 바꾸는 법 — 이 파일만 고치면 상품 페이지·장바구니 금액이 함께 바뀜
 *   ※ '가격 인상률'은 원가(와우프레스 가격) 대비 몇 % 올릴지이고, '매출총이익률'(판매가 대비 이익 비율)과 다릅니다.
 *      예) 인상률 25% → 원가 100,000원 판매가 125,000원 → 매출총이익률 20%
 *   1) 전체 일괄:        PRICE_POLICY.markupPct = 10
 *   2) 소재만:           PRICE_POLICY.paperPct.yupo = 5          (art 아트지(무코팅) / yupo 유포지)
 *   3) 모양만:           PRICE_POLICY.shapePct.circle = 3        (square 정사각형 / rect 직사각형 / circle 원형)
 *   4) 규격만:           PRICE_POLICY.sizePct['60x60'] = 2
 *   5) 수량 구간만:      PRICE_POLICY.qtyRules = [{ from: 2000, to: 2000, pct: -3 }]
 *   6) 부자재(디스펜서): ADDONS.dispenser.price = 19000
 *   7) 개별 판매가 지정: PRICE_POLICY.fixed = [{ size:'60x60', paper:'art', qty:1000, price:85000 }]   (1건 인쇄비)
 *   8) 정리 단위:        PRICE_POLICY.round = { unit: 100, how: 'ceil' }
 */
(function (root) {
  'use strict';
  var SOURCE = { site: '와우프레스 롤스티커 ProdNo=40006', checked: '2026-12-10', method: '주문 화면 견적 실측(규격 6 × 용지 2 × 풀림방향 8 × 수량 2), 비회원 일반가' };
  var PRICE_POLICY = { markupPct: 0, paperPct: {}, shapePct: {}, sizePct: {}, qtyRules: [], fixed: [], round: { unit: 100, how: 'ceil' }, targetMarginPct: null };
  var VAT_RATE = 0.10, MIN_ORDER = 0;
  var CONTACT = { tel: '' };   // 대표번호 미등록 — 등록하면 '전화 상담' 버튼이 전화 연결로 바뀜

  var PRODUCT = { name: '롤스티커', print: { method: '롤 라벨 인쇄', color: '단면 칼라' }, bleed: 3 };
  var SHAPES = {
    square: { name: '정사각형', sizes: ['60x60', '70x70'] },
    rect:   { name: '직사각형', sizes: ['100x50', '50x100'] },
    circle: { name: '원형',     sizes: ['55x55', '70x70c'] }
  };
  var SIZES = {   // 기본 규격만 (자유형·비규격 없음)
    '60x60':  { shape: 'square', label: '정사각형 60 × 60', w: 60, h: 60, kgPer1000: 0.288 },
    '70x70':  { shape: 'square', label: '정사각형 70 × 70', w: 70, h: 70, kgPer1000: 0.392 },
    '100x50': { shape: 'rect',   label: '직사각형 100 × 50 (가로)', w: 100, h: 50, kgPer1000: 0.4 },
    '50x100': { shape: 'rect',   label: '직사각형 50 × 100 (세로)', w: 50, h: 100, kgPer1000: 0.4 },
    '55x55':  { shape: 'circle', label: '원형 지름 55', w: 55, h: 55, kgPer1000: 0.242 },
    '70x70c': { shape: 'circle', label: '원형 지름 70', w: 70, h: 70, kgPer1000: 0.392 }
  };
  var PAPERS = {
    art:  { name: '아트지(무코팅)', gram: '80g', desc: '면이 곱고 색 표현이 좋은 가장 기본적인 종이 스티커예요. 코팅이 없어 볼펜으로 쓰기도 좋아요.', use: '제품 라벨, 식품 포장, 가격표', adhesive: '일반 접착(후지 파란색)' },
    yupo: { name: '유포지', gram: '80g', desc: '합성지라 잘 찢어지지 않고 물에 젖지 않아요. 색이 선명하고 깔끔해요. (롤스티커는 코팅 없음)', use: '냉장·음료 용기, 물기 있는 포장, 오래 쓰는 라벨', adhesive: '일반 접착(후지 파란색)' }
  };
  var COLORS = { c4: { name: '단면 칼라', available: true }, c4w: { name: '단면 칼라+백색', available: false, note: '기본 규격에서는 선택 가능한 용지가 없어요(투명·은색 데드롱 등 자유형 전용). 문의로 상담해 주세요.' } };
  var UNWIND = {   // 풀림방향(옵션) — 가격 영향 없음
    rows: { 1: '1열', 2: '2열' },
    dirs: { down: '아래쪽풀림', up: '윗쪽풀림', left: '왼쪽풀림', right: '오른쪽풀림' },
    order: ['1-down', '1-up', '1-left', '1-right', '2-down', '2-up', '2-left', '2-right']
  };
  var QTYS = [1000, 2000];
  var COUNT = { min: 1, max: 1000 };
  // 단가표: [규격][용지] = [1,000매, 2,000매] 1건 인쇄비(부가세 별도)
  var TABLE = {
    '60x60':  { art: [90000, 117100], yupo: [128200, 163400] },
    '70x70':  { art: [90000, 122900], yupo: [141200, 175700] },
    '100x50': { art: [93600, 128600], yupo: [145400, 181000] },
    '50x100': { art: [93600, 128600], yupo: [145400, 181000] },
    '55x55':  { art: [90000, 112300], yupo: [121000, 154300] },
    '70x70c': { art: [90000, 122900], yupo: [141200, 175700] }
  };
  var ADDONS = { dispenser: { name: '롤스티커 디스펜서', price: 19000, max: 50, unit: '개', desc: '롤을 끼워 한 장씩 쉽게 떼어 쓰는 거치형 도구. 디스펜서와 함께 쓸 때는 작업 메모에 “500매 묶음 요청”을 적어 주세요.' } };
  var FINISHING = {};   // 이 상품은 별도 후가공 없음
  var SHIP = { base: 2700, boxKg: 20, note: '택배 2,700원부터(박스 수에 따라 추가). 제주·산간 +3,000원, 도서 +5,000원. 박스 기준 무게 20kg은 실측(28.8kg→2박스, 576kg→29박스) 기반 추정값.' };
  var RELEASE = { days: 5, cutoff: '15:00', note: '출고일 5박6일(접수부터 생산 완료까지, 토·일·공휴일 제외) · 접수 마감 월~금 15:00' };

  function rnd(v) { var u = PRICE_POLICY.round.unit || 1, h = PRICE_POLICY.round.how; return (h === 'floor' ? Math.floor(v / u - 1e-9) : h === 'round' ? Math.round(v / u) : Math.ceil(v / u - 1e-9)) * u; }
  function work(sizeKey) { var s = SIZES[sizeKey]; return [s.w + PRODUCT.bleed, s.h + PRODUCT.bleed]; }
  function validate(i) {
    var e = [], s = SIZES[i.size];
    if (!SHAPES[i.shape]) e.push({ f: 'shape', m: '스티커 모양을 선택해 주세요.' });
    if (!s) e.push({ f: 'size', m: '기본 규격을 선택해 주세요. 다른 사이즈는 전화·문의로 상담해 드려요.' });
    else if (s.shape !== i.shape) e.push({ f: 'size', m: '선택한 모양에 맞는 규격을 골라 주세요.' });
    if (i.custom || i.w || i.h || i.size === 'free') e.push({ f: 'size', m: '자유형(비규격) 주문은 받지 않아요. 전화·문의로 상담해 주세요.' });
    if (UNWIND.order.indexOf(i.unwind) < 0) e.push({ f: 'unwind', m: '풀림방향을 선택해 주세요.' });
    if (!COLORS[i.color] || !COLORS[i.color].available) e.push({ f: 'color', m: '선택한 인쇄도수는 기본 규격으로 주문할 수 없어요.' });
    if (!PAPERS[i.paper]) e.push({ f: 'paper', m: '용지를 선택해 주세요.' });
    if (QTYS.indexOf(+i.qty) < 0) e.push({ f: 'qty', m: '수량은 1,000매 또는 2,000매예요.' });
    var c = +i.count; if (!(c >= COUNT.min && c <= COUNT.max) || c % 1) e.push({ f: 'count', m: '건수는 1~1,000건이에요.' });
    var d = +(i.dispenser || 0); if (!(d >= 0 && d <= ADDONS.dispenser.max) || d % 1) e.push({ f: 'dispenser', m: '디스펜서 수량은 0~50개예요.' });
    return e;
  }
  function sale(cost, i) {
    var fx = null; PRICE_POLICY.fixed.forEach(function (f) { if ((!f.size || f.size === i.size) && (!f.paper || f.paper === i.paper) && (!f.qty || f.qty === +i.qty)) fx = f.price; });
    if (fx != null) return fx;
    var pct = (+PRICE_POLICY.markupPct || 0) + (+(PRICE_POLICY.paperPct[i.paper] || 0)) + (+(PRICE_POLICY.shapePct[i.shape] || 0)) + (+(PRICE_POLICY.sizePct[i.size] || 0));
    PRICE_POLICY.qtyRules.forEach(function (r) { if (+i.qty >= (r.from || 0) && +i.qty <= (r.to || Infinity)) pct += +r.pct || 0; });
    return pct ? rnd(cost * (1 + pct / 100)) : cost;
  }
  function quote(input) {
    var i = input || {}, errors = validate(i), out = { ok: !errors.length, errors: errors, input: i };
    if (errors.length) return out;
    var cost1 = TABLE[i.size][i.paper][QTYS.indexOf(+i.qty)], unit = sale(cost1, i), cnt = +i.count, nd = +(i.dispenser || 0);
    var print = unit * cnt, addon = ADDONS.dispenser.price * nd, fin = 0;
    var supply = Math.max(MIN_ORDER, print + addon + fin), vat = Math.floor(supply * VAT_RATE), total = supply + vat;
    var weight = +(SIZES[i.size].kgPer1000 * +i.qty / 1000 * cnt).toFixed(3), boxes = Math.max(1, Math.ceil(weight / SHIP.boxKg - 1e-9));
    var uw = i.unwind.split('-');
    out.price = { cost1: cost1, unit: unit, count: cnt, print: print, coat: 0, finishing: fin, addon: addon, dispenser: nd, supply: supply, vat: vat, total: total, weight: weight, boxes: boxes, ship: SHIP.base * boxes, exitDays: RELEASE.days };
    out.spec = { shape: SHAPES[i.shape].name, size: SIZES[i.size].label + ' mm', cut: SIZES[i.size].w + ' × ' + SIZES[i.size].h + ' mm', work: work(i.size).join(' × ') + ' mm',
      paper: PAPERS[i.paper].name + ' ' + PAPERS[i.paper].gram, color: COLORS[i.color].name, unwind: UNWIND.rows[uw[0]] + '_' + UNWIND.dirs[uw[1]] };
    return out;
  }
  function releaseDate(days, now) {
    var d = now ? new Date(now) : new Date(), wd = d.getDay(), hm = d.getHours() * 60 + d.getMinutes(), start = new Date(d);
    if (wd === 0 || wd === 6 || hm >= 15 * 60) { do { start.setDate(start.getDate() + 1) } while (start.getDay() === 0 || start.getDay() === 6); }
    var n = 0, r = new Date(start); while (n < days) { r.setDate(r.getDate() + 1); if (r.getDay() && r.getDay() < 6) n++; }
    return r;
  }
  var API = { SOURCE: SOURCE, PRICE_POLICY: PRICE_POLICY, VAT_RATE: VAT_RATE, MIN_ORDER: MIN_ORDER, CONTACT: CONTACT, PRODUCT: PRODUCT, SHAPES: SHAPES, SIZES: SIZES, PAPERS: PAPERS, COLORS: COLORS,
    UNWIND: UNWIND, QTYS: QTYS, COUNT: COUNT, TABLE: TABLE, ADDONS: ADDONS, FINISHING: FINISHING, SHIP: SHIP, RELEASE: RELEASE, work: work, validate: validate, quote: quote, releaseDate: releaseDate };
  root.ROLLSTICKER = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
