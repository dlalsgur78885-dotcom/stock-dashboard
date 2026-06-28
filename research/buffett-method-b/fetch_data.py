import os, time, socket, pandas as pd
socket.setdefaulttimeout(90)

def fred(series, retries=6):
    url=f'https://fred.stlouisfed.org/graph/fredgraph.csv?id={series}'
    for i in range(retries):
        try:
            df=pd.read_csv(url)
            df.columns=['date','value']
            df['date']=pd.to_datetime(df['date'])
            df['value']=pd.to_numeric(df['value'],errors='coerce')
            return df.dropna().set_index('date')['value']
        except Exception as e:
            print(f'  {series} retry {i+1}: {e}',flush=True)
            time.sleep(5)
    raise RuntimeError(f'failed {series}')

series = {
 'mktcap':'NCBEILQ027S',
 'gdp':'GDP',
 'profit':'CP',
 'dgs10':'GS10',        # MONTHLY 10Y (small)
 'cpi':'CPIAUCSL',
 'nasdaq':'NASDAQCOM',  # daily (large) - fetch last with long timeout
}
for k,s in series.items():
    fn=f'fred_{k}.csv'
    if os.path.exists(fn):
        print('skip (exists)',k,flush=True); continue
    print('fetching',k,s,flush=True)
    v=fred(s)
    v.to_csv(fn)
    print(f'  saved {k}: {len(v)} rows {v.index.min().date()}->{v.index.max().date()}',flush=True)

if not os.path.exists('shiller_raw.csv'):
    print('fetching shiller',flush=True)
    for url in ['https://raw.githubusercontent.com/datasets/s-and-p-500/main/data/data.csv',
                'https://raw.githubusercontent.com/datasets/s-and-p-500/master/data/data.csv']:
        try:
            sh=pd.read_csv(url)
            print('shiller cols:',list(sh.columns),flush=True)
            sh.to_csv('shiller_raw.csv',index=False); break
        except Exception as e:
            print('shiller url failed',e,flush=True)
print('ALL DONE',flush=True)
