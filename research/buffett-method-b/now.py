"""최신 데이터로 현재(2026-06) 방법 B 재산출.
- 월별 시계열: GDP/이익(분기)을 최신 분기값으로 현재월까지 전진보간(ffill) → 6월까지 zB.
- 고정계수 METHOD_B(대시보드와 동일)로 '라이브 신호' + full-sample 재적합 z 둘 다 표기."""
import pandas as pd, statsmodels.api as sm
METHOD_B=dict(a=12.9636,b=1.9729,c=10.6643,gapMean=0.0,gapStd=29.9985)
def load(n): return pd.read_csv(f'fred_{n}.csv',index_col=0,parse_dates=True).iloc[:,0]
gdp=load('gdp');profit=load('profit');gs10=load('dgs10');cpi=load('cpi')
wil=pd.read_csv('wilshire.csv',index_col=0,parse_dates=True).iloc[:,0]
M='ME'
# 현재월까지 인덱스 확보(최신 CPI/금리/시총 중 가장 늦은 달)
end=max(cpi.index[-1],gs10.index[-1],wil.index[-1])
idx=pd.date_range('1989-01-31',pd.Timestamp(end.year,end.month,1)+pd.offsets.MonthEnd(0),freq=M)
gdp_m=gdp.resample(M).last().reindex(idx).ffill()
profit_m=profit.resample(M).last().reindex(idx).ffill()
gs10_m=gs10.resample(M).mean().reindex(idx).ffill()
cpi_m=cpi.resample(M).last().reindex(idx)
wil_m=wil.resample(M).last().reindex(idx).ffill()
infl=cpi_m.pct_change(12,fill_method=None)*100
real10y=gs10_m-infl.rolling(120,min_periods=36).mean()
buffett=wil_m/gdp_m*100; ps=profit_m/gdp_m*100
df=pd.DataFrame({'buffett':buffett,'real10y':real10y,'ps':ps}).dropna()

# (1) 고정계수(대시보드) 기준 라이브 신호
def fixB(r):
    fair=METHOD_B['a']+METHOD_B['b']*r.real10y+METHOD_B['c']*r.ps
    gap=r.buffett-fair; z=(gap-METHOD_B['gapMean'])/METHOD_B['gapStd']
    return fair,gap,z
# (2) full-sample 재적합 z (분포 백분위용)
X=sm.add_constant(df[['real10y','ps']]); m=sm.OLS(df['buffett'],X).fit()
df['gapR']=df['buffett']-m.predict(X); df['zR']=(df['gapR']-df['gapR'].mean())/df['gapR'].std()

print(f"데이터 최신: Wilshire {wil.index[-1].date()} / GDP·이익 {gdp.index[-1].date()}(전진보간) / 10Y {gs10.index[-1].date()} / CPI {cpi.index[-1].date()}\n")
print(f"{'시점':<12}{'버핏':>5}{'10Y실질':>8}{'이익%':>6}{'  고정적정':>8}{'괴리':>6}{'zFix':>6}{'  재적합z':>8}{'%ile':>6}")
for d in ['2021-11-30','2026-01-31','2026-06-30']:
    t=pd.Timestamp(d);
    if t>df.index[-1]: t=df.index[-1]
    i=df.index[df.index.get_indexer([t],method='nearest')[0]]; r=df.loc[i]
    fair,gap,z=fixB(r); pct=(df['zR']<r.zR).mean()*100
    print(f"{str(i.date()):<12}{r.buffett:>5.0f}{r.real10y:>+8.2f}{r.ps:>6.1f}{fair:>8.0f}{gap:>+6.0f}{z:>+6.2f}{r.zR:>+8.2f}{pct:>5.0f}%")

cur=df.iloc[-1]; fair,gap,z=fixB(cur)
print(f"\n현재({df.index[-1].date()}): 버핏 {cur.buffett:.0f} · 고정z {z:+.2f}(거품권={'예' if z>=1.5 else '아니오'}) · 재적합z {cur.zR:+.2f}")
# CPI 재가속
y=cpi.pct_change(12)*100
print(f"CPI YoY 최근: " + " → ".join(f"{d.strftime('%y/%m')} {v:+.1f}%" for d,v in y.tail(4).items()))
