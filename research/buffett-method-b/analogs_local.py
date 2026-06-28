"""로컬 CSV만으로 방법 B z 히스토리 → 극단 밸류 시기 추출 + 닷컴/2021/현재 비교."""
import pandas as pd, statsmodels.api as sm
def load(n): return pd.read_csv(f'fred_{n}.csv',index_col=0,parse_dates=True).iloc[:,0]
gdp=load('gdp');profit=load('profit');gs10=load('dgs10');cpi=load('cpi')
wil=pd.read_csv('wilshire.csv',index_col=0,parse_dates=True).iloc[:,0]
M='ME'
gdp_m=gdp.resample(M).last().ffill();profit_m=profit.resample(M).last().ffill()
gs10_m=gs10.resample(M).mean();cpi_m=cpi.resample(M).last();wil_m=wil.resample(M).last()
infl=cpi_m.pct_change(12,fill_method=None)*100
real10y=gs10_m-infl.rolling(120,min_periods=36).mean()
buffett=wil_m/gdp_m*100; ps=profit_m/gdp_m*100
df=pd.DataFrame({'buffett':buffett,'real10y':real10y,'ps':ps}).dropna()
X=sm.add_constant(df[['real10y','ps']]); m=sm.OLS(df['buffett'],X).fit()
df['gap']=df['buffett']-m.predict(X); df['zB']=(df['gap']-df['gap'].mean())/df['gap'].std()

# zB>=1.5 (거품권) 연속 구간
hi=df[df.zB>=1.5]
grp=(hi.index.to_series().diff()>pd.Timedelta(days=70)).cumsum()
print('=== 방법 B 거품권(zB>=1.5) 구간 (1989~) ===')
for _,seg in hi.groupby(grp):
    # 구간 고점 이후 12·24개월 나스닥 낙폭은 별도; 여기선 zB·버핏 범위만
    print(f'  {seg.index[0].date()} ~ {seg.index[-1].date()}  ({len(seg):2d}개월)  zB {seg.zB.min():+.1f}~{seg.zB.max():+.1f}  버핏 {seg.buffett.min():.0f}~{seg.buffett.max():.0f}')

print('\n=== 주요 시점 ===')
for d in ['1998-06-30','1999-12-31','2000-03-31','2007-10-31','2021-11-30','2024-12-31','2025-10-31','2026-01-31']:
    i=df.index[df.index.get_indexer([pd.Timestamp(d)],method='nearest')[0]]
    r=df.loc[i]; pct=(df.zB<r.zB).mean()*100
    print(f'  {i.date()}: 버핏={r.buffett:5.0f}  적정={r.buffett-r.gap:5.0f}  괴리={r.gap:+5.0f}  zB={r.zB:+.2f}({pct:3.0f}%ile)')
print(f'\n현재 zB 백분위(전체 1989~ 기준): 최고치 z={df.zB.max():+.2f} on {df.zB.idxmax().date()}')
