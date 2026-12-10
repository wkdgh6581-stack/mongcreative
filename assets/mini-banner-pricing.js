/*!
 * Mong 미니배너 가격 데이터·계산 모듈 — mini-banner-pricing.js
 * ------------------------------------------------------------------
 * 출처: 배너다 미니배너 주문 페이지 https://www.bannerda.com/goods/goods_view.php?goodsNo=1000002176
 *       단계형 옵션(사이즈 → 코팅방법 → 배너 거치대및 마감 → 거치대종류) 전체 경로·옵션가·배송 단위를 실측 — 확인일 2026-12-10
 *       (2026-12-05 X배너 작업 때 수집한 값과 18개 경로 모두 동일함을 다시 확인)
 * 가격 기준: 배너다 일반 판매가(부가세 포함, 회원·쿠폰·이벤트 할인 미적용)
 *   1개 단가   = 상품 기본가 2,200원 + 선택 옵션가(사이즈·코팅·마감·거치대 조합별 1개 금액)
 *   상품금액   = 1개 단가 × 주문수량                         (수량 할인 없음 — 수량에 정비례)
 *   택배비     = 4,500원 × 박스 수,  박스 수 = floor(수량 ÷ 100) + 1   (배너다 실측: 1~99개 1박스, 100~199개 2박스 …)
 *   디자인비   = 샘플 디자인 10,000원(Mong 샘플 준비 전이라 주문 불가) / 맞춤 디자인(샘플문구수정 10,000·디자인편집 30,000) × 디자인 수량
 *   총 금액    = 상품금액 + 택배비 + 디자인비   (모두 부가세 포함가 — 부가세를 다시 더하지 않음)
 *   공급가액·부가세는 총 금액에서 거꾸로 나눠 표시(공급가 = 반올림(총액 ÷ 1.1))
 * 무료 마감: '출력물+거치대세트'는 금속링(사방타공) 마감이 옵션가에 포함 — 마감비를 따로 더하지 않음
 *
 * ▣ 판매가 바꾸는 법 (이 파일만 고치면 상품 페이지·견적·장바구니가 함께 바뀜)
 *   ※ '인상률'은 원가(배너다 가격) 대비 몇 % 올릴지입니다.
 *   1) 전체 일괄 인상:          PRICE_POLICY.globalPct = 10
 *   2) 사이즈만:                PRICE_POLICY.sizePct['18x42'] = 5            (키: SIZES 의 id)
 *   3) 코팅만:                  PRICE_POLICY.coatAdd.gloss = 200            (1개당 원, + 또는 −)
 *   4) 마감만:                  PRICE_POLICY.finishAdd.cut = 100
 *   5) 거치대 구성만:           PRICE_POLICY.standAdd.set = 500
 *   6) 개별 판매가 직접 지정:   PRICE_POLICY.fixed = [{ size:'a4', coat:'matte', finish:'eyelet', stand:'set', unit:6000 }]   (1개 단가)
 *   7) 디자인 의뢰 비용:        DESIGN.custom.types.editDesign[1] = 30000
 *   8) 택배비:                  SHIP.perBox = 4500 / SHIP.boxUnit = 100
 *   9) 인상 후 금액 정리:       PRICE_POLICY.round = { unit: 10, how: 'ceil' }
 */
(function (root) {
  'use strict';
  var SOURCE = { site: '배너다(bannerda.com) 미니배너 goodsNo=1000002176', checked: '2026-12-10', method: '단계형 옵션 18개 경로 실측 + 수량 1·2·99·100·101·199·200·250개 총액 대조' };
  var PRICE_POLICY = { globalPct: 0, sizePct: {}, coatAdd: {}, finishAdd: {}, standAdd: {}, fixed: [], round: { unit: 10, how: 'ceil' } };
  var VAT_RATE = 0.10;
  var BASE = 2200;                         // 상품 기본가(1개)
  var QTY = { min: 1, max: 9999 };

  var PRODUCT = { name: '미니배너', kind: '미니배너', material: null,   // 배너다 상세에 재질 표기 없음 → 임의로 적지 않음
    feature: '조립이 필요 없는 일체형 탁상용 배너 거치대' };
  var SIZES = {
    '15x30': { name: '15cm x 30cm',     w: 15, h: 30,   label: '가로 15 × 세로 30 cm', stand: '크롬(은색) 일체형 탁상 거치대' },
    '18x42': { name: '18cm x 42cm',     w: 18, h: 42,   label: '가로 18 × 세로 42 cm', stand: '투명 일체형 탁상 거치대' },
    'a4':    { name: '21cm x 30cm(A4)', w: 21, h: 29.7, label: '가로 21 × 세로 29.7 cm (A4)', stand: null }   // A4 거치대 형태는 상세 미표기
  };
  var COATS = {
    matte: { name: '무광', desc: '빛 반사가 적어 조명 아래서도 글자가 잘 읽히고 차분해 보여요.' },
    gloss: { name: '유광', desc: '광택이 있어 사진·색이 선명하고 생동감 있게 보여요.' }
  };
  var FINISHES = {
    eyelet: { name: '사방타공', desc: '네 모서리에 구멍을 뚫어 탁상 거치대 고리에 걸 수 있게 마감해요.' },
    cut:    { name: '정재단',   desc: '구멍 없이 사이즈대로 깔끔하게 자르기만 해요(거치대에 걸 수 없음).' }
  };
  var STANDS = {
    only: { name: '출력물만',          desc: '출력물만 받아요. 거치대를 이미 갖고 있을 때 골라요.' },
    set:  { name: '출력물+거치대세트', desc: '탁상 거치대와 출력물을 함께 받아요. 금속링 마감 무료.' }
  };
  // 옵션 조합표: [사이즈, 코팅, 마감, 거치대, 1개 옵션가]  — 정재단은 '출력물만'만 가능(배너다와 동일)
  var ROWS = [
    ['15x30', 'matte', 'eyelet', 'only', 1100], ['15x30', 'matte', 'eyelet', 'set', 2200], ['15x30', 'matte', 'cut', 'only', 1100],
    ['15x30', 'gloss', 'eyelet', 'only', 1650], ['15x30', 'gloss', 'eyelet', 'set', 2200], ['15x30', 'gloss', 'cut', 'only', 1650],
    ['18x42', 'matte', 'eyelet', 'only', 1650], ['18x42', 'matte', 'eyelet', 'set', 2750], ['18x42', 'matte', 'cut', 'only', 1650],
    ['18x42', 'gloss', 'eyelet', 'only', 2200], ['18x42', 'gloss', 'eyelet', 'set', 3300], ['18x42', 'gloss', 'cut', 'only', 2200],
    ['a4', 'matte', 'eyelet', 'only', 2200], ['a4', 'matte', 'eyelet', 'set', 3300], ['a4', 'matte', 'cut', 'only', 2200],
    ['a4', 'gloss', 'eyelet', 'only', 2750], ['a4', 'gloss', 'eyelet', 'set', 3850], ['a4', 'gloss', 'cut', 'only', 2750]
  ];
  var LEVELS = ['size', 'coat', 'finish', 'stand'];
  var DESIGN = {
    sample: { name: '샘플 디자인 신청', price: 10000, available: false,
      note: '샘플 중에서 골라 문구만 입력하는 방식(배너다 추가 비용 10,000원). Mong 자체 샘플 디자인이 아직 없어 주문을 받지 않아요.' },
    custom: { name: '맞춤 디자인 의뢰',
      types: { editText: ['샘플문구수정', 10000, '기존 파일 제공 · 문구만 수정'], editDesign: ['디자인편집', 30000, '기존 파일 제공 · 문구·이미지·로고 간편 수정'] },
      note: '디자인 시안은 상품 수량과 관계없이 디자인 수량만큼 만들어요. 수정 최대 3회, 원본 파일 미제공, 작업 기간 평균 1~2일.' },
    upload: { name: '고객 디자인 파일 업로드', price: 0 }
  };
  var SHIP = { perBox: 4500, boxUnit: 100, methods: { delivery: '택배', quick: '퀵서비스', visit: '방문수령' },
    note: '택배 4,500원 × 박스 수(100개 단위). 퀵서비스는 착불(별도 결제), 방문수령은 배송비 없음. 도서산간·제주는 별도 안내.' };

  function rnd(v) { var u = PRICE_POLICY.round.unit || 1, h = PRICE_POLICY.round.how; return (h === 'floor' ? Math.floor(v / u - 1e-9) : h === 'round' ? Math.round(v / u) : Math.ceil(v / u - 1e-9)) * u; }
  function choices(sel, level) {
    var idx = LEVELS.indexOf(level), out = [];
    ROWS.forEach(function (r) { for (var i = 0; i < idx; i++) if (sel[LEVELS[i]] !== r[i]) return; if (out.indexOf(r[idx]) < 0) out.push(r[idx]); });
    return out;
  }
  function findRow(s) { for (var i = 0; i < ROWS.length; i++) { var r = ROWS[i]; if (r[0] === s.size && r[1] === s.coat && r[2] === s.finish && r[3] === s.stand) return r; } return null; }
  function normalize(input) {    // 상위 옵션이 바뀌면 맞지 않는 하위 옵션을 첫 값으로
    var sel = {}, changed = [];
    LEVELS.forEach(function (L) { var c = choices(sel, L); if (c.indexOf(input[L]) >= 0) sel[L] = input[L]; else { if (input[L]) changed.push(L); sel[L] = c[0]; } });
    return { sel: sel, changed: changed };
  }
  function boxes(q) { return Math.floor(q / SHIP.boxUnit) + 1; }
  function validate(i) {
    var e = [];
    if (!SIZES[i.size]) e.push({ f: 'size', m: '사이즈를 선택해 주세요.' });
    if (!COATS[i.coat]) e.push({ f: 'coat', m: '코팅 방법을 선택해 주세요.' });
    if (!FINISHES[i.finish]) e.push({ f: 'finish', m: '거치대 및 마감을 선택해 주세요.' });
    if (!STANDS[i.stand]) e.push({ f: 'stand', m: '거치대 종류를 선택해 주세요.' });
    if (!e.length && !findRow(i)) e.push({ f: 'stand', m: '선택한 옵션 조합은 제작할 수 없어요. (정재단은 출력물만 주문할 수 있어요)' });
    var q = +i.qty; if (!(q >= QTY.min) || q % 1 || q > QTY.max) e.push({ f: 'qty', m: '주문수량은 1~9,999개 사이 정수로 입력해 주세요.' });
    var d = i.design;
    if (!d || !d.mode || !DESIGN[d.mode]) e.push({ f: 'design', m: '디자인 방법을 선택해 주세요.' });
    else if (d.mode === 'sample' && !DESIGN.sample.available) e.push({ f: 'design', m: '샘플 디자인 신청은 준비 중이에요. 맞춤 디자인 의뢰 또는 파일 업로드를 선택해 주세요.' });
    else if (d.mode === 'custom' && (!DESIGN.custom.types[d.type] || !(+d.count >= 1) || (+d.count) % 1)) e.push({ f: 'design', m: '맞춤 디자인 종류와 수량을 확인해 주세요.' });
    if (i.ship && !SHIP.methods[i.ship]) e.push({ f: 'ship', m: '배송 방법을 선택해 주세요.' });
    return e;
  }
  function quote(input) {
    var i = input || {}, errors = validate(i), out = { ok: !errors.length, errors: errors, input: i };
    var r = findRow(i); if (!r || errors.some(function (e) { return e.f !== 'design' && e.f !== 'qty'; })) { out.ok = false; return out; }
    var q = +i.qty || 0, raw = BASE + r[4], unit = raw, fx = null;
    PRICE_POLICY.fixed.forEach(function (f) { if ((!f.size || f.size === r[0]) && (!f.coat || f.coat === r[1]) && (!f.finish || f.finish === r[2]) && (!f.stand || f.stand === r[3])) fx = f.unit; });
    if (fx != null) unit = fx;
    else {
      var pct = (+PRICE_POLICY.globalPct || 0) + (+(PRICE_POLICY.sizePct[r[0]] || 0));
      var add = (+(PRICE_POLICY.coatAdd[r[1]] || 0)) + (+(PRICE_POLICY.finishAdd[r[2]] || 0)) + (+(PRICE_POLICY.standAdd[r[3]] || 0));
      if (pct || add) unit = rnd(raw * (1 + pct / 100) + add);
    }
    // 금액 구성(표시용): 기본 출력물(사이즈·무광·출력물만) / 코팅 추가 / 거치대 추가 / 마감 추가 — 합계는 항상 1개 단가와 같음
    var basic = findRow({ size: r[0], coat: 'matte', finish: 'eyelet', stand: 'only' })[4], glossRow = findRow({ size: r[0], coat: r[1], finish: 'eyelet', stand: 'only' })[4];
    var coatAdd = glossRow - basic, standAdd = r[3] === 'set' ? r[4] - glossRow : 0, finishAdd = r[2] === 'cut' ? r[4] - glossRow : 0;
    var policyAdd = unit - raw;   // 인상률·고정가로 생긴 차액
    var goods = unit * q, nbox = boxes(q), ship = (i.ship || 'delivery') === 'delivery' ? SHIP.perBox * nbox : 0;
    var d = i.design || {}, design = 0, designLabel = '';
    if (d.mode === 'sample') { design = DESIGN.sample.price; designLabel = DESIGN.sample.name; }
    else if (d.mode === 'custom' && DESIGN.custom.types[d.type]) { var c = Math.max(1, +d.count || 1); design = DESIGN.custom.types[d.type][1] * c; designLabel = DESIGN.custom.name + ' · ' + DESIGN.custom.types[d.type][0] + ' × ' + c; }
    else if (d.mode === 'upload') designLabel = DESIGN.upload.name;
    var total = goods + ship + design, supply = Math.round(total / (1 + VAT_RATE)), vat = total - supply;
    out.sel = { size: r[0], coat: r[1], finish: r[2], stand: r[3] };
    out.spec = { size: SIZES[r[0]].name, sizeLabel: SIZES[r[0]].label, coat: COATS[r[1]].name, finish: FINISHES[r[2]].name, stand: STANDS[r[3]].name };
    out.price = { base: BASE, option: r[4], unit: unit, qty: q,
      basicPrint: (BASE + basic) * q, coat: coatAdd * q, stand: standAdd * q, finish: finishAdd * q, policy: policyAdd * q,
      goods: goods, boxes: nbox, shipPerBox: SHIP.perBox, ship: ship, design: design, designLabel: designLabel,
      total: total, supply: supply, vat: vat, freeRing: r[3] === 'set' };
    return out;
  }
  var API = { SOURCE: SOURCE, PRICE_POLICY: PRICE_POLICY, VAT_RATE: VAT_RATE, BASE: BASE, QTY: QTY, PRODUCT: PRODUCT, SIZES: SIZES, COATS: COATS, FINISHES: FINISHES, STANDS: STANDS,
    ROWS: ROWS, LEVELS: LEVELS, DESIGN: DESIGN, SHIP: SHIP, choices: choices, findRow: findRow, normalize: normalize, boxes: boxes, validate: validate, quote: quote };
  root.MINIBANNER = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
