"""Expanding-window(look-ahead 없는) 방법 B z.
각 시점 t에서 [start..t] 데이터로만 회귀·gap분포 추정 → z_t. 미래 미참조.
세계화로 계수가 시간에 따라 변해도 '그 시점까지 알던 것'으로만 판단하므로 자연 반영.
in-sample 풀링 편향 제거 + 닷컴/2021/현재를 공정 비교."""
import pandas as pd, numpy as np, statsmodels.api as sm
def load(n): return pd.read_csv(f'fred_{n}.csv',index_col=0,parse_dates=True).iloc[:,0]
gdp=load('gdp');profit=load('profit');gs10=load('dgs10');cpi=load('cpi')
wil=pd.read_csv('wilshire.csv',index_col=0,parse_dates=True).iloc[:,0]
M='ME'
# 분기 GDP/이익을 최신 분기값으로 현재월까지 전진보간 → 6월까지 zE 산출
end=max(cpi.index[-1],gs10.index[-1],wil.index[-1])
idx=pd.date_range('1989-01-31',pd.Timestamp(end.year,end.month,1)+pd.offsets.MonthEnd(0),freq=M)
gdp_m=gdp.resample(M).last().reindex(idx).ffill()
profit_m=profit.resample(M).last().reindex(idx).ffill()
gs10_m=gs10.resample(M).mean().reindex(idx).ffill();cpi_m=cpi.resample(M).last().reindex(idx);wil_m=wil.resample(M).last().reindex(idx).ffill()
infl=cpi_m.pct_change(12,fill_method=None)*100
real10y=gs10_m-infl.rolling(120,min_periods=36).mean()
buffett=wil_m/gdp_m*100; ps=profit_m/gdp_m*100
d=pd.DataFrame({'buffett':buffett,'real10y':real10y,'ps':ps}).dropna()

MINOBS=60  # 최소 5년 누적 후부터 z 산출
zlist=[]; preds=[]
for i in range(len(d)):
    if i+1<MINOBS: zlist.append(np.nan); preds.append(np.nan); continue
    win=d.iloc[:i+1]
    X=sm.add_constant(win[['real10y','ps']])
    m=sm.OLS(win['buffett'],X).fit()
    gap=win['buffett']-m.predict(X)
    z=(gap.iloc[-1]-gap.iloc[:-1].mean())/gap.iloc[:-1].std()  # 자기 자신 제외한 과거분포
    zlist.append(z); preds.append(m.predict(X).iloc[-1])
d['zE']=zlist; d['pred']=preds
ze=d['zE'].dropna()

print('=== Expanding-window z (look-ahead 없음) 주요 시점 ===')
print(f"{'시점':<12}{'버핏':>5}{'적정':>6}{'괴리':>6}{'zE':>7}{'%ile(그때까지)':>14}")
for dt in ['1999-12-31','2000-03-31','2021-11-30','2025-09-30','2026-01-31','2026-06-30']:
    t=pd.Timestamp(dt); i=d.index[d.index.get_indexer([t],method='nearest')[0]]; r=d.loc[i]
    if pd.isna(r.zE): print(f"{str(i.date()):<12}  (표본부족)"); continue
    past=d['zE'].loc[:i].dropna(); pct=(past<r.zE).mean()*100
    print(f"{str(i.date()):<12}{r.buffett:>5.0f}{r.pred:>6.0f}{r.buffett-r.pred:>+6.0f}{r.zE:>+7.2f}{pct:>12.0f}%")

print(f"\nexpanding zE 사상 최고: {ze.max():+.2f} on {ze.idxmax().date()}")
print(f"현재 zE={d['zE'].iloc[-1]:+.2f}  (전체 expanding 분포 백분위 {(ze<d['zE'].iloc[-1]).mean()*100:.0f}%)")
# 닷컴 정점 대비
dot=d['zE'].loc[:'2000-12'].max()
print(f"참고: 닷컴기 expanding zE 최고 {dot:+.2f} vs 현재 {d['zE'].iloc[-1]:+.2f}")
