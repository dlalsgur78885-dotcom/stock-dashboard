import urllib.request, json, pandas as pd, socket, time
socket.setdefaulttimeout(60)
# Yahoo chart API, Nasdaq Composite ^IXIC, monthly, full history
p1=0  # 1970
p2=1800000000  # ~2027
url=(f'https://query1.finance.yahoo.com/v8/finance/chart/%5EIXIC'
     f'?period1={p1}&period2={p2}&interval=1mo')
hdr={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}
for i in range(8):
    try:
        req=urllib.request.Request(url,headers=hdr)
        raw=urllib.request.urlopen(req).read()
        j=json.loads(raw)
        res=j['chart']['result'][0]
        ts=res['timestamp']
        close=res['indicators']['quote'][0]['close']
        s=pd.Series(close,index=pd.to_datetime(ts,unit='s')).dropna()
        s.index=s.index.normalize()
        s.to_csv('fred_nasdaq.csv',header=['value'])
        print('OK rows',len(s),s.index.min().date(),'->',s.index.max().date(),'last %.0f'%s.iloc[-1])
        break
    except Exception as e:
        print(f'retry {i+1}: {e}',flush=True); time.sleep(4)
else:
    print('FAILED')
