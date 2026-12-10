/*!
 * Mong 원형스티커 가격 데이터·계산 모듈 — circle-sticker-pricing.js
 * ------------------------------------------------------------------
 * 출처: 와우프레스 가성비스티커(도무송) https://wowpress.co.kr/ordr/prod/dets?ProdNo=40008
 *       원형 기본 규격(원형20~65, 원형30~65 균등) × 용지 3종 × 수량 21구간 인쇄비 전체를 주문 화면 견적(jobqty0)으로 수집,
 *       칼선 개수·건수 계산은 jobcost0 으로 실측 — 확인일 2026-12-10 (비회원 일반 판매가, 부가세 별도)
 * 제외: 비규격·비규격(균등)·사이즈 직접 입력(데이터 자체 없음) / 사각·타원 규격(원형스티커가 아님)
 * 가격 계산(와우프레스와 동일):
 *   1건 인쇄비 = 단가표[규격 가격군][용지][수량]                  (도무송 칼선 가공비 포함 — 따로 더하지 않음)
 *   칼선 추가비 = max(0, 칼선 개수 − 10) × 4,000원                 (1건당, 10개까지 0원)
 *   공급가     = (1건 인쇄비 + 칼선 추가비) × 건수
 *   부가세     = 공급가 × 10% (원 미만 절사) · 결제금액 = 공급가 + 부가세 · 택배비 별도(주문서에서 합산)
 *
 * ▣ 가격 바꾸는 법 — 이 파일만 고치면 상품 페이지·장바구니(새로 담는 주문)의 금액이 함께 바뀜
 *   (이미 장바구니에 담긴 항목은 담을 때 계산된 금액 기록 lockedPrice 를 함께 보관 — 주문 확정 시 서버 재검증 필요)
 *   1) 전체 일괄:          PRICE_POLICY.markupPct = 10
 *   2) 용지만:             PRICE_POLICY.paperPct.matte = 5          (gloss 유광코팅 / matte 무광코팅 / uncoated 무코팅)
 *   3) 규격만:             PRICE_POLICY.sizePct['50'] = 3           (지름 키 '20'~'65')
 *   4) 균등재단만:         PRICE_POLICY.evenPct = 5
 *   5) 수량 구간만:        PRICE_POLICY.qtyRules = [{ from: 10000, to: 50000, pct: -3 }]
 *   6) 칼선 추가비:        KNIFE.freeUpTo = 10 / KNIFE.perExtra = 4000
 *   7) 개별 판매가 지정:   PRICE_POLICY.fixed = [{ size:'50', even:false, paper:'gloss', qty:1000, price:6500 }]   (1건 인쇄비)
 *   8) 정리 단위:          PRICE_POLICY.round = { unit: 100, how: 'ceil' }
 */
(function (root) {
  'use strict';
  var SOURCE = { site: '와우프레스 가성비스티커(도무송) ProdNo=40008', checked: '2026-12-10', method: '원형 규격 18종 × 용지 3종 × 수량 전 구간 단가표 수집 + 칼선 1~30개·건수 실측, 비회원 일반가' };
  var PRICE_POLICY = { markupPct: 0, paperPct: {}, sizePct: {}, evenPct: 0, qtyRules: [], fixed: [], round: { unit: 100, how: 'ceil' } };
  var VAT_RATE = 0.10, MIN_ORDER = 0;
  var CONTACT = { tel: '' };   // 대표번호 미등록 — 등록하면 '전화 상담' 버튼이 전화 연결로 바뀜

  var PRODUCT = { print: '합판 옵셋 인쇄', shape: '원형 도무송(칼선 따라 동그랗게 재단)' };
  // 원형 기본 규격: 지름(mm) — 작업사이즈: 기본 +5mm, 균등 +14mm (와우프레스 자동 표시값)
  var SIZES = ['20', '25', '30', '35', '40', '45', '50', '55', '60', '65'];
  var EVEN_SIZES = ['30', '35', '40', '45', '50', '55', '60', '65'];   // 균등재단 가능 규격
  var WORK_ADD = { basic: 5, even: 14 };
  var WEIGHT_PER_1000 = { '20': 0.032, '25': 0.05, '30': 0.072, '35': 0.098, '40': 0.128, '45': 0.162, '50': 0.2, '55': 0.242, '60': 0.288, '65': 0.338 };
  var PAPERS = {
    gloss:    { name: '아트지(유광코팅)', gram: '80g', coat: '유광코팅', desc: '반짝이는 코팅으로 색이 선명하고 물기·오염에 강한 편이에요.', use: '로고·제품 라벨, 포장 실링' },
    matte:    { name: '아트지(무광코팅)', gram: '80g', coat: '무광코팅', desc: '빛 반사가 적어 차분하고 고급스러운 느낌이에요.', use: '브랜드 스티커, 감사 스티커' },
    uncoated: { name: '아트지(무코팅)',   gram: '80g', coat: '코팅 없음', desc: '코팅이 없어 펜으로 글씨를 쓰기 좋고 가장 경제적이에요.', use: '가격표, 날짜·이름 기입용' }
  };
  var COLORS = { c4: '단면 칼라' };
  var QTYS = [500, 1000, 2000, 3000, 4000, 5000, 6000, 8000, 10000, 11000, 12000, 13000, 14000, 15000, 16000, 18000, 20000, 25000, 30000, 40000, 50000];
  var COUNT = { min: 1, max: 50 };
  var KNIFE = { min: 1, max: 30, freeUpTo: 10, perExtra: 4000, note: '총 칼선 개수에 맞춰 선택 · 10개까지 추가비용 없음, 11개부터 1개당 4,000원(1건 기준)' };
  // 단가표(1건 인쇄비, 부가세 별도) — 같은 가격군의 규격은 가격이 같음
  var GROUP = { basic: { '20': 'A', '25': 'A', '30': 'A', '35': 'A', '40': 'A', '45': 'B', '50': 'B', '55': 'B', '60': 'C', '65': 'C' },
                even:  { '30': 'A', '35': 'A', '40': 'A', '45': 'B', '50': 'B', '55': 'B', '60': 'C', '65': 'C' } };
  var TABLE = {
    basic: {
      A: { gloss: [4300, 4900, 11800, 17700, 23500, 29400, 35300, 47000, 56500, 62100, 67700, 73400, 79000, 84600, 90300, 101500, 112800, 141100, 169300, 225700, 282200],
           matte: [4900, 6100, 13400, 20200, 26900, 33700, 40300, 53800, 64600, 71000, 77400, 84000, 90400, 96800, 103300, 116200, 129100, 161400, 193700, 258200, 322900],
           uncoated: [4100, 5100, 11300, 17000, 22600, 28400, 34000, 45300, 54400, 59800, 65200, 70700, 76100, 81500, 87000, 97800, 108700, 135900, 163100, 217300, 271700] },
      B: { gloss: [5200, 5900, 14100, 21200, 28200, 35300, 42300, 56500, 64700, 71100, 77600, 84100, 90500, 97000, 103500, 116400, 129300, 161600, 194000, 258600, 323400],
           matte: [5900, 7200, 16100, 24300, 32300, 40300, 48400, 64600, 74100, 81300, 88700, 96200, 103600, 111000, 118400, 133200, 147900, 184900, 222000, 296000, 370000],
           uncoated: [5000, 6000, 13500, 20400, 27200, 34000, 40700, 54400, 62300, 68500, 74700, 80900, 87200, 93400, 99700, 112100, 124500, 155700, 186900, 249100, 311400] },
      C: { gloss: [5900, 6800, 16500, 24700, 33000, 41200, 49300, 65800, 76500, 84100, 91700, 99300, 107000, 114600, 122300, 137600, 152800, 191100, 229300, 305700, 382200],
           matte: [6800, 8500, 18900, 28300, 37700, 47100, 56500, 75300, 87500, 96200, 105000, 113700, 122500, 131200, 140000, 157400, 174800, 218600, 262300, 349700, 437300],
           uncoated: [5700, 7000, 15900, 23800, 31700, 39700, 47500, 63400, 73600, 80900, 88400, 95700, 103100, 110400, 117800, 132500, 147200, 184000, 220800, 294400, 368000] }
    },
    even: {   // 균등재단은 1,000매부터 (500매 없음 → null)
      A: { gloss: [null, 7800, 16200, 23700, 31200, 38800, 46300, 61300, 74100, 81300, 88600, 95900, 103200, 110400, 117800, 132300, 146900, 183400, 219900, 292700, 365700],
           matte: [null, 9000, 17600, 26000, 34300, 42600, 50800, 67500, 81400, 89400, 97300, 105500, 113500, 121400, 129500, 145500, 161500, 201800, 241900, 322100, 402500],
           uncoated: [null, 7900, 15600, 22900, 30100, 37400, 44500, 59000, 71300, 78300, 85300, 92400, 99400, 106300, 113400, 127400, 141500, 176600, 211700, 281900, 352100] },
      B: { gloss: [null, 8800, 18500, 27200, 35900, 44600, 53300, 70800, 82300, 90300, 98400, 106600, 114700, 122800, 131000, 147100, 163400, 203900, 244600, 325700, 406900],
           matte: [null, 10300, 20300, 30100, 39600, 49200, 58900, 78300, 90800, 99600, 108600, 117600, 126700, 135700, 144600, 162500, 180400, 225200, 270200, 359900, 449600],
           uncoated: [null, 9000, 17800, 26200, 34600, 43000, 51300, 68100, 79300, 87000, 94800, 102600, 110500, 118300, 126100, 141700, 157300, 196400, 235500, 313600, 391800] },
      C: { gloss: [null, 9700, 20900, 30800, 40700, 50500, 60300, 80100, 94100, 103300, 112600, 121900, 131200, 140400, 149800, 168300, 186900, 233400, 279900, 372700, 465700],
           matte: [null, 11300, 23000, 34000, 45000, 56000, 66900, 88900, 104200, 114500, 124900, 135100, 145500, 155800, 166200, 186700, 207300, 259000, 310500, 413600, 516900],
           uncoated: [null, 9800, 20100, 29600, 39200, 48700, 58100, 77100, 90600, 99500, 108500, 117300, 126300, 135200, 144200, 162100, 180000, 224700, 269500, 358900, 448400] }
    }
  };
  var SHIP = { base: 2700, boxKg: 17, note: '택배 2,700원부터(박스 수에 따라 추가). 박스 기준 무게는 실측(169kg→10박스) 기반 추정값.' };
  var RELEASE = { note: '유광·무코팅 1박2일 · 무광 1,000매 이상 2박3일, 500매 3박4일 · 균등재단 +1일 · 접수 마감 월~목 18:30 / 금 20:00 (토·일·공휴일 제외)' };

  function rnd(v) { var u = PRICE_POLICY.round.unit || 1, h = PRICE_POLICY.round.how; return (h === 'floor' ? Math.floor(v / u - 1e-9) : h === 'round' ? Math.round(v / u) : Math.ceil(v / u - 1e-9)) * u; }
  function sizesFor(even) { return even ? EVEN_SIZES.slice() : SIZES.slice(); }
  function qtysFor(even) { return even ? QTYS.filter(function (q) { return q >= 1000; }) : QTYS.slice(); }
  function work(size, even) { var d = +size + (even ? WORK_ADD.even : WORK_ADD.basic); return [d, d]; }
  function cost1(i) { var g = GROUP[i.even ? 'even' : 'basic'][i.size]; if (!g) return null; var row = TABLE[i.even ? 'even' : 'basic'][g][i.paper]; var k = QTYS.indexOf(+i.qty); return row && k >= 0 ? row[k] : null; }
  function exitDays(i) { var d = i.paper === 'matte' ? (+i.qty >= 1000 ? 2 : 3) : 1; return d + (i.even ? 1 : 0); }
  function validate(i) {
    var e = [];
    if (i.custom || i.w || i.h || i.d || i.size === 'free' || i.size === 'custom') e.push({ f: 'size', m: '비규격(사이즈 직접 입력)은 온라인 주문을 받지 않아요. 전화·문의로 상담해 주세요.' });
    else if (sizesFor(!!i.even).indexOf(String(i.size)) < 0) e.push({ f: 'size', m: i.even ? '균등재단은 지름 30~65mm 규격에서만 가능해요.' : '원형 기본 규격을 선택해 주세요.' });
    if (!COLORS[i.color]) e.push({ f: 'color', m: '인쇄도수를 선택해 주세요.' });
    if (!PAPERS[i.paper]) e.push({ f: 'paper', m: '용지를 선택해 주세요.' });
    if (qtysFor(!!i.even).indexOf(+i.qty) < 0) e.push({ f: 'qty', m: i.even ? '균등재단은 1,000매부터 주문할 수 있어요.' : '수량을 선택해 주세요.' });
    var c = +i.count; if (!(c >= COUNT.min && c <= COUNT.max) || c % 1) e.push({ f: 'count', m: '건수는 1~50건이에요.' });
    var k = +i.knife; if (!(k >= KNIFE.min && k <= KNIFE.max) || k % 1) e.push({ f: 'knife', m: '칼선 개수를 선택해 주세요(1~30개).' });
    if (!e.length && cost1(i) == null) e.push({ f: 'qty', m: '선택한 조합의 가격이 확인되지 않아 주문할 수 없어요.' });
    return e;
  }
  function sale(c, i) {
    var fx = null; PRICE_POLICY.fixed.forEach(function (f) { if ((!f.size || f.size === String(i.size)) && (f.even == null || f.even === !!i.even) && (!f.paper || f.paper === i.paper) && (!f.qty || f.qty === +i.qty)) fx = f.price; });
    if (fx != null) return fx;
    var pct = (+PRICE_POLICY.markupPct || 0) + (+(PRICE_POLICY.paperPct[i.paper] || 0)) + (+(PRICE_POLICY.sizePct[String(i.size)] || 0)) + (i.even ? +PRICE_POLICY.evenPct || 0 : 0);
    PRICE_POLICY.qtyRules.forEach(function (r) { if (+i.qty >= (r.from || 0) && +i.qty <= (r.to || Infinity)) pct += +r.pct || 0; });
    return pct ? rnd(c * (1 + pct / 100)) : c;
  }
  function quote(input) {
    var i = input || {}, errors = validate(i), out = { ok: !errors.length, errors: errors, input: i };
    if (errors.length) return out;
    var c = cost1(i), unit = sale(c, i), cnt = +i.count, k = +i.knife;
    var knife1 = Math.max(0, k - KNIFE.freeUpTo) * KNIFE.perExtra;
    var print = unit * cnt, knife = knife1 * cnt, supply = Math.max(MIN_ORDER, print + knife), vat = Math.floor(supply * VAT_RATE), total = supply + vat;
    var weight = +(WEIGHT_PER_1000[String(i.size)] * +i.qty / 1000 * cnt).toFixed(3), boxes = Math.max(1, Math.ceil(weight / SHIP.boxKg - 1e-9)), wk = work(i.size, i.even);
    out.price = { cost1: c, unit: unit, count: cnt, print: print, coat: 0, domusong: 0, knife1: knife1, knife: knife, finishing: knife, supply: supply, vat: vat, total: total,
      weight: weight, boxes: boxes, ship: SHIP.base * boxes, exitDays: exitDays(i) };
    out.spec = { size: '원형 지름 ' + i.size + 'mm' + (i.even ? ' (균등재단)' : ''), cut: i.size + ' × ' + i.size + ' mm', work: wk.join(' × ') + ' mm', cutMode: i.even ? '균등재단' : '기본재단',
      paper: PAPERS[i.paper].name + ' ' + PAPERS[i.paper].gram, coat: PAPERS[i.paper].coat, color: COLORS[i.color], print: PRODUCT.print, shape: PRODUCT.shape, knife: '칼선 ' + k + '개' };
    return out;
  }
  function releaseDate(days, now) {
    var d = now ? new Date(now) : new Date(), wd = d.getDay(), hm = d.getHours() * 60 + d.getMinutes();
    var cut = wd === 5 ? 20 * 60 : 18 * 60 + 30; var start = new Date(d);
    if (wd === 0 || wd === 6 || hm >= cut) { do { start.setDate(start.getDate() + 1) } while (start.getDay() === 0 || start.getDay() === 6); }
    var n = 0, r = new Date(start); while (n < days) { r.setDate(r.getDate() + 1); if (r.getDay() && r.getDay() < 6) n++; }
    return r;
  }
  var API = { SOURCE: SOURCE, PRICE_POLICY: PRICE_POLICY, VAT_RATE: VAT_RATE, MIN_ORDER: MIN_ORDER, CONTACT: CONTACT, PRODUCT: PRODUCT, SIZES: SIZES, EVEN_SIZES: EVEN_SIZES, WORK_ADD: WORK_ADD,
    PAPERS: PAPERS, COLORS: COLORS, QTYS: QTYS, COUNT: COUNT, KNIFE: KNIFE, GROUP: GROUP, TABLE: TABLE, SHIP: SHIP, RELEASE: RELEASE,
    sizesFor: sizesFor, qtysFor: qtysFor, work: work, exitDays: exitDays, validate: validate, quote: quote, releaseDate: releaseDate };
  root.CIRCLESTICKER = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
