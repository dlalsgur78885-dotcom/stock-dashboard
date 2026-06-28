"""세계화 비판 검증: 적합 구간(era)을 바꿔가며 방법 B 계수·현재 zB 재계산.
가설: 1990년대(저세계화)와 2010년대(고세계화)는 다른 국면 → 전체 풀링은 편향.
각 era에서 회귀·gap분포를 따로 추정하고 '현재(2026-01)' 괴리를 그 분포로 z화."""
import pandas as pd, numpy as np, statsmodels.api as sm
def load(n): return pd.read_csv(f'fred_{n}.csv',index_col=0,parse_dates=True).iloc[:,0]
gdp=load('gdp');profit=load('profit');gs10=load('dgs10');cpi=load('cpi')
wil=pd.read_csv('wilshire.csv',index_col=0,parse_dates=True).iloc[:,0]
M='ME'
gdp_m=gdp.resample(M).last().ffill();profit_m=profit.resample(M).last().ffill()
gs10_m=gs10.resample(M).mean();cpi_m=cpi.resample(M).last();wil_m=wil.resample(M).last()
infl=cpi_m.pct_change(12,fill_method=None)*100
real10y=gs10_m-infl.rolling(120,min_periods=36).mean()
buffett=wil_m/gdp_m*100; ps=profit_m/gdp_m*100
full=pd.DataFrame({'buffett':buffett,'real10y':real10y,'ps':ps}).dropna()
cur=full.index[-1]; currow=full.loc[cur]

def fit(era_start):
    d=full[full.index>=pd.Timestamp(era_start)]
    X=sm.add_constant(d[['real10y','ps']]); m=sm.OLS(d['buffett'],X).fit()
    gap=d['buffett']-m.predict(X)
    # 현재값을 이 era 회귀선으로 평가
    pred_cur=m.params['const']+m.params['real10y']*currow.real10y+m.params['ps']*currow.ps
    gap_cur=currow.buffett-pred_cur
    z_cur=(gap_cur-gap.mean())/gap.std()
    pct=(gap<gap_cur).mean()*100
    return m,d,gap,pred_cur,gap_cur,z_cur,pct

print(f"현재 {cur.date()}: 버핏={currow.buffett:.0f}  실질10Y={currow.real10y:+.2f}  이익점유율={currow.ps:.1f}\n")
print(f"{'적합구간':<14}{'n':>4}{'  a':>7}{'b(금리)':>8}{'c(이익)':>8}{'R²':>6}{'  현재적정':>8}{'괴리':>6}{'  z':>6}{'%ile':>6}")
for era in ['1989-01-01','2000-01-01','2005-01-01','2010-01-01','2015-01-01']:
    m,d,gap,pc,gc,z,pct=fit(era)
    print(f"{era[:7]+'~':<14}{len(d):>4}{m.params['const']:>7.1f}{m.params['real10y']:>8.2f}{m.params['ps']:>8.2f}"
          f"{m.rsquared:>6.2f}{pc:>8.0f}{gc:>+6.0f}{z:>+6.2f}{pct:>5.0f}%")

print("\n주: '현재적정'=각 era 회귀선이 현재 금리·이익으로 예측한 적정 버핏.")
print("    z·%ile=각 era gap 분포 기준 현재 괴리의 위치. era가 짧을수록 표본 적음(과적합 주의).")
