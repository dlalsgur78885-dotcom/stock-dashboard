import pandas as pd, socket
socket.setdefaulttimeout(90)
# multpl Shiller PE (CAPE), monthly, 1871-present
url='https://www.multpl.com/shiller-pe/table/by-month'
tables=pd.read_html(url)
df=tables[0]
df.columns=['date','cape']
df['date']=pd.to_datetime(df['date'])
df['cape']=pd.to_numeric(df['cape'].astype(str).str.replace(',',''),errors='coerce')
df=df.dropna().sort_values('date')
df.to_csv('cape_multpl.csv',index=False)
print('rows',len(df),df['date'].min().date(),'->',df['date'].max().date(),'last',df['cape'].iloc[-1])
