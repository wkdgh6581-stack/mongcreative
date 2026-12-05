/*!
 * Mong 사각스티커 가격 데이터·계산 모듈 — square-sticker-pricing.js
 * ------------------------------------------------------------------
 * 출처: 와우프레스 가성비스티커(사각) 주문 페이지 https://wowpress.co.kr/ordr/prod/dets?ProdNo=40007
 *       규격×용지×수량 단가표(합판옵셋인쇄 기본 인쇄비)를 주문 화면 견적 API로 실측 — 확인일 2026-12-05 (비회원 일반 판매가)
 * 제외: 비규격(사이즈 직접 입력) — 데이터·계산·주문 모두 없음. 기본 규격 외 사이즈는 전화·문의로 별도 접수.
 * 가격 계산: 공급가 = 단가표[규격][용지][수량] × 건수 (+ 후가공비: 칼선방향은 0원)
 *           부가세 = 공급가 × 10% (원 미만 절사) · 결제금액 = 공급가 + 부가세
 *           택배비는 결제금액과 별도(주문서에서 합산).
 *
 * ▣ 가격 바꾸는 법 — 이 파일만 고치면 상품 페이지·장바구니 금액이 함께 바뀜
 *   ※ '가격 인상률'은 원가(와우프레스 가격) 대비 판매가를 몇 % 올릴지예요. '매출총이익률'(판매가 대비 이익 비율)과 다릅니다.
 *      예) 인상률 25% → 원가 10,000원 판매가 12,500원 → 매출총이익률 20%
 *   1) 전체 일괄 인상:        PRICE_POLICY.markupPct = 10
 *   2) 소재(용지)만 인상:     PRICE_POLICY.paperPct.matte = 5          (gloss 유광 / matte 무광 / uncoated 무코팅)
 *   3) 규격만 변경:           PRICE_POLICY.sizePct['90x55'] = 3
 *   4) 수량 구간만 변경:      PRICE_POLICY.qtyRules = [{ from: 10000, to: 100000, pct: -3 }]
 *   5) 후가공만 변경:         FINISHING.cutDir.price = 0 (현재 무료)
 *   6) 개별 판매가 지정:      PRICE_POLICY.fixed = [{ size:'90x55', paper:'gloss', qty:1000, price:6000 }]   (1건 공급가)
 *   7) 정리 단위:             PRICE_POLICY.round = { unit: 100, how: 'ceil' }
 *   참고용 목표 이익률:      PRICE_POLICY.targetMarginPct (계산에는 쓰지 않음, 관리 메모용)
 */
(function (root) {
  'use strict';
  var SOURCE = { site: '와우프레스 가성비스티커(사각) ProdNo=40007', checked: '2026-12-05', method: '주문 화면 견적(jobqty0/jobcost0) 실측, 비회원 일반가' };
  var PRICE_POLICY = { markupPct: 0, paperPct: {}, sizePct: {}, qtyRules: [], fixed: [], round: { unit: 100, how: 'ceil' }, targetMarginPct: null };
  var VAT_RATE = 0.10;
  var MIN_ORDER = 0;          // 와우프레스 별도 최소 주문금액 없음(최소 수량 500매)
  var CONTACT = { tel: '' };  // 대표번호 — 아직 등록되지 않음. 등록 시 '1600-0000' 형식으로 입력하면 전화 상담 버튼이 전화 연결로 바뀜

  var PRODUCT = { name: '사각스티커', sub: '가성비스티커(사각)', print: { method: '합판 옵셋 인쇄', color: '단면 칼라(4도)' }, bleed: 3 };
  var SIZES = ['90x55', '90x70', '90x80', '90x90', '90x100', '90x110', '90x120', '90x130'];   // 기본 규격만(비규격 없음)
  var PAPERS = {
    gloss:    { name: '아트지(유광코팅)', gram: '80g', coat: '유광 코팅', exit: { default: 1 }, desc: '반짝이는 광택 코팅. 색이 선명하고 물기·긁힘에 조금 더 강해요.', use: '제품 라벨, 포장 실링, 홍보 스티커' },
    matte:    { name: '아트지(무광코팅)', gram: '80g', coat: '무광 코팅', exit: { default: 2, 500: 3 }, desc: '번들거림 없는 차분한 무광 코팅. 고급스러운 느낌이에요.', use: '브랜드 라벨, 선물 포장' },
    uncoated: { name: '아트지(무코팅)', gram: '80g', coat: '코팅 없음', exit: { default: 1 }, desc: '코팅 없는 기본 아트지. 가장 경제적이에요.', use: '대량 홍보, 이벤트 스티커' }
  };
  var QTYS = [500,1000,2000,3000,4000,5000,6000,8000,10000,12000,14000,15000,16000,18000,20000,30000,40000,50000,60000,70000,80000,90000,100000];
  var COUNT = { min: 1, max: 50 };
  // 단가표: [규격][용지] = 수량(QTYS 순서)별 1건 공급가(부가세 별도)
  var TABLE = {
      '90x55': { gloss: [3900,5600,13900,20900,27900,34900,41800,55800,64800,77800,90700,97300,103700,116700,124700,187100,249500,311900,374200,436600,499000,561300,623700], matte: [4500,6800,16000,24100,32100,40100,48100,64300,74600,89600,104500,112000,119300,134400,143600,215400,287400,359200,430900,502800,574600,646300,718200], uncoated: [3800,5300,12100,18100,24100,30200,36100,48200,55600,66700,77900,83400,88900,100100,106500,159800,213000,266200,319500,372700,425900,479200,532400] },
      '90x70': { gloss: [5800,7900,20300,30400,40600,48300,57900,77300,89300,107100,125000,133900,142900,160700,166300,249500,332600,415800,499000,582100,665300,748300,831500], matte: [6700,9700,23500,35000,46700,55700,66700,88900,102800,123300,144000,154200,164500,185000,191500,287400,383000,478900,574600,670300,766100,861800,957600], uncoated: [5600,7600,18100,27100,36100,42800,51500,68600,78700,94500,110200,118100,126000,141700,145900,218800,291700,364600,437500,510400,583300,656200,729100] },
      '90x80': { gloss: [6900,9700,24500,36700,48900,55100,66100,88000,97800,117400,136900,146700,156600,176100,190700,286200,381500,476900,572300,667700,763100,858400,953800], matte: [7900,11800,28200,42200,56400,63400,76100,101300,112600,135100,157700,169000,180300,202800,219700,329600,439400,549300,659200,768800,878700,988500,1098400], uncoated: [6500,9400,22100,33000,44000,49200,59100,78700,86900,104200,121600,130200,138900,156300,169100,253500,338000,422500,507000,591400,675900,760400,844900] },
      '90x90': { gloss: [7800,10700,26900,40300,53800,61100,73400,97800,113700,136500,159200,170600,181900,204700,215200,322900,430400,538100,645700,753300,860900,968500,1076100], matte: [9000,13100,30900,46500,62000,70400,84500,112600,131000,157200,183400,196500,209500,235700,247900,371800,495600,619700,743600,867400,991500,1115300,1239200], uncoated: [7500,10500,24300,36600,48700,55100,66000,88000,101900,122200,142700,152800,163000,183300,192200,288300,384300,480400,576400,672500,768500,864500,960600] },
      '90x100': { gloss: [8800,11500,29400,44000,58700,67300,80700,107700,128500,154100,179800,192600,205500,231100,239700,359500,479300,599200,719100,838900,958700,1078500,1198400], matte: [10100,14000,33800,50700,67700,77500,92900,123900,148000,177500,207100,221800,236700,266100,275900,414000,552000,690100,828100,966000,1104100,1242000,1380100], uncoated: [8400,11400,26700,40000,53300,60800,73000,97200,115700,138900,162000,173600,185200,208300,215400,323000,430600,538200,645800,753500,861100,968700,1076300] },
      '90x110': { gloss: [9800,13500,33000,49500,66100,76500,91800,122300,146700,176100,205500,220100,234700,264100,288600,432900,577100,721500,865800,1010100,1154400,1298600,1443000], matte: [11300,16500,38100,57000,76100,88100,105700,140800,169000,202800,236700,253500,270400,304100,332300,498600,664600,830900,997100,1163200,1329400,1495600,1661700], uncoated: [9300,13300,30200,45200,60200,69400,83400,111200,133100,159800,186400,199700,213000,239600,261600,392400,523200,654000,784700,915500,1046300,1177000,1307800] },
      '90x120': { gloss: [10700,14400,36700,55100,73400,85600,102700,136900,156600,187900,219100,234700,250400,281700,291100,436600,582100,727700,873100,1018600,1164100,1309700,1455200], matte: [12400,17400,42200,63400,84500,98600,118300,157700,180300,216400,252300,270400,288300,324400,335200,502800,670300,837900,1005500,1173100,1340600,1508300,1675900], uncoated: [10300,14300,33600,50400,67200,78200,93800,125000,142500,170900,199300,213600,227800,256200,263900,395900,527800,659700,791600,923600,1055600,1187500,1319400] },
      '90x130': { gloss: [11800,15300,39100,58700,78300,91800,110100,146700,171200,205500,239700,256800,273900,308100,330200,495300,660300,825500,990500,1155700,1320700,1485800,1650900], matte: [12400,17400,42200,63400,84500,98600,118300,157700,180300,216400,252300,270400,288300,324400,335200,502800,670300,837900,1005500,1173100,1340600,1508300,1675900], uncoated: [11100,15100,35900,53900,71800,83900,100700,134300,156300,187600,218800,234400,250100,281300,300900,451400,601800,752300,902700,1053200,1203600,1354100,1504600] }
  };
  var WEIGHT_PER_1000 = { '90x55': 0.396, '90x70': 0.504, '90x80': 0.576, '90x90': 0.648, '90x100': 0.72, '90x110': 0.792, '90x120': 0.864, '90x130': 0.936 };   // kg
  var FINISHING = {
    cutDir: { name: '칼선방향', price: 0, required: false, options: ['가로방향', '세로방향'],
      desc: '스티커 뒷면(후지)에 떼기 쉽도록 넣는 칼선의 방향. 칼선 개수·간격은 선택할 수 없고, 고르지 않으면 제작처에서 판단해요. 후지 칼선은 50mm마다 하나씩 들어가요.' }
  };
  var SHIP = { base: 2700, boxKg: 17, note: '택배 2,700원부터(박스 수에 따라 추가). 제주·산간 +3,000원, 도서 +5,000원. 박스 기준 무게는 실측 범위(16~18kg) 내 추정값.' };
  var RELEASE = { cutoff: { weekday: '18:30', fri: '20:00' }, note: '출고일은 접수부터 생산 완료까지(토·일·공휴일 제외)' };

  function rnd(v) { var u = PRICE_POLICY.round.unit || 1, h = PRICE_POLICY.round.how; return (h === 'floor' ? Math.floor(v / u - 1e-9) : h === 'round' ? Math.round(v / u) : Math.ceil(v / u - 1e-9)) * u; }
  function work(size) { var p = size.split('x').map(Number); return [p[0] + PRODUCT.bleed, p[1] + PRODUCT.bleed]; }
  function validate(i) {
    var e = [];
    if (SIZES.indexOf(i.size) < 0) e.push({ f: 'size', m: '기본 규격을 선택해 주세요. 다른 사이즈는 전화·문의로 상담해 드려요.' });
    if (!PAPERS[i.paper]) e.push({ f: 'paper', m: '용지를 선택해 주세요.' });
    if (QTYS.indexOf(+i.qty) < 0) e.push({ f: 'qty', m: '수량을 목록에서 선택해 주세요.' });
    var c = +i.count; if (!(c >= COUNT.min && c <= COUNT.max) || c % 1) e.push({ f: 'count', m: '건수는 1~50건이에요.' });
    if (i.cutDir && FINISHING.cutDir.options.indexOf(i.cutDir) < 0) e.push({ f: 'cutDir', m: '칼선방향을 다시 선택해 주세요.' });
    if (i.custom || i.w || i.h) e.push({ f: 'size', m: '비규격(직접 입력) 주문은 받지 않아요. 전화·문의로 상담해 주세요.' });
    return e;
  }
  function sale(cost, i) {
    var fx = null; PRICE_POLICY.fixed.forEach(function (f) { if ((!f.size || f.size === i.size) && (!f.paper || f.paper === i.paper) && (!f.qty || f.qty === +i.qty)) fx = f.price; });
    if (fx != null) return fx;
    var pct = +PRICE_POLICY.markupPct || 0; pct += +(PRICE_POLICY.paperPct[i.paper] || 0) + +(PRICE_POLICY.sizePct[i.size] || 0);
    PRICE_POLICY.qtyRules.forEach(function (r) { if (+i.qty >= (r.from || 0) && +i.qty <= (r.to || Infinity)) pct += +r.pct || 0; });
    return pct ? rnd(cost * (1 + pct / 100)) : cost;
  }
  function quote(input) {
    var i = input || {}, errors = validate(i), out = { ok: !errors.length, errors: errors, input: i };
    if (errors.length) return out;
    var qi = QTYS.indexOf(+i.qty), cost1 = TABLE[i.size][i.paper][qi], unit = sale(cost1, i), cnt = +i.count;
    var fin = FINISHING.cutDir.price && i.cutDir ? FINISHING.cutDir.price * cnt : 0;
    var print = unit * cnt, supply = Math.max(MIN_ORDER, print + fin), vat = Math.floor(supply * VAT_RATE), total = supply + vat;
    var weight = +(WEIGHT_PER_1000[i.size] * +i.qty / 1000 * cnt).toFixed(3), boxes = Math.max(1, Math.ceil(weight / SHIP.boxKg));
    var P = PAPERS[i.paper], ex = P.exit[+i.qty] != null ? P.exit[+i.qty] : P.exit.default;
    out.price = { cost1: cost1, unit: unit, count: cnt, print: print, coat: 0, finishing: fin, supply: supply, vat: vat, total: total,
      weight: weight, boxes: boxes, ship: SHIP.base * boxes, exitDays: ex + (i.cutDir ? 0 : 0) };
    out.spec = { size: i.size, cut: i.size.replace('x', ' × ') + ' mm', work: work(i.size).join(' × ') + ' mm', paper: P.name + ' ' + P.gram, coat: P.coat, print: PRODUCT.print.method + ' · ' + PRODUCT.print.color };
    return out;
  }
  function releaseDate(days, now) {
    var d = now ? new Date(now) : new Date(), wd = d.getDay(), hm = d.getHours() * 60 + d.getMinutes();
    var cut = wd === 5 ? 20 * 60 : 18 * 60 + 30; var start = new Date(d);
    if (wd === 0 || wd === 6 || hm >= cut) { do { start.setDate(start.getDate() + 1) } while (start.getDay() === 0 || start.getDay() === 6); }
    var n = 0, r = new Date(start); while (n < days) { r.setDate(r.getDate() + 1); if (r.getDay() && r.getDay() < 6) n++; }
    return r;
  }
  var API = { SOURCE: SOURCE, PRICE_POLICY: PRICE_POLICY, VAT_RATE: VAT_RATE, MIN_ORDER: MIN_ORDER, CONTACT: CONTACT, PRODUCT: PRODUCT, SIZES: SIZES, PAPERS: PAPERS, QTYS: QTYS, COUNT: COUNT,
    TABLE: TABLE, FINISHING: FINISHING, SHIP: SHIP, RELEASE: RELEASE, work: work, validate: validate, quote: quote, releaseDate: releaseDate };
  root.SQSTICKER = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
