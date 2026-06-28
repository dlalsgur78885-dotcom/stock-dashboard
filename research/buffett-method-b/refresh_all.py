"""보유 데이터 최신화(덮어쓰기). FRED 월/분기 시리즈 + Yahoo(^FTW5000, ^IXIC).
일별 FRED(HY 등)는 fredgraph 3년 제약 있어 rec_*는 별도 유지."""
import urllib.request, json, pandas as pd, socket, time
socket.setdefaulttimeout(90)

def fred(series, retries=6):
    url=f'https://fred.stlouisfed.org/graph/fredgraph.csv?id={series}'
    for i in range(retries):
        try:
            df=pd.read_csv(url); df.columns=['date','value']
            df['date']=pd.to_datetime(df['date']); df['value']=pd.to_numeric(df['value'],errors='coerce')
            return df.dropna().set_index('date')['value']
        except Exception as e:
            print(f'  {series} retry {i+1}: {repr(e)[:50]}',flush=True); time.sleep(5)
    return None

def yahoo(sym, fn, retries=8):
    url=(f'https://query1.finance.yahoo.com/v8/finance/chart/{sym}'
         f'?period1=0&period2=1800000000&interval=1mo')
    hdr={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}
    for i in range(retries):
        try:
            raw=urllib.request.urlopen(urllib.request.Request(url,headers=hdr)).read()
            res=json.loads(raw)['chart']['result'][0]
            s=pd.Series(res['indicators']['quote'][0]['close'],
                        index=pd.to_datetime(res['timestamp'],unit='s')).dropna()
            s.index=s.index.normalize()
            s.to_csv(fn,header=['value'])
            print(f'OK {sym} -> {fn}: {len(s)} rows, last {s.index[-1].date()} = {s.iloc[-1]:.0f}',flush=True)
            return
        except Exception as e:
            print(f'  {sym} retry {i+1}: {repr(e)[:50]}',flush=True); time.sleep(4)
    print('FAILED',sym,flush=True)

# FRED 월/분기 (전체사 반환 → 안전하게 덮어쓰기)
fred_map={'gdp':'GDP','profit':'CP','dgs10':'GS10','cpi':'CPIAUCSL','mktcap':'NCBEILQ027S'}
for k,s in fred_map.items():
    v=fred(s)
    if v is None: print('skip(fail)',k,flush=True); continue
    v.to_csv(f'fred_{k}.csv'); print(f'OK {k}: {len(v)} rows, last {v.index[-1].date()} = {v.iloc[-1]:.2f}',flush=True)

# rec_ (신용/경기): GS2 월별·Sahm 월별은 갱신, HY는 일별이라 그대로 둠(현재값만 사용)
for s in ['GS2','SAHMREALTIME']:
    v=fred(s)
    if v is not None: v.reset_index().to_csv(f'rec_{s}.csv',index=False); print(f'OK rec_{s}: last {v.index[-1].date()}',flush=True)

# Yahoo
yahoo('%5EFTW5000','wilshire.csv')   # Wilshire 5000 풀캡 (버핏 분자)
yahoo('%5EIXIC','fred_nasdaq.csv')   # 나스닥 종합
print('REFRESH DONE',flush=True)
