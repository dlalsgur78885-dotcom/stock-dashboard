"""신용/경기 신호 FRED 받기 → rec_{id}.csv (analogs.py 입력).
주의: 이 환경 fredgraph는 일별 시리즈에 cosd를 무시하고 최근 3년만 준다.
 - 금리차: 일별 T10Y2Y는 504/timeout 빈발 → 월별 GS2를 받아 analogs.py에서 GS10-GS2로 계산.
 - HY(BAMLH0A0HYM2): 일별이라 2023~만 받아짐(과거사 결측). 현재값 calm 판정용으로만 사용.
 - Sahm(SAHMREALTIME): 월별이라 전체사(1959~) 정상 수신."""
import os, time, socket, pandas as pd
socket.setdefaulttimeout(90)

def fred(series, retries=5):
    url=f'https://fred.stlouisfed.org/graph/fredgraph.csv?id={series}'
    for i in range(retries):
        try:
            return pd.read_csv(url)
        except Exception as e:
            print(f'  {series} retry {i+1}: {repr(e)[:60]}',flush=True); time.sleep(5)
    return None

# GS2(월별,금리차용) · HY(일별,현재값만) · Sahm(월별). T10Y2Y는 선택(되면 우선 사용).
for s in ['GS2','BAMLH0A0HYM2','SAHMREALTIME','T10Y2Y']:
    fn=f'rec_{s}.csv'
    if os.path.exists(fn): print('skip',s,flush=True); continue
    df=fred(s, retries=8 if s=='T10Y2Y' else 5)
    if df is None: print('FAIL (skip)',s,flush=True); continue
    df.to_csv(fn,index=False)
    print(f'  saved {s}: {len(df)} rows',flush=True)
print('DONE',flush=True)
