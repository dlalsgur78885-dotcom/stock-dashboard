// 국가별 전략비축유(정부보유 원유 재고) 비교 데이터.
// 출처: EIA "Today in Energy"(2025-12 추정) https://www.eia.gov/todayinenergy/detail.php?id=67504
//
// 이 지표는 무료 실시간 API가 사실상 없다 — 미국 SPR만 주간 갱신(EIA, 별도 키 필요)이고
// 중국·일본·한국 등은 EIA/IEA의 연간 추정치만 공개된다. 그래서 추정치로 채우지 않는 다른
// 신호들과 달리, 여기서는 공신력 있는 출처의 최신 추정치를 명시적으로 큐레이션해 보관한다.
// 수치가 갱신되면 아래 배열과 asOf만 고치면 된다.
//   gov   = 정부보유 전략/비축 원유(백만 배럴)  ← 정렬·막대 기준
//   total = 상업재고까지 포함한 총 추정(있을 때만)

export const OIL_RESERVES_SOURCE = {
  label: 'EIA Today in Energy',
  url: 'https://www.eia.gov/todayinenergy/detail.php?id=67504',
  asOf: '2025년 12월',
}

// 백만 배럴(Mbbl) 단위. 내림차순 정렬은 컴포넌트에서 처리.
export const OIL_RESERVES = [
  { code: 'US', flag: '🇺🇸', name: '미국', type: '전략비축(SPR)', gov: 413, note: 'SPR. 별도 상업재고 4억 배럴+ 보유 · EIA 주간 갱신' },
  { code: 'CN', flag: '🇨🇳', name: '중국', type: '전략비축', gov: 360, total: 1400, note: '상업재고 ~10억 배럴 포함 시 총 ~14억 배럴(세계 최대 추정)' },
  { code: 'JP', flag: '🇯🇵', name: '일본', type: '정부보유', gov: 263, note: '별도 민간 의무비축 ~2.2억 배럴(70일분) 추가' },
  { code: 'EU', flag: '🇪🇺', name: '유럽 OECD', type: '지역 합계', gov: 179, note: '유럽 OECD 정부 비축 합계(개별국 아님)' },
  { code: 'SA', flag: '🇸🇦', name: '사우디아라비아', type: '육상 저장', gov: 82, note: '육상 원유 저장(월평균) · 산유국이라 성격이 다름' },
  { code: 'KR', flag: '🇰🇷', name: '한국', type: '전략비축', gov: 79, note: '전략비축(2025년 평균)' },
  { code: 'IR', flag: '🇮🇷', name: '이란', type: '육상 저장', gov: 71, note: '육상 원유 저장(월평균) · 산유국' },
  { code: 'AE', flag: '🇦🇪', name: 'UAE', type: '육상 저장', gov: 34, note: '육상 원유 재고(월평균) · 산유국' },
  { code: 'IN', flag: '🇮🇳', name: '인도', type: '전략비축(SPR)', gov: 21.4, note: 'SPR(2025년 3월) · ADNOC 임대 300만 배럴 추가 · 확충 중' },
]
