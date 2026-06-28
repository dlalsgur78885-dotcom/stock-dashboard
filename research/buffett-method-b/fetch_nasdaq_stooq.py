import pandas as pd, socket
socket.setdefaulttimeout(90)
# Stooq Nasdaq Composite monthly
url='https://stooq.com/q/d/l/?s=^ndq&i=m'
df=pd.read_csv(url)
print('cols',list(df.columns))
df=df[['Date','Close']].dropna()
df.columns=['date','value']
df['date']=pd.to_datetime(df['date'])
df=df.set_index('date')['value']
df.to_csv('fred_nasdaq.csv')
print('rows',len(df),df.index.min().date(),'->',df.index.max().date(),'last',df.iloc[-1])
