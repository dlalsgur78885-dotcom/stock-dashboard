import pandas as pd, socket, time
socket.setdefaulttimeout(120)
url='https://fred.stlouisfed.org/graph/fredgraph.csv?id=NASDAQCOM'
for i in range(15):
    try:
        df=pd.read_csv(url)
        df.columns=['date','value']
        df['date']=pd.to_datetime(df['date'])
        df['value']=pd.to_numeric(df['value'],errors='coerce')
        df=df.dropna().set_index('date')['value']
        df.to_csv('fred_nasdaq.csv')
        print('OK rows',len(df),df.index.min().date(),'->',df.index.max().date(),'last',df.iloc[-1])
        break
    except Exception as e:
        print(f'retry {i+1}: {e}',flush=True); time.sleep(6)
else:
    print('FAILED all retries')
