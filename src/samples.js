/**
 * samples.js
 *
 * Realistic SAMPLE rows that mirror the exact field names and value formats returned
 * by the official data.go.kr OpenAPI specifications. They are used when sampleMode is
 * true or when no data.go.kr API key is available, so reviewers and first-time users
 * can see the Actor's output immediately. All names/brands here are fictional; every
 * row is pushed with `isSample: true` and a clear sample notice.
 */

const SAMPLE_DATA = {
  functional_cosmetics: [
    {
      COSMETIC_REPORT_SEQ: '202600000101',
      ITEM_SEQ: '202600000101',
      ITEM_NAME: '글로우랩 데일리 프로텍션 선크림 SPF50+ PA++++',
      DEPT_RECEIPT_NO: '2026-000101',
      REPORT_FLAG_CODE: '01',
      REPORT_FLAG_NAME: '기능성화장품 보고',
      MANUF_NAME: '글로우랩코스메틱(주)',
      MANUF_COUNTRY_CODE: 'KR',
      MANUF_COUNTRY_NAME: '대한민국',
      MANUF_PLACE: '경기도 성남시 분당구 샘플로 12',
      ITEM_PH: '6.2',
      COSMETIC_TARGET_FLAG_NAME: '기능성화장품',
      COSMETIC_STD_NAME: '자외선차단제',
      ENTP_NAME: '글로우랩코스메틱(주)',
      ENTP_SEQ: '202600001',
      REPORT_DATE: '20260115',
      CANCEL_APPROVAL_YN: 'N',
      ETHANOL_OVER_YN: 'N',
      EE_CODE: 'EE03',
      EE_NAME: '자외선으로부터 피부를 보호한다',
      SPF: '50+',
      PA: '++++',
      USAGE_DOSAGE: '적당량을 취해 피부에 골고루 펴 바른다.',
      EFFECT_YN1: 'N',
      EFFECT_YN2: 'N',
      EFFECT_YN3: 'Y',
      WATER_PROOFING_FLAG: 'N',
      BIZRNO: '1234567890',
    },
    {
      COSMETIC_REPORT_SEQ: '202600000202',
      ITEM_SEQ: '202600000202',
      ITEM_NAME: '글로우랩 브라이트닝 비타 세럼',
      DEPT_RECEIPT_NO: '2026-000202',
      REPORT_FLAG_CODE: '01',
      REPORT_FLAG_NAME: '기능성화장품 보고',
      MANUF_NAME: '글로우랩코스메틱(주)',
      MANUF_COUNTRY_CODE: 'KR',
      MANUF_COUNTRY_NAME: '대한민국',
      MANUF_PLACE: '경기도 성남시 분당구 샘플로 12',
      ITEM_PH: '5.4',
      COSMETIC_TARGET_FLAG_NAME: '기능성화장품',
      COSMETIC_STD_NAME: '미백',
      ENTP_NAME: '글로우랩코스메틱(주)',
      ENTP_SEQ: '202600001',
      REPORT_DATE: '20260203',
      CANCEL_APPROVAL_YN: 'N',
      ETHANOL_OVER_YN: 'N',
      EE_CODE: 'EE01',
      EE_NAME: '피부의 미백에 도움을 준다',
      SPF: '',
      PA: '',
      USAGE_DOSAGE: '세안 후 적당량을 취해 피부에 골고루 발라준다.',
      EFFECT_YN1: 'Y',
      EFFECT_YN2: 'N',
      EFFECT_YN3: 'N',
      WATER_PROOFING_FLAG: 'N',
      BIZRNO: '1234567890',
    },
    {
      COSMETIC_REPORT_SEQ: '202600000303',
      ITEM_SEQ: '202600000303',
      ITEM_NAME: '글로우랩 리뉴 인텐시브 크림',
      DEPT_RECEIPT_NO: '2026-000303',
      REPORT_FLAG_CODE: '01',
      REPORT_FLAG_NAME: '기능성화장품 보고',
      MANUF_NAME: '글로우랩코스메틱(주)',
      MANUF_COUNTRY_CODE: 'KR',
      MANUF_COUNTRY_NAME: '대한민국',
      MANUF_PLACE: '경기도 성남시 분당구 샘플로 12',
      ITEM_PH: '6.8',
      COSMETIC_TARGET_FLAG_NAME: '기능성화장품',
      COSMETIC_STD_NAME: '주름개선',
      ENTP_NAME: '글로우랩코스메틱(주)',
      ENTP_SEQ: '202600001',
      REPORT_DATE: '20260220',
      CANCEL_APPROVAL_YN: 'N',
      ETHANOL_OVER_YN: 'N',
      EE_CODE: 'EE02',
      EE_NAME: '피부의 주름개선에 도움을 준다',
      SPF: '',
      PA: '',
      USAGE_DOSAGE: '적당량을 취해 얼굴과 목에 골고루 펴 바른다.',
      EFFECT_YN1: 'N',
      EFFECT_YN2: 'Y',
      EFFECT_YN3: 'N',
      WATER_PROOFING_FLAG: 'N',
      BIZRNO: '1234567890',
    },
  ],
  functional_cosmetic_companies: [
    {
      ENTP_SEQ: '202600001',
      ENTP_NAME: '글로우랩코스메틱(주)',
      COB_CODE: '01',
      COB_NAME: '화장품제조업',
      ENTP_NO: '20260001',
      PERMIT_KIND_NAME: '허가',
      KFDA_PERMIT_NAME: '경인지방식품의약품안전청',
      FACTORY_ADDR: '경기도 성남시 분당구 샘플로 12',
      ENTP_PERMIT_DATE: '20200120',
      BIZRNO: '1234567890',
    },
    {
      ENTP_SEQ: '202600002',
      ENTP_NAME: '한빛뷰티(주)',
      COB_CODE: '03',
      COB_NAME: '화장품책임판매업',
      ENTP_NO: '20260002',
      PERMIT_KIND_NAME: '등록',
      KFDA_PERMIT_NAME: '서울지방식품의약품안전청',
      FACTORY_ADDR: '서울특별시 강남구 샘플로 45',
      ENTP_PERMIT_DATE: '20210310',
      BIZRNO: '2345678901',
    },
  ],
  cosmetic_recalls: [
    {
      ENTP_NAME: '글로우랩코스메틱(주)',
      ADDR: '경기도 성남시 분당구 샘플로 12',
      ITEM_NAME: '글로우랩 브라이트닝 세럼',
      DISPS_CONT: '제조번호 GL26A01 제품에서 기준치를 초과하는 금속성 이물이 검출되어 판매중지 및 회수 조치',
      MAKE_NO: 'GL26A01',
      MAKE_DATE: '20260301',
      VALID_DATE: '20280228',
      TARGET_PACK_UNIT: '30ml',
      APPROVAL_DATE: '20260310',
      ETC: '해당 제조번호에 한함',
      RECALL_COMMAND_DATE: '20260315',
      OPEN_END_DATE: '20280314',
    },
    {
      ENTP_NAME: '한빛뷰티(주)',
      ADDR: '서울특별시 강남구 샘플로 45',
      ITEM_NAME: '한빛 수분 클렌징 폼',
      DISPS_CONT: '미생물 기준 초과 검출로 인한 판매중지 및 회수',
      MAKE_NO: 'HB-2602, HB-2603',
      MAKE_DATE: '20260220',
      VALID_DATE: '20270219',
      TARGET_PACK_UNIT: '150ml',
      APPROVAL_DATE: '20260225',
      ETC: '제조번호 HB-2602, HB-2603에 한함',
      RECALL_COMMAND_DATE: '20260402',
      OPEN_END_DATE: '20280401',
    },
    {
      ENTP_NAME: '퓨어리프코스메틱',
      ADDR: '부산광역시 해운대구 샘플로 7',
      ITEM_NAME: '퓨어리프 립밤 베리',
      DISPS_CONT: '표시기준 위반(사용기한 표시 누락)으로 판매중지',
      MAKE_NO: 'PL-24B',
      MAKE_DATE: '20251005',
      VALID_DATE: '20271004',
      TARGET_PACK_UNIT: '4g',
      APPROVAL_DATE: '20251010',
      ETC: '',
      RECALL_COMMAND_DATE: '20251020',
      OPEN_END_DATE: '20251130',
    },
  ],
  imported_food_recalls: [
    {
      PRDT_NM: '드라이 망고 슬라이스 500g',
      CLNT_BSSH_NM: '한빛트레이딩(주)',
      MNFT_YMD_RLAT_CONT: '20260915',
      CIRC_PRD: '20270914',
      RECL_RESN_CONT: '이산화황 기준 초과 검출',
      RECL_MTH_CONT: '영업자 회수',
      PRMT_NO: '20230144101',
      PRCS_POTM_DTL_ADDR: '서울특별시 송파구 샘플로 88',
      BRCD_NO: '8801234567890',
      PCKN_UNIT_INFO: '500g',
      RECL_COMND_DT: '2026-11-18 00:00:00',
      RECL_GRAD_CD_NM: '2등급',
      PRDLST_NM: '가공과일제품',
    },
    {
      PRDT_NM: '크런치 아몬드 1kg',
      CLNT_BSSH_NM: '고운식품수입(주)',
      MNFT_YMD_RLAT_CONT: '20260820',
      CIRC_PRD: '20270819',
      RECL_RESN_CONT: '금속성 이물 기준 초과',
      RECL_MTH_CONT: '강제회수',
      PRMT_NO: '20200144101',
      PRCS_POTM_DTL_ADDR: '부산광역시 남구 샘플로 23',
      BRCD_NO: '8809876543210',
      PCKN_UNIT_INFO: '1kg',
      RECL_COMND_DT: '2026-12-02 00:00:00',
      RECL_GRAD_CD_NM: '1등급',
      PRDLST_NM: '가공견과류',
    },
    {
      PRDT_NM: '차오차이 크림소스 200g',
      CLNT_BSSH_NM: '동방푸드(주)',
      MNFT_YMD_RLAT_CONT: '20260601',
      CIRC_PRD: '20270601',
      RECL_RESN_CONT: '표시기준 위반(원재료명 표시 누락)',
      RECL_MTH_CONT: '영업자 회수',
      PRMT_NO: '20210144101',
      PRCS_POTM_DTL_ADDR: '인천광역시 중구 샘플로 5',
      BRCD_NO: '미표시',
      PCKN_UNIT_INFO: '200g',
      RECL_COMND_DT: '2026-10-05 00:00:00',
      RECL_GRAD_CD_NM: '3등급',
      PRDLST_NM: '소스류',
    },
  ],
  cosmetic_ingredients: [
    {
      INGR_KOR_NAME: '나이아신아마이드',
      INGR_ENG_NAME: 'Niacinamide',
      CAS_NO: '98-92-0',
      ORIGIN_MAJOR_KOR_NAME: '니코틴산아미드',
      INGR_SYNONYM: '니코틴아미드, 비타민 B3',
    },
    {
      INGR_KOR_NAME: '히알루론산나트륨',
      INGR_ENG_NAME: 'Sodium Hyaluronate',
      CAS_NO: '9067-32-7',
      ORIGIN_MAJOR_KOR_NAME: '소듐하이알루로네이트',
      INGR_SYNONYM: '히알루론산 나트륨',
    },
    {
      INGR_KOR_NAME: '판테놀',
      INGR_ENG_NAME: 'Panthenol',
      CAS_NO: '81-13-0',
      ORIGIN_MAJOR_KOR_NAME: '판토텐산 유도체',
      INGR_SYNONYM: '디판테놀, 프로비타민 B5',
    },
    {
      INGR_KOR_NAME: '레티놀',
      INGR_ENG_NAME: 'Retinol',
      CAS_NO: '68-26-8',
      ORIGIN_MAJOR_KOR_NAME: '비타민 A',
      INGR_SYNONYM: '비타민A',
    },
  ],
};

const COMPANY_KEYS = ['ENTP_NAME', 'CLNT_BSSH_NM', 'MANUF_NAME'];
const BARCODE_KEYS = ['BRCD_NO'];

function rowSearchBlob(row) {
  return Object.values(row)
    .filter((v) => typeof v === 'string')
    .join(' ')
    .toLowerCase();
}

/**
 * Return sample rows for a source, optionally filtered by the user's search terms.
 * When filters match nothing, all sample rows for the source are returned so a sample
 * run always shows output.
 */
export function getSampleRows(sourceKey, { query, companyName, barcode, maxRows = 50 } = {}) {
  const rows = SAMPLE_DATA[sourceKey] || [];
  const q = String(query ?? '').trim().toLowerCase();
  const company = String(companyName ?? '').trim().toLowerCase();
  const barcodeDigits = String(barcode ?? '').replace(/\D/g, '');

  let filtered = rows.filter((row) => {
    if (q && !rowSearchBlob(row).includes(q)) return false;
    if (company) {
      const companyBlob = COMPANY_KEYS.map((k) => String(row[k] ?? '')).join(' ').toLowerCase();
      if (!companyBlob.includes(company)) return false;
    }
    if (barcodeDigits) {
      const rowBarcodes = BARCODE_KEYS.map((k) => String(row[k] ?? '').replace(/\D/g, '')).join(' ');
      if (!rowBarcodes.includes(barcodeDigits)) return false;
    }
    return true;
  });

  if (!filtered.length && (q || company || barcodeDigits)) filtered = rows;
  return filtered.slice(0, Math.max(1, Number(maxRows) || 50));
}
