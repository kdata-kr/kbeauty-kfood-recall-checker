/**
 * registry-mock.mjs — a local stand-in for the data.go.kr registries, shared by the
 * live-path and charging tests. Every product and company here is fictional.
 */

import http from 'node:http';

const cosmetic = (ITEM_NAME, ENTP_NAME, RECALL_COMMAND_DATE) => ({
  ITEM_NAME,
  ENTP_NAME,
  RECALL_COMMAND_DATE,
  DISPS_CONT: '미생물 기준 초과 검출로 인한 판매중지 및 회수',
  MAKE_NO: 'T-1',
  OPEN_END_DATE: '20991231',
  TELNO: '02-1234-5678',
});

const COSMETICS = [
  cosmetic('글로우랩 데일리 선크림', '글로우랩코스메틱(주)', '20261101'),
  cosmetic('퓨어리프 썬크림 SPF50', '퓨어리프코스메틱', '20261002'),
  cosmetic('글로우랩 비타민C 세럼', '글로우랩코스메틱(주)', '20260903'),
  cosmetic('한빛 비타민 C 크림', '한빛뷰티(주)', '20260804'),
  cosmetic('한빛 수분 세럼', '한빛뷰티(주)', '20260705'),
  cosmetic('퓨어리프 립밤', '퓨어리프코스메틱', '20260606'),
];

const FOODS = [
  { PRDT_NM: '드라이 망고 슬라이스', CLNT_BSSH_NM: '한빛트레이딩(주)', BRCD_NO: '8801234567890', RECL_COMND_DT: '2026-11-18', RECL_RESN_CONT: '이산화황 기준 초과', RECL_GRAD_CD_NM: '2등급' },
  { PRDT_NM: '크런치 아몬드', CLNT_BSSH_NM: '고운식품수입(주)', BRCD_NO: '8809876543210', RECL_COMND_DT: '2026-12-02', RECL_RESN_CONT: '금속성 이물', RECL_GRAD_CD_NM: '1등급' },
];

const INGREDIENTS = Array.from({ length: 1500 }, (_, i) => ({ INGR_KOR_NAME: `시험추출물${i}`, INGR_ENG_NAME: `Testextract-${i}`, CAS_NO: '' }));
INGREDIENTS.push({ INGR_KOR_NAME: '나이아신아마이드', INGR_ENG_NAME: 'Niacinamide', CAS_NO: '98-92-0' });

const TABLES = [
  ['getCsmtcsRtrvlSleStpgeInfo', COSMETICS],
  ['getIprtFoodReclSaleStopPrdtStusInq', FOODS],
  ['getCsmtcsIngdCpntInfoService01', INGREDIENTS],
];
const PAGING = new Set(['serviceKey', 'pageNo', 'numOfRows', 'type']);

export async function startRegistryMock() {
  const mock = { requests: [], failWhen: null };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const params = Object.fromEntries(url.searchParams);
    mock.requests.push(params);
    const reply = (body) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (mock.failWhen?.(params)) {
      return reply({ OpenAPI_ServiceResponse: { cmmMsgHeader: { returnReasonCode: '30', returnAuthMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR' } } });
    }
    const rows = TABLES.find(([operation]) => url.pathname.endsWith(`/${operation}`))?.[1] ?? [];
    const filters = Object.entries(params).filter(([name]) => !PAGING.has(name));
    const matches = rows.filter((row) => filters.every(([name, value]) => String(row[name] ?? '').includes(value)));
    const size = Number(params.numOfRows);
    const start = (Number(params.pageNo) - 1) * size;
    return reply({
      response: {
        header: { resultCode: '00', resultMsg: 'NORMAL SERVICE.' },
        body: { items: { item: matches.slice(start, start + size) }, pageNo: Number(params.pageNo), numOfRows: size, totalCount: matches.length },
      },
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  mock.baseUrl = `http://127.0.0.1:${server.address().port}`;
  mock.close = () => server.close();
  return mock;
}
