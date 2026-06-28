# 데이터 출처 / 필요 API 문서

미국주식 투자자를 위한 한국어 금융 터미널의 데이터 소스 정리.
**원칙: 데이터가 없으면 추정치로 채우지 않고 "데이터 없음 / API 필요 / 지연 데이터"로 명확히 표시한다.**

## 현재 구현 (API 키 불필요)

모두 Yahoo Finance 비공식 엔드포인트를 개발 프록시(`/yahoo`)로 호출한다. 비로그인 사용자도 실제 데이터를 본다.

| 기능 | 엔드포인트 | 상태 |
|---|---|---|
| 종목 검색 | `/v1/finance/search` | ✅ |
| 시세·차트(미국/한국 주식, 지수, 환율, 원자재, 금리) | `/v8/finance/chart/{symbol}` | ✅ |
| 기본적 분석(재무·밸류에이션) | `/v10/finance/quoteSummary` (cookie+crumb, 프록시가 자동 주입) | ✅ |
| **거시적 분석 탭**(지수·금리·환율·원자재·암호화폐·한국지수) | 위 chart 엔드포인트 묶음 | ✅ |
| **선물 탭**(지수·국채·에너지·금속·농산물·통화·암호 선물) | chart 엔드포인트, 심볼 `XX=F` | ✅ |
| **SEC 공시 탭**(미국 EDGAR) | `/sec-files`,`/sec-data` 프록시 (User-Agent 필요) | ✅ |
| **옵션 체인 탭** | `/v7/finance/options` (crumb 자동 주입) | ✅ |
| **ETF 구성 탭**(보유종목·섹터·자산배분·운용보수) | `quoteSummary` topHoldings/fundProfile | ✅ |
| **뉴스 탭**(종목/시장 전반) | `/v1/finance/search` (newsCount, 키 불필요) | ✅ |
| **실적 탭**(발표일·서프라이즈·매출/이익 추이) | `quoteSummary` earnings/earningsHistory/calendarEvents/earningsTrend | ✅ |

### 거시 지표 심볼 참고
- 지수: `^GSPC` `^IXIC` `^DJI` `^RUT` `^VIX` `^KS11`(코스피) `^KQ11`(코스닥)
- 미국 국채금리: `^IRX`(3M) `^FVX`(5Y) `^TNX`(10Y) `^TYX`(30Y)
- 환율: `KRW=X` `DX-Y.NYB`(달러인덱스) `EURUSD=X` `JPY=X` `CNY=X`
- 원자재: `CL=F`(WTI) `BZ=F`(브렌트) `GC=F`(금) `SI=F`(은) `HG=F`(구리) `NG=F`(천연가스)
- 암호화폐: `BTC-USD` `ETH-USD`

### 지연/실시간 안내
Yahoo 데이터는 거래소·종목에 따라 **실시간~약 15분 지연**일 수 있다. UI는 각 타일에 마지막 시세 시각(`regularMarketTime`)을 "N분 전"으로 표시한다. 진짜 실시간(틱) 데이터가 필요하면 아래 유료 API로 교체해야 한다.

> ⚠️ Yahoo 비공식 API는 약관상 개인/프로토타입용이다. 상용 배포 시 정식 데이터 벤더 계약이 필요하다.

---

## 향후 기능별 필요 API (키 발급 필요)

### 1. 미국 SEC 공시 (EDGAR) — **무료, 키 불필요**
- `https://data.sec.gov/submissions/CIK##########.json` (최근 공시 목록)
- `https://data.sec.gov/api/xbrl/companyconcept/...` (재무 항목 시계열)
- 필수: `User-Agent` 헤더(이메일 포함). CORS 미지원 → **서버 프록시 필요**.

### 2. 한국 DART 공시 — ✅ 구현됨 (무료 API 키 필요)
- 발급: https://opendart.fss.or.kr/ → 인증키. **키는 브라우저(localStorage `sd_dart_key`)에만 저장**, DART 탭에서 입력.
- `/dart` 프록시 경유. 종목코드(005930)→corp_code 매핑은 `corpCode.xml`(ZIP, jszip로 파싱, 세션 1회) 후 `list.json` 조회.
- 한국 종목(.KS/.KQ)만 지원, 미국은 SEC 탭. 키 미입력/오류 시 발급 안내 표시.
- 확장 여지: 재무제표 `fnlttSinglAcntAll.json` 등.

### 3. 뉴스 — ✅ 구현됨 (Yahoo, 키 불필요)
- Yahoo `/v1/finance/search?q={ticker}&newsCount=N` — 제목·발행처·시각·썸네일·관련티커. 종목/시장 전반 모드.
- 영어 기사 위주. **한국어 기사**가 필요하면 아래 제공자를 추가(키 필요):

| 제공자 | 키 | 비고 |
|---|---|---|
| (한국) 네이버 검색 | `NAVER_CLIENT_ID/SECRET` | 한국어 뉴스(CORS 막힘 → 서버 프록시 필요) |
| Marketaux | `MARKETAUX_API_KEY` | 종목 태깅 뉴스, 무료 티어 |
| Finnhub | `FINNHUB_API_KEY` | company-news, 무료 티어 |

### 4. 실적(어닝) 캘린더·서프라이즈 — ✅ 구현됨 (Yahoo, 키 불필요)
- Yahoo `quoteSummary` 모듈 `earnings`, `earningsHistory`, `calendarEvents`, `earningsTrend`
- 다음 발표일(D-day)·예상 EPS/매출, 지난 분기 서프라이즈(상회/하회), 분기 실제vs예상·연간 매출/이익 추이(recharts), 선행 추정치
- 다종목 캘린더(여러 종목 발표일 한눈에)가 필요하면 Finnhub `/calendar/earnings`(`FINNHUB_API_KEY`) 추가 고려

### 5. 옵션 체인 — ✅ 구현됨 (키 불필요)
- Yahoo `/v7/finance/options/{symbol}?date={epoch}` (crumb 필요 — 프록시 미들웨어가 자동 주입)
- 미국 주식·ETF만 제공. 만기 선택, 콜/풋, IV·거래량·미결제약정·매수/매도·ITM/ATM 표시.
- 정밀/실시간 데이터 필요 시: Polygon.io `POLYGON_API_KEY`(유료), Tradier `TRADIER_TOKEN`

### 6. ETF 구성·보유종목 — ✅ 구현됨 (키 불필요)
- Yahoo `quoteSummary` 모듈 `topHoldings`, `fundProfile` (상위 10개 보유종목·섹터비중·자산배분·운용보수)
- 한계: 보유종목은 상위 10개만. 전체 보유 필요 시 발행사 공식 CSV 또는 유료 벤더 사용.

### 7. 거시 경제지표(금리정책·CPI·고용 등) — **무료 키 필요**
- FRED (미 연준): `FRED_API_KEY` — https://fred.stlouisfed.org/docs/api/
- (한국) 한국은행 ECOS: `ECOS_API_KEY` — 기준금리·환율·물가

### 8. 정식 실시간 시장 데이터(프로덕션용, 유료)
- Polygon.io, Finnhub(유료 티어), Alpaca, IEX Cloud, Twelve Data 등
- 한국 실시간: 한국투자증권(KIS) Open API `KIS_APP_KEY/APP_SECRET`, 키움 등

---

## 환경변수 설정 가이드 (도입 시)

서버 프록시/백엔드를 추가하면 `.env`에 키를 두고 **절대 프론트엔드 번들에 노출하지 않는다**(서버에서만 사용).

```
# .env (예시 — 실제 도입하는 기능만)
DART_API_KEY=
FINNHUB_API_KEY=
MARKETAUX_API_KEY=
FRED_API_KEY=
ECOS_API_KEY=
NAVER_CLIENT_ID=
NAVER_CLIENT_SECRET=
KIS_APP_KEY=
KIS_APP_SECRET=
```

> SEC EDGAR / DART / 뉴스 / FRED는 모두 CORS를 막으므로, 현재 Vite 개발 프록시처럼 **서버 측 프록시 라우트**를 통해 호출해야 한다. 키가 없는 기능은 UI에서 "API 필요"로 표시한다.
