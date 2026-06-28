"""거품권(zB>=1.5) 진입·닮은꼴 시점 이후 전방 낙폭(나스닥/Wilshire).
'밸류 거품이 실제로 어떻게 풀렸나'를 본다."""
import pandas as pd, statsmodels.api as sm
def load(n): return pd.read_csv(f'fred_{n}.csv',index_col=0,parse_dates=True).iloc[:,0]
gdp=load('gdp');profit=load('profit');gs10=load('dgs10');cpi=load('cpi')
wil=pd.read_csv('wilshire.csv',index_col=0,parse_dates=True).iloc[:,0]
ndq=load('nasdaq')
M='ME'
gdp_m=gdp.resample(M).last().ffill();profit_m=profit.resample(M).last().ffill()
gs10_m=gs10.resample(M).mean();cpi_m=cpi.resample(M).last();wil_m=wil.resample(M).last();ndq_m=ndq.resample(M).last()
infl=cpi_m.pct_change(12,fill_method=None)*100
real10y=gs10_m-infl.rolling(120,min_periods=36).mean()
buffett=wil_m/gdp_m*100; ps=profit_m/gdp_m*100
df=pd.DataFrame({'buffett':buffett,'real10y':real10y,'ps':ps}).dropna()
X=sm.add_constant(df[['real10y','ps']]); m=sm.OLS(df['buffett'],X).fit()
df['gap']=df['buffett']-m.predict(X); df['zB']=(df['gap']-df['gap'].mean())/df['gap'].std()

def fwd_dd(series, dt, months):
    """dt 이후 months개월 내 최대낙폭(%) — dt값 대비 최저점."""
    s=series[(series.index>dt)&(series.index<=dt+pd.DateOffset(months=months))]
    base=series.asof(dt)
    if s.empty or pd.isna(base): return None
    return (s.min()/base-1)*100

print('=== 닮은꼴/주요 시점 이후 전방 최대낙폭 ===')
print(f"{'시점':<12}{'zB':>6}{'버핏':>6}{'  나스닥 12M':>11}{'24M':>7}{'  Wil 12M':>9}{'24M':>7}")
for d in ['1999-06-30','1999-12-31','2000-01-31','2000-03-31','2001-01-31',
          '2007-10-31','2021-08-31','2021-10-31','2021-12-31','2024-12-31','2025-09-30']:
    dt=pd.Timestamp(d)
    i=df.index[df.index.get_indexer([dt],method='nearest')[0]]; r=df.loc[i]
    n12,n24=fwd_dd(ndq_m,i,12),fwd_dd(ndq_m,i,24)
    w12,w24=fwd_dd(wil_m,i,12),fwd_dd(wil_m,i,24)
    f=lambda x:f'{x:+6.0f}' if x is not None else '   n/a'
    print(f"{str(i.date()):<12}{r.zB:>+6.2f}{r.buffett:>6.0f}   {f(n12)}{f(n24)}   {f(w12)}{f(w24)}")

print('\n주: 24M 낙폭은 진입 후 24개월 내 최저점 기준(고점 타이밍과 무관한 보수적 측정).')
print('현재(2025-09 정점 zB=+2.56, 2026-01 zB=+2.38)는 전방창이 아직 안 열림 → n/a.')
